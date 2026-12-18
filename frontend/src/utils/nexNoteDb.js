// NexNote Offline-First IndexedDB Store & Sync Queue (Part 2)
// Works 100% offline: writes locally first, queues changes while offline,
// and reconciles safely with /api/nexeco/notes when connectivity returns.

const DB_NAME = 'nexeco_notes_v1';
const DB_VERSION = 1;
const STORE_NOTES = 'notes';

function openNotesDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NOTES)) {
        db.createObjectStore(STORE_NOTES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open notes DB'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function getAllLocalNotes() {
  try {
    const db = await openNotesDb();
    const tx = db.transaction(STORE_NOTES, 'readonly');
    const req = tx.objectStore(STORE_NOTES).getAll();
    const rows = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rows.sort((a, b) => {
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  } catch {
    return [];
  }
}

export async function putLocalNote(note) {
  if (!note?.id) return;
  try {
    const db = await openNotesDb();
    const tx = db.transaction(STORE_NOTES, 'readwrite');
    tx.objectStore(STORE_NOTES).put(note);
    await txDone(tx);
    db.close();
  } catch {}
}

export async function deleteLocalNoteHard(id) {
  if (!id) return;
  try {
    const db = await openNotesDb();
    const tx = db.transaction(STORE_NOTES, 'readwrite');
    tx.objectStore(STORE_NOTES).delete(id);
    await txDone(tx);
    db.close();
  } catch {}
}

export function extractWikilinks(content) {
  const found = [];
  const re = /\[\[([^\]]+)\]\]/g;
  let m;
  while ((m = re.exec(String(content || ''))) !== null) {
    const label = m[1].trim();
    if (label && !found.includes(label)) found.push(label);
  }
  return found;
}

export function formatNoteAsMarkdown(note) {
  const tagsArr = Array.isArray(note.tags)
    ? note.tags
    : String(note.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
  const yaml = [
    '---',
    `title: "${String(note.title || 'Untitled').replace(/"/g, '\\"')}"`,
    `app: "${note.appName || 'Nexus'}"`,
    `folder: "${note.folder || 'Planning'}"`,
    `status: "${note.status || 'idea'}"`,
    `pinned: ${Boolean(note.pinned)}`,
    `tags: [${tagsArr.map((t) => `"${t}"`).join(', ')}]`,
    `updated: "${note.updatedAt || new Date().toISOString()}"`,
    '---',
    ''
  ].join('\n');
  return yaml + String(note.content || '');
}

export function downloadTextFile(filename, content, mime = 'text/markdown;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

// Merge server notes with local IndexedDB without clobbering pending offline edits
export async function mergeServerNotesWithLocal(serverNotes = []) {
  const local = await getAllLocalNotes();
  const localMap = new Map(local.map((n) => [n.id, n]));
  const merged = new Map();

  for (const sn of serverNotes) {
    const ln = localMap.get(sn.id);
    if (ln && ln.syncState && ln.syncState !== 'synced') {
      // Keep local unsynced edit / pending delete
      merged.set(sn.id, ln);
    } else {
      merged.set(sn.id, { ...sn, syncState: 'synced' });
    }
  }
  for (const ln of local) {
    if (!merged.has(ln.id) && ln.syncState && ln.syncState !== 'synced') {
      merged.set(ln.id, ln);
    }
  }

  try {
    const db = await openNotesDb();
    const tx = db.transaction(STORE_NOTES, 'readwrite');
    const st = tx.objectStore(STORE_NOTES);
    st.clear();
    for (const n of merged.values()) st.put(n);
    await txDone(tx);
    db.close();
  } catch {}

  return Array.from(merged.values())
    .filter((n) => n.syncState !== 'pending_delete')
    .sort((a, b) => {
      if (Boolean(b.pinned) !== Boolean(a.pinned)) return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
}
