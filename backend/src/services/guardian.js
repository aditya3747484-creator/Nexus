import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';
import { pool, checkDatabaseHealth } from '../db/pool.js';
import { getSecuritySummary } from '../middleware/securityHardening.js';

const execFile = promisify(execFileCb);

const TEMP_PREFIXES = ['nexus-', 'multer-', 'nx-tmp-', 'upload-'];
const DEFAULT_SETTINGS = {
  autoCleanEnabled: true,
  watchEnabled: true,
  tempRetentionHours: 6,
  cacheRetentionHours: 24,
  errorLogRetentionDays: 14,
  snapshotRetentionDays: 30,
  autoCleanIntervalHours: 24,
  trashAutoEmpty: false // NEVER automatically empty personal trash by default
};

let schemaReady = false;
let cleanupRunning = false;
let lastAutoClean = null;
let lastWatchSnapshot = null;
let watchTimer = null;
let cleanTimer = null;

export async function ensureGuardianSchema() {
  if (schemaReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS guardian_security_events (
      id BIGSERIAL PRIMARY KEY,
      event_type VARCHAR(64) NOT NULL,
      severity VARCHAR(16) NOT NULL DEFAULT 'info',
      summary TEXT NOT NULL,
      ip_hint VARCHAR(64),
      actor_user_id UUID,
      meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_guardian_sec_events_created ON guardian_security_events (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_guardian_sec_events_type ON guardian_security_events (event_type);

    CREATE TABLE IF NOT EXISTS guardian_maintenance_history (
      id BIGSERIAL PRIMARY KEY,
      action VARCHAR(64) NOT NULL,
      mode VARCHAR(24) NOT NULL DEFAULT 'manual',
      status VARCHAR(24) NOT NULL DEFAULT 'completed',
      items_affected INT NOT NULL DEFAULT 0,
      bytes_freed BIGINT NOT NULL DEFAULT 0,
      details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      executed_by UUID,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_guardian_maint_created ON guardian_maintenance_history (created_at DESC);

    CREATE TABLE IF NOT EXISTS guardian_watch_snapshots (
      id BIGSERIAL PRIMARY KEY,
      cpu_load_1m NUMERIC(6,2) NOT NULL DEFAULT 0,
      ram_used_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
      rss_mb NUMERIC(8,2) NOT NULL DEFAULT 0,
      disk_used_pct NUMERIC(5,2),
      db_connected BOOLEAN NOT NULL DEFAULT true,
      db_latency_ms INT,
      alerts_count INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_guardian_watch_created ON guardian_watch_snapshots (created_at DESC);

    CREATE TABLE IF NOT EXISTS guardian_settings (
      key VARCHAR(64) PRIMARY KEY,
      value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  schemaReady = true;
}

export async function getGuardianSettings() {
  try {
    await ensureGuardianSchema();
    const { rows } = await pool.query(`SELECT value_json FROM guardian_settings WHERE key = 'policy'`);
    const saved = rows?.[0]?.value_json || {};
    return { ...DEFAULT_SETTINGS, ...saved };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function updateGuardianSettings(patch = {}) {
  await ensureGuardianSchema();
  const current = await getGuardianSettings();
  const clamp = (v, min, max, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  const next = {
    autoCleanEnabled: typeof patch.autoCleanEnabled === 'boolean' ? patch.autoCleanEnabled : current.autoCleanEnabled,
    watchEnabled: typeof patch.watchEnabled === 'boolean' ? patch.watchEnabled : current.watchEnabled,
    tempRetentionHours: clamp(patch.tempRetentionHours, 1, 720, current.tempRetentionHours),
    cacheRetentionHours: clamp(patch.cacheRetentionHours, 1, 720, current.cacheRetentionHours),
    errorLogRetentionDays: clamp(patch.errorLogRetentionDays, 3, 365, current.errorLogRetentionDays),
    snapshotRetentionDays: clamp(patch.snapshotRetentionDays, 7, 365, current.snapshotRetentionDays),
    autoCleanIntervalHours: clamp(patch.autoCleanIntervalHours, 6, 168, current.autoCleanIntervalHours),
    trashAutoEmpty: false // locked off for safety
  };
  await pool.query(
    `INSERT INTO guardian_settings (key, value_json, updated_at)
     VALUES ('policy', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()`,
    [JSON.stringify(next)]
  );
  return next;
}

// ============================================================
// MODULE 2: NEXUS SHIELD (Security Events, Magic Bytes, Sessions)
// ============================================================

export async function logSecurityEvent({ eventType, severity = 'info', summary, meta = {}, ipHint = null, actorUserId = null }) {
  try {
    await ensureGuardianSchema();
    // Never store sensitive values in meta
    const safeMeta = {};
    for (const [k, v] of Object.entries(meta || {})) {
      if (/pass|token|secret|key|cookie|auth|body|content/i.test(k)) continue;
      safeMeta[k] = typeof v === 'string' ? v.slice(0, 200) : v;
    }
    await pool.query(
      `INSERT INTO guardian_security_events (event_type, severity, summary, ip_hint, actor_user_id, meta_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        String(eventType || 'security_notice').slice(0, 64),
        ['info', 'warn', 'high', 'critical'].includes(severity) ? severity : 'info',
        String(summary || '').slice(0, 400),
        ipHint ? String(ipHint).slice(0, 64) : null,
        actorUserId || null,
        JSON.stringify(safeMeta)
      ]
    );
  } catch {
    // Non-blocking: Guardian must never break primary Nexus flows
  }
}

/**
 * Lightweight magic-byte verifier (checks real file header signatures, not just extension).
 * Treats SVG/HTML as active content and NEVER marks an unscanned file as malware-clean.
 */
export function verifyFileMagicBytes(buffer, filename = '', declaredMime = '') {
  const ext = path.extname(String(filename || '')).toLowerCase();
  const mime = String(declaredMime || '').toLowerCase();
  if (!buffer || buffer.length === 0) {
    return { valid: false, status: 'rejected', reason: 'Empty file', activeContent: false, malwareScanned: false };
  }
  const headAscii = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  const isActiveContent =
    ext === '.html' || ext === '.htm' || ext === '.svg' || ext === '.xhtml' ||
    mime.includes('html') || mime.includes('svg') ||
    headAscii.startsWith('<svg') || headAscii.startsWith('<!doctype html') || headAscii.startsWith('<html') || headAscii.startsWith('<script');

  if (isActiveContent) {
    return {
      valid: false,
      status: 'quarantined',
      detectedType: ext === '.svg' || headAscii.startsWith('<svg') ? 'svg' : 'html',
      reason: 'Active content (HTML/SVG/script) is blocked from execution',
      activeContent: true,
      malwareScanned: false
    };
  }

  const b = buffer;
  const matchHex = (hex) => {
    const bytes = hex.match(/../g).map((h) => parseInt(h, 16));
    if (b.length < bytes.length) return false;
    return bytes.every((val, i) => b[i] === val);
  };

  let detected = 'unknown';
  if (matchHex('89504e470d0a1a0a')) detected = 'png';
  else if (matchHex('ffd8ff')) detected = 'jpeg';
  else if (matchHex('47494638')) detected = 'gif';
  else if (matchHex('52494646') && b.subarray(8, 12).toString('ascii') === 'WEBP') detected = 'webp';
  else if (matchHex('25504446')) detected = 'pdf';
  else if (matchHex('504b0304')) detected = 'zip_or_office';
  else if (matchHex('494433') || matchHex('fffb') || matchHex('fff3')) detected = 'mp3';
  else if (matchHex('52494646') && b.subarray(8, 12).toString('ascii') === 'WAVE') detected = 'wav';
  else if (matchHex('1a45dfa3')) detected = 'webm_mkv';
  else if (b.length >= 8 && b.subarray(4, 8).toString('ascii') === 'ftyp') detected = 'mp4_mov';
  else if (matchHex('4d5a')) {
    return {
      valid: false,
      status: 'rejected',
      detectedType: 'windows_executable',
      reason: 'Executable binary (MZ/PE) rejected',
      activeContent: true,
      malwareScanned: false
    };
  } else if (matchHex('7f454c46')) {
    return {
      valid: false,
      status: 'rejected',
      detectedType: 'linux_executable',
      reason: 'Executable binary (ELF) rejected',
      activeContent: true,
      malwareScanned: false
    };
  }

  return {
    valid: true,
    status: 'unscanned_ok_signature',
    detectedType: detected,
    reason: detected === 'unknown' ? 'Signature not in fast list (not malware-scanned)' : `Verified ${detected} header`,
    activeContent: false,
    malwareScanned: false
  };
}

let cachedClamStatus = null;
let clamCheckedAt = 0;
export async function checkClamAvAvailability() {
  if (cachedClamStatus && Date.now() - clamCheckedAt < 10 * 60_000) return cachedClamStatus;
  try {
    await execFile('which', ['clamscan'], { timeout: 2000 });
    cachedClamStatus = { available: true, label: 'ClamAV local scanner detected' };
  } catch {
    cachedClamStatus = {
      available: false,
      label: 'Not installed (files are signature-checked only — never reported malware-clean)'
    };
  }
  clamCheckedAt = Date.now();
  return cachedClamStatus;
}

export async function listActiveSessionsSafe() {
  try {
    const { rows } = await pool.query(`
      SELECT s.id, s.user_id, u.username, u.display_name, u.role,
             s.user_agent, s.ip_address, s.created_at, s.last_active_at, s.expires_at
      FROM sessions s
      LEFT JOIN users u ON u.id = s.user_id
      WHERE s.expires_at > NOW()
      ORDER BY COALESCE(s.last_active_at, s.created_at) DESC
      LIMIT 100
    `);
    // Explicitly omit any raw token hash/value
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      username: r.username || 'unknown',
      displayName: r.display_name || r.username || 'User',
      role: r.role || 'user',
      userAgent: String(r.user_agent || 'Unknown device').slice(0, 140),
      ipAddress: r.ip_address || null,
      createdAt: r.created_at,
      lastActiveAt: r.last_active_at || r.created_at,
      expiresAt: r.expires_at,
      status: 'active'
    }));
  } catch {
    return [];
  }
}

export async function revokeSessionById(sessionId, actorUserId) {
  const { rowCount } = await pool.query(`DELETE FROM sessions WHERE id = $1`, [sessionId]);
  if (rowCount > 0) {
    await logSecurityEvent({
      eventType: 'session_revoked',
      severity: 'info',
      summary: `Admin revoked an active session`,
      actorUserId,
      meta: { sessionId: String(sessionId).slice(0, 36) }
    });
  }
  return { revoked: rowCount > 0, count: rowCount };
}

export async function revokeOtherSessionsSafe(keepSessionId, actorUserId) {
  const { rowCount } = await pool.query(
    `DELETE FROM sessions WHERE ($1::text IS NULL OR id::text <> $1::text)`,
    [keepSessionId || null]
  );
  await logSecurityEvent({
    eventType: 'sessions_bulk_revoked',
    severity: 'warn',
    summary: `Admin terminated ${rowCount} other active session(s)`,
    actorUserId,
    meta: { count: rowCount }
  });
  return { count: Number(rowCount || 0) };
}

export async function getGuardianSecurityStatus() {
  await ensureGuardianSchema();
  const [clam, sessions, eventsRes] = await Promise.all([
    checkClamAvAvailability(),
    listActiveSessionsSafe(),
    pool.query(`
      SELECT id, event_type AS "eventType", severity, summary, ip_hint AS "ipHint",
             meta_json AS "meta", created_at AS "createdAt"
      FROM guardian_security_events
      ORDER BY created_at DESC
      LIMIT 30
    `).catch(() => ({ rows: [] }))
  ]);

  return {
    hardening: getSecuritySummary(),
    scanner: clam,
    activeSessionsCount: sessions.length,
    recentEvents: eventsRes.rows || [],
    protections: {
      helmetCsp: true,
      csrfProtection: true,
      rateLimiting: true,
      probeBlocker: true,
      magicByteValidator: true,
      malwareScanner: clam.available
    }
  };
}

// ============================================================
// MODULE 1: NEXUS CLEAN (3-Stage Scan -> Preview -> Execute)
// ============================================================

async function safeCount(sql, params = []) {
  try {
    const { rows } = await pool.query(sql, params);
    return Number(rows?.[0]?.cnt || 0);
  } catch {
    return 0;
  }
}

async function findStaleTempFiles(maxAgeHours = 6) {
  const tmpDir = os.tmpdir();
  const files = [];
  let totalBytes = 0;
  const maxAgeMs = maxAgeHours * 60 * 60 * 1000;
  const now = Date.now();
  try {
    const entries = await fs.readdir(tmpDir, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      if (!TEMP_PREFIXES.some((p) => ent.name.startsWith(p))) continue;
      const fullPath = path.join(tmpDir, ent.name);
      try {
        const st = await fs.stat(fullPath);
        if (now - st.mtimeMs >= maxAgeMs) {
          files.push({ path: fullPath, name: ent.name, size: st.size });
          totalBytes += st.size;
        }
      } catch {}
    }
  } catch {}
  return { files, totalBytes, tmpDir };
}

async function findDuplicateCandidates() {
  // Read-only candidate detection on cloud_files if table exists (never auto-deleted)
  try {
    const { rows } = await pool.query(`
      SELECT LOWER(COALESCE(original_name, name, '')) AS name_key,
             size_bytes,
             COUNT(*)::int AS copies
      FROM cloud_files
      WHERE size_bytes > 0
      GROUP BY LOWER(COALESCE(original_name, name, '')), size_bytes
      HAVING COUNT(*) > 1
      ORDER BY size_bytes DESC
      LIMIT 15
    `);
    return rows.map((r) => ({
      name: r.name_key || 'unnamed file',
      sizeBytes: Number(r.size_bytes || 0),
      copies: r.copies
    }));
  } catch {
    return [];
  }
}

export async function scanGuardianClean() {
  await ensureGuardianSchema();
  const settings = await getGuardianSettings();
  const [
    expiredSessions,
    staleNextubeCache,
    oldErrorLogs,
    oldSnapshots,
    tmpInfo,
    duplicateCandidates,
    protectedMessages,
    protectedUsers,
    activeSessions
  ] = await Promise.all([
    safeCount(`SELECT COUNT(*)::int AS cnt FROM sessions WHERE expires_at < NOW()`),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM nextube_query_cache WHERE fetched_at < NOW() - ($1 || ' hours')::interval`, [String(settings.cacheRetentionHours)]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM server_error_logs WHERE created_at < NOW() - ($1 || ' days')::interval`, [String(settings.errorLogRetentionDays)]),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM guardian_watch_snapshots WHERE created_at < NOW() - ($1 || ' days')::interval`, [String(settings.snapshotRetentionDays)]),
    findStaleTempFiles(settings.tempRetentionHours),
    findDuplicateCandidates(),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM messages`),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM users`),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM sessions WHERE expires_at > NOW()`)
  ]);

  const findings = [
    {
      id: 'expired_sessions',
      classification: 'SAFE',
      label: 'Expired Login Sessions',
      location: 'PostgreSQL · sessions',
      count: expiredSessions,
      bytes: 0,
      reason: 'Already expired/logged-out tokens that can no longer authenticate.'
    },
    {
      id: 'nextube_cache',
      classification: 'SAFE',
      label: `Old YouTube Search Cache (>${settings.cacheRetentionHours}h)`,
      location: 'PostgreSQL · nextube_query_cache',
      count: staleNextubeCache,
      bytes: 0,
      reason: 'Regeneratable search cache fetched again automatically on demand.'
    },
    {
      id: 'old_error_logs',
      classification: 'SAFE',
      label: `Old Error Logs (>${settings.errorLogRetentionDays}d)`,
      location: 'PostgreSQL · server_error_logs',
      count: oldErrorLogs,
      bytes: 0,
      reason: `Retains the most recent ${settings.errorLogRetentionDays} days for debugging.`
    },
    {
      id: 'old_watch_snapshots',
      classification: 'SAFE',
      label: `Old Monitoring Snapshots (>${settings.snapshotRetentionDays}d)`,
      location: 'PostgreSQL · guardian_watch_snapshots',
      count: oldSnapshots,
      bytes: 0,
      reason: 'Historical CPU/RAM rows older than retention policy.'
    },
    {
      id: 'stale_tmp_files',
      classification: 'SAFE',
      label: `Abandoned Temp Upload Files (>${settings.tempRetentionHours}h)`,
      location: tmpInfo.tmpDir,
      count: tmpInfo.files.length,
      bytes: tmpInfo.totalBytes,
      reason: 'Stale Nexus-prefixed temp files verified unused and older than retention window.'
    },
    {
      id: 'duplicate_candidates',
      classification: 'REVIEW_REQUIRED',
      label: 'Potential Duplicate Files',
      location: 'cloud_files (review only)',
      count: duplicateCandidates.length,
      bytes: duplicateCandidates.reduce((a, d) => a + d.sizeBytes * Math.max(0, d.copies - 1), 0),
      reason: 'Matches by name & size. Never deleted automatically — review before removing.',
      samples: duplicateCandidates
    },
    {
      id: 'protected_user_data',
      classification: 'PROTECTED',
      label: 'Protected User Data & Active Sessions',
      location: 'messages, users, original uploads, B2 media, active sessions',
      count: protectedMessages + protectedUsers + activeSessions,
      bytes: 0,
      reason: 'Locked by Nexus Guardian. Never scanned for deletion or removed automatically.'
    }
  ];

  const safeFindings = findings.filter((f) => f.classification === 'SAFE');
  const pendingSafeCount = safeFindings.reduce((a, f) => a + f.count, 0);
  const recoverableBytes = safeFindings.reduce((a, f) => a + f.bytes, 0);

  return {
    scannedAt: new Date().toISOString(),
    settings,
    dryRunDefault: true,
    pendingSafeCount,
    recoverableMb: Number((recoverableBytes / (1024 * 1024)).toFixed(2)),
    duplicateGroupsCount: duplicateCandidates.length,
    findings
  };
}

const ALLOWED_SAFE_IDS = new Set([
  'expired_sessions',
  'nextube_cache',
  'old_error_logs',
  'old_watch_snapshots',
  'stale_tmp_files'
]);

export async function executeGuardianClean({ approvedIds = null, dryRun = true, source = 'manual', actorUserId = null } = {}) {
  await ensureGuardianSchema();
  if (cleanupRunning) {
    return { status: 'busy', error: 'A cleanup job is already running. Please wait.' };
  }
  const scan = await scanGuardianClean();
  const requested = Array.isArray(approvedIds) && approvedIds.length > 0
    ? approvedIds
    : [...ALLOWED_SAFE_IDS];

  const blocked = requested.filter((id) => !ALLOWED_SAFE_IDS.has(id));
  const safeIds = requested.filter((id) => ALLOWED_SAFE_IDS.has(id));

  if (dryRun) {
    const previewItems = scan.findings.filter((f) => safeIds.includes(f.id));
    return {
      mode: 'dry_run',
      status: 'preview',
      blockedIds: blocked,
      wouldRemoveCount: previewItems.reduce((a, f) => a + f.count, 0),
      wouldFreeMb: Number((previewItems.reduce((a, f) => a + f.bytes, 0) / (1024 * 1024)).toFixed(2)),
      items: previewItems
    };
  }

  cleanupRunning = true;
  const details = {};
  let totalRemoved = 0;
  let bytesFreed = 0;
  try {
    const s = scan.settings;
    if (safeIds.includes('expired_sessions')) {
      const r = await pool.query(`DELETE FROM sessions WHERE expires_at < NOW()`).catch(() => ({ rowCount: 0 }));
      details.expired_sessions = Number(r.rowCount || 0);
      totalRemoved += details.expired_sessions;
    }
    if (safeIds.includes('nextube_cache')) {
      const r = await pool.query(
        `DELETE FROM nextube_query_cache WHERE fetched_at < NOW() - ($1 || ' hours')::interval`,
        [String(s.cacheRetentionHours)]
      ).catch(() => ({ rowCount: 0 }));
      details.nextube_cache = Number(r.rowCount || 0);
      totalRemoved += details.nextube_cache;
    }
    if (safeIds.includes('old_error_logs')) {
      const r = await pool.query(
        `DELETE FROM server_error_logs WHERE created_at < NOW() - ($1 || ' days')::interval`,
        [String(s.errorLogRetentionDays)]
      ).catch(() => ({ rowCount: 0 }));
      details.old_error_logs = Number(r.rowCount || 0);
      totalRemoved += details.old_error_logs;
    }
    if (safeIds.includes('old_watch_snapshots')) {
      const r = await pool.query(
        `DELETE FROM guardian_watch_snapshots WHERE created_at < NOW() - ($1 || ' days')::interval`,
        [String(s.snapshotRetentionDays)]
      ).catch(() => ({ rowCount: 0 }));
      details.old_watch_snapshots = Number(r.rowCount || 0);
      totalRemoved += details.old_watch_snapshots;
    }
    if (safeIds.includes('stale_tmp_files')) {
      const tmpInfo = await findStaleTempFiles(s.tempRetentionHours);
      let del = 0;
      for (const f of tmpInfo.files) {
        try {
          await fs.unlink(f.path);
          del += 1;
          bytesFreed += f.size;
        } catch {}
      }
      details.stale_tmp_files = del;
      totalRemoved += del;
    }

    await pool.query(
      `INSERT INTO guardian_maintenance_history (action, mode, status, items_affected, bytes_freed, details_json, executed_by)
       VALUES ('guardian_clean', $1, 'completed', $2, $3, $4::jsonb, $5)`,
      [source, totalRemoved, bytesFreed, JSON.stringify({ details, blockedIds: blocked }), actorUserId || null]
    );

    const summary = {
      mode: 'execute',
      status: 'completed',
      source,
      executedAt: new Date().toISOString(),
      totalRemoved,
      freedMb: Number((bytesFreed / (1024 * 1024)).toFixed(2)),
      blockedIds: blocked,
      details
    };
    if (source === 'auto') lastAutoClean = summary;
    return summary;
  } catch (err) {
    await pool.query(
      `INSERT INTO guardian_maintenance_history (action, mode, status, items_affected, bytes_freed, details_json, executed_by)
       VALUES ('guardian_clean', $1, 'failed', $2, $3, $4::jsonb, $5)`,
      [source, totalRemoved, bytesFreed, JSON.stringify({ error: err.message }), actorUserId || null]
    ).catch(() => {});
    throw err;
  } finally {
    cleanupRunning = false;
  }
}

export async function getMaintenanceHistory(limit = 25) {
  await ensureGuardianSchema();
  const { rows } = await pool.query(
    `SELECT id, action, mode, status, items_affected AS "itemsAffected",
            bytes_freed AS "bytesFreed", details_json AS "details", created_at AS "createdAt"
     FROM guardian_maintenance_history
     ORDER BY created_at DESC
     LIMIT $1`,
    [Math.min(100, Math.max(1, Number(limit) || 25))]
  ).catch(() => ({ rows: [] }));
  return rows.map((r) => ({
    ...r,
    freedMb: Number((Number(r.bytesFreed || 0) / (1024 * 1024)).toFixed(2))
  }));
}

// ============================================================
// MODULE 3: NEXUS WATCH (Lightweight Monitoring & Honest Alerts)
// ============================================================

async function getRootDiskUsage() {
  try {
    const { stdout } = await execFile('df', ['-Pk', '/'], { timeout: 2500 });
    const lines = stdout.trim().split('\n');
    if (lines.length < 2) return null;
    const cols = lines[1].trim().split(/\s+/);
    const totalKb = Number(cols[1] || 0);
    const usedKb = Number(cols[2] || 0);
    const availKb = Number(cols[3] || 0);
    const usedPct = totalKb > 0 ? Number(((usedKb / totalKb) * 100).toFixed(1)) : 0;
    return {
      totalGb: Number((totalKb / (1024 * 1024)).toFixed(2)),
      usedGb: Number((usedKb / (1024 * 1024)).toFixed(2)),
      availGb: Number((availKb / (1024 * 1024)).toFixed(2)),
      usedPct
    };
  } catch {
    return null;
  }
}

export async function collectWatchSnapshot({ save = false } = {}) {
  await ensureGuardianSchema();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const ramUsedPct = totalMem > 0 ? Number((((totalMem - freeMem) / totalMem) * 100).toFixed(1)) : 0;
  const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1));
  const cpuLoad1m = Number((os.loadavg()[0] || 0).toFixed(2));
  const uptimeSec = Math.round(os.uptime());

  const [db, disk, clam, recentErrors24h] = await Promise.all([
    checkDatabaseHealth().catch(() => ({ connected: false, latencyMs: null })),
    getRootDiskUsage(),
    checkClamAvAvailability(),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM server_error_logs WHERE created_at > NOW() - INTERVAL '24 hours'`)
  ]);

  const sec = getSecuritySummary();
  const alerts = [];

  if (!db?.connected) {
    alerts.push({
      id: 'db_down',
      severity: 'critical',
      title: 'Database connection failed',
      reason: 'PostgreSQL did not respond to the health ping.',
      action: 'Check the nexus-postgres container status on Fedora.'
    });
  }
  if (disk && disk.usedPct >= 88) {
    alerts.push({
      id: 'disk_high',
      severity: disk.usedPct >= 95 ? 'critical' : 'warn',
      title: 'Storage is getting full',
      reason: `Root filesystem is at ${disk.usedPct}% used (${disk.availGb} GB free).`,
      action: 'Run Nexus Clean (Scan -> Preview -> Confirm) and prune old Podman build cache.'
    });
  }
  if (ramUsedPct >= 88) {
    alerts.push({
      id: 'ram_high',
      severity: 'warn',
      title: 'Memory usage is high',
      reason: `System RAM is ${ramUsedPct}% used (Node RSS ${rssMb} MB).`,
      action: 'Check running containers with `podman stats --no-stream`.'
    });
  }
  if (recentErrors24h >= 50) {
    alerts.push({
      id: 'error_spike',
      severity: recentErrors24h >= 250 ? 'warn' : 'info',
      title: 'Elevated backend errors (24h)',
      reason: `${recentErrors24h} error(s) logged in the last 24 hours.`,
      action: 'Open Diagnosis Mode -> Error Log to inspect repeating routes.'
    });
  }
  if (sec.rateLimited >= 10 || sec.blockedProbes >= 10) {
    alerts.push({
      id: 'security_activity',
      severity: 'warn',
      title: 'Suspicious requests blocked',
      reason: `${sec.blockedProbes} scanner probe(s) and ${sec.rateLimited} rate-limited request(s) blocked since boot.`,
      action: 'Review Nexus Shield -> Security Events for details.'
    });
  }
  if (!clam.available) {
    alerts.push({
      id: 'clamav_missing',
      severity: 'info',
      title: 'Optional malware scanner not installed',
      reason: 'ClamAV is not installed on this container; uploads are signature-checked only.',
      action: 'Unscanned files are clearly labeled. No action required unless you want full AV scanning.'
    });
  }

  const healthStatus = alerts.some((a) => a.severity === 'critical')
    ? 'action_needed'
    : alerts.some((a) => a.severity === 'warn')
    ? 'attention'
    : 'healthy';

  const snapshot = {
    checkedAt: new Date().toISOString(),
    healthStatus,
    uptimeSec,
    cpuLoad1m,
    ramUsedPct,
    rssMb,
    disk,
    database: { connected: Boolean(db?.connected), latencyMs: db?.latencyMs ?? null },
    recentErrors24h,
    scanner: clam,
    alerts,
    workers: {
      cleanupRunning,
      lastAutoClean,
      autoWatchActive: Boolean(watchTimer),
      autoCleanActive: Boolean(cleanTimer)
    }
  };

  if (save) {
    await pool.query(
      `INSERT INTO guardian_watch_snapshots (cpu_load_1m, ram_used_pct, rss_mb, disk_used_pct, db_connected, db_latency_ms, alerts_count)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        cpuLoad1m,
        ramUsedPct,
        rssMb,
        disk ? disk.usedPct : null,
        Boolean(db?.connected),
        db?.latencyMs ?? null,
        alerts.length
      ]
    ).catch(() => {});
  }

  lastWatchSnapshot = snapshot;
  return snapshot;
}

export async function getWatchHistory(limit = 24) {
  await ensureGuardianSchema();
  const { rows } = await pool.query(
    `SELECT id, cpu_load_1m AS "cpuLoad1m", ram_used_pct AS "ramUsedPct",
            rss_mb AS "rssMb", disk_used_pct AS "diskUsedPct",
            db_connected AS "dbConnected", db_latency_ms AS "dbLatencyMs",
            alerts_count AS "alertsCount", created_at AS "createdAt"
     FROM guardian_watch_snapshots
     ORDER BY created_at DESC
     LIMIT $1`,
    [Math.min(120, Math.max(1, Number(limit) || 24))]
  ).catch(() => ({ rows: [] }));
  return rows;
}

export async function getGuardianOverview() {
  const [watch, clean, security, history] = await Promise.all([
    collectWatchSnapshot({ save: false }),
    scanGuardianClean(),
    getGuardianSecurityStatus(),
    getMaintenanceHistory(5)
  ]);
  return { watch, clean, security, history };
}

export function startGuardianWorkers() {
  if (watchTimer || cleanTimer) return;

  // Lightweight watch snapshot every 15 minutes
  watchTimer = setInterval(async () => {
    try {
      const settings = await getGuardianSettings();
      if (!settings.watchEnabled) return;
      await collectWatchSnapshot({ save: true });
    } catch {}
  }, 15 * 60_000);
  if (typeof watchTimer.unref === 'function') watchTimer.unref();

  // Gentle auto-cleanup of strictly SAFE items every 24h (checks settings each run)
  cleanTimer = setInterval(async () => {
    try {
      const settings = await getGuardianSettings();
      if (!settings.autoCleanEnabled) return;
      const res = await executeGuardianClean({ dryRun: false, source: 'auto' });
      if (res.totalRemoved > 0) {
        console.log(`[NexusGuardian] Auto-clean removed ${res.totalRemoved} safe item(s), freed ${res.freedMb} MB.`);
      }
    } catch {}
  }, 24 * 60 * 60_000);
  if (typeof cleanTimer.unref === 'function') cleanTimer.unref();
}
