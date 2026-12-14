const DB_NAME = 'nexus_relay_store';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('messages')) {
        const msgStore = db.createObjectStore('messages', { keyPath: 'clientMessageId' });
        msgStore.createIndex('createdAt', 'createdAt', { unique: false });
        msgStore.createIndex('syncStatus', 'syncStatus', { unique: false });
      }
      if (!db.objectStoreNames.contains('outbox')) {
        const outStore = db.createObjectStore('outbox', { keyPath: 'clientMessageId' });
        outStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });

  return dbPromise;
}

async function withStore(storeName, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = fn(store);
    tx.oncomplete = () => resolve(result?._value !== undefined ? result._value : result);
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
  });
}

export async function getRelayMeta(key) {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get(key);
      req.onsuccess = () => resolve(req.result?.value ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setRelayMeta(key, value) {
  try {
    await withStore('meta', 'readwrite', (store) => {
      store.put({ key, value });
    });
  } catch {
    // Ignore IndexedDB quota/privacy mode errors
  }
}

export async function nextClientSeq(userId) {
  const key = `seq_${userId}`;
  const current = Number((await getRelayMeta(key)) || 0);
  const next = current + 1;
  await setRelayMeta(key, next);
  return next;
}

export async function saveRelayMessages(items = []) {
  if (!Array.isArray(items) || items.length === 0) return;
  try {
    await withStore('messages', 'readwrite', (store) => {
      for (const msg of items) {
        const key = msg.clientMessageId || msg.id;
        if (!key) continue;
        store.put({ ...msg, clientMessageId: String(key) });
      }
    });
  } catch {
    // Ignore storage errors
  }
}

export async function getRelayMessages(limit = 120) {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction('messages', 'readonly');
      const req = tx.objectStore('messages').getAll();
      req.onsuccess = () => {
        const all = Array.isArray(req.result) ? req.result : [];
        all.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        resolve(all.slice(-limit));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function putOutboxItem(item) {
  try {
    await withStore('outbox', 'readwrite', (store) => {
      store.put(item);
    });
  } catch {
    // Ignore
  }
}

export async function removeOutboxItem(clientMessageId) {
  try {
    await withStore('outbox', 'readwrite', (store) => {
      store.delete(String(clientMessageId));
    });
  } catch {
    // Ignore
  }
}

export async function getAllOutboxItems() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction('outbox', 'readonly');
      const req = tx.objectStore('outbox').getAll();
      req.onsuccess = () => {
        const all = Array.isArray(req.result) ? req.result : [];
        all.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        resolve(all);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}
