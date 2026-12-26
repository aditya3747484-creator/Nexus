import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pool } from '../db/pool.js';

const TEMP_PREFIXES = ['nexus-', 'multer-', 'nx-tmp-', 'upload-'];
const STALE_TMP_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours
const AUTO_CLEAN_INTERVAL_MS = 6 * 60 * 60 * 1000; // every 6 hours

let lastAutoRun = null;

async function findStaleTempFiles() {
  const tmpDir = os.tmpdir();
  const files = [];
  let totalBytes = 0;
  const now = Date.now();
  try {
    const entries = await fs.readdir(tmpDir, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      if (!TEMP_PREFIXES.some((p) => ent.name.startsWith(p))) continue;
      const fullPath = path.join(tmpDir, ent.name);
      try {
        const st = await fs.stat(fullPath);
        if (now - st.mtimeMs >= STALE_TMP_AGE_MS) {
          files.push({ path: fullPath, name: ent.name, size: st.size });
          totalBytes += st.size;
        }
      } catch {
        // skip unreadable file
      }
    }
  } catch {
    // skip if tmpdir unreadable
  }
  return { files, totalBytes, tmpDir };
}

async function safeCount(sql) {
  try {
    const { rows } = await pool.query(sql);
    return Number(rows?.[0]?.cnt || 0);
  } catch {
    return 0;
  }
}

export async function scanServerCache() {
  const [
    expiredSessions,
    staleNextubeCache,
    oldErrorLogs,
    tmpInfo
  ] = await Promise.all([
    safeCount(`SELECT COUNT(*)::int AS cnt FROM sessions WHERE expires_at < NOW()`),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM nextube_query_cache WHERE fetched_at < NOW() - INTERVAL '24 hours'`),
    safeCount(`SELECT COUNT(*)::int AS cnt FROM server_error_logs WHERE created_at < NOW() - INTERVAL '14 days'`),
    findStaleTempFiles()
  ]);

  const totalItems =
    expiredSessions + staleNextubeCache + oldErrorLogs + tmpInfo.files.length;

  return {
    scannedAt: new Date().toISOString(),
    lastAutoRun,
    totalItems,
    tempFilesBytes: tmpInfo.totalBytes,
    tempFilesMb: Number((tmpInfo.totalBytes / (1024 * 1024)).toFixed(2)),
    buckets: [
      {
        id: 'expired_sessions',
        label: 'Expired Login Sessions',
        count: expiredSessions,
        safeNote: 'Already logged-out / expired tokens'
      },
      {
        id: 'nextube_cache',
        label: 'Old YouTube Search Cache (>24h)',
        count: staleNextubeCache,
        safeNote: 'Re-fetches automatically when needed'
      },
      {
        id: 'old_error_logs',
        label: 'Old Error Logs (>14 days)',
        count: oldErrorLogs,
        safeNote: 'Keeps last 14 days for troubleshooting'
      },
      {
        id: 'stale_tmp_files',
        label: 'Stale Temp Upload Files (>6h)',
        count: tmpInfo.files.length,
        sizeMb: Number((tmpInfo.totalBytes / (1024 * 1024)).toFixed(2)),
        safeNote: `Temporary files inside ${tmpInfo.tmpDir}`
      }
    ]
  };
}

export async function runServerCleanup({ source = 'manual' } = {}) {
  const cleaned = {
    expiredSessions: 0,
    staleNextubeCache: 0,
    oldErrorLogs: 0,
    tempFilesDeleted: 0,
    tempBytesFreed: 0
  };

  try {
    const r = await pool.query(`DELETE FROM sessions WHERE expires_at < NOW()`);
    cleaned.expiredSessions = Number(r.rowCount || 0);
  } catch {}

  try {
    const r = await pool.query(`DELETE FROM nextube_query_cache WHERE fetched_at < NOW() - INTERVAL '24 hours'`);
    cleaned.staleNextubeCache = Number(r.rowCount || 0);
  } catch {}

  try {
    const r = await pool.query(`DELETE FROM server_error_logs WHERE created_at < NOW() - INTERVAL '14 days'`);
    cleaned.oldErrorLogs = Number(r.rowCount || 0);
  } catch {}

  const tmpInfo = await findStaleTempFiles();
  for (const f of tmpInfo.files) {
    try {
      await fs.unlink(f.path);
      cleaned.tempFilesDeleted += 1;
      cleaned.tempBytesFreed += f.size;
    } catch {}
  }

  const totalRemoved =
    cleaned.expiredSessions +
    cleaned.staleNextubeCache +
    cleaned.oldErrorLogs +
    cleaned.tempFilesDeleted;

  const summary = {
    cleanedAt: new Date().toISOString(),
    source,
    totalRemoved,
    freedMb: Number((cleaned.tempBytesFreed / (1024 * 1024)).toFixed(2)),
    ...cleaned
  };
  if (source === 'auto') lastAutoRun = summary;
  return summary;
}

let autoTimer = null;
export function startAutoCleanerSchedule() {
  if (autoTimer) return;
  // Gentle first run 5 minutes after startup
  const bootTimer = setTimeout(() => {
    runServerCleanup({ source: 'auto' })
      .then((s) => {
        if (s.totalRemoved > 0) {
          console.log(`[AutoCleaner] Removed ${s.totalRemoved} stale cache/temp items (${s.freedMb} MB freed).`);
        }
      })
      .catch(() => {});
  }, 5 * 60_000);
  if (typeof bootTimer.unref === 'function') bootTimer.unref();

  autoTimer = setInterval(() => {
    runServerCleanup({ source: 'auto' })
      .then((s) => {
        if (s.totalRemoved > 0) {
          console.log(`[AutoCleaner] Removed ${s.totalRemoved} stale cache/temp items (${s.freedMb} MB freed).`);
        }
      })
      .catch(() => {});
  }, AUTO_CLEAN_INTERVAL_MS);
  if (typeof autoTimer.unref === 'function') autoTimer.unref();
}
