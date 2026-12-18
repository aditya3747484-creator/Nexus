// NexSearch Offline-First Search Engine (zero dependencies)
// Provides prefix matching, typo-tolerant fuzzy scoring, field boosting,
// snippet highlighting, and IndexedDB persistence for instant Ctrl+K search.

const DB_NAME = 'nexeco_search_v1';
const DB_VERSION = 1;
const STORE_DOCS = 'docs';
const STORE_META = 'meta';

function openSearchDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DOCS)) {
        db.createObjectStore(STORE_DOCS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open search DB'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s._/-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  return norm.split(' ').filter((t) => t.length >= 1);
}

// Fast bounded Levenshtein distance for typo tolerance
function editDistance(a, b, maxDist = 2) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  let prev = new Array(lb + 1);
  let curr = new Array(lb + 1);
  for (let j = 0; j <= lb; j += 1) prev[j] = j;
  for (let i = 1; i <= la; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= lb; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

function scoreField(queryTokens, rawQueryNorm, text, boost = 1) {
  const norm = normalizeText(text);
  if (!norm) return 0;
  let score = 0;
  if (rawQueryNorm && norm.includes(rawQueryNorm)) {
    score += (norm === rawQueryNorm ? 12 : norm.startsWith(rawQueryNorm) ? 9 : 6) * boost;
  }
  const tokens = norm.split(' ');
  for (const qt of queryTokens) {
    let best = 0;
    const maxDist = qt.length >= 6 ? 2 : qt.length >= 3 ? 1 : 0;
    for (const tok of tokens) {
      if (tok === qt) {
        best = Math.max(best, 5);
        break;
      }
      if (tok.startsWith(qt)) {
        best = Math.max(best, 3.6);
      } else if (tok.includes(qt)) {
        best = Math.max(best, 2.2);
      } else if (maxDist > 0 && Math.abs(tok.length - qt.length) <= maxDist) {
        const d = editDistance(qt, tok, maxDist);
        if (d <= maxDist) {
          best = Math.max(best, d === 1 ? 1.8 : 1.1);
        }
      }
    }
    score += best * boost;
  }
  return score;
}

// In-memory hot cache for ~1ms lookups
let memDocs = [];
let memLoaded = false;

export async function loadCachedDocs() {
  if (memLoaded && memDocs.length > 0) return memDocs;
  try {
    const db = await openSearchDb();
    const tx = db.transaction(STORE_DOCS, 'readonly');
    const req = tx.objectStore(STORE_DOCS).getAll();
    const docs = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    memDocs = Array.isArray(docs) ? docs : [];
    memLoaded = true;
    db.close();
    return memDocs;
  } catch {
    return memDocs;
  }
}

export async function getSearchIndexMeta() {
  try {
    const db = await openSearchDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get('index_meta');
    const meta = await new Promise((resolve) => {
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return meta;
  } catch {
    return null;
  }
}

export async function saveSearchCorpus(docs) {
  const clean = Array.isArray(docs) ? docs.filter((d) => d && d.key && d.source) : [];
  memDocs = clean;
  memLoaded = true;
  const counts = {};
  for (const d of clean) {
    counts[d.source] = (counts[d.source] || 0) + 1;
  }
  const meta = {
    id: 'index_meta',
    indexedAt: new Date().toISOString(),
    docCount: clean.length,
    counts
  };
  try {
    const db = await openSearchDb();
    const tx = db.transaction([STORE_DOCS, STORE_META], 'readwrite');
    const ds = tx.objectStore(STORE_DOCS);
    ds.clear();
    for (const d of clean) ds.put(d);
    tx.objectStore(STORE_META).put(meta);
    await txDone(tx);
    db.close();
  } catch {
    // Keep in-memory index active even if IDB fails
  }
  return meta;
}

export async function upsertSearchDoc(doc) {
  if (!doc || !doc.key || !doc.source) return;
  const idx = memDocs.findIndex((d) => d.key === doc.key);
  if (idx >= 0) memDocs[idx] = doc;
  else memDocs.unshift(doc);
  try {
    const db = await openSearchDb();
    const tx = db.transaction(STORE_DOCS, 'readwrite');
    tx.objectStore(STORE_DOCS).put(doc);
    await txDone(tx);
    db.close();
  } catch {}
}

export async function removeSearchDoc(key) {
  if (!key) return;
  memDocs = memDocs.filter((d) => d.key !== key);
  try {
    const db = await openSearchDb();
    const tx = db.transaction(STORE_DOCS, 'readwrite');
    tx.objectStore(STORE_DOCS).delete(key);
    await txDone(tx);
    db.close();
  } catch {}
}

export function searchLocalDocs(query, { source = 'all', limit = 40 } = {}) {
  const qNorm = normalizeText(query);
  const qTokens = tokenize(query);
  if (!qNorm || qTokens.length === 0) return [];

  const scored = [];
  for (const doc of memDocs) {
    if (source !== 'all' && doc.source !== source) continue;
    let total = 0;
    total += scoreField(qTokens, qNorm, doc.title, 3.2);
    total += scoreField(qTokens, qNorm, doc.subtitle, 1.8);
    total += scoreField(qTokens, qNorm, doc.tags, 2.0);
    total += scoreField(qTokens, qNorm, doc.body, 1.0);
    if (total > 0) {
      scored.push({ ...doc, _score: total });
    }
  }
  scored.sort((a, b) => b._score - a._score || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return scored.slice(0, limit);
}

// Convert server search response groups into normalized NexSearch doc format
export function normalizeServerResults(results = {}) {
  const out = [];
  for (const p of results.projects || []) {
    out.push({
      key: `projects:${p.id}`,
      id: p.id,
      source: 'projects',
      title: `${p.name} (${p.keyCode || 'PRJ'})`,
      subtitle: `Project · ${String(p.status || 'planning').replace('_', ' ')}`,
      body: p.snippet || '',
      updatedAt: ''
    });
  }
  for (const t of results.tasks || []) {
    out.push({
      key: `tasks:${t.id}`,
      id: t.id,
      source: 'tasks',
      title: `${t.taskKey ? `${t.taskKey}: ` : ''}${t.title}`,
      subtitle: `Task · ${t.projectName || 'Project'} · ${String(t.status || 'todo').replace('_', ' ')}`,
      body: '',
      updatedAt: ''
    });
  }
  for (const n of results.notes || []) {
    out.push({
      key: `notes:${n.id}`,
      id: n.id,
      source: 'notes',
      title: n.title || 'Untitled Note',
      subtitle: `${n.appName || 'Nexus'} · ${n.folder || 'Planning'} · ${n.status || 'idea'}`,
      body: n.snippet || '',
      updatedAt: n.updatedAt || ''
    });
  }
  for (const v of results.vault || []) {
    out.push({
      key: `vault:${v.id}`,
      id: v.id,
      source: 'vault',
      title: v.label || 'Secret',
      subtitle: `${v.category || 'password'}${v.username ? ` · ${v.username}` : ''}`,
      body: v.url || '',
      updatedAt: v.updatedAt || ''
    });
  }
  for (const m of results.messages || []) {
    out.push({
      key: `messages:${m.id}`,
      id: m.id,
      source: 'messages',
      title: 'Chat Message',
      subtitle: m.createdAt ? new Date(m.createdAt).toLocaleString() : '',
      body: m.snippet || '',
      updatedAt: m.createdAt || ''
    });
  }
  for (const j of results.journal || []) {
    out.push({
      key: `journal:${j.id}`,
      id: j.id,
      source: 'journal',
      title: j.title || 'Journal Entry',
      subtitle: j.entryDate || '',
      body: j.snippet || '',
      updatedAt: j.entryDate || ''
    });
  }
  for (const mem of results.memories || []) {
    out.push({
      key: `memories:${mem.id}`,
      id: mem.id,
      source: 'memories',
      title: mem.title || 'Memory',
      subtitle: mem.memoryDate || '',
      body: mem.snippet || '',
      updatedAt: mem.memoryDate || ''
    });
  }
  for (const pl of results.playlists || []) {
    out.push({
      key: `playlists:${pl.id}`,
      id: pl.id,
      source: 'playlists',
      title: pl.name || 'Playlist',
      subtitle: 'Music Playlist',
      body: pl.snippet || '',
      updatedAt: ''
    });
  }
  return out;
}

export async function clearSearchIndex() {
  memDocs = [];
  memLoaded = true;
  try {
    const db = await openSearchDb();
    const tx = db.transaction([STORE_DOCS, STORE_META], 'readwrite');
    tx.objectStore(STORE_DOCS).clear();
    tx.objectStore(STORE_META).clear();
    await txDone(tx);
    db.close();
  } catch {}
}
