// Persistent local database separating:
// 1. permanent_data   (never auto-purged by temp cache cleanup)
// 2. essential_cache  (cached media metadata & offline recommendations)
// 3. activity_queue   (temporary sync batches purged only after ack)
// 4. sync_meta        (modelVersion, syncState, deviceId, checkpoints)

const DB_NAME = 'nexus_distributed_db';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('permanent_data')) {
        db.createObjectStore('permanent_data', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('essential_cache')) {
        db.createObjectStore('essential_cache', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('activity_queue')) {
        const store = db.createObjectStore('activity_queue', { keyPath: 'eventId' });
        store.createIndex('by_user_status', ['userId', 'syncStatus'], { unique: false });
      }
      if (!db.objectStoreNames.contains('sync_meta')) {
        db.createObjectStore('sync_meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function txGet(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function txPut(storeName, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

async function txDelete(storeName, key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function enqueueActivityEvent(evt) {
  await txPut('activity_queue', {
    ...evt,
    syncStatus: 'pending'
  });
}

export async function getPendingActivityEvents(userId, limit = 150) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('activity_queue', 'readonly');
    const idx = tx.objectStore('activity_queue').index('by_user_status');
    const req = idx.getAll(IDBKeyRange.only([userId, 'pending']), limit);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function removeAckedEvents(eventIds = []) {
  if (!eventIds.length) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('activity_queue', 'readwrite');
    const store = tx.objectStore('activity_queue');
    for (const id of eventIds) {
      store.delete(id);
    }
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSyncMeta(userId) {
  const row = await txGet('sync_meta', `meta:${userId}`);
  return (
    row?.value || {
      authoritativeVersion: 0,
      localUpdated: false,
      syncState: 'current', // 'current' | 'locally_updated' | 'waiting_sync' | 'waiting_server' | 'applying_update'
      lastSyncAt: null
    }
  );
}

export async function setSyncMeta(userId, patch) {
  const current = await getSyncMeta(userId);
  const next = { ...current, ...patch };
  await txPut('sync_meta', { key: `meta:${userId}`, value: next });
  return next;
}

export async function getLocalModel(userId) {
  const row = await txGet('essential_cache', `model:${userId}`);
  return row?.value || null;
}

export async function saveLocalModel(userId, model) {
  await txPut('essential_cache', {
    key: `model:${userId}`,
    value: model,
    updatedAt: Date.now()
  });
}

export async function getEssentialCache(key) {
  const row = await txGet('essential_cache', key);
  return row?.value || null;
}

export async function setEssentialCache(key, value) {
  await txPut('essential_cache', { key, value, updatedAt: Date.now() });
}

export async function getPermanentData(key) {
  const row = await txGet('permanent_data', key);
  return row?.value || null;
}

export async function setPermanentData(key, value) {
  await txPut('permanent_data', { key, value, updatedAt: Date.now() });
}

export async function cleanupExpiredTempCache(maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
  const db = await openDb();
  const cutoff = Date.now() - maxAgeMs;
  return new Promise((resolve) => {
    const tx = db.transaction('essential_cache', 'readwrite');
    const store = tx.objectStore('essential_cache');
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const val = cursor.value;
      // Never delete the active local recommendation model
      if (!String(val.key).startsWith('model:') && val.updatedAt && val.updatedAt < cutoff) {
        cursor.delete();
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

export { txDelete };
