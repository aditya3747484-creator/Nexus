import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Images,
  Upload,
  Search,
  Trash2,
  Download,
  Copy,
  Check,
  Heart,
  X,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Folder,
  FolderPlus,
  RefreshCw,
  Grid2X2,
  LayoutGrid,
  SlidersHorizontal,
  ArrowLeft,
  Loader2,
  ClipboardCheck,
  Lock,
  Unlock,
  ShieldCheck,
  Eye,
  EyeOff,
  Play,
  Film,
  AlertTriangle,
  FileText,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCcw
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { resolveAuthMediaUrl } from '../utils/serverConfig.js';
import {
  copyNexusImage,
  fetchNexusImageAsFile,
  getCopiedNexusImage
} from '../utils/nexusImageClipboard.js';

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|heic|svg)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg|mkv|avi|3gp)$/i;
const PDF_EXT_RE = /\.pdf$/i;

function isPdfFileOrMeta(mimeType, name) {
  const mime = String(mimeType || '').toLowerCase();
  if (mime === 'application/pdf') return true;
  return PDF_EXT_RE.test(String(name || ''));
}
const SVG_RE = /\.svg$/i;
const MAX_DIRECT_UPLOAD_BYTES = 3 * 1024 * 1024; // Compress non-GIF images larger than 3 MB
const VIDEO_SPEEDS = [0.5, 1, 1.25, 1.5, 2];
const FOLDER_TAG_RE = /^\[folder:([^\]]+)\]\s*/i;
const B2_CUSTOM_FOLDERS_KEY = 'nexus_gallery_b2_folders';

function parseFolderFromNotes(notes) {
  const m = String(notes || '').match(FOLDER_TAG_RE);
  return m ? m[1].trim() : '';
}

function setFolderInNotes(notes, folderName) {
  const cleanNotes = String(notes || '').replace(FOLDER_TAG_RE, '').trim();
  const cleanFolder = String(folderName || '').replace(/[\[\]]+/g, '').trim().slice(0, 48);
  if (!cleanFolder) return cleanNotes;
  return cleanNotes ? `[folder:${cleanFolder}] ${cleanNotes}` : `[folder:${cleanFolder}]`;
}

function readSavedB2Folders() {
  try {
    const raw = JSON.parse(localStorage.getItem(B2_CUSTOM_FOLDERS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((f) => typeof f === 'string' && f.trim()) : [];
  } catch {
    return [];
  }
}

function isVideoFileOrMeta(mimeType, name, category) {
  if (category === 'video') return true;
  const mime = String(mimeType || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  return VIDEO_EXT_RE.test(String(name || ''));
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function compressImageForUpload(file, maxDim = 2048, quality = 0.88) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const longest = Math.max(img.width, img.height) || 1;
      const scale = Math.min(1, maxDim / longest);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const safeName = (file.name || 'photo.jpg').replace(/\.[^/.]+$/, '') + '.jpg';
      resolve({ fileName: safeName, mimeType: 'image/jpeg', dataBase64: base64 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Could not process "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

async function prepareMediaForUpload(file) {
  const name = file.name || 'media.bin';
  const mime = String(file.type || '').toLowerCase();
  if (mime === 'image/svg+xml' || SVG_RE.test(name)) {
    throw new Error('SVG files are blocked for security. Please upload PNG, JPG, WebP, GIF, or videos.');
  }
  const isPdf = isPdfFileOrMeta(mime, name);
  const isVideo = !isPdf && isVideoFileOrMeta(mime, name);
  const isGif = mime === 'image/gif' || /\.gif$/i.test(name);
  if (!isPdf && !isVideo && !isGif && file.size > MAX_DIRECT_UPLOAD_BYTES) {
    try {
      return await compressImageForUpload(file, 2048, 0.88);
    } catch {
      // Fallback to raw file if browser canvas cannot decode format (e.g., HEIC)
    }
  }
  const dataBase64 = await fileToBase64(file);
  return {
    fileName: name,
    mimeType: file.type || (isPdf ? 'application/pdf' : isVideo ? 'video/mp4' : 'image/jpeg'),
    dataBase64
  };
}

function compressForMemory(file) {
  return compressImageForUpload(file, 1600, 0.85).then((res) => ({
    mimeType: res.mimeType,
    imageBase64: res.dataBase64
  }));
}

const thumbBlobCache = new Map();

function CloudThumbImg({ src, alt, className }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);

  return (
    <div className="relative w-full h-full bg-zinc-900/80 overflow-hidden">
      {!loaded && !failed && (
        <div className="absolute inset-0 bg-gradient-to-br from-white/[0.04] via-white/[0.09] to-white/[0.04] animate-pulse" />
      )}
      {failed || !src ? (
        <div className="absolute inset-0 flex items-center justify-center text-zinc-500">
          <Images className="h-5 w-5 opacity-50" />
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          decoding="async"
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setFailed(true);
            setLoaded(true);
          }}
          className={className || 'w-full h-full object-cover'}
        />
      )}
    </div>
  );
}

function formatTimelineBucket(iso) {
  if (!iso) return { key: 'undated', label: 'Earlier' };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { key: 'undated', label: 'Earlier' };
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfItem = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((startOfToday.getTime() - startOfItem.getTime()) / 86400000);
  if (diffDays === 0) return { key: 'today', label: 'Today' };
  if (diffDays === 1) return { key: 'yesterday', label: 'Yesterday' };
  if (diffDays > 1 && diffDays < 7) return { key: 'this_week', label: 'This Week' };
  const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const label = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return { key: monthKey, label };
}

export default function GalleryView({ currentUser, onBack }) {
  const lockStorageKey = `nexus_gallery_lock_${currentUser?.id || 'default'}`;

  const [lockEnabled, setLockEnabled] = useState(() => {
    try {
      return localStorage.getItem(`nexus_gallery_lock_${currentUser?.id || 'default'}`) === '1';
    } catch {
      return false;
    }
  });
  const [unlocked, setUnlocked] = useState(() => {
    try {
      return localStorage.getItem(`nexus_gallery_lock_${currentUser?.id || 'default'}`) !== '1';
    } catch {
      return true;
    }
  });
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockShowPw, setUnlockShowPw] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  const [source, setSource] = useState('b2'); // 'b2' | 'nextcloud'
  const [mediaFilter, setMediaFilter] = useState('all'); // 'all' | 'image' | 'video'
  const [b2Files, setB2Files] = useState([]);
  const [b2Stats, setB2Stats] = useState(null);
  const [b2Configured, setB2Configured] = useState(true);
  const [b2ActiveFolder, setB2ActiveFolder] = useState('__all__'); // '__all__' | '__unfiled__' | folderName
  const [b2CustomFolders, setB2CustomFolders] = useState(() => readSavedB2Folders());
  const [showNewB2Folder, setShowNewB2Folder] = useState(false);
  const [newB2FolderName, setNewB2FolderName] = useState('');
  const [movingFolder, setMovingFolder] = useState(false);

  const [ncConfigured, setNcConfigured] = useState(false);
  const [ncPath, setNcPath] = useState('/');
  const [ncFolders, setNcFolders] = useState([]);
  const [ncMedia, setNcMedia] = useState([]);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'oldest' | 'name'
  const [density, setDensity] = useState('normal'); // 'normal' | 'large'
  const [viewMode, setViewMode] = useState('timeline'); // 'timeline' | 'grid'
  const favStorageKey = `nexus_gallery_favs_${currentUser?.id || 'default'}`;
  const [favoriteIds, setFavoriteIds] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(`nexus_gallery_favs_${currentUser?.id || 'default'}`) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });
  const toggleFavorite = useCallback((id) => {
    setFavoriteIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(favStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [favStorageKey]);
  const favSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const albumsStorageKey = `nexus_gallery_albums_${currentUser?.id || 'default'}`;
  const [albums, setAlbums] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(`nexus_gallery_albums_${currentUser?.id || 'default'}`) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  });
  const [activeAlbumId, setActiveAlbumId] = useState('__all__');
  const [showMobileControls, setShowMobileControls] = useState(false);
  const [showNewAlbum, setShowNewAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');

  const persistAlbums = useCallback((next) => {
    setAlbums(next);
    try {
      localStorage.setItem(albumsStorageKey, JSON.stringify(next));
    } catch {}
  }, [albumsStorageKey]);

  const handleCreateAlbum = useCallback((e) => {
    e?.preventDefault();
    const name = newAlbumName.trim();
    if (!name) return;
    const id = `alb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    persistAlbums([...albums, { id, name, itemIds: [], createdAt: new Date().toISOString() }]);
    setNewAlbumName('');
    setShowNewAlbum(false);
    setActiveAlbumId(id);
  }, [newAlbumName, albums, persistAlbums]);

  const handleDeleteAlbum = useCallback((albumId) => {
    persistAlbums(albums.filter((a) => a.id !== albumId));
    if (activeAlbumId === albumId) setActiveAlbumId('__all__');
  }, [albums, activeAlbumId, persistAlbums]);

  const toggleItemInAlbum = useCallback((albumId, itemId) => {
    persistAlbums(
      albums.map((a) => {
        if (a.id !== albumId) return a;
        const ids = Array.isArray(a.itemIds) ? a.itemIds : [];
        const has = ids.includes(itemId);
        return { ...a, itemIds: has ? ids.filter((x) => x !== itemId) : [...ids, itemId] };
      })
    );
  }, [albums, persistAlbums]);

  const activeAlbum = useMemo(
    () => (activeAlbumId === '__all__' ? null : albums.find((a) => a.id === activeAlbumId) || null),
    [albums, activeAlbumId]
  );
  const [dragActive, setDragActive] = useState(false);

  const [lightboxIdx, setLightboxIdx] = useState(null);
  const [videoSpeed, setVideoSpeed] = useState(1);
  const [videoPlayError, setVideoPlayError] = useState(false);
  const [videoRetryKey, setVideoRetryKey] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panStartRef = useRef(null);
  const swipeStartRef = useRef(null);
  const pinchDistRef = useRef(null);
  const [copiedId, setCopiedId] = useState(null);
  const [lastCopied, setLastCopied] = useState(() => getCopiedNexusImage());

  const [memoryModalItem, setMemoryModalItem] = useState(null);
  const [memTitle, setMemTitle] = useState('');
  const [memCaption, setMemCaption] = useState('');
  const [memDate, setMemDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [memSaving, setMemSaving] = useState(false);

  const fileInputRef = useRef(null);
  const dragCounterRef = useRef(0);
  const videoRef = useRef(null);

  // Re-sync lock state when account changes
  useEffect(() => {
    try {
      const enabled = localStorage.getItem(lockStorageKey) === '1';
      setLockEnabled(enabled);
      setUnlocked(!enabled);
    } catch {
      setLockEnabled(false);
      setUnlocked(true);
    }
  }, [lockStorageKey]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2800);
  }, []);

  useEffect(() => {
    const onCopied = (e) => setLastCopied(e?.detail || null);
    window.addEventListener('nexus-image-copied', onCopied);
    return () => window.removeEventListener('nexus-image-copied', onCopied);
  }, []);

  // Reset drag overlay cleanly if drag finishes outside the drop area
  useEffect(() => {
    const resetDrag = () => {
      dragCounterRef.current = 0;
      setDragActive(false);
    };
    window.addEventListener('dragend', resetDrag);
    window.addEventListener('drop', resetDrag);
    return () => {
      window.removeEventListener('dragend', resetDrag);
      window.removeEventListener('drop', resetDrag);
    };
  }, []);

  const loadB2 = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/cloud-files?category=media&shared=1');
      setB2Configured(res?.configured !== false);
      setB2Files(Array.isArray(res?.files) ? res.files : []);
      setB2Stats(res?.stats || null);
    } catch (err) {
      setError(err?.message || 'Could not load photos & videos from Backblaze B2.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadNextcloud = useCallback(async (targetPath = ncPath) => {
    setLoading(true);
    setError('');
    try {
      const status = await apiFetch('/api/nextcloud/status').catch(() => ({ configured: false }));
      const ok = Boolean(status?.configured);
      setNcConfigured(ok);
      if (!ok) {
        setNcFolders([]);
        setNcMedia([]);
        return;
      }
      const res = await apiFetch(`/api/nextcloud/files?path=${encodeURIComponent(targetPath)}`);
      const items = Array.isArray(res?.items) ? res.items : [];
      const folders = items.filter((it) => it.isDirectory || it.type === 'directory' || it.isFolder);
      const media = items.filter((it) => {
        if (it.isDirectory || it.type === 'directory' || it.isFolder) return false;
        const mime = String(it.contentType || it.mimeType || '').toLowerCase();
        const name = it.name || it.displayName || '';
        return mime.startsWith('image/') || IMAGE_EXT_RE.test(name) || isVideoFileOrMeta(mime, name) || isPdfFileOrMeta(mime, name);
      });
      setNcFolders(folders);
      setNcMedia(media);
      setNcPath(res?.path || targetPath);
    } catch (err) {
      setError(err?.message || 'Could not load media from Nextcloud.');
    } finally {
      setLoading(false);
    }
  }, [ncPath]);

  useEffect(() => {
    if (!unlocked) return;
    if (source === 'b2') loadB2();
    else loadNextcloud(ncPath);
  }, [source, unlocked]);

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    const pw = unlockPassword;
    if (!pw || unlockBusy) return;
    setUnlockBusy(true);
    setUnlockError('');
    try {
      await apiFetch('/api/auth/verify-password', {
        method: 'POST',
        body: JSON.stringify({ password: pw })
      });
      setUnlockPassword('');
      setUnlocked(true);
      showToast('Gallery unlocked.');
    } catch (err) {
      setUnlockError(err?.message || 'Incorrect password. Please try again.');
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleToggleLockSetting = () => {
    const next = !lockEnabled;
    try {
      if (next) localStorage.setItem(lockStorageKey, '1');
      else localStorage.removeItem(lockStorageKey);
    } catch {
      // ignore storage errors
    }
    setLockEnabled(next);
    showToast(next ? 'Gallery Lock enabled using your account password.' : 'Gallery Lock turned off.');
  };

  const handleLockNow = () => {
    try {
      localStorage.setItem(lockStorageKey, '1');
    } catch {
      // ignore
    }
    setLockEnabled(true);
    setUnlocked(false);
    setLightboxIdx(null);
    setMemoryModalItem(null);
    setUnlockPassword('');
    setUnlockError('');
  };

  const normalizedItems = useMemo(() => {
    if (source === 'b2') {
      return b2Files.map((f) => {
        const isPdf = isPdfFileOrMeta(f.mimeType, f.fileName);
        const isVideo = !isPdf && isVideoFileOrMeta(f.mimeType, f.fileName, f.category);
        const mediaType = isPdf ? 'pdf' : isVideo ? 'video' : 'image';
        return {
          id: `b2:${f.id}`,
          rawId: f.id,
          source: 'b2',
          mediaType,
          name: f.fileName || (isPdf ? 'document.pdf' : isVideo ? 'video.mp4' : 'photo.jpg'),
          mimeType: f.mimeType || (isPdf ? 'application/pdf' : isVideo ? 'video/mp4' : 'image/jpeg'),
          sizeBytes: Number(f.sizeBytes || 0),
          createdAt: f.createdAt || null,
          downloadUrl: f.downloadUrl || `/api/cloud-files/${f.id}/download`,
          notes: f.notes || '',
          folder: parseFolderFromNotes(f.notes),
          isMine: f.isMine !== false
        };
      });
    }
    return ncMedia.map((it) => {
      const name = it.name || it.displayName || (it.path || '').split('/').pop() || 'media';
      const path = it.path || `${ncPath === '/' ? '' : ncPath}/${name}`;
      const mime = it.contentType || it.mimeType || '';
      const isPdf = isPdfFileOrMeta(mime, name);
      const isVideo = !isPdf && isVideoFileOrMeta(mime, name);
      const mediaType = isPdf ? 'pdf' : isVideo ? 'video' : 'image';
      return {
        id: `nc:${path}`,
        rawPath: path,
        source: 'nextcloud',
        mediaType,
        name,
        mimeType: mime || (isPdf ? 'application/pdf' : isVideo ? 'video/mp4' : 'image/jpeg'),
        sizeBytes: Number(it.size || it.contentLength || 0),
        createdAt: it.lastModified || null,
        downloadUrl: `/api/nextcloud/download?path=${encodeURIComponent(path)}`,
        notes: '',
        isMine: true
      };
    });
  }, [source, b2Files, ncMedia, ncPath]);

  const counts = useMemo(() => {
    let photos = 0;
    let videos = 0;
    let pdfs = 0;
    for (const it of normalizedItems) {
      if (it.mediaType === 'pdf') pdfs += 1;
      else if (it.mediaType === 'video') videos += 1;
      else photos += 1;
    }
    return { all: normalizedItems.length, image: photos, video: videos, pdf: pdfs };
  }, [normalizedItems]);

  const b2Folders = useMemo(() => {
    const map = new Map();
    for (const f of b2CustomFolders) {
      const clean = f.trim();
      if (clean && !map.has(clean)) map.set(clean, 0);
    }
    if (source === 'b2') {
      for (const it of normalizedItems) {
        if (it.folder) {
          map.set(it.folder, (map.get(it.folder) || 0) + 1);
        }
      }
    }
    return [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [b2CustomFolders, source, normalizedItems]);

  const b2UnfiledCount = useMemo(
    () => (source === 'b2' ? normalizedItems.filter((it) => !it.folder).length : 0),
    [source, normalizedItems]
  );

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = normalizedItems.filter((it) => {
      if (source === 'b2') {
        if (b2ActiveFolder === '__unfiled__' && it.folder) return false;
        if (b2ActiveFolder !== '__all__' && b2ActiveFolder !== '__unfiled__' && it.folder !== b2ActiveFolder) {
          return false;
        }
      }
      if (activeAlbum && !(Array.isArray(activeAlbum.itemIds) && activeAlbum.itemIds.includes(it.id))) return false;
      if (mediaFilter === 'favorites' && !favSet.has(it.id)) return false;
      if (mediaFilter !== 'all' && mediaFilter !== 'favorites' && it.mediaType !== mediaFilter) return false;
      if (!q) return true;
      const dateStr = it.createdAt ? new Date(it.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric', day: 'numeric' }).toLowerCase() : '';
      return (
        it.name.toLowerCase().includes(q) ||
        (it.notes || '').toLowerCase().includes(q) ||
        (it.folder || '').toLowerCase().includes(q) ||
        dateStr.includes(q)
      );
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return sortBy === 'oldest' ? ta - tb : tb - ta;
    });
  }, [normalizedItems, source, b2ActiveFolder, mediaFilter, search, sortBy, favSet, activeAlbum]);

  const favCount = useMemo(
    () => normalizedItems.filter((it) => favSet.has(it.id)).length,
    [normalizedItems, favSet]
  );

  const timelineGroups = useMemo(() => {
    const groups = [];
    const map = new Map();
    visibleItems.forEach((item, flatIdx) => {
      const { key, label } = formatTimelineBucket(item.createdAt);
      if (!map.has(key)) {
        const g = { key, label, entries: [] };
        map.set(key, g);
        groups.push(g);
      }
      map.get(key).entries.push({ item, flatIdx });
    });
    return groups;
  }, [visibleItems]);

  const activeItem = lightboxIdx !== null ? visibleItems[lightboxIdx] || null : null;

  // Reset zoom/pan & video error whenever changing active lightbox item
  useEffect(() => {
    setZoomScale(1);
    setPan({ x: 0, y: 0 });
    setVideoPlayError(false);
  }, [lightboxIdx]);

  const goPrevLightbox = useCallback(() => {
    setLightboxIdx((i) => (i === null || visibleItems.length <= 1 ? i : (i - 1 + visibleItems.length) % visibleItems.length));
  }, [visibleItems.length]);

  const goNextLightbox = useCallback(() => {
    setLightboxIdx((i) => (i === null || visibleItems.length <= 1 ? i : (i + 1) % visibleItems.length));
  }, [visibleItems.length]);

  // Keyboard navigation + zoom inside lightbox
  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowLeft') goPrevLightbox();
      else if (e.key === 'ArrowRight') goNextLightbox();
      else if (e.key === '+' || e.key === '=') setZoomScale((z) => Math.min(4, Number((z + 0.5).toFixed(2))));
      else if (e.key === '-') setZoomScale((z) => {
        const next = Math.max(1, Number((z - 0.5).toFixed(2)));
        if (next === 1) setPan({ x: 0, y: 0 });
        return next;
      });
      else if (e.key === '0') { setZoomScale(1); setPan({ x: 0, y: 0 }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, goPrevLightbox, goNextLightbox]);

  useEffect(() => {
    setVideoPlayError(false);
    setVideoSpeed(1);
  }, [activeItem?.id]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = videoSpeed;
    }
  }, [videoSpeed, activeItem?.id]);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowRight') setLightboxIdx((i) => (i + 1) % Math.max(1, visibleItems.length));
      else if (e.key === 'ArrowLeft') setLightboxIdx((i) => (i - 1 + Math.max(1, visibleItems.length)) % Math.max(1, visibleItems.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, visibleItems.length]);

  const handleUploadFiles = async (fileList) => {
    const allFiles = Array.from(fileList || []);
    const files = allFiles.filter(
      (f) => f.type.startsWith('image/') || IMAGE_EXT_RE.test(f.name) || isVideoFileOrMeta(f.type, f.name) || isPdfFileOrMeta(f.type, f.name)
    );
    if (!files.length) {
      if (allFiles.length > 0) {
        setError('Please drop or pick photos, videos, or PDFs (JPG, PNG, WebP, GIF, MP4, WebM, MOV, PDF).');
      }
      return;
    }
    if (uploading) return;
    setUploading(true);
    setError('');
    try {
      let okCount = 0;
      const failedMsgs = [];
      for (let i = 0; i < files.length; i += 1) {
        const f = files[i];
        const isVid = isVideoFileOrMeta(f.type, f.name) || isPdfFileOrMeta(f.type, f.name);
        setUploadProgress(
          `Uploading ${i + 1}/${files.length}: ${f.name}${!isVid && f.size > MAX_DIRECT_UPLOAD_BYTES ? ' (optimizing…)' : ''}`
        );
        try {
          const prepared = await prepareMediaForUpload(f);
          if (source === 'b2') {
            const targetFolder =
              b2ActiveFolder !== '__all__' && b2ActiveFolder !== '__unfiled__' ? b2ActiveFolder : '';
            await apiFetch('/api/cloud-files', {
              method: 'POST',
              body: JSON.stringify({
                fileName: prepared.fileName,
                mimeType: prepared.mimeType,
                dataBase64: prepared.dataBase64,
                notes: targetFolder ? setFolderInNotes('', targetFolder) : undefined
              })
            });
          } else {
            await apiFetch('/api/nextcloud/upload', {
              method: 'POST',
              body: JSON.stringify({
                path: ncPath,
                fileName: prepared.fileName,
                mimeType: prepared.mimeType,
                dataBase64: prepared.dataBase64
              })
            });
          }
          okCount += 1;
        } catch (fileErr) {
          failedMsgs.push(`${f.name}: ${fileErr?.message || 'Upload failed'}`);
        }
      }
      if (okCount > 0) {
        showToast(`Uploaded ${okCount} item${okCount === 1 ? '' : 's'}!`);
        if (source === 'b2') await loadB2();
        else await loadNextcloud(ncPath);
      }
      if (failedMsgs.length > 0) {
        setError(failedMsgs.join(' • '));
      }
    } catch (err) {
      setError(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadProgress('');
    }
  };

  const handleDelete = async (item) => {
    if (!item || item.isMine === false) return;
    if (!window.confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
    try {
      if (item.source === 'b2') {
        await apiFetch(`/api/cloud-files/${item.rawId}`, { method: 'DELETE' });
        setB2Files((prev) => prev.filter((f) => f.id !== item.rawId));
      } else {
        await apiFetch(`/api/nextcloud/files?path=${encodeURIComponent(item.rawPath)}`, {
          method: 'DELETE'
        });
        setNcMedia((prev) =>
          prev.filter((it) => (it.path || `${ncPath === '/' ? '' : ncPath}/${it.name}`) !== item.rawPath)
        );
      }
      setLightboxIdx(null);
      showToast(`${item.mediaType === 'pdf' ? 'PDF' : item.mediaType === 'video' ? 'Video' : 'Photo'} deleted.`);
    } catch (err) {
      setError(err?.message || 'Delete failed.');
    }
  };

  const handleCopyImage = async (item) => {
    try {
      const res = await copyNexusImage({
        name: item.name,
        mimeType: item.mimeType,
        downloadUrl: item.downloadUrl,
        source: item.source
      });
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 2000);
      showToast(
        res.systemCopied
          ? 'Copied! Paste into Memories or anywhere.'
          : 'Copied to Nexus Clipboard! Paste in Memories.'
      );
    } catch {
      setError('Could not copy this image.');
    }
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    try {
      await apiFetch('/api/nextcloud/folder', {
        method: 'POST',
        body: JSON.stringify({ path: ncPath, folderName: name })
      });
      setNewFolderName('');
      setShowNewFolder(false);
      await loadNextcloud(ncPath);
      showToast(`Folder "${name}" created.`);
    } catch (err) {
      setError(err?.message || 'Could not create folder.');
    }
  };

  const handleCreateB2Folder = (e) => {
    e.preventDefault();
    const clean = newB2FolderName.replace(/[\[\]]+/g, '').trim().slice(0, 48);
    if (!clean) return;
    setB2CustomFolders((prev) => {
      const next = prev.includes(clean) ? prev : [...prev, clean];
      try {
        localStorage.setItem(B2_CUSTOM_FOLDERS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setB2ActiveFolder(clean);
    setNewB2FolderName('');
    setShowNewB2Folder(false);
    setLightboxIdx(null);
    showToast(`Folder "${clean}" ready! Upload or move media into it.`);
  };

  const handleMoveToB2Folder = async (item, targetFolder) => {
    if (!item || item.source !== 'b2' || movingFolder) return;
    setMovingFolder(true);
    setError('');
    try {
      const nextNotes = setFolderInNotes(item.notes, targetFolder);
      const res = await apiFetch(`/api/cloud-files/${item.rawId}`, {
        method: 'PATCH',
        body: JSON.stringify({ notes: nextNotes })
      });
      const updatedNotes = res?.file?.notes ?? (nextNotes || null);
      setB2Files((prev) =>
        prev.map((f) => (f.id === item.rawId ? { ...f, notes: updatedNotes } : f))
      );
      showToast(targetFolder ? `Moved to "${targetFolder}".` : 'Removed from folder.');
    } catch (err) {
      setError(err?.message || 'Could not move item to folder.');
    } finally {
      setMovingFolder(false);
    }
  };

  const handleGoUpFolder = () => {
    if (ncPath === '/' || !ncPath) return;
    const parts = ncPath.split('/').filter(Boolean);
    parts.pop();
    const parent = parts.length ? `/${parts.join('/')}` : '/';
    loadNextcloud(parent);
  };

  const openSaveToMemory = (item) => {
    setMemoryModalItem(item);
    setMemTitle(item.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80));
    setMemCaption('');
    setMemDate(new Date().toISOString().slice(0, 10));
  };

  const handleSaveToMemory = async (e) => {
    e.preventDefault();
    if (!memoryModalItem || !memTitle.trim() || memSaving) return;
    setMemSaving(true);
    setError('');
    try {
      const file = await fetchNexusImageAsFile(memoryModalItem);
      const compressed = await compressForMemory(file);
      await apiFetch('/api/space/memories', {
        method: 'POST',
        body: JSON.stringify({
          title: memTitle.trim(),
          caption: memCaption.trim(),
          memoryDate: memDate,
          mimeType: compressed.mimeType,
          imageBase64: compressed.imageBase64
        })
      });
      setMemoryModalItem(null);
      showToast('Saved straight to Memories!');
    } catch (err) {
      setError(err?.message || 'Could not save to Memories.');
    } finally {
      setMemSaving(false);
    }
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files') || e.dataTransfer?.items?.length) {
      setDragActive(true);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setDragActive(false);
    const dropped = e.dataTransfer?.files;
    if (dropped && dropped.length > 0) {
      handleUploadFiles(dropped);
    }
  };

  const b2UsedPct = b2Stats?.freeTierBytes
    ? Math.min(100, Math.round(((b2Stats.totalB2Bytes || 0) / b2Stats.freeTierBytes) * 100))
    : 0;

  if (!unlocked) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 nx-bg">
        <form
          onSubmit={handleUnlockSubmit}
          className="w-full max-w-sm rounded-3xl nx-card border border-white/15 p-6 sm:p-7 space-y-5 shadow-2xl text-center"
        >
          <div className="h-14 w-14 rounded-2xl nx-accent-pill border border-white/15 flex items-center justify-center mx-auto">
            <Lock className="h-7 w-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold tracking-tight">Gallery Locked</h2>
            <p className="text-xs nx-text-muted">
              Enter your Nexus account login password to open your shared Gallery.
            </p>
          </div>
          <div className="relative text-left">
            <input
              type={unlockShowPw ? 'text' : 'password'}
              autoFocus
              required
              value={unlockPassword}
              onChange={(e) => {
                setUnlockPassword(e.target.value);
                if (unlockError) setUnlockError('');
              }}
              placeholder="Account password"
              className="w-full rounded-xl border border-white/15 bg-black/35 pl-3.5 pr-10 py-2.5 text-sm outline-none focus:border-white/35"
            />
            <button
              type="button"
              onClick={() => setUnlockShowPw((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-white"
              title={unlockShowPw ? 'Hide password' : 'Show password'}
            >
              {unlockShowPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {unlockError && (
            <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {unlockError}
            </div>
          )}
          <button
            type="submit"
            disabled={unlockBusy || !unlockPassword}
            className="w-full py-2.5 rounded-2xl nx-accent-bg text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {unlockBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
            {unlockBusy ? 'Verifying…' : 'Unlock Gallery'}
          </button>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="text-xs nx-text-muted hover:text-white transition-colors"
            >
              Back to Home
            </button>
          )}
        </form>
      </div>
    );
  }

  return (
    <div
      data-studio-view="gallery"
      className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif,image/heic,video/mp4,video/webm,video/quicktime,video/ogg,video/x-m4v,video/x-matroska,video/x-msvideo,video/3gpp,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          handleUploadFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {dragActive && (
        <div
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none"
        >
          <div className="rounded-3xl border-2 border-dashed border-sky-400 bg-sky-500/15 px-10 py-12 text-center space-y-2 shadow-2xl">
            <Upload className="h-10 w-10 text-sky-400 mx-auto" />
            <div className="text-lg font-semibold text-white">Drop photos, videos, or PDFs to upload</div>
            <div className="text-xs text-sky-200">
              Saves directly to{' '}
              {source === 'b2'
                ? b2ActiveFolder !== '__all__' && b2ActiveFolder !== '__unfiled__'
                  ? `Backblaze B2 → ${b2ActiveFolder}`
                  : 'Backblaze B2 (shared with your partner)'
                : `Nextcloud (${ncPath})`}
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-2 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-2 sm:space-y-3.5">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4">
            <div className="flex items-center justify-between gap-2 sm:block space-y-0 sm:space-y-1">
              <div className="flex items-center gap-2">
                {onBack && (
                  <button
                    type="button"
                    onClick={onBack}
                    className="p-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10 sm:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
                <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl nx-accent-pill border border-white/10 flex items-center justify-center">
                  <Images className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <h1 className="text-base sm:text-2xl font-bold tracking-tight">Gallery</h1>
                <span className="sm:hidden text-[11px] nx-text-muted font-medium">({counts.all})</span>
              </div>
              <div className="flex items-center gap-1.5 sm:hidden">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl nx-accent-bg text-[11px] font-semibold disabled:opacity-60"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploading ? '...' : 'Add'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowMobileControls((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-colors ${
                    showMobileControls
                      ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                      : 'border-white/10 bg-white/[0.04] text-white/85'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{showMobileControls ? 'Hide' : 'Filters'}</span>
                </button>
              </div>
              <p className="hidden sm:block text-sm nx-text-muted">
                Shared photos, videos & PDFs with built-in viewers — works on both your primary & secondary servers
              </p>
            </div>

            <div className={`${showMobileControls ? 'flex' : 'hidden sm:flex'} flex-wrap items-center gap-2`}>
              <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-1">
                <button
                  type="button"
                  onClick={() => setSource('b2')}
                  className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                    source === 'b2' ? 'nx-accent-bg' : 'nx-text-muted hover:text-white'
                  }`}
                >
                  <Cloud className="h-3.5 w-3.5" />
                  Backblaze B2
                </button>
                <button
                  type="button"
                  onClick={() => setSource('nextcloud')}
                  className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                    source === 'nextcloud' ? 'nx-accent-bg' : 'nx-text-muted hover:text-white'
                  }`}
                >
                  <Folder className="h-3.5 w-3.5" />
                  Nextcloud
                </button>
              </div>

              <button
                type="button"
                onClick={handleToggleLockSetting}
                className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  lockEnabled
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'border-white/10 bg-white/[0.04] nx-text-muted hover:bg-white/10 hover:text-white'
                }`}
                title="Toggle Gallery password lock"
              >
                {lockEnabled ? <ShieldCheck className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                {lockEnabled ? 'Lock On' : 'Lock Off'}
              </button>

              {lockEnabled && (
                <button
                  type="button"
                  onClick={handleLockNow}
                  className="px-2 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10 text-[11px] sm:text-xs font-medium inline-flex items-center gap-1"
                  title="Lock Gallery right now"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Lock
                </button>
              )}

              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl nx-accent-bg text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                {uploading ? 'Uploading…' : 'Add Media'}
              </button>
            </div>
          </div>

          {/* Filter Pills + Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-white/10 nx-subtle p-1.5 sm:p-2">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
              <div className="inline-flex rounded-xl border border-white/10 bg-black/25 p-0.5 shrink-0 max-w-full overflow-x-auto">
                {[
                  { key: 'all', label: `All (${counts.all})` },
                  { key: 'image', label: `Photos (${counts.image})` },
                  { key: 'video', label: `Videos (${counts.video})` },
                  { key: 'pdf', label: `PDFs (${counts.pdf})` },
                  { key: 'favorites', label: `♥ Favs (${favCount})` }
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setMediaFilter(tab.key);
                      setLightboxIdx(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      mediaFilter === tab.key ? 'bg-white/15 text-white' : 'nx-text-muted hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className={`${showMobileControls ? "block" : "hidden sm:block"} relative flex-1 min-w-[150px] max-w-xs`}>
                <Search className="h-3.5 w-3.5 nx-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search photos, videos & PDFs..."
                  className="w-full rounded-xl border border-white/10 bg-black/25 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-white/25"
                />
              </div>
            </div>

            <div className={`${showMobileControls ? "flex" : "hidden sm:flex"} flex-wrap items-center gap-2`}>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs outline-none"
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="name">Name</option>
              </select>

              <button
                  type="button"
                  onClick={() => setViewMode((v) => (v === 'timeline' ? 'grid' : 'timeline'))}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-colors ${
                    viewMode === 'timeline'
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-white/10 bg-black/25 nx-text-muted hover:text-white'
                  }`}
                  title="Switch between Immich-style Timeline and flat Grid"
                >
                  {viewMode === 'timeline' ? 'Timeline' : 'Grid'}
                </button>
                <button
                type="button"
                onClick={() => setDensity((d) => (d === 'normal' ? 'large' : 'normal'))}
                className="p-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10"
                title="Toggle grid size"
              >
                {density === 'normal' ? <Grid2X2 className="h-3.5 w-3.5" /> : <LayoutGrid className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => (source === 'b2' ? loadB2() : loadNextcloud(ncPath))}
                className="p-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10"
                title="Refresh"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {source === 'b2' && b2Stats && (
            <div className={`${showMobileControls ? "flex" : "hidden sm:flex"} rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-2.5 flex-wrap items-center justify-between gap-2 text-xs`}>
              <span className="nx-text-muted">
                Backblaze B2 (Shared): <strong className="text-white">{formatBytes(b2Stats.totalB2Bytes)}</strong> of{' '}
                {formatBytes(b2Stats.freeTierBytes)} free tier ({b2UsedPct}%)
              </span>
              {lastCopied && (
                <span className="inline-flex items-center gap-1.5 text-emerald-300 text-[11px]">
                  <ClipboardCheck className="h-3.5 w-3.5" />
                  Copied: {lastCopied.name}
                </span>
              )}
            </div>
          )}

          {source === 'b2' && b2Configured && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className={`${showMobileControls || b2ActiveFolder !== "__all__" ? "flex" : "hidden sm:flex"} flex-wrap items-center gap-1.5`}>
                  <button
                    type="button"
                    onClick={() => {
                      setB2ActiveFolder('__all__');
                      setLightboxIdx(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                      b2ActiveFolder === '__all__'
                        ? 'nx-accent-bg border-transparent'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/10 nx-text-muted hover:text-white'
                    }`}
                  >
                    All ({normalizedItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setB2ActiveFolder('__unfiled__');
                      setLightboxIdx(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                      b2ActiveFolder === '__unfiled__'
                        ? 'nx-accent-bg border-transparent'
                        : 'border-white/10 bg-white/[0.04] hover:bg-white/10 nx-text-muted hover:text-white'
                    }`}
                  >
                    Unfiled ({b2UnfiledCount})
                  </button>
                  {b2Folders.map((folder) => (
                    <button
                      key={folder.name}
                      type="button"
                      onClick={() => {
                        setB2ActiveFolder(folder.name);
                        setLightboxIdx(null);
                      }}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        b2ActiveFolder === folder.name
                          ? 'nx-accent-bg border-transparent'
                          : 'border-white/10 bg-white/[0.04] hover:bg-white/10 text-zinc-200'
                      }`}
                    >
                      <Folder className="h-3.5 w-3.5 text-sky-300" />
                      {folder.name}
                      <span className="opacity-70">({folder.count})</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewB2Folder((v) => !v)}
                  className="px-3 py-1.5 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-white/10 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  New Folder
                </button>
              </div>

              {showNewB2Folder && (
                <form onSubmit={handleCreateB2Folder} className="flex items-center gap-2 max-w-sm">
                  <input
                    type="text"
                    autoFocus
                    maxLength={48}
                    value={newB2FolderName}
                    onChange={(e) => setNewB2FolderName(e.target.value)}
                    placeholder="Folder name (e.g. Trips, Favs)"
                    className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none focus:border-white/25"
                  />
                  <button type="submit" className="px-3 py-2 rounded-xl nx-accent-bg text-xs font-semibold">
                    Create
                  </button>
                </form>
              )}
            </div>
          )}

          {source === 'nextcloud' && ncConfigured && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 text-xs">
                {ncPath !== '/' && (
                  <button
                    type="button"
                    onClick={handleGoUpFolder}
                    className="px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.05] hover:bg-white/10 inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="h-3 w-3" /> Back
                  </button>
                )}
                <span className="nx-text-muted font-mono">{ncPath}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowNewFolder((v) => !v)}
                className="px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.05] hover:bg-white/10 text-xs inline-flex items-center gap-1.5"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                New Folder
              </button>
            </div>
          )}

          {showNewFolder && source === 'nextcloud' && (
            <form onSubmit={handleCreateFolder} className="flex items-center gap-2 max-w-sm">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name (e.g. Trips)"
                className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
              />
              <button type="submit" className="px-3 py-2 rounded-xl nx-accent-bg text-xs font-semibold">
                Create
              </button>
            </form>
          )}

          {uploadProgress && (
            <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-4 py-2 text-xs text-sky-200 flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {uploadProgress}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-3">
              <span>{error}</span>
              <button type="button" onClick={() => setError('')} className="shrink-0">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {toast && (
            <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-full border border-emerald-400/40 bg-zinc-950/95 px-4 py-2 text-xs font-medium text-emerald-200 shadow-2xl">
              {toast}
            </div>
          )}

          {/* Nextcloud Folder Chips */}
          {source === 'nextcloud' && ncConfigured && ncFolders.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {ncFolders.map((folder) => {
                const name = folder.name || folder.displayName || 'Folder';
                const path = folder.path || `${ncPath === '/' ? '' : ncPath}/${name}`;
                return (
                  <button
                    key={path}
                    type="button"
                    onClick={() => loadNextcloud(path)}
                    className="px-3 py-2 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10 text-xs font-medium inline-flex items-center gap-2"
                  >
                    <Folder className="h-4 w-4 text-sky-400" />
                    {name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Main Grid */}
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 nx-text-muted text-xs">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span>Loading media…</span>
            </div>
          ) : source === 'b2' && !b2Configured ? (
            <div className="rounded-3xl border border-white/10 nx-subtle p-10 text-center space-y-2">
              <div className="text-sm font-semibold">Backblaze B2 is not configured yet</div>
              <div className="text-xs nx-text-muted">
                Check your server <code>.env</code> for <code>B2_KEY_ID</code>, <code>B2_APP_KEY</code>, <code>B2_BUCKET_NAME</code>, and <code>B2_ENDPOINT</code>.
              </div>
            </div>
          ) : source === 'nextcloud' && !ncConfigured ? (
            <div className="rounded-3xl border border-white/10 nx-subtle p-10 text-center space-y-2">
              <div className="text-sm font-semibold">Nextcloud Drive is not connected yet</div>
              <div className="text-xs nx-text-muted">
                Use Backblaze B2 for instant shared photos & videos, or connect Nextcloud in Admin Dashboard.
              </div>
            </div>
          ) : visibleItems.length === 0 ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-3xl border border-dashed border-white/15 hover:border-sky-400/50 transition-colors nx-subtle p-12 text-center space-y-3"
            >
              {mediaFilter === 'pdf' ? (
                <FileText className="h-10 w-10 text-rose-300 mx-auto opacity-85" />
              ) : mediaFilter === 'video' ? (
                <Film className="h-10 w-10 nx-accent-text mx-auto opacity-80" />
              ) : (
                <Images className="h-10 w-10 nx-accent-text mx-auto opacity-80" />
              )}
              <div className="text-sm font-semibold">
                No {mediaFilter === 'pdf' ? 'PDFs' : mediaFilter === 'video' ? 'videos' : mediaFilter === 'image' ? 'photos' : 'media'} here yet
              </div>
              <p className="text-xs nx-text-muted max-w-xs mx-auto">
                Click here, press <strong>Add Media</strong>, or drag & drop photos/videos to upload directly to{' '}
                {source === 'b2' ? 'Backblaze B2' : 'Nextcloud'}.
              </p>
            </div>
          ) : (
            <>
            {/* Custom Albums Strip (stored locally, works 24/7 with Backblaze B2) */}
            <div className={`${showMobileControls || activeAlbumId !== "__all__" ? "block" : "hidden sm:block"} mb-2 rounded-xl border border-white/10 nx-subtle px-2 py-1.5 space-y-1.5`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Folder className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Albums ({albums.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewAlbum((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-medium hover:bg-emerald-500/25"
                >
                  <FolderPlus className="h-3 w-3" />
                  New Album
                </button>
              </div>

              {showNewAlbum && (
                <form onSubmit={handleCreateAlbum} className="flex items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    placeholder="Album name (e.g. Trips, Favorites 2026)..."
                    value={newAlbumName}
                    onChange={(e) => setNewAlbumName(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-white/15 bg-black/30 text-xs text-white outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowNewAlbum(false); setNewAlbumName(''); }}
                    className="px-2.5 py-1.5 rounded-xl border border-white/10 text-xs nx-text-muted"
                  >
                    Cancel
                  </button>
                </form>
              )}

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => { setActiveAlbumId('__all__'); setLightboxIdx(null); }}
                  className={`shrink-0 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                    activeAlbumId === '__all__'
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'border-white/10 bg-black/20 nx-text-muted hover:text-white'
                  }`}
                >
                  All Media
                </button>
                {albums.map((alb) => {
                  const ids = Array.isArray(alb.itemIds) ? alb.itemIds : [];
                  const isActive = activeAlbumId === alb.id;
                  return (
                    <div
                      key={alb.id}
                      className={`shrink-0 inline-flex items-center gap-1 rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'border-white/10 bg-black/20 nx-text-muted hover:text-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => { setActiveAlbumId(alb.id); setLightboxIdx(null); }}
                        className="px-3 py-1.5 text-xs font-medium"
                      >
                        {alb.name} <span className="opacity-70">({ids.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAlbum(alb.id)}
                        title={`Delete album "${alb.name}"`}
                        className="pr-2 py-1.5 opacity-60 hover:opacity-100 hover:text-rose-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {viewMode === 'timeline' && (
              <div className="space-y-5">
                {timelineGroups.map((group) => (
                  <div key={group.key} className="space-y-2.5">
                    <div className="sticky top-0 z-20 flex items-center justify-between px-1 py-1.5 backdrop-blur-md bg-[var(--nx-bg)]/80 border-b border-white/10">
                      <h3 className="text-sm font-semibold text-white">{group.label}</h3>
                      <span className="text-[11px] nx-text-muted">{group.entries.length}</span>
                    </div>
                    <div
                      className={`grid ${
                        density === 'large'
                          ? 'grid-cols-3 gap-1 sm:grid-cols-4 sm:gap-1.5 lg:grid-cols-5'
                          : 'grid-cols-5 gap-0.5 sm:grid-cols-6 sm:gap-1.5 lg:grid-cols-8'
                      }`}
                    >
                      {group.entries.map(({ item, flatIdx }) => (
                        <div
                          key={`tl-${item.id}`}
                          className="group relative rounded-md sm:rounded-xl overflow-hidden bg-black/40 aspect-square"
                        >
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); toggleFavorite(item.id); }}
                            aria-label="Favorite"
                            className={`absolute top-1 right-1 z-20 h-5 w-5 sm:h-6 sm:w-6 rounded-full flex items-center justify-center backdrop-blur-sm transition-all ${
                              favSet.has(item.id)
                                ? 'bg-rose-500/90 border-rose-300/70 text-white scale-105'
                                : 'bg-black/45 border-white/15 text-white/80 hover:bg-black/70 hover:text-rose-300'
                            }`}
                          >
                            <Heart className={`h-2.5 w-2.5 sm:h-3 sm:w-3 ${favSet.has(item.id) ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setLightboxIdx(flatIdx)}
                            className="w-full h-full block relative"
                          >
                            {item.mediaType === 'pdf' ? (
                              <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-rose-500/15 via-zinc-900/90 to-zinc-950 text-center gap-2">
                                <FileText className="h-7 w-7 text-rose-300" />
                                <div className="text-[11px] font-medium text-zinc-100 line-clamp-2 px-1">{item.name}</div>
                              </div>
                            ) : item.mediaType === 'video' ? (
                              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-sky-900/50 via-zinc-900 to-zinc-950 relative">
                                <div className="h-7 w-7 sm:h-10 sm:w-10 rounded-full bg-black/55 border border-white/30 flex items-center justify-center text-white shadow-md"><Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-current ml-0.5" /></div>
                              </div>
                            ) : (
                              <CloudThumbImg
                                src={resolveAuthMediaUrl(item.downloadUrl)}
                                alt={item.name}
                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                              />
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {viewMode === 'grid' && <div
              className={`grid ${
                density === 'large'
                  ? 'grid-cols-3 gap-1 sm:grid-cols-4 sm:gap-1.5 lg:grid-cols-5'
                  : 'grid-cols-5 gap-0.5 sm:grid-cols-6 sm:gap-1.5 lg:grid-cols-8'
              }`}
            >
              {visibleItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="group relative rounded-md sm:rounded-xl overflow-hidden bg-black/40 aspect-square"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(item.id);
                    }}
                    aria-label={favSet.has(item.id) ? 'Remove from favorites' : 'Add to favorites'}
                    title={favSet.has(item.id) ? 'Remove from Favorites' : 'Save to Favorites'}
                    className={`absolute top-1 right-1 z-20 h-5 w-5 sm:h-6 sm:w-6 rounded-full flex items-center justify-center backdrop-blur-sm transition-all ${
                      favSet.has(item.id)
                        ? 'bg-rose-500/90 border-rose-300/70 text-white scale-105'
                        : 'bg-black/45 border-white/15 text-white/80 hover:bg-black/70 hover:text-rose-300'
                    }`}
                  >
                    <Heart className={`h-2.5 w-2.5 sm:h-3 sm:w-3 ${favSet.has(item.id) ? 'fill-current' : ''}`} />
                  </button>

                  <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5">
                    {item.isMine === false && (
                      <span className="px-2 py-0.5 rounded-full bg-black/65 border border-white/15 text-[10px] font-medium text-pink-200 backdrop-blur-sm">
                        Partner
                      </span>
                    )}
                    {item.mediaType === 'video' && (
                      <span className="px-2 py-0.5 rounded-full bg-black/65 border border-white/15 text-[10px] font-medium text-sky-200 backdrop-blur-sm inline-flex items-center gap-1">
                        <Film className="h-2.5 w-2.5" />
                        Video
                      </span>
                    )}
                    {item.mediaType === 'pdf' && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/35 text-[10px] font-medium text-rose-200 backdrop-blur-sm inline-flex items-center gap-1">
                        <FileText className="h-2.5 w-2.5" />
                        PDF
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    className="w-full h-full block relative"
                  >
                    {item.mediaType === 'pdf' ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-rose-500/15 via-zinc-900/90 to-zinc-950 text-center gap-2">
                        <div className="h-14 w-14 rounded-2xl bg-rose-500/20 border border-rose-400/30 flex items-center justify-center text-rose-300 shadow-lg group-hover:scale-105 transition-transform">
                          <FileText className="h-7 w-7" />
                        </div>
                        <div className="text-[11px] font-medium text-zinc-100 line-clamp-2 px-1">
                          {item.name}
                        </div>
                      </div>
                    ) : item.mediaType === 'video' ? (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-sky-950/70 via-zinc-900 to-zinc-950 relative p-3">
                        <div className="h-14 w-14 rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white shadow-xl group-hover:scale-110 transition-transform">
                          <Play className="h-6 w-6 fill-white ml-0.5" />
                        </div>
                        <span className="mt-2.5 text-[10px] font-semibold text-sky-200/90 uppercase tracking-wider">Tap to Play</span>
                      </div>
                    ) : (
                      <CloudThumbImg
                        src={resolveAuthMediaUrl(item.downloadUrl)}
                        alt={item.name}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    )}
                  </button>

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2.5 flex items-end justify-between gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity pointer-events-none sm:pointer-events-auto">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-white truncate">{item.name}</div>
                      <div className="text-[10px] text-zinc-300">{formatBytes(item.sizeBytes)}</div>
                    </div>
                    {item.mediaType === 'image' && (
                      <div className="flex items-center gap-1 shrink-0 pointer-events-auto">
                        <button
                          type="button"
                          onClick={() => handleCopyImage(item)}
                          className="p-1.5 rounded-lg bg-black/60 border border-white/15 hover:bg-white/20 text-white"
                          title="Copy image (for Memories & more)"
                        >
                          {copiedId === item.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openSaveToMemory(item)}
                          className="p-1.5 rounded-lg bg-black/60 border border-white/15 hover:bg-rose-500/40 text-white"
                          title="Save to Memory"
                        >
                          <Heart className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>}
            </>
          )}
        </div>
      </div>

      {/* Lightbox (Photos + Built-in Lightweight Video Player) */}
      {activeItem && (
        <div
          onClick={() => setLightboxIdx(null)}
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-sm flex flex-col justify-between p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full mx-auto flex flex-wrap items-center gap-1.5 pb-1"
          >
            <button
              type="button"
              onClick={() => toggleFavorite(activeItem.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                favSet.has(activeItem.id)
                  ? 'bg-rose-500/90 border-rose-300/70 text-white'
                  : 'bg-white/10 border-white/15 text-white/85 hover:bg-white/20'
              }`}
            >
              <Heart className={`h-3 w-3 ${favSet.has(activeItem.id) ? 'fill-current' : ''}`} />
              {favSet.has(activeItem.id) ? 'Favorited' : 'Favorite'}
            </button>
            {albums.map((alb) => {
              const inAlb = Array.isArray(alb.itemIds) && alb.itemIds.includes(activeItem.id);
              return (
                <button
                  key={`lb-alb-${alb.id}`}
                  type="button"
                  onClick={() => toggleItemInAlbum(alb.id, activeItem.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                    inAlb
                      ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                      : 'bg-white/5 border-white/15 text-white/75 hover:bg-white/15'
                  }`}
                  title={inAlb ? `Remove from ${alb.name}` : `Add to ${alb.name}`}
                >
                  {inAlb ? <Check className="h-3 w-3" /> : <FolderPlus className="h-3 w-3" />}
                  {alb.name}
                </button>
              );
            })}
          </div>
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center justify-between gap-2 max-w-5xl w-full mx-auto"
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate flex items-center gap-2">
                <span className="truncate">{activeItem.name}</span>
                {activeItem.isMine === false && (
                  <span className="px-2 py-0.5 rounded-full bg-pink-500/20 border border-pink-400/30 text-[10px] text-pink-200 shrink-0">
                    Partner
                  </span>
                )}
              </div>
              <div className="text-[11px] text-zinc-400">
                {lightboxIdx + 1} / {visibleItems.length} • {activeItem.mediaType === 'pdf' ? 'PDF Document' : activeItem.mediaType === 'video' ? 'Video' : 'Photo'} • {formatBytes(activeItem.sizeBytes)} •{' '}
                {activeItem.source === 'b2' ? 'Backblaze B2' : 'Nextcloud'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                pinchDistRef.current = Math.hypot(dx, dy);
                swipeStartRef.current = null;
              } else if (e.touches.length === 1) {
                const t = e.touches[0];
                if (zoomScale > 1) {
                  panStartRef.current = { x: t.clientX - pan.x, y: t.clientY - pan.y };
                  swipeStartRef.current = null;
                } else {
                  swipeStartRef.current = { x: t.clientX, y: t.clientY };
                  panStartRef.current = null;
                }
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchDistRef.current) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                const ratio = dist / pinchDistRef.current;
                pinchDistRef.current = dist;
                setZoomScale((z) => Math.max(1, Math.min(4, Number((z * ratio).toFixed(2)))));
              } else if (e.touches.length === 1 && zoomScale > 1 && panStartRef.current) {
                const t = e.touches[0];
                setPan({ x: t.clientX - panStartRef.current.x, y: t.clientY - panStartRef.current.y });
              }
            }}
            onTouchEnd={(e) => {
              pinchDistRef.current = null;
              panStartRef.current = null;
              if (swipeStartRef.current && zoomScale <= 1 && e.changedTouches.length === 1) {
                const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
                const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
                if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                  if (dx < 0) goNextLightbox();
                  else goPrevLightbox();
                }
              }
              swipeStartRef.current = null;
            }}
            onWheel={(e) => {
              if (activeItem.mediaType !== 'image') return;
              if (e.ctrlKey || zoomScale > 1 || Math.abs(e.deltaY) > 0) {
                const delta = e.deltaY < 0 ? 0.25 : -0.25;
                setZoomScale((z) => {
                  const next = Math.max(1, Math.min(4, Number((z + delta).toFixed(2))));
                  if (next === 1) setPan({ x: 0, y: 0 });
                  return next;
                });
              }
            }}
            className="relative flex-1 min-h-0 flex items-center justify-center max-w-5xl w-full mx-auto my-3 overflow-hidden select-none touch-none"
          >
            {visibleItems.length > 1 && (
              <button
                type="button"
                onClick={goPrevLightbox}
                aria-label="Previous"
                className="p-2.5 rounded-full bg-black/70 border border-white/20 text-white hover:bg-white/20 absolute left-2 z-20"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {activeItem.mediaType === 'pdf' ? (
              typeof window !== 'undefined' && window.innerWidth < 768 ? (
                <div className="rounded-3xl border border-rose-400/35 bg-zinc-950/90 p-7 max-w-sm text-center space-y-4 shadow-2xl">
                  <div className="h-16 w-16 rounded-2xl bg-rose-500/20 border border-rose-400/35 flex items-center justify-center mx-auto text-rose-300">
                    <FileText className="h-8 w-8" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-white break-words">{activeItem.name}</div>
                    <p className="text-xs text-zinc-300">
                      Phone browsers & PWAs block inline PDF boxes — tap below to open cleanly in your phone's PDF reader.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const resp = await fetch(resolveAuthMediaUrl(activeItem.downloadUrl), { credentials: 'include' });
                          if (!resp.ok) throw new Error('Could not load PDF.');
                          const blob = await resp.blob();
                          const blobUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
                          window.open(blobUrl, '_blank', 'noopener,noreferrer');
                          setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
                        } catch (err) {
                          setError(err?.message || 'Could not open PDF.');
                        }
                      }}
                      className="w-full py-2.5 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open PDF
                    </button>
                    <a
                      href={resolveAuthMediaUrl(activeItem.downloadUrl)}
                      download={activeItem.name}
                      className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-medium inline-flex items-center justify-center gap-1.5 text-white"
                    >
                      <Download className="h-4 w-4" />
                      Download PDF
                    </a>
                  </div>
                </div>
              ) : (
                <iframe
                  key={activeItem.id}
                  src={resolveAuthMediaUrl(activeItem.downloadUrl)}
                  title={activeItem.name}
                  className="w-full h-full max-w-5xl rounded-2xl border border-white/15 bg-white shadow-2xl"
                />
              )
            ) : activeItem.mediaType === 'video' ? (
              videoPlayError ? (
                <div className="rounded-3xl border border-amber-400/30 bg-zinc-950/90 p-8 max-w-md text-center space-y-3">
                  <AlertTriangle className="h-9 w-9 text-amber-300 mx-auto" />
                  <div className="text-sm font-semibold text-white">Format not supported by this browser</div>
                  <p className="text-xs text-zinc-300">
                    Files like <strong>.MKV</strong> or <strong>.AVI</strong> often need a local player (like VLC). Download it below to watch smoothly!
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setVideoPlayError(false); setVideoRetryKey((k) => k + 1); }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
                    >
                      <RefreshCw className="h-4 w-4" /> Retry
                    </button>
                    <a
                      href={resolveAuthMediaUrl(activeItem.downloadUrl)}
                      download={activeItem.name}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold"
                    >
                      <Download className="h-4 w-4" /> Download
                    </a>
                  </div>
                </div>
              ) : (
                <video
                  key={`${activeItem.id}-${videoRetryKey}`}
                  ref={videoRef}
                  src={resolveAuthMediaUrl(activeItem.downloadUrl)}
                  controls
                  autoPlay
                  playsInline
                  webkit-playsinline="true"
                  preload="auto"
                  onError={() => setVideoPlayError(true)}
                  className="w-full sm:w-auto max-h-full max-w-full rounded-2xl shadow-2xl bg-black"
                />
              )
            ) : (
              <img
                src={resolveAuthMediaUrl(activeItem.downloadUrl)}
                alt={activeItem.name}
                draggable={false}
                onDoubleClick={() => {
                  if (zoomScale > 1) { setZoomScale(1); setPan({ x: 0, y: 0 }); }
                  else { setZoomScale(2.5); }
                }}
                onMouseDown={(e) => {
                  if (zoomScale <= 1) return;
                  panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
                }}
                onMouseMove={(e) => {
                  if (zoomScale <= 1 || !panStartRef.current) return;
                  setPan({ x: e.clientX - panStartRef.current.x, y: e.clientY - panStartRef.current.y });
                }}
                onMouseUp={() => { panStartRef.current = null; }}
                onMouseLeave={() => { panStartRef.current = null; }}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoomScale})`,
                  cursor: zoomScale > 1 ? 'grab' : 'zoom-in',
                  transition: panStartRef.current ? 'none' : 'transform 160ms ease-out'
                }}
                className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl"
              />
            )}

            {visibleItems.length > 1 && (
              <button
                type="button"
                onClick={goNextLightbox}
                className="p-2 rounded-full bg-black/60 border border-white/15 text-white hover:bg-white/20 absolute right-2 z-10"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center justify-center gap-2 max-w-4xl w-full mx-auto"
          >
            {activeItem.mediaType === 'video' && !videoPlayError && (
              <div className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 p-1">
                {VIDEO_SPEEDS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setVideoSpeed(spd)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                      videoSpeed === spd ? 'nx-accent-bg' : 'text-zinc-200 hover:bg-white/10'
                    }`}
                    title={`Playback speed ${spd}x`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            )}

            {activeItem.mediaType === 'image' && (
              <>
                <div className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 p-1">
                  <button
                    type="button"
                    onClick={() => setZoomScale((z) => {
                      const next = Math.max(1, Number((z - 0.5).toFixed(2)));
                      if (next === 1) setPan({ x: 0, y: 0 });
                      return next;
                    })}
                    disabled={zoomScale <= 1}
                    title="Zoom Out (-)"
                    className="p-1.5 rounded-lg text-white hover:bg-white/15 disabled:opacity-35"
                  >
                    <ZoomOut className="h-4 w-4" />
                  </button>
                  <span className="px-1.5 text-[11px] font-semibold text-white min-w-[38px] text-center">
                    {Math.round(zoomScale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomScale((z) => Math.min(4, Number((z + 0.5).toFixed(2))))}
                    disabled={zoomScale >= 4}
                    title="Zoom In (+)"
                    className="p-1.5 rounded-lg text-white hover:bg-white/15 disabled:opacity-35"
                  >
                    <ZoomIn className="h-4 w-4" />
                  </button>
                  {zoomScale > 1 && (
                    <button
                      type="button"
                      onClick={() => { setZoomScale(1); setPan({ x: 0, y: 0 }); }}
                      title="Reset Zoom (0)"
                      className="p-1.5 rounded-lg text-amber-300 hover:bg-white/15"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyImage(activeItem)}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-medium inline-flex items-center gap-1.5 text-white"
                >
                  {copiedId === activeItem.id ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                  {copiedId === activeItem.id ? 'Copied!' : 'Copy Image'}
                </button>
                <button
                  type="button"
                  onClick={() => openSaveToMemory(activeItem)}
                  className="px-3.5 py-2 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Heart className="h-4 w-4" />
                  Add to Memory
                </button>
              </>
            )}

            {activeItem.source === 'b2' && (
              <select
                value={activeItem.folder || ''}
                disabled={movingFolder}
                onChange={(e) => handleMoveToB2Folder(activeItem, e.target.value)}
                className="rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none disabled:opacity-50"
                title="Move to folder"
              >
                <option value="">No Folder</option>
                {b2Folders.map((f) => (
                  <option key={f.name} value={f.name}>
                    Folder: {f.name}
                  </option>
                ))}
              </select>
            )}

            {activeItem.mediaType === 'pdf' && (
              <a
                href={resolveAuthMediaUrl(activeItem.downloadUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="h-4 w-4" />
                Open in New Tab
              </a>
            )}

            <a
              href={resolveAuthMediaUrl(activeItem.downloadUrl)}
              download={activeItem.name}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-medium inline-flex items-center gap-1.5 text-white"
            >
              <Download className="h-4 w-4" />
              Download
            </a>

            {activeItem.isMine !== false && (
              <button
                type="button"
                onClick={() => handleDelete(activeItem)}
                className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/30 text-xs font-medium inline-flex items-center gap-1.5 text-rose-200"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
            )}
          </div>
        </div>
      )}

      {/* Save to Memory Modal */}
      {memoryModalItem && (
        <div
          onClick={() => setMemoryModalItem(null)}
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveToMemory}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl nx-card border border-white/15 p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Save Photo to Memories</h3>
              <button type="button" onClick={() => setMemoryModalItem(null)} className="p-1.5 rounded-lg hover:bg-white/10">
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={resolveAuthMediaUrl(memoryModalItem.downloadUrl)}
              alt={memoryModalItem.name}
              className="w-full h-40 object-cover rounded-2xl border border-white/10"
            />
            <input
              type="text"
              required
              maxLength={140}
              value={memTitle}
              onChange={(e) => setMemTitle(e.target.value)}
              placeholder="Memory title"
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
            />
            <input
              type="date"
              value={memDate}
              onChange={(e) => setMemDate(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
            />
            <textarea
              rows={2}
              value={memCaption}
              onChange={(e) => setMemCaption(e.target.value)}
              placeholder="Short caption (optional)"
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none resize-none"
            />
            <button
              type="submit"
              disabled={memSaving || !memTitle.trim()}
              className="w-full py-2.5 rounded-2xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
            >
              {memSaving ? 'Saving to Memories…' : 'Save Memory'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
