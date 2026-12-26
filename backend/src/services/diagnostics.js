import os from 'node:os';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';
import { pool, checkDatabaseHealth } from '../db/pool.js';
import { env } from '../config/env.js';
import { isB2Configured, getB2PublicConfig, probeB2Availability } from './b2Storage.js';

const execFile = promisify(execFileCb);

let schemaReady = false;

export async function ensureDiagnosticsSchema() {
  if (schemaReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS server_error_logs (
      id BIGSERIAL PRIMARY KEY,
      level TEXT NOT NULL DEFAULT 'error',
      source TEXT NOT NULL DEFAULT 'express',
      method TEXT,
      route TEXT,
      status_code INT,
      message TEXT NOT NULL,
      stack TEXT,
      duration_ms INT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_server_error_logs_created_at
      ON server_error_logs (created_at DESC);
    CREATE TABLE IF NOT EXISTS server_health_reports (
      id BIGSERIAL PRIMARY KEY,
      period_days INT NOT NULL DEFAULT 7,
      health_score INT NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'healthy',
      summary_json JSONB NOT NULL,
      report_markdown TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_server_health_reports_created_at
      ON server_health_reports (created_at DESC);
  `);
  schemaReady = true;
}

export async function recordServerError({
  level = 'error',
  source = 'express',
  method = null,
  route = null,
  statusCode = null,
  message = 'Unknown error',
  stack = null,
  durationMs = null
}) {
  try {
    await ensureDiagnosticsSchema();
    const safeMsg = String(message || 'Unknown error').slice(0, 1200);
    const safeStack = stack ? String(stack).slice(0, 3000) : null;
    await pool.query(
      `INSERT INTO server_error_logs (level, source, method, route, status_code, message, stack, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [level, source, method, route ? String(route).slice(0, 240) : null, statusCode, safeMsg, safeStack, durationMs]
    );
  } catch {
    // Never throw from telemetry logger
  }
}

async function probeUrl(name, url, timeoutMs = 3500) {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { method: 'GET', signal: ctrl.signal });
    return {
      name,
      url,
      ok: resp.ok || resp.status < 500,
      status: resp.status,
      latencyMs: Date.now() - started
    };
  } catch (err) {
    return {
      name,
      url,
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      error: err?.name === 'AbortError' ? 'Timeout' : (err?.message || 'Unreachable')
    };
  } finally {
    clearTimeout(timer);
  }
}

async function getStorageMounts() {
  try {
    const { stdout } = await execFile('df', ['-kP'], { timeout: 3000 });
    const lines = stdout.trim().split('\n').slice(1);
    const seen = new Set();
    const mounts = [];
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 6) continue;
      const [fsName, blocksStr, usedStr, availStr, pctStr, ...mountParts] = parts;
      const mount = mountParts.join(' ');
      if (!mount || seen.has(mount)) continue;
      if (
        fsName === 'tmpfs' ||
        fsName === 'devtmpfs' ||
        fsName === 'overlay' ||
        mount.startsWith('/proc') ||
        mount.startsWith('/sys') ||
        mount.startsWith('/dev')
      ) {
        if (mount !== '/' && !mount.startsWith('/host_')) continue;
      }
      const totalKb = Number(blocksStr) || 0;
      const usedKb = Number(usedStr) || 0;
      const availKb = Number(availStr) || 0;
      if (totalKb <= 0) continue;
      seen.add(mount);
      mounts.push({
        filesystem: fsName,
        mount,
        totalGb: Number((totalKb / (1024 * 1024)).toFixed(2)),
        usedGb: Number((usedKb / (1024 * 1024)).toFixed(2)),
        availGb: Number((availKb / (1024 * 1024)).toFixed(2)),
        usedPct: Number(String(pctStr).replace('%', '')) || Math.round((usedKb / totalKb) * 100)
      });
    }
    return mounts;
  } catch {
    return [];
  }
}

export async function runServerDiagnostics(io = null) {
  await ensureDiagnosticsSchema();

  const [
    dbHealth,
    dbStatsRes,
    topTablesRes,
    connRes,
    errors24hRes,
    errors7dRes,
    recentErrorsRes,
    mounts,
    relayProbe,
    nexaiProbe,
    frontendProbe
  ] = await Promise.all([
    checkDatabaseHealth(),
    pool.query(`
      SELECT
        pg_database_size(current_database())::bigint AS size_bytes,
        COALESCE(blks_hit, 0)::bigint AS blks_hit,
        COALESCE(blks_read, 0)::bigint AS blks_read,
        COALESCE(xact_commit, 0)::bigint AS xact_commit,
        COALESCE(xact_rollback, 0)::bigint AS xact_rollback
      FROM pg_stat_database
      WHERE datname = current_database()
    `),
    pool.query(`
      SELECT
        relname AS table_name,
        pg_total_relation_size(relid)::bigint AS total_bytes,
        n_live_tup::bigint AS live_rows,
        n_dead_tup::bigint AS dead_rows
      FROM pg_stat_user_tables
      ORDER BY pg_total_relation_size(relid) DESC
      LIMIT 10
    `),
    pool.query(`
      SELECT
        COUNT(*)::int AS total_connections,
        COUNT(*) FILTER (WHERE state = 'active')::int AS active_connections,
        COUNT(*) FILTER (WHERE state = 'idle')::int AS idle_connections
      FROM pg_stat_activity
      WHERE datname = current_database()
    `),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE level = 'error')::int AS error_count,
        COUNT(*) FILTER (WHERE level = 'warn')::int AS warn_count
      FROM server_error_logs
      WHERE created_at > NOW() - INTERVAL '24 hours'
    `),
    pool.query(`
      SELECT
        COALESCE(route, source) AS endpoint,
        COUNT(*)::int AS hits,
        MAX(created_at) AS last_seen
      FROM server_error_logs
      WHERE created_at > NOW() - INTERVAL '7 days' AND level = 'error'
      GROUP BY COALESCE(route, source)
      ORDER BY hits DESC, last_seen DESC
      LIMIT 10
    `),
    pool.query(`
      SELECT id, level, source, method, route, status_code, message, stack, duration_ms, created_at
      FROM server_error_logs
      WHERE created_at > NOW() - INTERVAL '7 days'
      ORDER BY created_at DESC
      LIMIT 30
    `),
    getStorageMounts(),
    probeUrl('Cloudflare Relay Worker', env.relayUrl || 'https://nexus-relay.aditya-nexus-2026.workers.dev/health'),
    probeUrl('NexAI Worker', 'https://nexai-worker.aditya-nexus-2026.workers.dev/health'),
    probeUrl('Frontend Container', 'http://frontend:8080/')
  ]);

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memPct = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;
  const procMem = process.memoryUsage();
  const loadAvg = os.loadavg();
  const cpuCount = os.cpus()?.length || 1;

  const dbRow = dbStatsRes.rows[0] || {};
  const blksHit = Number(dbRow.blks_hit || 0);
  const blksRead = Number(dbRow.blks_read || 0);
  const cacheHitPct = blksHit + blksRead > 0 ? Number(((blksHit / (blksHit + blksRead)) * 100).toFixed(2)) : 100;

  const err24 = errors24hRes.rows[0] || { error_count: 0, warn_count: 0 };
  const connStats = connRes.rows[0] || { total_connections: 0, active_connections: 0, idle_connections: 0 };

  const findings = [];
  let score = 100;

  if (!dbHealth.connected) {
    score -= 40;
    findings.push({ severity: 'critical', area: 'PostgreSQL', title: 'Database disconnected', detail: 'PostgreSQL health check failed.' });
  } else if (dbHealth.latencyMs > 150) {
    score -= 10;
    findings.push({ severity: 'warning', area: 'PostgreSQL', title: `High DB latency (${dbHealth.latencyMs} ms)`, detail: 'Database queries are responding slower than normal.' });
  }

  if (memPct >= 90) {
    score -= 20;
    findings.push({ severity: 'critical', area: 'Memory', title: `System RAM critical (${memPct}%)`, detail: 'Free memory is below 10%. Consider restarting idle services.' });
  } else if (memPct >= 80) {
    score -= 10;
    findings.push({ severity: 'warning', area: 'Memory', title: `High RAM usage (${memPct}%)`, detail: 'System memory usage is above 80%.' });
  }

  for (const m of mounts) {
    if (m.usedPct >= 92) {
      score -= 25;
      findings.push({ severity: 'critical', area: 'Storage', title: `Disk nearly full on ${m.mount} (${m.usedPct}%)`, detail: `Only ${m.availGb} GB free out of ${m.totalGb} GB.` });
    } else if (m.usedPct >= 80) {
      score -= 10;
      findings.push({ severity: 'warning', area: 'Storage', title: `Storage filling up on ${m.mount} (${m.usedPct}%)`, detail: `${m.availGb} GB free out of ${m.totalGb} GB.` });
    }
  }

  if (err24.error_count >= 15) {
    score -= 20;
    findings.push({ severity: 'critical', area: 'Backend Errors', title: `${err24.error_count} backend errors in last 24h`, detail: 'Check the 7-day error log below for failing routes.' });
  } else if (err24.error_count > 0) {
    score -= 5;
    findings.push({ severity: 'warning', area: 'Backend Errors', title: `${err24.error_count} backend error(s) in last 24h`, detail: 'Inspect recent error traces to confirm whether transient.' });
  }

  for (const probe of [relayProbe, nexaiProbe, frontendProbe]) {
    if (!probe.ok) {
      score -= 10;
      findings.push({ severity: 'warning', area: 'Network / Workers', title: `${probe.name} unreachable`, detail: probe.error || `HTTP ${probe.status}` });
    }
  }

  const highDeadTables = (topTablesRes.rows || []).filter((t) => Number(t.dead_rows) > 5000);
  if (highDeadTables.length > 0) {
    score -= 5;
    findings.push({
      severity: 'info',
      area: 'PostgreSQL',
      title: `${highDeadTables.length} table(s) have >5,000 dead tuples`,
      detail: 'Run Safe Cleanup / VACUUM ANALYZE in Database & Cleanup to reclaim space.'
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'ok',
      area: 'All Systems',
      title: 'All checks passed',
      detail: 'CPU, RAM, storage, PostgreSQL, and external workers are healthy.'
    });
  }

  score = Math.max(0, Math.min(100, score));
  const status = score >= 85 ? 'healthy' : score >= 60 ? 'warning' : 'critical';

  return {
    generatedAt: new Date().toISOString(),
    score,
    status,
    host: {
      hostname: os.hostname(),
      platform: `${os.platform()} ${os.release()} (${os.arch()})`,
      nodeVersion: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      hostUptimeSeconds: Math.round(os.uptime()),
      cpuCores: cpuCount,
      loadAvg: loadAvg.map((v) => Number(v.toFixed(2))),
      memory: {
        totalGb: Number((totalMem / (1024 ** 3)).toFixed(2)),
        usedGb: Number((usedMem / (1024 ** 3)).toFixed(2)),
        freeGb: Number((freeMem / (1024 ** 3)).toFixed(2)),
        usedPct: memPct,
        processRssMb: Math.round(procMem.rss / (1024 * 1024)),
        processHeapMb: Math.round(procMem.heapUsed / (1024 * 1024))
      }
    },
    storage: mounts,
    database: {
      connected: dbHealth.connected,
      latencyMs: dbHealth.latencyMs,
      sizeMb: Number((Number(dbRow.size_bytes || 0) / (1024 * 1024)).toFixed(2)),
      cacheHitPct,
      connections: connStats,
      topTables: (topTablesRes.rows || []).map((t) => ({
        name: t.table_name,
        sizeMb: Number((Number(t.total_bytes || 0) / (1024 * 1024)).toFixed(2)),
        liveRows: Number(t.live_rows || 0),
        deadRows: Number(t.dead_rows || 0)
      }))
    },
    probes: [relayProbe, nexaiProbe, frontendProbe],
    realtime: {
      socketClients: io?.engine?.clientsCount ?? 0
    },
    errors: {
      last24h: err24,
      topEndpoints7d: errors7dRes.rows || [],
      recent7d: recentErrorsRes.rows || []
    },
    findings
  };
}

export function buildWeeklyReportMarkdown(diag) {
  const lines = [
    `# Nexus Server Weekly Health Report`,
    `- **Generated**: ${diag.generatedAt}`,
    `- **Health Score**: ${diag.score}/100 (${diag.status.toUpperCase()})`,
    `- **Host**: ${diag.host.hostname} · ${diag.host.platform} · Node ${diag.host.nodeVersion}`,
    `- **CPU Load (1m/5m/15m)**: ${diag.host.loadAvg.join(' / ')} (${diag.host.cpuCores} cores)`,
    `- **RAM**: ${diag.host.memory.usedGb} / ${diag.host.memory.totalGb} GB (${diag.host.memory.usedPct}%) · Process RSS ${diag.host.memory.processRssMb} MB`,
    `- **Database**: ${diag.database.connected ? 'Connected' : 'DISCONNECTED'} · ${diag.database.latencyMs} ms · ${diag.database.sizeMb} MB · Cache Hit ${diag.database.cacheHitPct}%`,
    ``,
    `## Findings`,
    ...diag.findings.map((f) => `- **[${f.severity.toUpperCase()}] ${f.area}**: ${f.title} — ${f.detail}`),
    ``,
    `## Storage Mounts`,
    ...(diag.storage.length
      ? diag.storage.map((m) => `- \`${m.mount}\` (${m.filesystem}): ${m.usedGb}/${m.totalGb} GB (${m.usedPct}% used, ${m.availGb} GB free)`)
      : ['- No mount data available']),
    ``,
    `## External Service Probes`,
    ...diag.probes.map((p) => `- **${p.name}**: ${p.ok ? `OK (${p.status}, ${p.latencyMs} ms)` : `FAIL (${p.error || p.status})`}`),
    ``,
    `## Backend Errors (Last 7 Days: ${diag.errors.recent7d.length} logged, ${diag.errors.last24h.error_count} in last 24h)`,
    ...(diag.errors.topEndpoints7d.length
      ? diag.errors.topEndpoints7d.map((e) => `- \`${e.endpoint}\`: ${e.hits} error(s) (last: ${new Date(e.last_seen).toISOString()})`)
      : ['- Zero backend errors recorded in the last 7 days.'])
  ];

  if (diag.errors.recent7d.length > 0) {
    lines.push('', '### Latest Error Samples (up to 5)');
    for (const err of diag.errors.recent7d.slice(0, 5)) {
      lines.push(`- [${new Date(err.created_at).toISOString()}] \`${err.method || err.source} ${err.route || ''}\` (${err.status_code || err.level}): ${err.message}`);
    }
  }
  return lines.join('\n');
}

export async function generateAndSaveWeeklyReport(io = null) {
  const diag = await runServerDiagnostics(io);
  const md = buildWeeklyReportMarkdown(diag);
  const { rows } = await pool.query(
    `INSERT INTO server_health_reports (period_days, health_score, status, summary_json, report_markdown)
     VALUES (7, $1, $2, $3::jsonb, $4)
     RETURNING id, period_days, health_score, status, report_markdown, created_at`,
    [diag.score, diag.status, JSON.stringify({
      host: diag.host,
      storage: diag.storage,
      database: diag.database,
      probes: diag.probes,
      findings: diag.findings,
      errors24h: diag.errors.last24h,
      topEndpoints7d: diag.errors.topEndpoints7d
    }), md]
  );
  return { report: rows[0], diagnostics: diag };
}

export async function ensureWeeklyReportSchedule(io = null) {
  try {
    await ensureDiagnosticsSchema();
    const { rows } = await pool.query(
      `SELECT created_at FROM server_health_reports ORDER BY created_at DESC LIMIT 1`
    );
    const last = rows[0]?.created_at ? new Date(rows[0].created_at).getTime() : 0;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    if (!last || Date.now() - last >= sevenDaysMs) {
      await generateAndSaveWeeklyReport(io);
    }
  } catch {
    // Non-fatal
  }
}


// One-Click Diagnostic Script Pack (read-only, zero secret exposure)
const DEFAULT_SECONDARY_URL = 'https://nexus-secondary.onrender.com';

function summarizeChecks(checks = []) {
  const fails = checks.filter((c) => c.status === 'fail').length;
  const warns = checks.filter((c) => c.status === 'warn').length;
  const verdict = fails > 0 ? 'critical' : warns > 0 ? 'warning' : 'healthy';
  const verdictLabel = fails > 0 ? 'ACTION NEEDED' : warns > 0 ? 'WATCH OUT' : 'ALL GOOD';
  const summary =
    fails > 0
      ? `${fails} check(s) failed${warns ? ` and ${warns} warning(s)` : ''}. Look at the red items below first.`
      : warns > 0
      ? `Everything is running, with ${warns} warning(s) worth keeping an eye on.`
      : `All ${checks.length} checks passed cleanly — no errors or break risks spotted!`;
  return { verdict, verdictLabel, summary, fails, warns, total: checks.length };
}

function buildMarkdownForScript(title, hostLabel, ranAt, resultSummary, checks) {
  const lines = [
    `# Nexus Diagnostic Script: ${title}`,
    `- **Server**: ${hostLabel}`,
    `- **Ran at**: ${ranAt}`,
    `- **Verdict**: ${resultSummary.verdictLabel} (${resultSummary.fails} fail, ${resultSummary.warns} warn, ${resultSummary.total} total)`,
    `- **Summary**: ${resultSummary.summary}`,
    '',
    '## Checks'
  ];
  for (const c of checks) {
    const badge = c.status === 'fail' ? '[FAIL]' : c.status === 'warn' ? '[WARN]' : '[OK]';
    lines.push(`- **${badge} ${c.name}**: ${c.detail}${c.advice ? ` — *Fix: ${c.advice}*` : ''}`);
  }
  return lines.join('\n');
}

export async function runDiagnosticScript(scriptId = 'full_audit', { io = null, secondaryUrl = '' } = {}) {
  const ranAt = new Date().toISOString();
  const hostname = os.hostname();
  const isRenderHost = hostname.startsWith('srv-') || Boolean(process.env.RENDER);
  const hostLabel = isRenderHost ? `Secondary Server (Render · ${hostname})` : `Primary Server (Fedora · ${hostname})`;
  const safeSecondaryUrl = String(secondaryUrl || process.env.SECONDARY_SERVER_URL || DEFAULT_SECONDARY_URL)
    .trim()
    .replace(/\/+$/, '');

  const checks = [];
  let title = 'Full Server Audit';

  const runSecondaryCheck = async () => {
    const started = Date.now();
    try {
      const target = `${safeSecondaryUrl}/api/health`;
      const probe = await probeUrl('Secondary Server', target, 8000);
      if (probe.ok) {
        const slow = probe.latencyMs > 2500;
        checks.push({
          name: 'Secondary Server (Render)',
          status: slow ? 'warn' : 'ok',
          metric: `${probe.latencyMs} ms`,
          detail: `Reachable (HTTP ${probe.status}) at ${safeSecondaryUrl}${slow ? ' — waking up slowly from sleep' : ''}`,
          advice: slow ? 'Normal if Render just woke up from free-tier sleep.' : ''
        });
      } else {
        checks.push({
          name: 'Secondary Server (Render)',
          status: 'fail',
          metric: probe.error || `HTTP ${probe.status}`,
          detail: `Could not reach ${target} (${probe.error || `HTTP ${probe.status}`})`,
          advice: 'Check your Render dashboard to make sure nexus-secondary is deployed and not crashed.'
        });
      }
      // Also check Secondary B2 status if reachable
      if (probe.ok) {
        const b2Probe = await probeUrl('Secondary B2 Route', `${safeSecondaryUrl}/api/cloud-files/status`, 6000);
        checks.push({
          name: 'Secondary Server Bridge Route',
          status: b2Probe.status === 401 || b2Probe.ok ? 'ok' : 'warn',
          metric: b2Probe.status ? `HTTP ${b2Probe.status}` : (b2Probe.error || 'n/a'),
          detail: b2Probe.status === 401
            ? 'API auth is active and protecting files (expected when unauthenticated).'
            : b2Probe.ok
            ? `Endpoint responded in ${b2Probe.latencyMs} ms.`
            : `Endpoint returned ${b2Probe.error || b2Probe.status}.`,
          advice: b2Probe.ok || b2Probe.status === 401 ? '' : 'Make sure B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET, and B2_ENDPOINT are set in Render -> Environment.'
        });
      }
    } catch (err) {
      checks.push({
        name: 'Secondary Server (Render)',
        status: 'fail',
        metric: `${Date.now() - started} ms`,
        detail: err?.message || 'Secondary check failed',
        advice: 'Verify SECONDARY_SERVER_URL and Render service status.'
      });
    }
  };

  const runB2Check = async () => {
    const configured = isB2Configured();
    const pub = getB2PublicConfig?.() || {};
    if (!configured) {
      checks.push({
        name: 'Backblaze B2 Config',
        status: 'fail',
        metric: 'NOT CONFIGURED',
        detail: `Missing one or more required env vars on ${isRenderHost ? 'Render' : 'Fedora'} (B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET, B2_ENDPOINT).`,
        advice: `Add all 4 exact variables on ${isRenderHost ? 'Render Dashboard -> Environment' : 'your Fedora .env file'} and restart.`
      });
      return;
    }
    checks.push({
      name: 'Backblaze B2 Config',
      status: 'ok',
      metric: pub.region || 'configured',
      detail: `Bucket "${pub.bucket || 'configured'}" configured (${pub.region || 'auto-region'}).`,
      advice: ''
    });
    try {
      const probe = await probeB2Availability();
      checks.push({
        name: 'Backblaze B2 Live Connection',
        status: probe?.online ? 'ok' : 'fail',
        metric: probe?.latencyMs != null ? `${probe.latencyMs} ms` : (probe?.online ? 'ONLINE' : 'OFFLINE'),
        detail: probe?.online ? 'Successfully connected to Backblaze B2 bucket.' : (probe?.error || 'Could not reach Backblaze B2.'),
        advice: probe?.online ? '' : 'Check your internet connection or confirm B2_ENDPOINT and application key permissions.'
      });
    } catch (err) {
      checks.push({
        name: 'Backblaze B2 Live Connection',
        status: 'fail',
        metric: 'ERROR',
        detail: err?.message || 'Probe failed',
        advice: 'Verify Backblaze B2 credentials and network access.'
      });
    }
  };

  const runDatabaseCheck = async () => {
    const db = await checkDatabaseHealth();
    const dbOk = Boolean(db?.connected || db?.ok);
    checks.push({
      name: 'PostgreSQL Database',
      status: !dbOk ? 'fail' : (db.latencyMs || 0) > 250 ? 'warn' : 'ok',
      metric: dbOk ? `${db.latencyMs} ms` : 'DOWN',
      detail: dbOk ? `Connected cleanly in ${db.latencyMs} ms.` : (db?.error || 'Database unreachable'),
      advice: !dbOk ? 'Check nexus-postgres container status.' : (db.latencyMs > 250 ? 'Database latency is a bit high — check CPU/RAM load.' : '')
    });
    if (dbOk) {
      try {
        const sizeRes = await pool.query(`SELECT pg_size_pretty(pg_database_size(current_database())) AS size, (SELECT count(*)::int FROM pg_stat_activity WHERE state = 'active') AS active_conns`);
        const row = sizeRes.rows[0] || {};
        checks.push({
          name: 'Database Size & Connections',
          status: (row.active_conns || 0) > 35 ? 'warn' : 'ok',
          metric: row.size || 'n/a',
          detail: `Database size is ${row.size || 'unknown'} with ${row.active_conns || 0} active connection(s).`,
          advice: (row.active_conns || 0) > 35 ? 'High connection count — restart backend if things slow down.' : ''
        });
      } catch {}
    }
  };

  const runErrorsCheck = async () => {
    await ensureDiagnosticsSchema();
    const { rows } = await pool.query(`
      SELECT
        count(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int AS err_24h,
        count(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS err_7d
      FROM server_error_logs
    `);
    const { err_24h = 0, err_7d = 0 } = rows[0] || {};
    checks.push({
      name: 'Recent Backend Errors (24h)',
      status: err_24h >= 20 ? 'fail' : err_24h >= 5 ? 'warn' : 'ok',
      metric: `${err_24h} in 24h`,
      detail: `${err_24h} error(s) in the last 24h (${err_7d} in last 7 days).`,
      advice: err_24h >= 5 ? 'Open the Error Log below to see which route is repeating.' : ''
    });

    const topRes = await pool.query(`
      SELECT route, status_code, count(*)::int AS hits
      FROM server_error_logs
      WHERE created_at >= NOW() - INTERVAL '24 hours' AND route IS NOT NULL
      GROUP BY route, status_code
      ORDER BY hits DESC
      LIMIT 3
    `);
    for (const r of topRes.rows) {
      const hint = String(r.route).includes('relay-token')
        ? 'Cloudflare Relay worker/secret may be missing or Fedora was temporarily offline.'
        : String(r.route).includes('backup-pendrive')
        ? 'Expected if no USB pendrive is plugged in (always happens on Render).'
        : 'Check this route in the Error Log below.';
      checks.push({
        name: `Top Issue: ${r.route}`,
        status: Number(r.status_code) >= 500 ? 'warn' : 'ok',
        metric: `${r.hits}× (${r.status_code || '?'})`,
        detail: `${r.hits} occurrence(s) in last 24h.`,
        advice: hint
      });
    }
  };

  const runServicesCheck = async () => {
    const diag = await runServerDiagnostics(io);
    for (const p of diag.probes || []) {
      const isFrontendOnRender = isRenderHost && String(p.name).toLowerCase().includes('frontend');
      checks.push({
        name: p.name,
        status: p.ok ? 'ok' : isFrontendOnRender ? 'warn' : 'fail',
        metric: p.ok ? `${p.latencyMs} ms` : (p.error || 'FAIL'),
        detail: p.ok
          ? `Responding with HTTP ${p.status} (${p.latencyMs} ms).`
          : isFrontendOnRender
          ? 'Expected on Render (Render only runs the Secondary Backend).'
          : `Unreachable (${p.error || p.status}).`,
        advice: p.ok || isFrontendOnRender ? '' : 'Check if that container/worker is online.'
      });
    }
  };

  const runDiskMemoryCheck = async () => {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedPct = totalMem ? Math.round(((totalMem - freeMem) / totalMem) * 100) : 0;
    const rssMb = Math.round((process.memoryUsage?.().rss || 0) / 1024 / 1024);
    checks.push({
      name: 'RAM Usage',
      status: usedPct >= 90 ? 'fail' : usedPct >= 80 ? 'warn' : 'ok',
      metric: `${usedPct}%`,
      detail: `System RAM at ${usedPct}% used (Node backend using ${rssMb} MB).`,
      advice: usedPct >= 85 ? 'Close heavy apps or restart unused containers soon.' : ''
    });
    const mounts = await getStorageMounts();
    for (const m of mounts.slice(0, 3)) {
      checks.push({
        name: `Disk ${m.mount}`,
        status: m.usedPct >= 92 ? 'fail' : m.usedPct >= 82 ? 'warn' : 'ok',
        metric: `${m.usedPct}%`,
        detail: `${(m.availGb ?? m.freeGb ?? 0).toFixed(2)} GB free out of ${(m.totalGb ?? 0).toFixed(2)} GB.${isRenderHost ? ' (Render shared AWS disk)' : ''}`,
        advice: isRenderHost ? 'Ignore AWS disk % on Render — it is shared cloud storage.' : (m.usedPct >= 82 ? 'Clean old files or backups soon so disk never fills up.' : '')
      });
    }
  };

  const runEnvAudit = async () => {
    const required = [
      'DATABASE_URL',
      'B2_KEY_ID',
      'B2_APPLICATION_KEY',
      'B2_BUCKET',
      'B2_ENDPOINT'
    ];
    for (const k of required) {
      const isSet = Boolean(String(process.env[k] || '').trim());
      checks.push({
        name: `Env: ${k}`,
        status: isSet ? 'ok' : 'fail',
        metric: isSet ? 'SET' : 'MISSING',
        detail: isSet ? 'Loaded inside running backend (value hidden for safety).' : `Missing on ${isRenderHost ? 'Render' : 'Fedora'}.`,
        advice: isSet ? '' : `Add ${k} in ${isRenderHost ? 'Render Dashboard -> Environment' : 'your Fedora .env file'}.`
      });
    }
  };

  switch (scriptId) {
    case 'secondary_check':
      title = 'Secondary Server (Render) Check';
      await runSecondaryCheck();
      break;
    case 'b2_storage':
      title = 'Backblaze B2 Storage Check';
      await runB2Check();
      break;
    case 'database_deep':
      title = 'PostgreSQL Database Check';
      await runDatabaseCheck();
      break;
    case 'errors_summary':
      title = '24h Error & Break Scan';
      await runErrorsCheck();
      break;
    case 'services_probe':
      title = 'Services & Workers Probe';
      await runServicesCheck();
      break;
    case 'disk_memory':
      title = 'RAM & Disk Space Check';
      await runDiskMemoryCheck();
      break;
    case 'env_audit':
      title = 'Environment Keys Audit (Safe)';
      await runEnvAudit();
      break;
    case 'full_audit':
    default:
      title = 'Full Server Audit (Primary + Secondary)';
      await runDatabaseCheck();
      await runB2Check();
      await runSecondaryCheck();
      await runErrorsCheck();
      await runServicesCheck();
      await runDiskMemoryCheck();
      await runEnvAudit();
      break;
  }

  const summary = summarizeChecks(checks);
  const markdown = buildMarkdownForScript(title, hostLabel, ranAt, summary, checks);
  return { scriptId, title, hostLabel, isRenderHost, ranAt, summary, checks, markdown };
}
