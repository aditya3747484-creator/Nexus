import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Search,
  Lock,
  Unlock,
  FileText,
  Archive,
  HardDrive,
  Download,
  Plus,
  Trash2,
  Pin,
  Copy,
  Check,
  Eye,
  EyeOff,
  RefreshCw,
  KeyRound,
  Layers,
  Sparkles,
  RotateCcw,
  ShieldCheck,
  Clock,
  Tag,
  Sun,
  Moon,
  FolderKanban,
  Cloud
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import '../styles/nexeco-obsidian.css';
import { NexProjectsView } from './nexprojects/NexProjectsView.jsx';
import CloudFilesView from './CloudFilesView.jsx';
import { getActiveServerTarget, resolveApiUrl } from '../utils/serverConfig.js';
import { getServerStatus } from '../utils/serverHealth.js';
import {
  getAllLocalNotes,
  putLocalNote,
  deleteLocalNoteHard,
  mergeServerNotesWithLocal,
  extractWikilinks,
  formatNoteAsMarkdown,
  downloadTextFile
} from '../utils/nexNoteDb.js';
import {
  loadCachedDocs,
  getSearchIndexMeta,
  saveSearchCorpus,
  upsertSearchDoc,
  removeSearchDoc,
  searchLocalDocs,
  normalizeServerResults,
  tokenize,
  clearSearchIndex
} from '../utils/nexSearchEngine.js';

const MODULES = [
  { id: 'search', label: 'NexSearch', desc: 'Universal search', icon: Search },
  { id: 'projects', label: 'NexProjects', desc: 'Workspaces & projects', icon: FolderKanban },
  { id: 'cloud', label: 'Cloud Files', desc: 'Backblaze B2 drive', icon: Cloud },
  { id: 'notes', label: 'NexNote', desc: 'Update plans & research', icon: FileText },
  { id: 'vault', label: 'NexVault', desc: 'Encrypted secrets', icon: Lock },
  { id: 'backups', label: 'NexBackups', desc: 'Snapshots & restore', icon: Archive },
  { id: 'cache', label: 'NexCache', desc: 'Storage & cache', icon: HardDrive },
  { id: 'export', label: 'NexExpo', desc: 'Portable data export', icon: Download }
];

const NOTE_STATUSES = [
  { id: 'idea', label: 'Idea', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
  { id: 'researching', label: 'Researching', cls: 'bg-violet-500/15 text-violet-400 border-violet-500/30' },
  { id: 'planned', label: 'Planned', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  { id: 'in_progress', label: 'In Progress', cls: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' },
  { id: 'shipped', label: 'Shipped', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' }
];

const APP_OPTIONS = ['Nexus', 'NexEco', 'NexTune', 'Nextube', 'Android APK', 'Jellyfin', 'Other'];

const NOTE_TEMPLATES = {
  update: `# Update Plan\n\n## Goal\n- \n\n## Scope & Changes\n- [ ] Backend / DB\n- [ ] Frontend UI\n- [ ] Secondary Sync\n\n## Risks / Rollback\n- \n\n## Release Notes\n- `,
  research: `# Research Brief\n\n## Question\nWhat are we solving?\n\n## Options Compared\n- **Option A**: \n- **Option B**: \n\n## Recommendation\n\n## Links & References\n- `,
  spec: `# Feature Spec\n\n## Summary\n\n## User Flow\n1. \n2. \n\n## Edge Cases\n- \n\n## Tasks\n- [ ] Design\n- [ ] Implement\n- [ ] Test on Primary + Secondary`,
  changelog: `# Changelog\n\n## Version\n\n### Added\n- \n\n### Fixed\n- \n\n### Notes\n- `
};

const VAULT_CATEGORIES = [
  { id: 'password', label: 'Password' },
  { id: 'api_key', label: 'API Key' },
  { id: 'recovery', label: 'Recovery Code' },
  { id: 'secret_note', label: 'Secret Note' }
];

// ---------- Client-side AES-256-GCM helpers for NexVault ----------
const enc = new TextEncoder();
const dec = new TextDecoder();

function bufToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function b64ToBuf(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function deriveVaultKey(passphrase, saltBytes) {
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptSecret(plaintext, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(passphrase, salt);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
  return {
    ciphertext: bufToB64(cipher),
    iv: bufToB64(iv),
    salt: bufToB64(salt)
  };
}

async function decryptSecret(item, passphrase) {
  const salt = b64ToBuf(item.salt);
  const iv = b64ToBuf(item.iv);
  const cipher = b64ToBuf(item.ciphertext);
  const key = await deriveVaultKey(passphrase, salt);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return dec.decode(plain);
}

function generatePassword(len = 20) {
  const chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*-_=+';
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// Rich safe Markdown preview renderer (clickable checkboxes, [[wikilinks]], callouts, code blocks, tables)
function renderInlineMd(text, onOpenWikilink) {
  const parts = String(text || '').split(/(\[\[[^\]]+\]\]|`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((seg, i) => {
    if (seg.startsWith('[[') && seg.endsWith(']]')) {
      const target = seg.slice(2, -2).trim();
      return (
        <button
          key={i}
          type="button"
          onClick={() => onOpenWikilink?.(target)}
          className="inline px-1 rounded bg-violet-500/15 text-violet-300 border border-violet-400/30 hover:bg-violet-500/25 font-medium"
        >
          [[{target}]]
        </button>
      );
    }
    if (seg.startsWith('`') && seg.endsWith('`')) {
      return (
        <code key={i} className="px-1 py-0.5 rounded bg-black/25 text-sky-300 font-mono text-[12px]">
          {seg.slice(1, -1)}
        </code>
      );
    }
    if (seg.startsWith('**') && seg.endsWith('**')) {
      return <strong key={i} className="font-bold text-[var(--nx-text)]">{seg.slice(2, -2)}</strong>;
    }
    return seg;
  });
}

function MarkdownPreview({ text, onToggleTaskLine, onOpenWikilink }) {
  const lines = String(text || '').split('\n');
  const blocks = [];
  let inCode = false;
  let codeBuf = [];

  lines.forEach((line, i) => {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        blocks.push(
          <pre key={`code-${i}`} className="rounded-xl bg-black/35 border border-white/10 p-3 text-xs font-mono text-emerald-300 overflow-x-auto">
            {codeBuf.join('\n')}
          </pre>
        );
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      return;
    }
    if (inCode) {
      codeBuf.push(line);
      return;
    }
    if (line.startsWith('### ')) {
      blocks.push(<h4 key={i} className="text-sm font-bold pt-2">{renderInlineMd(line.slice(4), onOpenWikilink)}</h4>);
    } else if (line.startsWith('## ')) {
      blocks.push(<h3 key={i} className="text-base font-bold pt-2.5 text-sky-400">{renderInlineMd(line.slice(3), onOpenWikilink)}</h3>);
    } else if (line.startsWith('# ')) {
      blocks.push(<h2 key={i} className="text-lg font-extrabold pt-1">{renderInlineMd(line.slice(2), onOpenWikilink)}</h2>);
    } else if (line.startsWith('> ')) {
      blocks.push(
        <blockquote key={i} className="border-l-2 border-sky-400/70 pl-3 py-1 bg-sky-500/8 rounded-r-lg text-xs italic opacity-90">
          {renderInlineMd(line.slice(2), onOpenWikilink)}
        </blockquote>
      );
    } else if (/^- \[x\] /i.test(line)) {
      blocks.push(
        <button
          key={i}
          type="button"
          onClick={() => onToggleTaskLine?.(i)}
          className="w-full text-left flex items-start gap-2 text-emerald-400 line-through opacity-80 hover:opacity-100"
        >
          <span>☑</span><span>{renderInlineMd(line.slice(6), onOpenWikilink)}</span>
        </button>
      );
    } else if (/^- \[ \] /.test(line)) {
      blocks.push(
        <button
          key={i}
          type="button"
          onClick={() => onToggleTaskLine?.(i)}
          className="w-full text-left flex items-start gap-2 hover:text-sky-300"
        >
          <span className="opacity-65">☐</span><span>{renderInlineMd(line.slice(6), onOpenWikilink)}</span>
        </button>
      );
    } else if (line.startsWith('- ')) {
      blocks.push(
        <div key={i} className="flex items-start gap-2 pl-1">
          <span className="text-sky-400">•</span><span>{renderInlineMd(line.slice(2), onOpenWikilink)}</span>
        </div>
      );
    } else if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      if (/^[\s|:-]+$/.test(line)) return;
      const cells = line.trim().slice(1, -1).split('|').map((c) => c.trim());
      blocks.push(
        <div key={i} className="grid gap-2 px-2 py-1 border-b border-white/10 text-xs" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
          {cells.map((c, ci) => <span key={ci} className="truncate">{renderInlineMd(c, onOpenWikilink)}</span>)}
        </div>
      );
    } else if (!line.trim()) {
      blocks.push(<div key={i} className="h-2" />);
    } else {
      blocks.push(<p key={i} className="opacity-90">{renderInlineMd(line, onOpenWikilink)}</p>);
    }
  });

  return <div className="space-y-1.5 text-sm leading-relaxed break-words">{blocks}</div>;
}

const SEARCH_SOURCES = [
  { id: 'all', label: 'All' },
  { id: 'notes', label: 'Notes' },
  { id: 'vault', label: 'Vault' },
  { id: 'messages', label: 'Chat' },
  { id: 'journal', label: 'Journal' },
  { id: 'memories', label: 'Memories' },
  { id: 'playlists', label: 'Playlists' }
];

function HighlightText({ text, query }) {
  const raw = String(text || '');
  const tokens = tokenize(query).filter((t) => t.length >= 2);
  if (!raw || tokens.length === 0) return raw;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = raw.split(re);
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="bg-sky-400/30 text-sky-200 rounded px-0.5">{part}</mark>
    ) : (
      part
    )
  );
}

function getPasswordStrength(pw) {
  const s = String(pw || '');
  if (!s) return { label: '', pct: 0, cls: 'bg-zinc-600' };
  let score = 0;
  if (s.length >= 8) score += 1;
  if (s.length >= 14) score += 1;
  if (/[A-Z]/.test(s) && /[a-z]/.test(s)) score += 1;
  if (/\d/.test(s)) score += 1;
  if (/[^A-Za-z0-9]/.test(s)) score += 1;
  if (score <= 2) return { label: 'Weak', pct: 33, cls: 'bg-rose-500' };
  if (score <= 4) return { label: 'Strong', pct: 70, cls: 'bg-amber-400' };
  return { label: 'Beast', pct: 100, cls: 'bg-emerald-400' };
}

export default function NexEcoShell({ onBackToNexus, initialModule = 'notes' }) {
  const [activeMod, setActiveMod] = useState(initialModule);
  const [nexecoTheme, setNexecoTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('nexeco_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const toggleNexecoTheme = useCallback(() => {
    setNexecoTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('nexeco_theme', next); } catch {}
      return next;
    });
  }, []);
  const [statusTick, setStatusTick] = useState(0);

  // NexSearch state (Part 1: Offline-First Hybrid Search)
  const [searchQ, setSearchQ] = useState('');
  const [searchSource, setSearchSource] = useState('all');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchDocs, setSearchDocs] = useState([]);
  const [searchActiveIdx, setSearchActiveIdx] = useState(0);
  const [searchMeta, setSearchMeta] = useState(null);
  const [indexing, setIndexing] = useState(false);

  // NexNote state
  const [notes, setNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [noteStatusFilter, setNoteStatusFilter] = useState('all');
  const [noteAppFilter, setNoteAppFilter] = useState('all');
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [noteDraft, setNoteDraft] = useState(null);
  const [noteEditorMode, setNoteEditorMode] = useState('edit'); // 'edit' | 'split' | 'preview'
  const [noteViewMode, setNoteViewMode] = useState('list'); // 'list' | 'board'
  const [syncingNotes, setSyncingNotes] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [noteMsg, setNoteMsg] = useState('');

  // NexVault state
  const [vaultPassphrase, setVaultPassphrase] = useState('');
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [vaultInputPass, setVaultInputPass] = useState('');
  const [vaultItems, setVaultItems] = useState([]);
  const [vaultCatFilter, setVaultCatFilter] = useState('all');
  const [vaultEditing, setVaultEditing] = useState(null);
  const [vaultPlainMap, setVaultPlainMap] = useState({});
  const [vaultMsg, setVaultMsg] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [vaultSearch, setVaultSearch] = useState('');
  const [vaultAutoLockMin, setVaultAutoLockMin] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('nexeco_vault_autolock_min'));
      return [0, 2, 5, 15].includes(saved) ? saved : 5;
    } catch {
      return 5;
    }
  });
  const [vaultwardenUrl, setVaultwardenUrl] = useState(() => {
    try {
      return localStorage.getItem('nexeco_vaultwarden_url') || 'https://fedora.tailb01a30.ts.net:8443/vault/';
    } catch {
      return 'https://fedora.tailb01a30.ts.net:8443/vault/';
    }
  });
  const [showVwConfig, setShowVwConfig] = useState(false);

  // NexBackups state
  const [backups, setBackups] = useState([]);
  const [backupLabel, setBackupLabel] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const [backrestUrl, setBackrestUrl] = useState(() => {
    try {
      return localStorage.getItem('nexeco_backrest_url') || 'https://fedora.tailb01a30.ts.net:8443/backups/';
    } catch {
      return 'https://fedora.tailb01a30.ts.net:8443/backups/';
    }
  });

  // NexCache state (Part 5: Deep IndexedDB Inspector, Safe Trim & Offline Pinning)
  const [cacheInfo, setCacheInfo] = useState({ quota: 0, usage: 0, buckets: [], localBytes: 0, localKeys: 0, idbs: [] });
  const [cacheMsg, setCacheMsg] = useState('');
  const [cachePrefs, setCachePrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('nexeco_cache_prefs_v1') || 'null');
      return saved || { pinSearch: true, pinNotes: true, pinVault: true, capMb: 250 };
    } catch {
      return { pinSearch: true, pinNotes: true, pinVault: true, capMb: 250 };
    }
  });
  const updateCachePref = (patch) => {
    setCachePrefs((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem('nexeco_cache_prefs_v1', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  // NexExpo state
  const [exportMsg, setExportMsg] = useState('');

  useEffect(() => {
    const t = setInterval(() => setStatusTick((x) => x + 1), 8000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveMod('search');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const serverOnline = getServerStatus().online;
  const serverTarget = getActiveServerTarget();
  void statusTick;

  // ---------- Loaders ----------
  const flushPendingNotes = useCallback(async () => {
    if (!getServerStatus().online) return;
    setSyncingNotes(true);
    try {
      const local = await getAllLocalNotes();
      for (const n of local) {
        if (!n.syncState || n.syncState === 'synced') continue;
        const tagsArr = Array.isArray(n.tags)
          ? n.tags
          : String(n.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
        try {
          if (n.syncState === 'pending_delete') {
            if (!String(n.id).startsWith('local-')) {
              await apiFetch(`/api/nexeco/notes/${n.id}`, { method: 'DELETE' });
            }
            await deleteLocalNoteHard(n.id);
          } else if (n.syncState === 'pending_create') {
            const res = await apiFetch('/api/nexeco/notes', {
              method: 'POST',
              body: JSON.stringify({
                title: n.title,
                appName: n.appName,
                folder: n.folder,
                status: n.status,
                tags: tagsArr,
                pinned: Boolean(n.pinned),
                content: n.content || ''
              })
            });
            if (res?.note) {
              await deleteLocalNoteHard(n.id);
              await putLocalNote({ ...res.note, syncState: 'synced' });
            }
          } else if (n.syncState === 'pending_update') {
            const res = await apiFetch(`/api/nexeco/notes/${n.id}`, {
              method: 'PUT',
              body: JSON.stringify({
                title: n.title,
                appName: n.appName,
                folder: n.folder,
                status: n.status,
                tags: tagsArr,
                pinned: Boolean(n.pinned),
                content: n.content || ''
              })
            });
            if (res?.note) {
              await putLocalNote({ ...res.note, syncState: 'synced' });
            }
          }
        } catch {
          // Leave pending for next sync attempt
        }
      }
    } finally {
      setSyncingNotes(false);
    }
  }, []);

  const loadNotes = useCallback(async () => {
    setNotesLoading(true);
    try {
      // 1. Instant offline-first read from IndexedDB
      const local = await getAllLocalNotes();
      setNotes(local.filter((n) => n.syncState !== 'pending_delete'));
      setNotesLoading(false);

      // 2. Background flush + merge if online
      if (getServerStatus().online) {
        await flushPendingNotes();
        const res = await apiFetch('/api/nexeco/notes');
        const merged = await mergeServerNotesWithLocal(res.notes || []);
        setNotes(merged);
      }
    } catch {
      setNoteMsg('Working offline — changes are saved locally.');
    } finally {
      setNotesLoading(false);
    }
  }, [flushPendingNotes]);

  const loadVault = useCallback(async () => {
    // Instant offline read of encrypted blobs
    try {
      const cached = JSON.parse(localStorage.getItem('nexeco_vault_cache_v1') || '[]');
      if (Array.isArray(cached) && cached.length > 0) setVaultItems(cached);
    } catch {}
    try {
      const res = await apiFetch('/api/nexeco/vault');
      const items = res.items || [];
      setVaultItems(items);
      try {
        localStorage.setItem('nexeco_vault_cache_v1', JSON.stringify(items));
      } catch {}
    } catch {
      setVaultMsg('Offline — showing locally cached encrypted vault.');
    }
  }, []);

  // Auto-lock timer when Vault is unlocked
  useEffect(() => {
    if (!vaultUnlocked || !vaultAutoLockMin) return;
    let timer;
    const reset = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setVaultUnlocked(false);
        setVaultPassphrase('');
        setVaultPlainMap({});
        setVaultEditing(null);
        setVaultMsg(`Auto-locked after ${vaultAutoLockMin} min idle.`);
      }, vaultAutoLockMin * 60 * 1000);
    };
    reset();
    const events = ['pointerdown', 'keydown'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [vaultUnlocked, vaultAutoLockMin]);

  const loadBackups = useCallback(async () => {
    try {
      const res = await apiFetch('/api/nexeco/backups');
      setBackups(res.backups || []);
    } catch {
      setBackupMsg('Could not load backups.');
    }
  }, []);

  const scanCache = useCallback(async () => {
    try {
      let quota = 0;
      let usage = 0;
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        quota = est.quota || 0;
        usage = est.usage || 0;
      }
      const buckets = [];
      if ('caches' in window) {
        const names = await caches.keys();
        for (const name of names) {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          buckets.push({ name, count: keys.length });
        }
      }
      let localBytes = 0;
      let localKeys = 0;
      try {
        localKeys = localStorage.length;
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i) || '';
          const v = localStorage.getItem(k) || '';
          localBytes += (k.length + v.length) * 2;
        }
      } catch {}
      const idbs = [];
      if (indexedDB?.databases) {
        try {
          const list = await indexedDB.databases();
          for (const d of list) {
            if (d?.name) {
              idbs.push({ name: d.name, version: d.version || 1 });
            }
          }
        } catch {}
      }
      setCacheInfo({ quota, usage, buckets, localBytes, localKeys, idbs });
    } catch {
      setCacheMsg('Could not inspect browser storage.');
    }
  }, []);

  useEffect(() => {
    if (activeMod === 'notes') loadNotes();
    if (activeMod === 'vault') loadVault();
    if (activeMod === 'backups') loadBackups();
    if (activeMod === 'cache') scanCache();
  }, [activeMod, loadNotes, loadVault, loadBackups, scanCache]);

  // ---------- NexSearch Index Sync (IndexedDB) ----------
  const rebuildSearchIndex = useCallback(async () => {
    setIndexing(true);
    try {
      const [notesRes, vaultRes, msgRes] = await Promise.all([
        apiFetch('/api/nexeco/notes').catch(() => ({ notes: [] })),
        apiFetch('/api/nexeco/vault').catch(() => ({ items: [] })),
        apiFetch('/api/messages?limit=100').catch(() => ({ messages: [] }))
      ]);
      const docs = [];
      for (const n of notesRes.notes || []) {
        docs.push({
          key: `notes:${n.id}`,
          id: n.id,
          source: 'notes',
          title: n.title || 'Untitled Note',
          subtitle: `${n.appName || 'Nexus'} · ${n.folder || 'Planning'} · ${n.status || 'idea'}`,
          tags: Array.isArray(n.tags) ? n.tags.join(' ') : '',
          body: String(n.content || '').slice(0, 1200),
          updatedAt: n.updatedAt || ''
        });
      }
      for (const v of vaultRes.items || []) {
        docs.push({
          key: `vault:${v.id}`,
          id: v.id,
          source: 'vault',
          title: v.label || 'Secret',
          subtitle: `${v.category || 'password'}${v.username ? ` · ${v.username}` : ''}`,
          tags: v.category || '',
          body: v.url || '',
          updatedAt: v.updatedAt || ''
        });
      }
      for (const m of msgRes.messages || []) {
        if (m.isDeleted || !m.body) continue;
        docs.push({
          key: `messages:${m.id}`,
          id: m.id,
          source: 'messages',
          title: 'Chat Message',
          subtitle: m.createdAt ? new Date(m.createdAt).toLocaleString() : '',
          tags: '',
          body: String(m.body).slice(0, 300),
          updatedAt: m.createdAt || ''
        });
      }
      const meta = await saveSearchCorpus(docs);
      setSearchMeta(meta);
    } finally {
      setIndexing(false);
    }
  }, []);

  useEffect(() => {
    loadCachedDocs().then(async () => {
      const m = await getSearchIndexMeta();
      setSearchMeta(m);
      if (!m || m.docCount === 0) {
        rebuildSearchIndex();
      }
    });
  }, [rebuildSearchIndex]);

  // ---------- NexSearch ----------
  const runSearch = useCallback(async (q) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setSearchDocs([]);
      setSearchActiveIdx(0);
      return;
    }
    // 1. Instant local IndexedDB fuzzy/prefix search (~1ms, works offline)
    const localHits = searchLocalDocs(trimmed, { source: 'all', limit: 50 });
    setSearchDocs(localHits);
    setSearchActiveIdx(0);

    // 2. Hybrid merge with server search when online to catch older uncached records
    if (trimmed.length >= 2 && getServerStatus().online) {
      setSearchLoading(true);
      try {
        const res = await apiFetch(`/api/nexeco/search?q=${encodeURIComponent(trimmed)}`);
        const serverHits = normalizeServerResults(res.results || {});
        setSearchDocs((prev) => {
          const map = new Map();
          for (const d of prev) map.set(d.key, d);
          for (const d of serverHits) {
            if (!map.has(d.key)) map.set(d.key, d);
          }
          return Array.from(map.values()).slice(0, 60);
        });
      } catch {
        // Offline or unreachable — keep local hits silently
      } finally {
        setSearchLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (activeMod !== 'search') return;
    const t = setTimeout(() => runSearch(searchQ), 90);
    return () => clearTimeout(t);
  }, [searchQ, activeMod, runSearch]);

  const filteredSearchDocs = useMemo(() => {
    if (searchSource === 'all') return searchDocs;
    return searchDocs.filter((d) => d.source === searchSource);
  }, [searchDocs, searchSource]);

  const searchSourceCounts = useMemo(() => {
    const counts = { all: searchDocs.length };
    for (const d of searchDocs) counts[d.source] = (counts[d.source] || 0) + 1;
    return counts;
  }, [searchDocs]);

  const openSearchDoc = useCallback((doc) => {
    if (!doc) return;
    if (doc.source === 'notes') {
      setActiveMod('notes');
      apiFetch('/api/nexeco/notes')
        .then((res) => {
          const all = res.notes || [];
          setNotes(all);
          const found = all.find((x) => x.id === doc.id);
          if (found) openNote(found);
        })
        .catch(() => {
          const found = notes.find((x) => x.id === doc.id);
          if (found) openNote(found);
        });
    } else if (doc.source === 'vault') {
      setActiveMod('vault');
    } else {
      onBackToNexus();
    }
  }, [notes, onBackToNexus]);

  // ---------- NexNote actions ----------
  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      if (noteStatusFilter !== 'all' && n.status !== noteStatusFilter) return false;
      if (noteAppFilter !== 'all' && n.appName !== noteAppFilter) return false;
      return true;
    });
  }, [notes, noteStatusFilter, noteAppFilter]);

  const startNewNote = (templateKey = null) => {
    setSelectedNoteId('__new__');
    setNoteEditorMode('edit');
    setNoteMsg('');
    setNoteDraft({
      title: templateKey === 'update' ? 'New Update Plan' : templateKey === 'research' ? 'New Research Brief' : templateKey === 'spec' ? 'New Feature Spec' : 'Untitled Note',
      appName: noteAppFilter !== 'all' ? noteAppFilter : 'Nexus',
      folder: templateKey === 'research' ? 'Research' : 'Planning',
      status: templateKey === 'research' ? 'researching' : 'idea',
      tags: '',
      pinned: false,
      content: templateKey ? NOTE_TEMPLATES[templateKey] : ''
    });
  };

  const openNote = (n) => {
    setSelectedNoteId(n.id);
    setNoteEditorMode('edit');
    setNoteMsg('');
    setNoteDraft({
      title: n.title,
      appName: n.appName || 'Nexus',
      folder: n.folder || 'Planning',
      status: n.status || 'idea',
      tags: Array.isArray(n.tags) ? n.tags.join(', ') : '',
      pinned: Boolean(n.pinned),
      content: n.content || ''
    });
  };

  const saveNote = async () => {
    if (!noteDraft?.title?.trim()) {
      setNoteMsg('Title is required.');
      return;
    }
    setSavingNote(true);
    setNoteMsg('');
    const tagsArr = noteDraft.tags.split(',').map((t) => t.trim()).filter(Boolean);
    const nowIso = new Date().toISOString();
    const isNew = selectedNoteId === '__new__';
    const localId = isNew ? `local-${Date.now()}` : selectedNoteId;
    const localRecord = {
      id: localId,
      title: noteDraft.title.trim(),
      appName: noteDraft.appName || 'Nexus',
      folder: noteDraft.folder || 'Planning',
      status: noteDraft.status || 'idea',
      tags: tagsArr,
      pinned: Boolean(noteDraft.pinned),
      content: noteDraft.content || '',
      updatedAt: nowIso,
      syncState: isNew ? 'pending_create' : 'pending_update'
    };

    // Save locally FIRST (instant & 100% offline-safe)
    await putLocalNote(localRecord);
    setNotes((prev) => {
      const rest = prev.filter((x) => x.id !== localId);
      return [localRecord, ...rest];
    });
    setSelectedNoteId(localId);
    upsertSearchDoc({
      key: `notes:${localId}`,
      id: localId,
      source: 'notes',
      title: localRecord.title,
      subtitle: `${localRecord.appName} · ${localRecord.folder} · ${localRecord.status}`,
      tags: tagsArr.join(' '),
      body: String(localRecord.content).slice(0, 1200),
      updatedAt: nowIso
    });

    // Try syncing to server immediately if online
    try {
      const payload = { ...noteDraft, tags: tagsArr };
      if (isNew || String(localId).startsWith('local-')) {
        const res = await apiFetch('/api/nexeco/notes', { method: 'POST', body: JSON.stringify(payload) });
        if (res?.note) {
          await deleteLocalNoteHard(localId);
          await putLocalNote({ ...res.note, syncState: 'synced' });
          setNotes((prev) => prev.map((x) => (x.id === localId ? { ...res.note, syncState: 'synced' } : x)));
          setSelectedNoteId(res.note.id);
          removeSearchDoc(`notes:${localId}`);
          upsertSearchDoc({
            key: `notes:${res.note.id}`,
            id: res.note.id,
            source: 'notes',
            title: res.note.title,
            subtitle: `${res.note.appName || 'Nexus'} · ${res.note.folder || 'Planning'} · ${res.note.status || 'idea'}`,
            tags: Array.isArray(res.note.tags) ? res.note.tags.join(' ') : '',
            body: String(res.note.content || '').slice(0, 1200),
            updatedAt: res.note.updatedAt || nowIso
          });
        }
      } else {
        const res = await apiFetch(`/api/nexeco/notes/${localId}`, { method: 'PUT', body: JSON.stringify(payload) });
        if (res?.note) {
          await putLocalNote({ ...res.note, syncState: 'synced' });
          setNotes((prev) => prev.map((x) => (x.id === localId ? { ...res.note, syncState: 'synced' } : x)));
        }
      }
      setNoteMsg('Saved & synced');
    } catch {
      setNoteMsg('Saved offline (pending sync)');
    } finally {
      setSavingNote(false);
      setTimeout(() => setNoteMsg(''), 2600);
    }
  };

  const deleteNote = async (id) => {
    setNotes((prev) => prev.filter((x) => x.id !== id));
    removeSearchDoc(`notes:${id}`);
    if (selectedNoteId === id) {
      setSelectedNoteId(null);
      setNoteDraft(null);
    }
    if (String(id).startsWith('local-')) {
      await deleteLocalNoteHard(id);
      return;
    }
    try {
      await apiFetch(`/api/nexeco/notes/${id}`, { method: 'DELETE' });
      await deleteLocalNoteHard(id);
    } catch {
      const existing = (await getAllLocalNotes()).find((x) => x.id === id);
      if (existing) {
        await putLocalNote({ ...existing, syncState: 'pending_delete' });
      }
    }
  };

  const insertMdSnippet = (snippet) => {
    setNoteDraft((d) => (d ? { ...d, content: `${d.content || ''}${d.content && !d.content.endsWith('\n') ? '\n' : ''}${snippet}` } : d));
  };

  const toggleTaskLine = (lineIdx) => {
    setNoteDraft((d) => {
      if (!d) return d;
      const lines = String(d.content || '').split('\n');
      const line = lines[lineIdx];
      if (!line) return d;
      if (/^- \[ \] /.test(line)) lines[lineIdx] = line.replace(/^- \[ \] /, '- [x] ');
      else if (/^- \[x\] /i.test(line)) lines[lineIdx] = line.replace(/^- \[x\] /i, '- [ ] ');
      return { ...d, content: lines.join('\n') };
    });
  };

  const openWikilinkTarget = (titleTarget) => {
    const match = notes.find((n) => n.title.toLowerCase() === String(titleTarget || '').toLowerCase());
    if (match) {
      openNote(match);
    } else {
      setSelectedNoteId('__new__');
      setNoteEditorMode('edit');
      setNoteDraft({
        title: titleTarget,
        appName: noteDraft?.appName || 'Nexus',
        folder: noteDraft?.folder || 'Planning',
        status: 'idea',
        tags: '',
        pinned: false,
        content: `# ${titleTarget}\n\n`
      });
    }
  };

  const exportSingleNoteMd = () => {
    if (!noteDraft) return;
    const safe = (noteDraft.title || 'note').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 60);
    downloadTextFile(`${safe}.md`, formatNoteAsMarkdown(noteDraft));
  };

  const exportAllNotesMd = () => {
    const bundle = notes.map((n) => formatNoteAsMarkdown(n)).join('\n\n---\n\n');
    downloadTextFile(`nexnote-backup-${new Date().toISOString().slice(0, 10)}.md`, bundle);
  };

  const pendingNoteCount = useMemo(
    () => notes.filter((n) => n.syncState && n.syncState !== 'synced').length,
    [notes]
  );

  const noteStats = useMemo(() => {
    const body = String(noteDraft?.content || '');
    const words = body.trim() ? body.trim().split(/\s+/).length : 0;
    const totalTasks = (body.match(/^- \[[ xX]\] /gm) || []).length;
    const doneTasks = (body.match(/^- \[[xX]\] /gm) || []).length;
    return { words, chars: body.length, totalTasks, doneTasks };
  }, [noteDraft?.content]);

  const backlinks = useMemo(() => {
    if (!noteDraft?.title) return [];
    const target = noteDraft.title.trim().toLowerCase();
    return notes.filter((n) => {
      if (n.id === selectedNoteId) return false;
      return extractWikilinks(n.content).some((w) => w.toLowerCase() === target);
    });
  }, [notes, noteDraft?.title, selectedNoteId]);

  // ---------- NexVault actions ----------
  const unlockVault = (e) => {
    e?.preventDefault();
    if (vaultInputPass.trim().length < 4) {
      setVaultMsg('Enter at least 4 characters for your Vault passphrase.');
      return;
    }
    setVaultPassphrase(vaultInputPass);
    setVaultInputPass('');
    setVaultUnlocked(true);
    setVaultPlainMap({});
    setVaultMsg('');
  };

  const lockVault = () => {
    setVaultUnlocked(false);
    setVaultPassphrase('');
    setVaultPlainMap({});
    setVaultEditing(null);
  };

  const revealVaultItem = async (item) => {
    if (vaultPlainMap[item.id] !== undefined) {
      setVaultPlainMap((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      return;
    }
    try {
      const plain = await decryptSecret(item, vaultPassphrase);
      setVaultPlainMap((prev) => ({ ...prev, [item.id]: plain }));
      setVaultMsg('');
    } catch {
      setVaultMsg('Wrong passphrase for this item — could not decrypt.');
    }
  };

  const copySecretWithAutoClear = async (item) => {
    try {
      const plain = vaultPlainMap[item.id] !== undefined ? vaultPlainMap[item.id] : await decryptSecret(item, vaultPassphrase);
      await navigator.clipboard.writeText(plain);
      setCopiedId(item.id);
      setVaultMsg('Copied — clipboard clears in 15s');
      setTimeout(() => {
        setCopiedId('');
        navigator.clipboard.writeText('').catch(() => {});
      }, 15000);
    } catch {
      setVaultMsg('Could not decrypt or copy.');
    }
  };

  const saveVaultItem = async () => {
    if (!vaultEditing?.label?.trim() || !vaultEditing?.secret?.trim()) {
      setVaultMsg('Label and secret value are required.');
      return;
    }
    try {
      const encPayload = await encryptSecret(vaultEditing.secret, vaultPassphrase);
      const body = {
        label: vaultEditing.label.trim(),
        category: vaultEditing.category || 'password',
        username: vaultEditing.username?.trim() || null,
        url: vaultEditing.url?.trim() || null,
        ...encPayload
      };
      if (vaultEditing.id) {
        const res = await apiFetch(`/api/nexeco/vault/${vaultEditing.id}`, { method: 'PUT', body: JSON.stringify(body) });
        setVaultItems((prev) => prev.map((x) => (x.id === res.item.id ? res.item : x)));
      } else {
        const res = await apiFetch('/api/nexeco/vault', { method: 'POST', body: JSON.stringify(body) });
        setVaultItems((prev) => [res.item, ...prev]);
      }
      setVaultEditing(null);
      setVaultPlainMap({});
      setVaultItems((curr) => {
        try { localStorage.setItem('nexeco_vault_cache_v1', JSON.stringify(curr)); } catch {}
        return curr;
      });
      setVaultMsg('Encrypted & saved');
      setTimeout(() => setVaultMsg(''), 2000);
    } catch {
      setVaultMsg('Could not save secret.');
    }
  };

  const deleteVaultItem = async (id) => {
    try {
      await apiFetch(`/api/nexeco/vault/${id}`, { method: 'DELETE' });
      setVaultItems((prev) => {
        const next = prev.filter((x) => x.id !== id);
        try { localStorage.setItem('nexeco_vault_cache_v1', JSON.stringify(next)); } catch {}
        return next;
      });
    } catch {
      setVaultMsg('Could not delete.');
    }
  };

  // ---------- NexBackups actions ----------
  const createBackup = async () => {
    setBackupBusy(true);
    setBackupMsg('');
    try {
      const res = await apiFetch('/api/nexeco/backups', {
        method: 'POST',
        body: JSON.stringify({ label: backupLabel.trim() || undefined })
      });
      setBackups((prev) => [res.backup, ...prev]);
      setBackupLabel('');
      setBackupMsg('Snapshot created.');
    } catch {
      setBackupMsg('Failed to create backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const restoreBackup = async (id) => {
    setBackupBusy(true);
    try {
      const res = await apiFetch(`/api/nexeco/backups/${id}/restore`, { method: 'POST' });
      setBackupMsg(`Restored ${res.restoredNotes} notes & ${res.restoredVault} vault items.`);
      loadNotes();
    } catch {
      setBackupMsg('Restore failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const deleteBackup = async (id) => {
    await apiFetch(`/api/nexeco/backups/${id}`, { method: 'DELETE' }).catch(() => {});
    setBackups((prev) => prev.filter((b) => b.id !== id));
  };

  const pruneBackups = async (keep = 5) => {
    setBackupBusy(true);
    try {
      const res = await apiFetch('/api/nexeco/backups/prune', {
        method: 'POST',
        body: JSON.stringify({ keep })
      });
      setBackupMsg(`Pruned ${res.prunedCount} old snapshot(s), kept latest ${res.kept}.`);
      loadBackups();
    } catch {
      setBackupMsg('Prune failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackupJson = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupBusy(true);
    setBackupMsg('');
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const res = await apiFetch('/api/nexeco/backups/import', {
        method: 'POST',
        body: JSON.stringify({ payload: parsed })
      });
      setBackupMsg(`Imported & restored ${res.restoredNotes} notes and ${res.restoredVault} vault items.`);
      loadNotes();
      loadVault();
    } catch (err) {
      setBackupMsg(err.message || 'Invalid backup JSON file.');
    } finally {
      setBackupBusy(false);
    }
  };

  // ---------- NexCache actions ----------
  const clearCacheBucket = async (name) => {
    if ('caches' in window) {
      await caches.delete(name);
      setCacheMsg(`Cleared cache "${name}".`);
      scanCache();
    }
  };

  const clearAllCaches = async () => {
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
      setCacheMsg('All Service Worker caches cleared.');
      scanCache();
    }
  };

  const safeTrimCache = async () => {
    try {
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      await clearSearchIndex();
      setSearchMeta({ docCount: 0, indexedAt: null });
      setCacheMsg('Safe trim complete — SW caches & search index cleared. Pending notes & Vault kept safe.');
      scanCache();
    } catch {
      setCacheMsg('Safe trim failed.');
    }
  };

  const clearIndexedDbByName = async (dbName) => {
    if (dbName === 'nexeco_notes_v1' && pendingNoteCount > 0) {
      setCacheMsg(`Skipped "${dbName}" — you have ${pendingNoteCount} unsynced note(s). Sync first!`);
      return;
    }
    try {
      await new Promise((resolve, reject) => {
        const req = indexedDB.deleteDatabase(dbName);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
        req.onblocked = () => resolve();
      });
      if (dbName === 'nexeco_search_v1') setSearchMeta({ docCount: 0, indexedAt: null });
      setCacheMsg(`Deleted IndexedDB "${dbName}".`);
      scanCache();
    } catch {
      setCacheMsg(`Could not delete "${dbName}".`);
    }
  };

  // ---------- NexExpo actions ----------
  const downloadExport = async (scope) => {
    try {
      setExportMsg(`Preparing ${scope} export…`);
      const url = resolveApiUrl(`/api/nexeco/export?scope=${encodeURIComponent(scope)}`);
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `nexeco-export-${scope}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      setExportMsg(`Downloaded ${scope} export.`);
    } catch {
      setExportMsg('Export failed — check server connection.');
    }
  };

  return (
    <div
      className="nexeco-root h-[100dvh] w-full flex flex-col md:flex-row overflow-hidden"
      data-nexeco-theme={nexecoTheme}
    >
      {/* NexEco Obsidian Glass Sidebar */}
      <aside className="shrink-0 md:w-64 border-b md:border-b-0 md:border-r nxo-sidebar flex flex-col">
        <div className="px-4 py-3.5 flex items-center justify-between gap-2 border-b border-[var(--nxo-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="nx-icon-luxe is-active h-8 w-8 rounded-xl shrink-0">
              <Layers className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="font-semibold text-sm tracking-tight truncate">NexEco</div>
              <div className="text-[10px] nx-text-muted truncate">Developer Workspace</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToNexus}
            className="nxo-btn !py-1.5 !px-2.5 !text-[11px] shrink-0"
            title="Return to Nexus"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Nexus</span>
          </button>
        </div>

        <nav className="p-2.5 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto no-scrollbar">
          <div className="hidden md:block nxo-section-label">Workspace</div>
          {MODULES.filter((m) => ['search', 'projects', 'notes'].includes(m.id)).map((m) => {
            const Icon = m.icon;
            const active = activeMod === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveMod(m.id)}
                className={`nxo-nav-item group flex items-center gap-2.5 px-2.5 py-2 text-left shrink-0 ${
                  active ? 'is-active' : ''
                }`}
              >
                <span className={`nx-icon-luxe h-7 w-7 rounded-lg shrink-0 ${active ? 'is-active' : ''}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{m.label}</div>
                  <div className="hidden md:block text-[10px] nx-text-muted truncate">
                    {m.desc}
                  </div>
                </div>
              </button>
            );
          })}
          <div className="hidden md:block nxo-section-label mt-2">Security &amp; Data</div>
          {MODULES.filter((m) => !['search', 'projects', 'notes'].includes(m.id)).map((m) => {
            const Icon = m.icon;
            const active = activeMod === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setActiveMod(m.id)}
                className={`nxo-nav-item group flex items-center gap-2.5 px-2.5 py-2 text-left shrink-0 ${
                  active ? 'is-active' : ''
                }`}
              >
                <span className={`nx-icon-luxe h-7 w-7 rounded-lg shrink-0 ${active ? 'is-active' : ''}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{m.label}</div>
                  <div className="hidden md:block text-[10px] nx-text-muted truncate">
                    {m.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex mt-auto px-3.5 py-3 border-t border-[var(--nxo-border)] items-center justify-between text-[11px] nx-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${serverOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {serverTarget === 'secondary' ? 'Secondary Sync' : 'Fedora Primary'}
          </span>
          <span className="text-[10px] font-mono opacity-75">Ctrl+K</span>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {/* Floating Glass Topbar */}
        <div className="shrink-0 px-3 sm:px-4 pt-3 pb-1">
          <header className="nxo-topbar px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="font-semibold text-sm tracking-tight truncate">
                {MODULES.find((m) => m.id === activeMod)?.label}
              </div>
              <span className="hidden sm:inline-flex nxo-badge">
                {MODULES.find((m) => m.id === activeMod)?.desc}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveMod('search')}
                className="nxo-btn !text-[var(--nxo-text-secondary)]"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Search workspace…</span>
                <kbd className="hidden sm:inline px-1.5 py-0.5 text-[10px] rounded border border-[var(--nxo-border)] bg-black/15">⌘K</kbd>
              </button>
              <button
                type="button"
                onClick={toggleNexecoTheme}
                className="nxo-btn !px-2"
                title={nexecoTheme === 'dark' ? 'Switch NexEco to Light Glass' : 'Switch NexEco to Obsidian Dark'}
                aria-label="Toggle NexEco theme"
              >
                {nexecoTheme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
            </div>
          </header>
        </div>

        {/* Module Content */}
        <div key={activeMod} className="nxo-module-enter flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          {/* === NEXPROJECTS (Phase A: Foundation) === */}
          {activeMod === 'projects' && <NexProjectsView />}
          {activeMod === 'cloud' && <CloudFilesView embedded />}

          {/* === NEXSEARCH (Part 1: Offline-First Fuzzy Hybrid Search) === */}
          {activeMod === 'search' && (
            <div className="max-w-3xl mx-auto space-y-3.5">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 nx-text-muted" />
                <input
                  autoFocus
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setSearchActiveIdx((i) => Math.min(i + 1, Math.max(0, filteredSearchDocs.length - 1)));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setSearchActiveIdx((i) => Math.max(0, i - 1));
                    } else if (e.key === 'Enter' && filteredSearchDocs[searchActiveIdx]) {
                      e.preventDefault();
                      openSearchDoc(filteredSearchDocs[searchActiveIdx]);
                    } else if (e.key === 'Escape') {
                      setSearchQ('');
                    }
                  }}
                  placeholder="Instant offline search across notes, vault labels, chat, journal & memories…"
                  className="w-full pl-10 pr-24 py-3 rounded-2xl border border-[var(--nx-border)] nx-surface text-sm outline-none focus:border-sky-400"
                />
                {searchQ && (
                  <button
                    type="button"
                    onClick={() => setSearchQ('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] px-2 py-0.5 rounded-lg bg-white/10 nx-text-muted hover:text-white"
                  >
                    Esc
                  </button>
                )}
              </div>

              {/* Offline Index Status Bar */}
              <div className="flex items-center justify-between gap-2 flex-wrap px-1 text-[11px] nx-text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>
                    Offline index ready · <strong>{searchMeta?.docCount ?? 0}</strong> items
                    {searchMeta?.indexedAt ? ` · synced ${new Date(searchMeta.indexedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={rebuildSearchIndex}
                  disabled={indexing}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--nx-border)] hover:bg-white/5 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${indexing ? 'animate-spin' : ''}`} />
                  <span>{indexing ? 'Indexing…' : 'Rebuild Index'}</span>
                </button>
              </div>

              {/* Source filter chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {SEARCH_SOURCES.map((src) => {
                  const count = searchSourceCounts[src.id] || 0;
                  const active = searchSource === src.id;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => {
                        setSearchSource(src.id);
                        setSearchActiveIdx(0);
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-all ${
                        active
                          ? 'nx-accent-bg border-transparent'
                          : 'border-[var(--nx-border)] nx-text-muted hover:bg-white/5'
                      }`}
                    >
                      {src.label}
                      {searchQ.trim() ? ` (${count})` : ''}
                    </button>
                  );
                })}
              </div>

              {searchLoading && (
                <div className="text-[11px] text-sky-400 px-1">Checking server for older matches…</div>
              )}

              {/* Results */}
              {searchQ.trim() ? (
                filteredSearchDocs.length > 0 ? (
                  <div className="space-y-1.5">
                    {filteredSearchDocs.map((doc, idx) => (
                      <button
                        key={doc.key}
                        type="button"
                        onMouseEnter={() => setSearchActiveIdx(idx)}
                        onClick={() => openSearchDoc(doc)}
                        className={`w-full text-left rounded-2xl border p-3 transition-all ${
                          idx === searchActiveIdx
                            ? 'border-sky-400 bg-sky-500/12 shadow-xs'
                            : 'border-[var(--nx-border)] nx-card hover:border-sky-400/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-sm font-semibold truncate">
                            <HighlightText text={doc.title} query={searchQ} />
                          </div>
                          <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-white/10 nx-text-muted shrink-0">
                            {doc.source}
                          </span>
                        </div>
                        {doc.subtitle && (
                          <div className="text-[11px] nx-text-muted truncate mt-0.5">
                            <HighlightText text={doc.subtitle} query={searchQ} />
                          </div>
                        )}
                        {doc.body && (
                          <div className="text-xs opacity-80 truncate mt-1">
                            <HighlightText text={doc.body} query={searchQ} />
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-center text-sm nx-text-muted py-12 rounded-2xl border border-dashed border-[var(--nx-border)]">
                    No matches for “{searchQ}”{searchSource !== 'all' ? ` in ${searchSource}` : ''}.
                  </div>
                )
              ) : (
                <div className="text-center text-xs nx-text-muted py-10 space-y-1.5">
                  <div>Type to search instantly offline with typo tolerance & prefix matching.</div>
                  <div className="opacity-75">Use <kbd className="px-1.5 py-0.5 rounded bg-white/10">↑</kbd> <kbd className="px-1.5 py-0.5 rounded bg-white/10">↓</kbd> to navigate, <kbd className="px-1.5 py-0.5 rounded bg-white/10">Enter</kbd> to open.</div>
                </div>
              )}
            </div>
          )}

          {/* === NEXNOTE (Part 2: Offline-First Rich Markdown Planning & Research) === */}
          {activeMod === 'notes' && (
            <div className="space-y-3 h-full">
              {/* Top Utility Bar */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => startNewNote(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Note
                  </button>
                  <button type="button" onClick={() => startNewNote('update')} className="px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] text-[11px] font-semibold hover:bg-white/5">+ Update Plan</button>
                  <button type="button" onClick={() => startNewNote('research')} className="px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] text-[11px] font-semibold hover:bg-white/5">+ Research</button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex rounded-xl border border-[var(--nx-border)] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setNoteViewMode('list')}
                      className={`px-2.5 py-1 rounded-lg font-semibold ${noteViewMode === 'list' ? 'nx-accent-bg' : 'nx-text-muted'}`}
                    >
                      List
                    </button>
                    <button
                      type="button"
                      onClick={() => setNoteViewMode('board')}
                      className={`px-2.5 py-1 rounded-lg font-semibold ${noteViewMode === 'board' ? 'nx-accent-bg' : 'nx-text-muted'}`}
                    >
                      Board
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={loadNotes}
                    disabled={syncingNotes}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
                      pendingNoteCount > 0 ? 'border-amber-400/50 text-amber-300 bg-amber-500/10' : 'border-[var(--nx-border)] nx-text-muted'
                    }`}
                    title="Sync local offline queue with server"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingNotes ? 'animate-spin' : ''}`} />
                    <span>{pendingNoteCount > 0 ? `${pendingNoteCount} Pending` : 'Synced'}</span>
                  </button>
                  {notes.length > 0 && (
                    <button
                      type="button"
                      onClick={exportAllNotesMd}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] text-[11px] font-semibold hover:bg-white/5"
                      title="Export all notes as Obsidian/Joplin-compatible Markdown"
                    >
                      <Download className="h-3 w-3" /> All .md
                    </button>
                  )}
                </div>
              </div>

              {noteViewMode === 'board' ? (
                /* 5-Column App Update Planning Kanban Board */
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 overflow-x-auto pb-2">
                  {NOTE_STATUSES.map((col) => {
                    const colNotes = notes.filter((n) => n.status === col.id && (noteAppFilter === 'all' || n.appName === noteAppFilter));
                    return (
                      <div key={col.id} className="rounded-2xl border border-[var(--nx-border)] nx-surface p-2.5 space-y-2 min-h-[260px]">
                        <div className="flex items-center justify-between px-1">
                          <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${col.cls}`}>
                            {col.label}
                          </span>
                          <span className="text-[11px] nx-text-muted">{colNotes.length}</span>
                        </div>
                        <div className="space-y-1.5">
                          {colNotes.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                openNote(n);
                                setNoteViewMode('list');
                              }}
                              className="w-full text-left rounded-xl border border-[var(--nx-border)] nx-card p-2.5 hover:border-sky-400/50 transition-colors"
                            >
                              <div className="text-xs font-bold truncate">{n.title}</div>
                              <div className="text-[10px] nx-text-muted mt-1 flex items-center justify-between">
                                <span>{n.appName}</span>
                                {n.syncState && n.syncState !== 'synced' && <span className="text-amber-400">●</span>}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[520px]">
                  {/* Sidebar List */}
                  <div className="lg:col-span-4 flex flex-col gap-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={noteAppFilter}
                        onChange={(e) => setNoteAppFilter(e.target.value)}
                        className="rounded-xl border border-[var(--nx-border)] nx-surface px-2.5 py-1.5 text-xs outline-none"
                      >
                        <option value="all">All Apps</option>
                        {APP_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                      </select>
                      <select
                        value={noteStatusFilter}
                        onChange={(e) => setNoteStatusFilter(e.target.value)}
                        className="rounded-xl border border-[var(--nx-border)] nx-surface px-2.5 py-1.5 text-xs outline-none"
                      >
                        <option value="all">All Statuses</option>
                        {NOTE_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                    </div>

                    <div className="space-y-1.5 overflow-y-auto max-h-[62vh] pr-1">
                      {notesLoading && <div className="text-xs nx-text-muted p-2">Loading offline notes…</div>}
                      {!notesLoading && filteredNotes.length === 0 && (
                        <div className="text-xs nx-text-muted p-4 rounded-2xl border border-dashed border-[var(--nx-border)] text-center">
                          No notes yet. Click <strong>+ Update Plan</strong> or <strong>+ Research</strong> to start offline.
                        </div>
                      )}
                      {filteredNotes.map((n) => {
                        const st = NOTE_STATUSES.find((s) => s.id === n.status) || NOTE_STATUSES[0];
                        const selected = selectedNoteId === n.id;
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => openNote(n)}
                            className={`w-full text-left p-3 rounded-2xl border transition-all ${
                              selected ? 'border-sky-400 bg-sky-500/10' : 'border-[var(--nx-border)] nx-card'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold truncate flex items-center gap-1">
                                {n.pinned && <Pin className="h-3 w-3 text-amber-400 shrink-0" />}
                                {n.title}
                              </span>
                              <span className={`text-[9px] px-1.5 py-0.5 rounded-full border shrink-0 ${st.cls}`}>{st.label}</span>
                            </div>
                            <div className="text-[11px] nx-text-muted mt-1 flex items-center justify-between gap-2">
                              <span>{n.appName} • {n.folder}</span>
                              {n.syncState && n.syncState !== 'synced' && (
                                <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300">Pending</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Rich Offline Markdown Editor */}
                  <div className="lg:col-span-8 flex flex-col rounded-3xl border border-[var(--nx-border)] nx-surface p-4 space-y-2.5 min-h-[480px]">
                    {!noteDraft ? (
                      <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 nx-text-muted">
                        <Sparkles className="h-7 w-7 opacity-60" />
                        <div className="text-sm font-semibold">Offline-First Planning & Research Desk</div>
                        <div className="text-xs max-w-sm">
                          Works 100% offline in IndexedDB with Obsidian-style <code>[[wikilinks]]</code>, checklists, split preview, and Markdown export.
                        </div>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button type="button" onClick={() => startNewNote('update')} className="px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-semibold hover:border-sky-400">Update Plan</button>
                          <button type="button" onClick={() => startNewNote('research')} className="px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-semibold hover:border-sky-400">Research Brief</button>
                          <button type="button" onClick={() => startNewNote('spec')} className="px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-semibold hover:border-sky-400">Feature Spec</button>
                          <button type="button" onClick={() => startNewNote('changelog')} className="px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-semibold hover:border-sky-400">Changelog</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            value={noteDraft.title}
                            onChange={(e) => setNoteDraft((d) => ({ ...d, title: e.target.value }))}
                            placeholder="Note title…"
                            className="flex-1 min-w-[160px] text-base font-bold bg-transparent border-b border-[var(--nx-border)] pb-1 outline-none focus:border-sky-400"
                          />
                          <button
                            type="button"
                            onClick={() => setNoteDraft((d) => ({ ...d, pinned: !d.pinned }))}
                            className={`p-1.5 rounded-xl border ${noteDraft.pinned ? 'border-amber-400 text-amber-400 bg-amber-400/10' : 'border-[var(--nx-border)] nx-text-muted'}`}
                            title="Pin note"
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                          <div className="inline-flex rounded-xl border border-[var(--nx-border)] p-0.5 text-[11px]">
                            {['edit', 'split', 'preview'].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setNoteEditorMode(m)}
                                className={`px-2 py-1 rounded-lg font-semibold capitalize ${noteEditorMode === m ? 'nx-accent-bg' : 'nx-text-muted'}`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                          <button type="button" onClick={exportSingleNoteMd} className="p-1.5 rounded-xl border border-[var(--nx-border)] hover:bg-white/5" title="Download as .md">
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={saveNote}
                            disabled={savingNote}
                            className="px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
                          >
                            {savingNote ? 'Saving…' : 'Save'}
                          </button>
                          {selectedNoteId && selectedNoteId !== '__new__' && (
                            <button
                              type="button"
                              onClick={() => deleteNote(selectedNoteId)}
                              className="p-1.5 rounded-xl border border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
                              title="Delete note"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <select
                            value={noteDraft.appName}
                            onChange={(e) => setNoteDraft((d) => ({ ...d, appName: e.target.value }))}
                            className="rounded-xl border border-[var(--nx-border)] nx-subtle px-2.5 py-1.5 text-xs outline-none"
                          >
                            {APP_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
                          </select>
                          <input
                            value={noteDraft.folder}
                            onChange={(e) => setNoteDraft((d) => ({ ...d, folder: e.target.value }))}
                            placeholder="Folder"
                            className="rounded-xl border border-[var(--nx-border)] nx-subtle px-2.5 py-1.5 text-xs outline-none"
                          />
                          <select
                            value={noteDraft.status}
                            onChange={(e) => setNoteDraft((d) => ({ ...d, status: e.target.value }))}
                            className="rounded-xl border border-[var(--nx-border)] nx-subtle px-2.5 py-1.5 text-xs outline-none"
                          >
                            {NOTE_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                          </select>
                          <div className="relative">
                            <Tag className="h-3 w-3 absolute left-2.5 top-1/2 -translate-y-1/2 nx-text-muted" />
                            <input
                              value={noteDraft.tags}
                              onChange={(e) => setNoteDraft((d) => ({ ...d, tags: e.target.value }))}
                              placeholder="tags, comma"
                              className="w-full rounded-xl border border-[var(--nx-border)] nx-subtle pl-7 pr-2 py-1.5 text-xs outline-none"
                            />
                          </div>
                        </div>

                        {/* Formatting Toolbar */}
                        {noteEditorMode !== 'preview' && (
                          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 text-[11px]">
                            {[
                              ['H1', '# '],
                              ['H2', '## '],
                              ['Bold', '**text**'],
                              ['Code', '`code`'],
                              ['Block', '```\n\n```'],
                              ['List', '- '],
                              ['Task', '- [ ] '],
                              ['Quote', '> '],
                              ['Table', '| Item | Notes |\n| --- | --- |\n|  |  |'],
                              ['[[Link]]', '[[Note Title]]']
                            ].map(([lbl, snip]) => (
                              <button
                                key={lbl}
                                type="button"
                                onClick={() => insertMdSnippet(snip)}
                                className="px-2 py-1 rounded-lg border border-[var(--nx-border)] hover:bg-white/10 font-semibold shrink-0"
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        )}

                        {noteMsg && <div className="text-[11px] font-semibold text-emerald-400">{noteMsg}</div>}

                        <div className={`flex-1 min-h-[280px] grid gap-3 ${noteEditorMode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
                          {noteEditorMode !== 'preview' && (
                            <textarea
                              value={noteDraft.content}
                              onChange={(e) => setNoteDraft((d) => ({ ...d, content: e.target.value }))}
                              placeholder="Write Markdown notes, plans, checklists (- [ ] task), [[wikilinks]], or research…"
                              className="w-full h-full min-h-[280px] rounded-2xl border border-[var(--nx-border)] nx-subtle p-3 text-sm font-mono outline-none resize-none leading-relaxed"
                            />
                          )}
                          {noteEditorMode !== 'edit' && (
                            <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3 overflow-y-auto min-h-[280px]">
                              <MarkdownPreview
                                text={noteDraft.content}
                                onToggleTaskLine={toggleTaskLine}
                                onOpenWikilink={openWikilinkTarget}
                              />
                            </div>
                          )}
                        </div>

                        {/* Footer stats & backlinks */}
                        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] nx-text-muted pt-1 border-t border-[var(--nx-border)]">
                          <div className="flex items-center gap-3">
                            <span>{noteStats.words} words</span>
                            <span>{noteStats.chars} chars</span>
                            {noteStats.totalTasks > 0 && (
                              <span className="text-emerald-400 font-semibold">
                                {noteStats.doneTasks}/{noteStats.totalTasks} tasks done
                              </span>
                            )}
                          </div>
                          {backlinks.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="opacity-70">Backlinks:</span>
                              {backlinks.map((bl) => (
                                <button
                                  key={bl.id}
                                  type="button"
                                  onClick={() => openNote(bl)}
                                  className="px-1.5 py-0.5 rounded bg-violet-500/15 text-[var(--nx-accent)] hover:bg-violet-500/25"
                                >
                                  [[{bl.title}]]
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* === NEXVAULT (Part 3: Offline E2EE Vault + Vaultwarden Integration) === */}
          {activeMod === 'vault' && (
            <div className="max-w-3xl mx-auto space-y-4">
              {/* Vaultwarden Self-Hosted Integration Banner */}
              <div className="rounded-2xl border border-indigo-400/30 bg-gradient-to-r from-indigo-500/12 via-sky-500/10 to-violet-500/12 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="nx-icon-luxe is-active h-8 w-8 rounded-xl">
                      <ShieldCheck className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold">Vaultwarden (Bitwarden-compatible)</div>
                      <div className="text-[11px] nx-text-muted truncate">
                        Full autofill, passkeys, TOTP & Android app via your Fedora container.
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowVwConfig((s) => !s)}
                      className="px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] text-[11px] font-semibold hover:bg-white/5"
                    >
                      {showVwConfig ? 'Hide URL' : 'Config'}
                    </button>
                    <a
                      href={vaultwardenUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl nx-accent-bg text-[11px] font-semibold"
                    >
                      Open Vaultwarden ↗
                    </a>
                  </div>
                </div>
                {showVwConfig && (
                  <div className="flex gap-2">
                    <input
                      value={vaultwardenUrl}
                      onChange={(e) => {
                        setVaultwardenUrl(e.target.value);
                        try { localStorage.setItem('nexeco_vaultwarden_url', e.target.value); } catch {}
                      }}
                      placeholder="https://fedora.tailb01a30.ts.net:8443/vault/"
                      className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-1.5 text-xs outline-none"
                    />
                  </div>
                )}
              </div>

              {!vaultUnlocked ? (
                <form onSubmit={unlockVault} className="rounded-3xl border border-[var(--nx-border)] nx-surface p-6 max-w-md mx-auto space-y-4 text-center">
                  <span className="nx-icon-luxe is-active h-12 w-12 rounded-2xl mx-auto">
                    <Lock className="h-6 w-6" />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold">Unlock Offline E2EE NexVault</h2>
                    <p className="text-xs nx-text-muted mt-1">
                      Encrypted blobs stay cached locally (AES-256-GCM). Works even when Fedora & Wi-Fi are offline.
                    </p>
                  </div>
                  <input
                    type="password"
                    value={vaultInputPass}
                    onChange={(e) => setVaultInputPass(e.target.value)}
                    placeholder="Vault master passphrase"
                    className="w-full px-4 py-2.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-sm outline-none focus:border-sky-400"
                  />
                  {vaultMsg && <div className="text-xs text-rose-400">{vaultMsg}</div>}
                  <button type="submit" className="w-full py-2.5 rounded-xl nx-accent-bg text-sm font-bold">
                    Unlock Vault
                  </button>
                </form>
              ) : (
                <>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setVaultEditing({ category: 'password', label: '', username: '', url: '', secret: '' })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl nx-accent-bg text-xs font-semibold"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Secret
                      </button>
                      <select
                        value={vaultCatFilter}
                        onChange={(e) => setVaultCatFilter(e.target.value)}
                        className="rounded-xl border border-[var(--nx-border)] nx-surface px-2.5 py-2 text-xs outline-none"
                      >
                        <option value="all">All Categories</option>
                        {VAULT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                      </select>
                      <select
                        value={vaultAutoLockMin}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setVaultAutoLockMin(v);
                          try { localStorage.setItem('nexeco_vault_autolock_min', String(v)); } catch {}
                        }}
                        className="rounded-xl border border-[var(--nx-border)] nx-surface px-2.5 py-2 text-xs outline-none"
                        title="Auto-lock idle timeout"
                      >
                        <option value={2}>Auto-lock: 2m</option>
                        <option value={5}>Auto-lock: 5m</option>
                        <option value={15}>Auto-lock: 15m</option>
                        <option value={0}>Auto-lock: Off</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={lockVault}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-semibold hover:bg-white/5"
                    >
                      <Unlock className="h-3.5 w-3.5 text-emerald-400" /> Lock
                    </button>
                  </div>

                  <input
                    value={vaultSearch}
                    onChange={(e) => setVaultSearch(e.target.value)}
                    placeholder="Filter secrets by label, username, or URL…"
                    className="w-full rounded-xl border border-[var(--nx-border)] nx-surface px-3.5 py-2 text-xs outline-none focus:border-sky-400"
                  />

                  {vaultMsg && <div className="text-xs font-semibold text-sky-400">{vaultMsg}</div>}

                  {vaultEditing && (
                    <div className="rounded-2xl border border-sky-400/40 nx-surface p-4 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          value={vaultEditing.label}
                          onChange={(e) => setVaultEditing((v) => ({ ...v, label: e.target.value }))}
                          placeholder="Label (e.g. Render API Key)"
                          className="rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none"
                        />
                        <select
                          value={vaultEditing.category}
                          onChange={(e) => setVaultEditing((v) => ({ ...v, category: e.target.value }))}
                          className="rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none"
                        >
                          {VAULT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                        </select>
                        <input
                          value={vaultEditing.username}
                          onChange={(e) => setVaultEditing((v) => ({ ...v, username: e.target.value }))}
                          placeholder="Username / Email (optional)"
                          className="rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none"
                        />
                        <input
                          value={vaultEditing.url}
                          onChange={(e) => setVaultEditing((v) => ({ ...v, url: e.target.value }))}
                          placeholder="URL (optional)"
                          className="rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none"
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          value={vaultEditing.secret}
                          onChange={(e) => setVaultEditing((v) => ({ ...v, secret: e.target.value }))}
                          placeholder="Secret value (encrypted before leaving browser)"
                          className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs font-mono outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setVaultEditing((v) => ({ ...v, secret: generatePassword(22) }))}
                          className="px-3 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-semibold hover:bg-white/5"
                          title="Generate strong password"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {vaultEditing.secret && (() => {
                        const st = getPasswordStrength(vaultEditing.secret);
                        return (
                          <div className="space-y-1">
                            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                              <div className={`h-full transition-all ${st.cls}`} style={{ width: `${st.pct}%` }} />
                            </div>
                            <div className="text-[10px] nx-text-muted">Strength: <strong>{st.label}</strong></div>
                          </div>
                        );
                      })()}
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setVaultEditing(null)} className="px-3 py-1.5 rounded-xl text-xs nx-text-muted">Cancel</button>
                        <button type="button" onClick={saveVaultItem} className="px-3.5 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold">Encrypt & Save</button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {vaultItems
                      .filter((i) => vaultCatFilter === 'all' || i.category === vaultCatFilter)
                      .filter((i) => {
                        const q = vaultSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          String(i.label || '').toLowerCase().includes(q) ||
                          String(i.username || '').toLowerCase().includes(q) ||
                          String(i.url || '').toLowerCase().includes(q)
                        );
                      })
                      .map((item) => {
                        const revealed = vaultPlainMap[item.id] !== undefined;
                        return (
                          <div key={item.id} className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold truncate">{item.label}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 nx-text-muted capitalize">{item.category.replace('_', ' ')}</span>
                              </div>
                              {(item.username || item.url) && (
                                <div className="text-[11px] nx-text-muted truncate mt-0.5">
                                  {item.username}{item.username && item.url ? ' · ' : ''}{item.url}
                                </div>
                              )}
                              {revealed && (
                                <div className="mt-1.5 px-2.5 py-1 rounded-lg bg-black/25 font-mono text-xs text-emerald-300 break-all">
                                  {vaultPlainMap[item.id]}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button type="button" onClick={() => revealVaultItem(item)} className="p-2 rounded-xl border border-[var(--nx-border)] hover:bg-white/5" title={revealed ? 'Hide' : 'Reveal'}>
                                {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const plain = vaultPlainMap[item.id] !== undefined ? vaultPlainMap[item.id] : await decryptSecret(item, vaultPassphrase);
                                    setVaultEditing({
                                      id: item.id,
                                      label: item.label || '',
                                      category: item.category || 'password',
                                      username: item.username || '',
                                      url: item.url || '',
                                      secret: plain
                                    });
                                  } catch {
                                    setVaultMsg('Wrong passphrase — cannot edit.');
                                  }
                                }}
                                className="px-2 py-2 rounded-xl border border-[var(--nx-border)] text-[10px] font-semibold hover:bg-white/5"
                                title="Edit secret"
                              >
                                Edit
                              </button>
                              <button type="button" onClick={() => copySecretWithAutoClear(item)} className="p-2 rounded-xl border border-[var(--nx-border)] hover:bg-white/5" title="Copy secret (auto-clears in 15s)">
                                {copiedId === item.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                              </button>
                              <button type="button" onClick={() => deleteVaultItem(item.id)} className="p-2 rounded-xl border border-rose-500/20 text-rose-400 hover:bg-rose-500/10" title="Delete">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* === NEXBACKUPS (Part 4: SHA-256 Snapshots, JSON Restore, Prune & Backrest/Restic) === */}
          {activeMod === 'backups' && (
            <div className="max-w-3xl mx-auto space-y-4">
              {/* Backrest (Restic Web UI) Launcher Card */}
              <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-r from-emerald-500/12 via-sky-500/10 to-indigo-500/12 p-3.5 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="nx-icon-luxe is-active h-8 w-8 rounded-xl">
                    <Archive className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold">Backrest (Restic Web UI & Scheduler)</div>
                    <div className="text-[11px] nx-text-muted truncate">
                      Encrypted, deduplicated scheduled backups of Fedora & databases.
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    value={backrestUrl}
                    onChange={(e) => {
                      setBackrestUrl(e.target.value);
                      try { localStorage.setItem('nexeco_backrest_url', e.target.value); } catch {}
                    }}
                    className="hidden sm:block w-48 rounded-xl border border-[var(--nx-border)] nx-subtle px-2.5 py-1.5 text-[11px] outline-none"
                    title="Backrest URL"
                  />
                  <a
                    href={backrestUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-xl nx-accent-bg text-[11px] font-semibold"
                  >
                    Open Backrest ↗
                  </a>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--nx-border)] nx-surface p-4 flex flex-col sm:flex-row gap-2">
                <input
                  value={backupLabel}
                  onChange={(e) => setBackupLabel(e.target.value)}
                  placeholder="Optional snapshot label (e.g. Before v7 update)"
                  className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={createBackup}
                  disabled={backupBusy}
                  className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold shrink-0 disabled:opacity-50"
                >
                  {backupBusy ? 'Working…' : 'Create Snapshot'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs font-semibold hover:bg-white/5">
                  <Download className="h-3.5 w-3.5 rotate-180 text-sky-400" />
                  <span>Upload & Restore .json</span>
                  <input type="file" accept="application/json,.json" onChange={handleImportBackupJson} className="hidden" />
                </label>
                {backups.length > 5 && (
                  <button
                    type="button"
                    onClick={() => pruneBackups(5)}
                    disabled={backupBusy}
                    className="px-3 py-1.5 rounded-xl border border-amber-500/35 text-amber-300 text-xs font-semibold hover:bg-amber-500/10"
                  >
                    Keep Latest 5 (Prune)
                  </button>
                )}
              </div>

              {backupMsg && <div className="text-xs font-semibold text-emerald-400">{backupMsg}</div>}

              <div className="space-y-2">
                {backups.length === 0 && (
                  <div className="text-center text-xs nx-text-muted py-10">No backups saved yet.</div>
                )}
                {backups.map((b) => (
                  <div key={b.id} className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold truncate">{b.label}</span>
                        {b.checksumSha256 && (
                          <span
                            title={`SHA-256: ${b.checksumSha256}`}
                            className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25"
                          >
                            sha256:{String(b.checksumSha256).slice(0, 8)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] nx-text-muted flex items-center gap-2 mt-0.5 flex-wrap">
                        <Clock className="h-3 w-3" />
                        <span>{new Date(b.createdAt).toLocaleString()}</span>
                        <span>•</span>
                        <span>{b.noteCount} notes · {b.vaultCount} vault · {formatBytes(b.sizeBytes)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={resolveApiUrl(`/api/nexeco/backups/${b.id}/download`)}
                        className="p-2 rounded-xl border border-[var(--nx-border)] hover:bg-white/5"
                        title="Download JSON"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <button type="button" onClick={() => restoreBackup(b.id)} className="p-2 rounded-xl border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10" title="Restore snapshot">
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => deleteBackup(b.id)} className="p-2 rounded-xl border border-rose-500/20 text-rose-400 hover:bg-rose-500/10" title="Delete snapshot">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* === NEXCACHE (Part 5: Deep IndexedDB Inspector, Offline Pinning & Safe Trim) === */}
          {activeMod === 'cache' && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4">
                  <div className="text-[11px] nx-text-muted">Browser Storage Used</div>
                  <div className="text-xl font-bold mt-1">{formatBytes(cacheInfo.usage)}</div>
                  <div className="text-[11px] nx-text-muted">of {formatBytes(cacheInfo.quota)} quota</div>
                </div>
                <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4">
                  <div className="text-[11px] nx-text-muted">IndexedDB / LocalStorage</div>
                  <div className="text-xl font-bold mt-1">{cacheInfo.idbs.length} DBs</div>
                  <div className="text-[11px] nx-text-muted">{formatBytes(cacheInfo.localBytes)} across {cacheInfo.localKeys} keys</div>
                </div>
                <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-4">
                  <div className="text-[11px] nx-text-muted">Service Worker Caches</div>
                  <div className="text-xl font-bold mt-1">{cacheInfo.buckets.length}</div>
                  <div className="text-[11px] nx-text-muted">offline buckets</div>
                </div>
              </div>

              {/* Offline Pinning & Cap Preferences */}
              <div className="rounded-2xl border border-[var(--nx-border)] nx-surface p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs font-bold uppercase tracking-wider nx-text-muted">Offline Pinning & Cap</div>
                  <select
                    value={cachePrefs.capMb}
                    onChange={(e) => updateCachePref({ capMb: Number(e.target.value) })}
                    className="rounded-xl border border-[var(--nx-border)] nx-subtle px-2.5 py-1 text-[11px] outline-none"
                  >
                    <option value={150}>Cap: 150 MB</option>
                    <option value={250}>Cap: 250 MB</option>
                    <option value={400}>Cap: 400 MB</option>
                    <option value={0}>Cap: Unlimited</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    ['pinSearch', 'Pin NexSearch Index'],
                    ['pinNotes', 'Pin NexNote Offline'],
                    ['pinVault', 'Pin Encrypted Vault']
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => updateCachePref({ [key]: !cachePrefs[key] })}
                      className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between transition-all ${
                        cachePrefs[key]
                          ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                          : 'border-[var(--nx-border)] nx-text-muted'
                      }`}
                    >
                      <span>{label}</span>
                      <span>{cachePrefs[key] ? 'ON' : 'OFF'}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button type="button" onClick={scanCache} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--nx-border)] text-xs font-semibold">
                  <RefreshCw className="h-3.5 w-3.5" /> Rescan
                </button>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={safeTrimCache} className="px-3 py-2 rounded-xl border border-amber-400/40 bg-amber-500/12 text-amber-300 text-xs font-semibold">
                    Safe Trim
                  </button>
                  <button type="button" onClick={clearAllCaches} className="px-3 py-2 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 text-xs font-semibold">
                    Clear All SW Caches
                  </button>
                </div>
              </div>
              {cacheMsg && <div className="text-xs font-semibold text-emerald-400">{cacheMsg}</div>}

              {/* IndexedDB Inspector */}
              {cacheInfo.idbs.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider nx-text-muted px-1">IndexedDB Databases</div>
                  {cacheInfo.idbs.map((db) => (
                    <div key={db.name} className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{db.name}</div>
                        <div className="text-[11px] nx-text-muted">schema v{db.version}{db.name === 'nexeco_notes_v1' && pendingNoteCount > 0 ? ` · ${pendingNoteCount} pending` : ''}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => clearIndexedDbByName(db.name)}
                        className="px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs hover:border-rose-400 hover:text-rose-400"
                      >
                        Delete DB
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Service Worker Buckets */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider nx-text-muted px-1">Service Worker Cache Buckets</div>
                {cacheInfo.buckets.map((b) => (
                  <div key={b.name} className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{b.name}</div>
                      <div className="text-[11px] nx-text-muted">{b.count} cached entries</div>
                    </div>
                    <button type="button" onClick={() => clearCacheBucket(b.name)} className="px-3 py-1.5 rounded-xl border border-[var(--nx-border)] text-xs hover:border-rose-400 hover:text-rose-400">
                      Clear
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* === NEXEXPO === */}
          {activeMod === 'export' && (
            <div className="max-w-3xl mx-auto space-y-4">
              {exportMsg && <div className="text-xs font-semibold text-sky-400">{exportMsg}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { scope: 'all', title: 'Full Ecosystem Bundle', desc: 'Notes, encrypted vault, chat, journal, memories & playlists.' },
                  { scope: 'notes', title: 'NexNote Export', desc: 'All update plans, research briefs, and markdown notes.' },
                  { scope: 'vault', title: 'NexVault (Encrypted)', desc: 'Zero-knowledge AES-256-GCM blobs safe to archive anywhere.' },
                  { scope: 'messages', title: 'Chat Messages', desc: 'Up to 2,000 non-deleted, non-expired messages.' },
                  { scope: 'journal', title: 'Journal Entries', desc: 'All saved journal entries as portable JSON.' },
                  { scope: 'memories', title: 'Memories Metadata', desc: 'Memory titles, captions, and dates.' },
                  { scope: 'playlists', title: 'Music Playlists', desc: 'Playlist names and descriptions.' }
                ].map((opt) => (
                  <button
                    key={opt.scope}
                    type="button"
                    onClick={() => downloadExport(opt.scope)}
                    className="text-left rounded-2xl border border-[var(--nx-border)] nx-card p-4 hover:border-sky-400/60 transition-all flex items-start justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold">{opt.title}</div>
                      <div className="text-xs nx-text-muted mt-1">{opt.desc}</div>
                    </div>
                    <span className="nx-icon-luxe h-8 w-8 rounded-xl shrink-0">
                      <Download className="h-4 w-4" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
