import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Plus,
  Search,
  Trash2,
  Copy,
  Lock,
  Unlock,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Type,
  StickyNote,
  Image as ImageIcon,
  Shapes,
  MoveRight,
  Music,
  Mic,
  Minus,
  Shuffle,
  ArrowUp,
  ArrowDown,
  RotateCw,
  X,
  Play,
  Pause,
  Send,
  Heart,
  MessageSquare,
  ChevronDown,
  Eye,
  Pencil,
  ArrowLeft,
  SlidersHorizontal,
  MousePointer2,
  Snowflake,
  Smile,
  Images,
  Maximize2,
  FastForward,
  Volume2,
  VolumeX,
  Crosshair
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { resolveAuthMediaUrl } from '../utils/serverConfig.js';
import { getSocket } from '../utils/socket.js';

const STORAGE_KEY = 'nexus_journeys_v1';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getCurrentAutoSeason() {
  const m = new Date().getMonth();
  if (m === 11 || m <= 1) return 'winter';
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  return 'autumn';
}

const SEASON_META = {
  auto: { label: 'Auto (Month)', emoji: '🗓️' },
  winter: { label: 'Winter', emoji: '❄️', sky: ['#0d1433', '#23326b', '#4d5fa3'], ground: '#dce7f7', hill: '#b8cbe6', particle: '❄' },
  spring: { label: 'Spring', emoji: '🌸', sky: ['#3b6fa0', '#84b7db', '#f3d4e3'], ground: '#78b878', hill: '#5c9d62', particle: '🌸' },
  summer: { label: 'Summer', emoji: '☀️', sky: ['#1f5fa8', '#4fa0de', '#a6ddf2'], ground: '#539e59', hill: '#3e8048', particle: '✦' },
  autumn: { label: 'Autumn', emoji: '🍂', sky: ['#2e1d3b', '#873d48', '#de8a54'], ground: '#a66d3b', hill: '#7a4a2a', particle: '🍂' }
};

const STICKY_COLORS = [
  { id: 'yellow', bg: '#fde047', text: '#1f2937', label: 'Sunny' },
  { id: 'paper', bg: '#f3e7cf', text: '#292524', label: 'Lined Paper', lined: true },
  { id: 'pink', bg: '#fbcfe8', text: '#3b0764', label: 'Rose' },
  { id: 'mint', bg: '#bbf7d0', text: '#064e3b', label: 'Mint' },
  { id: 'lavender', bg: '#ddd6fe', text: '#2e1065', label: 'Lavender' }
];

const FRAME_STYLES = [
  { id: 'polaroid', label: 'Polaroid' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'square', label: 'Square' },
  { id: 'film', label: 'Film Strip' },
  { id: 'torn', label: 'Torn Paper' },
  { id: 'gold', label: 'Gold Frame' },
  { id: 'neon', label: 'Neon Glow' },
  { id: 'pastel', label: 'Pastel Border' },
  { id: 'glass', label: 'Glass Card' }
];

const FRAME_COLORS = [
  { id: '#ffffff', label: 'White' },
  { id: '#f59e0b', label: 'Gold' },
  { id: '#f472b6', label: 'Pink' },
  { id: '#a78bfa', label: 'Violet' },
  { id: '#38bdf8', label: 'Sky' },
  { id: '#34d399', label: 'Mint' },
  { id: '#18181b', label: 'Noir' }
];

const TEXT_COLORS = ['#ffffff', '#fde68a', '#f9a8d4', '#a5f3fc', '#c4b5fd', '#86efac', '#1f2937'];

const EMOJI_GROUPS = [
  { label: 'Love & Vibes', items: ['❤️', '💖', '💜', '🤍', '💕', '🥰', '✨', '🌟', '💫', '🦋', '🌙', '🌈'] },
  { label: 'Seasons', items: ['❄️', '☃️', '🎄', '🌸', '🌺', '☀️', '🍂', '🍁', '🌧️', '⭐', '🔥', '🌊'] },
  { label: 'Cozy & Fun', items: ['🐱', '🐶', '☕', '🎧', '🎵', '📸', '📝', '🎯', '🏆', '🚀', '🪐', '🎉'] },
  { label: 'Moods', items: ['😊', '😂', '🥺', '😍', '😎', '🤩', '😴', '🤍', '🙏', '👏', '🫶', '💯'] }
];

function makeId(prefix = 'el') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createStarterJourney(name = 'My Journey', season = 'auto') {
  const seed = Math.floor(Math.random() * 999999);
  const now = new Date().toISOString();
  return {
    id: makeId('j'),
    name,
    description: 'A place to think, create and explore…',
    season,
    seed,
    bgOpacity: 0.9,
    reducedMotion: false,
    createdAt: now,
    updatedAt: now,
    threadColor: '#c4b5fd',
    threadPath: [
      { id: 'tp-start', x: 240, y: 120 },
      { id: 'tp-2', x: 520, y: 260 },
      { id: 'tp-3', x: 420, y: 470 }
    ],
    threads: [
      {
        id: makeId('t'),
        author: 'Nexus',
        text: 'Start of your timeline — add photos, notes, music & extend your thread forever!',
        createdAt: now,
        x: 280,
        y: 80,
        likes: 1
      }
    ],
    elements: [
      {
        id: makeId('el'),
        type: 'text',
        x: 280,
        y: 80,
        w: 330,
        h: 70,
        rotation: -3,
        z: 2,
        locked: false,
        text: 'Dream Bigger… ☆',
        color: '#ffffff',
        fontSize: 34,
        fontStyle: 'hand'
      },
      {
        id: makeId('el'),
        type: 'sticky',
        x: 340,
        y: 185,
        w: 220,
        h: 200,
        rotation: -4,
        z: 3,
        locked: false,
        colorId: 'paper',
        text: 'My Goals:\n• Stay curious\n• Build cool things\n• Collect memories\n• Be happy'
      },
      {
        id: makeId('el'),
        type: 'sticky',
        x: 610,
        y: 250,
        w: 175,
        h: 155,
        rotation: 6,
        z: 4,
        locked: false,
        colorId: 'yellow',
        text: "You're doing great! ♡"
      },
      {
        id: makeId('el'),
        type: 'arrow',
        x: 200,
        y: 165,
        w: 130,
        h: 65,
        rotation: 0,
        z: 1,
        locked: false,
        color: '#ffffff',
        curve: -38,
        dashed: false,
        strokeWidth: 3
      }
    ]
  };
}

function readCachedJourneys() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (Array.isArray(raw) && raw.length > 0) return raw;
  } catch {}
  return [createStarterJourney('My Journey', 'auto')];
}

function SeasonalWorld({ season, seed, opacity = 0.9, reducedMotion = false }) {
  const activeSeason = season === 'auto' ? getCurrentAutoSeason() : season;
  const meta = SEASON_META[activeSeason] || SEASON_META.winter;

  const scene = useMemo(() => {
    const rand = mulberry32(seed || 42);
    const stars = Array.from({ length: activeSeason === 'winter' || activeSeason === 'autumn' ? 58 : 14 }, (_, i) => ({
      id: i,
      x: rand() * 100,
      y: rand() * 54,
      r: 0.7 + rand() * 1.9,
      o: 0.35 + rand() * 0.6
    }));
    const trees = Array.from({ length: 18 }, (_, i) => ({
      id: i,
      x: (i / 17) * 102 - 1 + (rand() - 0.5) * 4,
      y: 62 + rand() * 14,
      scale: 0.65 + rand() * 0.85
    }));
    const houses = Array.from({ length: 3 }, (_, i) => ({
      id: i,
      x: i === 0 ? 6 + rand() * 12 : i === 1 ? 74 + rand() * 14 : 42 + rand() * 12,
      y: 59 + rand() * 7,
      scale: 0.75 + rand() * 0.45,
      flip: rand() > 0.5
    }));
    const particles = Array.from({ length: reducedMotion ? 0 : 24 }, (_, i) => ({
      id: i,
      x: rand() * 100,
      delay: rand() * 10,
      dur: 7 + rand() * 9,
      size: 9 + rand() * 10
    }));
    return { stars, trees, houses, particles };
  }, [activeSeason, seed, reducedMotion]);

  const treeColor =
    activeSeason === 'winter' ? '#263f66' : activeSeason === 'spring' ? '#e89bb8' : activeSeason === 'summer' ? '#2f7a41' : '#b84f26';
  const treeAccent =
    activeSeason === 'winter' ? '#e8f1fc' : activeSeason === 'spring' ? '#fcd5e6' : activeSeason === 'summer' ? '#5ab85e' : '#e8a23a';

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" style={{ opacity }} aria-hidden="true">
      <div className="absolute inset-0 transition-colors duration-700" style={{ background: `linear-gradient(180deg, ${meta.sky[0]} 0%, ${meta.sky[1]} 52%, ${meta.sky[2]} 100%)` }} />
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1200 700" preserveAspectRatio="xMidYMax slice">
        {scene.stars.map((s) => (
          <circle key={s.id} cx={s.x * 12} cy={s.y * 7} r={s.r} fill="#ffffff" opacity={s.o} />
        ))}
        <path d="M0,455 Q240,360 480,435 T960,420 T1200,450 L1200,700 L0,700 Z" fill={meta.hill} opacity="0.62" />
        <path d="M0,515 Q310,435 610,505 T1200,485 L1200,700 L0,700 Z" fill={meta.ground} opacity="0.88" />
        {scene.houses.map((h) => (
          <g key={h.id} transform={`translate(${h.x * 12},${h.y * 7}) scale(${h.flip ? -h.scale : h.scale}, ${h.scale})`}>
            <rect x="-46" y="-20" width="92" height="58" rx="4" fill={activeSeason === 'winter' ? '#3a2e39' : '#574137'} />
            <polygon points="-58,-18 0,-64 58,-18" fill={activeSeason === 'winter' ? '#eef4fc' : '#6c3b30'} />
            <rect x="-30" y="-4" width="18" height="20" rx="2" fill="#ffd97d" opacity="0.95" />
            <rect x="12" y="-4" width="18" height="20" rx="2" fill="#ffd97d" opacity="0.9" />
            <rect x="-8" y="10" width="16" height="28" rx="2" fill="#2c1d24" />
            <rect x="24" y="-58" width="12" height="24" fill="#4b3a44" />
          </g>
        ))}
        {scene.trees.map((t) => (
          <g key={t.id} transform={`translate(${t.x * 12},${t.y * 7}) scale(${t.scale})`}>
            <rect x="-4" y="0" width="8" height="28" fill="#3a2a24" />
            <polygon points="-28,6 0,-46 28,6" fill={treeColor} />
            <polygon points="-22,-14 0,-62 22,-14" fill={treeColor} />
            <polygon points="-14,-34 0,-74 14,-34" fill={treeAccent} opacity="0.72" />
          </g>
        ))}
        <path d="M0,620 Q600,565 1200,625 L1200,700 L0,700 Z" fill={meta.ground} opacity="0.95" />
      </svg>
      {!reducedMotion && scene.particles.map((pt) => (
        <span
          key={pt.id}
          className="absolute top-[-24px] opacity-75 text-white drop-shadow"
          style={{ left: `${pt.x}%`, fontSize: `${pt.size}px`, animation: `nxJourneyFall ${pt.dur}s linear ${pt.delay}s infinite` }}
        >
          {meta.particle}
        </span>
      ))}
      <style>{`
        @keyframes nxJourneyFall {
          0% { transform: translateY(-24px) translateX(0px) rotate(0deg); opacity: 0; }
          12% { opacity: 0.85; }
          88% { opacity: 0.75; }
          100% { transform: translateY(105vh) translateX(32px) rotate(220deg); opacity: 0; }
        }
      `}</style>
    </div>
  );
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function compressCanvasImage(file, maxDim = 900) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      readFileAsDataUrl(file).then(resolve).catch(reject);
    };
    img.src = url;
  });
}

function getFrameStyleProps(frame, frameColor = '#ffffff') {
  switch (frame) {
    case 'polaroid':
      return { className: 'p-2.5 pb-8 rounded-sm shadow-2xl', style: { background: frameColor } };
    case 'film':
      return { className: 'p-3 border-y-4 border-dashed rounded-sm shadow-2xl', style: { background: '#09090b', borderColor: frameColor } };
    case 'torn':
      return { className: 'p-2.5 rounded-sm border-2 shadow-2xl', style: { background: '#f4ebd9', borderColor: frameColor } };
    case 'gold':
      return { className: 'p-2 rounded-md border-[5px] shadow-2xl', style: { borderColor: frameColor === '#ffffff' ? '#f59e0b' : frameColor, background: '#1c1917' } };
    case 'neon':
      return { className: 'p-1 rounded-2xl border-2 shadow-2xl', style: { borderColor: frameColor === '#ffffff' ? '#a78bfa' : frameColor, boxShadow: `0 0 24px ${frameColor === '#ffffff' ? '#a78bfa' : frameColor}99` } };
    case 'pastel':
      return { className: 'p-2 rounded-3xl border-[4px] shadow-2xl', style: { borderColor: frameColor === '#ffffff' ? '#fbcfe8' : frameColor, background: `${frameColor}25` } };
    case 'glass':
      return { className: 'p-2 rounded-2xl border backdrop-blur-md shadow-2xl', style: { borderColor: 'rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.12)' } };
    case 'rounded':
      return { className: 'rounded-2xl border-2 overflow-hidden shadow-2xl', style: { borderColor: frameColor } };
    default:
      return { className: 'rounded-none border overflow-hidden shadow-2xl', style: { borderColor: frameColor } };
  }
}

export default function JourneyView({ currentUser, onBack }) {
  const [journeys, setJourneys] = useState(() => readCachedJourneys());
  const [activeId, setActiveId] = useState(() => readCachedJourneys()[0]?.id || null);
  const [showHome, setShowHome] = useState(false);
  const [searchQ, setSearchQ] = useState('');

  const [mode, setMode] = useState('edit'); // 'edit' | 'view'
  const [selectTool, setSelectTool] = useState(false);
  const [freezeCanvas, setFreezeCanvas] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectionBox, setSelectionBox] = useState(null);

  const [showThreadPanel, setShowThreadPanel] = useState(false);
  const [showThemePanel, setShowThemePanel] = useState(false);
  const [showEmojiPanel, setShowEmojiPanel] = useState(false);
  const [showGalleryPicker, setShowGalleryPicker] = useState(false);
  const [showMusicPicker, setShowMusicPicker] = useState(false);

  const [galleryPhotos, setGalleryPhotos] = useState([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [nexusTracks, setNexusTracks] = useState([]);
  const [musicSearch, setMusicSearch] = useState('');
  const [musicError, setMusicError] = useState('');

  const [threadDraft, setThreadDraft] = useState('');
  const [saveStatus, setSaveStatus] = useState('saved');

  // Auto-scrolling Timeline Player in View Mode
  const [timelinePlaying, setTimelinePlaying] = useState(false);
  const [timelineSpeed, setTimelineSpeed] = useState(1); // 0.6 | 1 | 1.8
  const [timelineIndex, setTimelineIndex] = useState(0);

  const [zoom, setZoom] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 640 ? 0.56 : 1));
  const [pan, setPan] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 640 ? { x: -105, y: 64 } : { x: 0, y: 0 }));
  const [historyPast, setHistoryPast] = useState([]);
  const [historyFuture, setHistoryFuture] = useState([]);

  const [recording, setRecording] = useState(false);
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const [playingYoutubeId, setPlayingYoutubeId] = useState(null);
  const [autoPlayMusic, setAutoPlayMusic] = useState(true);

  const canvasRef = useRef(null);
  const imageInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const mediaRecRef = useRef(null);
  const recChunksRef = useRef([]);
  const audioElRef = useRef(null);
  const panDragRef = useRef(null);
  const elDragRef = useRef(null);
  const handleDragRef = useRef(null);
  const boxDragRef = useRef(null);
  const knotDragRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const autoPlayedIdRef = useRef(null);
  const [threadProgress, setThreadProgress] = useState(0); // 0..1 along literal thread
  const saveTimerRef = useRef(null);

  const activeJourney = useMemo(
    () => journeys.find((j) => j.id === activeId) || journeys[0] || null,
    [journeys, activeId]
  );

  // Literal draggable thread path (always at least 2 points: Start -> End)
  const threadPath = useMemo(() => {
    const raw = activeJourney?.threadPath;
    if (Array.isArray(raw) && raw.length >= 2) return raw;
    return [
      { id: 'tp-start', x: 240, y: 120 },
      { id: 'tp-end', x: 520, y: 340 }
    ];
  }, [activeJourney?.threadPath]);

  const timelineStops = useMemo(() => {
    const raw = [...(activeJourney?.threads || [])];
    return raw.sort((a, b) => (a.y || 0) - (b.y || 0));
  }, [activeJourney?.threads]);

  // Smooth camera glide literally following the drawn Thread Path in View Mode
  useEffect(() => {
    if (mode !== 'view' || !timelinePlaying || threadPath.length < 2) return;
    let rafId = null;
    let lastTs = performance.now();
    const totalSegments = threadPath.length - 1;
    // Speed scales cleanly with number of knots (Slow ~ 5s/seg, Normal ~ 3s/seg, Fast ~ 1.6s/seg)
    const progPerSec = (0.28 * timelineSpeed) / Math.max(1, totalSegments * 0.55);

    const step = (now) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setThreadProgress((prev) => {
        let next = prev + dt * progPerSec;
        if (next >= 1) {
          next = 1;
          setTimelinePlaying(false);
        }
        const scaled = next * totalSegments;
        const segIdx = Math.min(totalSegments - 1, Math.floor(scaled));
        const localT = scaled - segIdx;
        // Smoothstep easing for silky camera travel
        const easeT = localT * localT * (3 - 2 * localT);
        const p0 = threadPath[segIdx];
        const p1 = threadPath[segIdx + 1];
        const cx = p0.x + (p1.x - p0.x) * easeT;
        const cy = p0.y + (p1.y - p0.y) * easeT;
        setPan({
          x: Math.round(window.innerWidth * 0.5 - cx * zoom),
          y: Math.round(window.innerHeight * 0.5 - cy * zoom)
        });
        setTimelineIndex(segIdx);
        return next;
      });
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [mode, timelinePlaying, timelineSpeed, threadPath, zoom]);

  // Pause audio cleanly on unmount
  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
    };
  }, []);

  // Load journeys & NexTune tracks
  useEffect(() => {
    let alive = true;
    apiFetch('/api/space/journeys')
      .then((res) => {
        if (!alive || !Array.isArray(res?.journeys) || res.journeys.length === 0) return;
        setJourneys(res.journeys);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(res.journeys)); } catch {}
        setActiveId((prev) => (res.journeys.some((j) => j.id === prev) ? prev : res.journeys[0].id));
      })
      .catch(() => {});

    apiFetch('/api/music/tracks')
      .then((res) => {
        if (alive && Array.isArray(res?.tracks)) setNexusTracks(res.tracks);
      })
      .catch(() => {});

    const sock = getSocket();
    const onRemote = (payload) => {
      if (payload?.updatedBy === currentUser?.id) return;
      if (Array.isArray(payload?.journeys) && payload.journeys.length > 0) {
        setJourneys(payload.journeys);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(payload.journeys)); } catch {}
      }
    };
    sock?.on('journey:updated', onRemote);
    return () => {
      alive = false;
      sock?.off('journey:updated', onRemote);
    };
  }, [currentUser?.id]);

  const openGalleryPicker = async () => {
    setShowGalleryPicker(true);
    setGalleryLoading(true);
    try {
      const res = await apiFetch('/api/cloud-files?category=image&shared=1');
      setGalleryPhotos(Array.isArray(res?.files) ? res.files : []);
    } catch {
      setGalleryPhotos([]);
    } finally {
      setGalleryLoading(false);
    }
  };

  const queueSave = useCallback((nextJourneys) => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(nextJourneys)); } catch {}
    setSaveStatus('saving');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        await apiFetch('/api/space/journeys', {
          method: 'PUT',
          body: JSON.stringify({ journeys: nextJourneys })
        });
        setSaveStatus('saved');
      } catch {
        setSaveStatus('offline');
      }
    }, 650);
  }, []);

  const updateActiveJourney = useCallback(
    (updater, { recordHistory = true } = {}) => {
      setJourneys((prev) => {
        const next = prev.map((j) => {
          if (j.id !== (activeJourney?.id || prev[0]?.id)) return j;
          if (recordHistory) {
            setHistoryPast((p) => [...p.slice(-19), j]);
            setHistoryFuture([]);
          }
          const updated = typeof updater === 'function' ? updater(j) : { ...j, ...updater };
          return { ...updated, updatedAt: new Date().toISOString() };
        });
        queueSave(next);
        return next;
      });
    },
    [activeJourney?.id, queueSave]
  );

  const handleUndo = () => {
    if (!historyPast.length || !activeJourney) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((p) => p.slice(0, -1));
    setHistoryFuture((f) => [activeJourney, ...f.slice(0, 19)]);
    setJourneys((prev) => {
      const next = prev.map((j) => (j.id === activeJourney.id ? previous : j));
      queueSave(next);
      return next;
    });
  };

  const handleRedo = () => {
    if (!historyFuture.length || !activeJourney) return;
    const restored = historyFuture[0];
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((p) => [...p.slice(-19), activeJourney]);
    setJourneys((prev) => {
      const next = prev.map((j) => (j.id === activeJourney.id ? restored : j));
      queueSave(next);
      return next;
    });
  };

  const addElement = useCallback(
    (partial) => {
      if (!activeJourney) return;
      const maxZ = activeJourney.elements.reduce((m, e) => Math.max(m, e.z || 1), 1);
      const centerX = Math.round((window.innerWidth * 0.35 - pan.x) / zoom);
      const centerY = Math.round((window.innerHeight * 0.25 - pan.y) / zoom);
      const el = {
        id: makeId('el'),
        x: Math.max(-2500, centerX + Math.round((Math.random() - 0.5) * 70)),
        y: Math.max(-2500, centerY + Math.round((Math.random() - 0.5) * 70)),
        w: 220,
        h: 120,
        rotation: 0,
        z: maxZ + 1,
        locked: false,
        ...partial
      };
      updateActiveJourney((j) => ({ ...j, elements: [...j.elements, el] }));
      setSelectedIds([el.id]);
      setMode('edit');
    },
    [activeJourney, pan.x, pan.y, zoom, updateActiveJourney]
  );

  const selectedEl = useMemo(
    () => (selectedIds.length === 1 ? activeJourney?.elements.find((e) => e.id === selectedIds[0]) || null : null),
    [activeJourney, selectedIds]
  );

  const patchElement = (id, patch, recordHistory = false) => {
    updateActiveJourney(
      (j) => ({
        ...j,
        elements: j.elements.map((e) => (e.id === id ? { ...e, ...patch } : e))
      }),
      { recordHistory }
    );
  };

  const deleteSelected = () => {
    if (!selectedIds.length) return;
    const idSet = new Set(selectedIds);
    updateActiveJourney((j) => ({
      ...j,
      elements: j.elements.filter((e) => !idSet.has(e.id))
    }));
    setSelectedIds([]);
  };

  const duplicateElement = (el) => {
    addElement({ ...el, id: makeId('el'), x: el.x + 28, y: el.y + 28 });
  };

  // Clipboard paste image
  useEffect(() => {
    const onPaste = async (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const items = e.clipboardData?.items || [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const src = await compressCanvasImage(file);
            addElement({ type: 'image', w: 250, h: 200, rotation: Math.round((Math.random() - 0.5) * 10), src, frame: 'polaroid', frameColor: '#ffffff', caption: 'Pasted memory', tape: true });
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addElement]);

  const handleImagePick = async (files) => {
    for (const file of Array.from(files || [])) {
      if (!file.type.startsWith('image/')) continue;
      const src = await compressCanvasImage(file);
      addElement({ type: 'image', w: 250, h: 200, rotation: Math.round((Math.random() - 0.5) * 12), src, frame: 'polaroid', frameColor: '#ffffff', caption: file.name.replace(/\.[^/.]+$/, '').slice(0, 40), tape: true });
    }
  };

  const handleAudioPick = async (files) => {
    const f = files?.[0];
    if (!f) return;
    const src = await readFileAsDataUrl(f);
    addElement({ type: 'voice', w: 260, h: 74, title: f.name.replace(/\.[^/.]+$/, '').slice(0, 36), src });
  };

  const toggleVoiceRecord = async () => {
    if (recording) {
      mediaRecRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: 'audio/webm' });
        const src = await readFileAsDataUrl(blob);
        addElement({ type: 'voice', w: 260, h: 74, title: `Voice Note · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, src });
      };
      mediaRecRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      audioInputRef.current?.click();
    }
  };

  // Clean audio playback: uses real NexTune audioUrl / audio_url or uploaded dataURL
  const stopAudioPlayback = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    setPlayingAudioId(null);
    setPlayingYoutubeId(null);
  }, []);

  const playAudioElement = useCallback((el, { silent = false } = {}) => {
    if (!el) return;
    if (!silent) setMusicError('');
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    // Handle YouTube music cards via embedded mini-player instead of HTML5 Audio
    const ytMatch = el.youtubeVideoId || (String(el.audioUrl || el.src || '').match(/(?:v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1] || null);
    if (ytMatch) {
      setPlayingAudioId(el.id);
      setPlayingYoutubeId({ elId: el.id, videoId: ytMatch, title: el.title || 'Track' });
      return;
    }
    setPlayingYoutubeId(null);
    let rawSrc = el.streamUrl || el.audioUrl || el.src || '';
    if (!rawSrc && el.trackId) {
      rawSrc = `/api/music/tracks/${el.trackId}/stream`;
    }
    if (!rawSrc) {
      if (!silent) setMusicError('Re-add this song from NexTune so it gets a valid stream link.');
      return;
    }
    const finalSrc = rawSrc.startsWith('data:') || rawSrc.startsWith('blob:') ? rawSrc : resolveAuthMediaUrl(rawSrc);
    const a = new Audio(finalSrc);
    audioElRef.current = a;
    a.onended = () => {
      if (audioElRef.current === a) {
        setPlayingAudioId(null);
      }
    };
    a.onerror = () => {
      if (audioElRef.current === a) {
        setPlayingAudioId(null);
        if (!silent) setMusicError(`Could not play "${el.title || 'audio'}".`);
      }
    };
    setPlayingAudioId(el.id);
    a.play().catch(() => {
      if (audioElRef.current === a) {
        setPlayingAudioId(null);
        if (!silent) setMusicError(`Tap Play on "${el.title || 'audio'}" to allow sound on this device.`);
      }
    });
  }, []);

  // Auto-play nearest music/voice card as you glide along the thread in View Mode
  useEffect(() => {
    if (mode !== 'view' || !timelinePlaying || !autoPlayMusic) return;
    const mediaEls = (activeJourney?.elements || []).filter((e) => (e.type === 'music' || e.type === 'voice') && (e.audioUrl || e.src));
    if (!mediaEls.length) return;
    const totalSeg = Math.max(1, threadPath.length - 1);
    const scaled = threadProgress * totalSeg;
    const segIdx = Math.min(totalSeg - 1, Math.floor(scaled));
    const localT = scaled - segIdx;
    const p0 = threadPath[segIdx];
    const p1 = threadPath[segIdx + 1];
    const cx = p0.x + (p1.x - p0.x) * localT;
    const cy = p0.y + (p1.y - p0.y) * localT;

    let nearest = null;
    let bestDist = Infinity;
    for (const el of mediaEls) {
      const ex = (el.x || 0) + (el.w || 220) / 2;
      const ey = (el.y || 0) + (el.h || 78) / 2;
      const d = Math.hypot(ex - cx, ey - cy);
      if (d < bestDist) {
        bestDist = d;
        nearest = el;
      }
    }
    const target = bestDist <= 560 ? nearest : (threadProgress < 0.08 ? mediaEls.find((e) => e.type === 'music') || mediaEls[0] : null);
    if (target && autoPlayedIdRef.current !== target.id) {
      autoPlayedIdRef.current = target.id;
      playAudioElement(target, { silent: true });
    }
  }, [mode, timelinePlaying, autoPlayMusic, threadProgress, threadPath, activeJourney?.elements, playAudioElement]);

  const toggleAudioPlay = (el) => {
    if (playingAudioId === el.id) {
      stopAudioPlayback();
      return;
    }
    autoPlayedIdRef.current = el.id;
    playAudioElement(el);
  };

  // Auto-fit entire Journey nicely on phone or PC
  const fitToJourney = useCallback(() => {
    const items = [...(activeJourney?.elements || []), ...threadPath];
    if (!items.length) {
      setZoom(typeof window !== 'undefined' && window.innerWidth < 640 ? 0.56 : 1);
      setPan(typeof window !== 'undefined' && window.innerWidth < 640 ? { x: -105, y: 64 } : { x: 0, y: 0 });
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const it of items) {
      const w = it.w || 40;
      const h = it.h || 40;
      minX = Math.min(minX, it.x || 0);
      minY = Math.min(minY, it.y || 0);
      maxX = Math.max(maxX, (it.x || 0) + w);
      maxY = Math.max(maxY, (it.y || 0) + h);
    }
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 720;
    const padX = vw < 640 ? 48 : 220;
    const padY = vw < 640 ? 180 : 140;
    const contentW = Math.max(200, maxX - minX);
    const contentH = Math.max(200, maxY - minY);
    const nextZoom = Math.max(0.32, Math.min(1.25, +Math.min((vw - padX) / contentW, (vh - padY) / contentH).toFixed(2)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setZoom(nextZoom);
    setPan({ x: Math.round(vw * 0.5 - cx * nextZoom), y: Math.round(vh * 0.46 - cy * nextZoom) });
  }, [activeJourney?.elements, threadPath]);

  const handleExtendLiteralThread = () => {
    const last = threadPath[threadPath.length - 1] || { x: 240, y: 120 };
    const nextPt = {
      id: makeId('tp'),
      x: Math.round(last.x + (Math.random() > 0.5 ? 180 : -140)),
      y: Math.round(last.y + 190)
    };
    const nextPath = [...threadPath, nextPt];
    updateActiveJourney({ threadPath: nextPath });
    setPan({
      x: Math.round(window.innerWidth * 0.5 - nextPt.x * zoom),
      y: Math.round(window.innerHeight * 0.5 - nextPt.y * zoom)
    });
  };

  const handleTrimLiteralThread = () => {
    if (threadPath.length <= 2) return;
    updateActiveJourney({ threadPath: threadPath.slice(0, -1) });
  };

  const startKnotDrag = (e, idx) => {
    if (mode !== 'edit') return;
    e.stopPropagation();
    e.preventDefault();
    try { canvasRef.current?.setPointerCapture?.(e.pointerId); } catch {}
    knotDragRef.current = { idx, startX: e.clientX, startY: e.clientY, origX: threadPath[idx].x, origY: threadPath[idx].y };
  };

  const handleExtendThread = () => {
    if (!activeJourney) return;
    const maxY = activeJourney.elements.reduce((m, e) => Math.max(m, (e.y || 0) + (e.h || 120)), 220);
    const nextY = maxY + 120;
    const num = (activeJourney.threads?.length || 0) + 1;
    const threadEntry = {
      id: makeId('t'),
      author: currentUser?.displayName || currentUser?.username || 'You',
      text: `Chapter #${num}`,
      createdAt: new Date().toISOString(),
      x: 260,
      y: nextY,
      likes: 0
    };
    const newNote = {
      id: makeId('el'),
      type: 'sticky',
      x: 260,
      y: nextY,
      w: 240,
      h: 140,
      rotation: Math.round((Math.random() - 0.5) * 6),
      z: (activeJourney.elements.length || 1) + 2,
      locked: false,
      colorId: 'lavender',
      text: `Chapter #${num}…`
    };
    const connector = {
      id: makeId('el'),
      type: 'arrow',
      x: 340,
      y: maxY + 12,
      w: 50,
      h: 95,
      rotation: 90,
      z: 1,
      locked: false,
      color: '#c4b5fd',
      curve: 22,
      dashed: true,
      strokeWidth: 3
    };
    updateActiveJourney((j) => ({
      ...j,
      threads: [...(j.threads || []), threadEntry],
      elements: [...j.elements, connector, newNote]
    }));
    setPan({ x: 0, y: Math.max(-nextY + 180, -nextY * zoom + 220) });
    setSelectedIds([newNote.id]);
  };

  const handleAddThreadComment = (e) => {
    e.preventDefault();
    const text = threadDraft.trim();
    if (!text || !activeJourney) return;
    const item = {
      id: makeId('t'),
      author: currentUser?.displayName || currentUser?.username || 'You',
      text,
      createdAt: new Date().toISOString(),
      x: Math.round((-pan.x + 240) / zoom),
      y: Math.round((-pan.y + 180) / zoom),
      likes: 0
    };
    updateActiveJourney((j) => ({ ...j, threads: [...(j.threads || []), item] }), { recordHistory: false });
    setThreadDraft('');
  };

  const handleCreateJourney = () => {
    const j = createStarterJourney(`Journey ${journeys.length + 1}`, 'auto');
    const next = [j, ...journeys];
    setJourneys(next);
    setActiveId(j.id);
    setShowHome(false);
    setPan({ x: 0, y: 0 });
    setZoom(1);
    queueSave(next);
  };

  const handleDuplicateJourney = (target) => {
    const copy = { ...target, id: makeId('j'), name: `${target.name} (Copy)`, updatedAt: new Date().toISOString() };
    const next = [copy, ...journeys];
    setJourneys(next);
    queueSave(next);
  };

  const handleDeleteJourney = (id) => {
    if (journeys.length <= 1) return;
    if (!window.confirm('Delete this Journey? This cannot be undone.')) return;
    const next = journeys.filter((j) => j.id !== id);
    setJourneys(next);
    if (activeId === id) setActiveId(next[0]?.id || null);
    queueSave(next);
  };

  // Pointer down on canvas background (pinch-zoom OR marquee Select Tool OR Pan)
  const onCanvasPointerDown = (e) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2 && !freezeCanvas) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchRef.current = { startDist: Math.max(10, dist), startZoom: zoom };
      panDragRef.current = null;
      elDragRef.current = null;
      return;
    }
    if (e.target !== canvasRef.current) return;
    try { canvasRef.current?.setPointerCapture?.(e.pointerId); } catch {}
    if (mode === 'edit' && selectTool) {
      const rect = canvasRef.current.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      boxDragRef.current = { startX: sx, startY: sy, curX: sx, curY: sy };
      setSelectionBox({ x: sx, y: sy, w: 0, h: 0 });
      setSelectedIds([]);
      return;
    }
    setSelectedIds([]);
    if (freezeCanvas) return;
    panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
  };

  // Start dragging single OR multi-selected group (ignores buttons/icons inside cards!)
  const startDragEl = (e, el) => {
    if (mode !== 'edit' || el.locked) return;
    if (e.target?.closest?.('button, input, textarea, select, [data-handle]')) return;
    e.stopPropagation();
    try { canvasRef.current?.setPointerCapture?.(e.pointerId); } catch {}

    let nextIds = selectedIds;
    if (e.shiftKey) {
      nextIds = selectedIds.includes(el.id) ? selectedIds.filter((id) => id !== el.id) : [...selectedIds, el.id];
      setSelectedIds(nextIds);
    } else if (!selectedIds.includes(el.id)) {
      nextIds = [el.id];
      setSelectedIds(nextIds);
    }

    const origins = {};
    for (const item of activeJourney.elements) {
      if (nextIds.includes(item.id) && !item.locked) {
        origins[item.id] = { x: item.x, y: item.y };
      }
    }
    elDragRef.current = { startX: e.clientX, startY: e.clientY, origins };
  };

  // Direct on-element resize & rotate handle drag
  const startHandleDrag = (e, el, kind) => {
    e.stopPropagation();
    e.preventDefault();
    try { canvasRef.current?.setPointerCapture?.(e.pointerId); } catch {}
    const rect = canvasRef.current.getBoundingClientRect();
    handleDragRef.current = {
      id: el.id,
      kind,
      startX: e.clientX,
      startY: e.clientY,
      origW: el.w || 220,
      origH: el.h || 120,
      origRot: el.rotation || 0,
      cx: rect.left + pan.x + (el.x + (el.w || 220) / 2) * zoom,
      cy: rect.top + pan.y + (el.y + (el.h || 120) / 2) * zoom
    };
  };

  const onPointerMove = (e) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinchRef.current && pointersRef.current.size === 2 && !freezeCanvas) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const scale = dist / pinchRef.current.startDist;
      const nextZ = Math.max(0.32, Math.min(2.2, +(pinchRef.current.startZoom * scale).toFixed(2)));
      setZoom(nextZ);
      return;
    }
    if (knotDragRef.current) {
      const k = knotDragRef.current;
      const dx = (e.clientX - k.startX) / zoom;
      const dy = (e.clientY - k.startY) / zoom;
      const nextPath = threadPath.map((pt, i) =>
        i === k.idx ? { ...pt, x: Math.round(k.origX + dx), y: Math.round(k.origY + dy) } : pt
      );
      updateActiveJourney({ threadPath: nextPath }, { recordHistory: false });
      return;
    }
    if (handleDragRef.current) {
      const h = handleDragRef.current;
      if (h.kind === 'resize') {
        const dx = (e.clientX - h.startX) / zoom;
        const dy = (e.clientY - h.startY) / zoom;
        patchElement(h.id, {
          w: Math.max(56, Math.round(h.origW + dx)),
          h: Math.max(40, Math.round(h.origH + dy))
        });
      } else if (h.kind === 'rotate') {
        const angle = (Math.atan2(e.clientY - h.cy, e.clientX - h.cx) * 180) / Math.PI + 90;
        patchElement(h.id, { rotation: Math.round(angle) });
      }
      return;
    }
    if (boxDragRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const b = boxDragRef.current;
      setSelectionBox({
        x: Math.min(b.startX, cx),
        y: Math.min(b.startY, cy),
        w: Math.abs(cx - b.startX),
        h: Math.abs(cy - b.startY)
      });
      b.curX = cx;
      b.curY = cy;
      return;
    }
    if (elDragRef.current) {
      const dx = (e.clientX - elDragRef.current.startX) / zoom;
      const dy = (e.clientY - elDragRef.current.startY) / zoom;
      const origins = elDragRef.current.origins;
      updateActiveJourney(
        (j) => ({
          ...j,
          elements: j.elements.map((it) =>
            origins[it.id] ? { ...it, x: Math.round(origins[it.id].x + dx), y: Math.round(origins[it.id].y + dy) } : it
          )
        }),
        { recordHistory: false }
      );
      return;
    }
    if (panDragRef.current && !freezeCanvas) {
      setPan({
        x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
        y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY)
      });
    }
  };

  const onPointerUp = (e) => {
    if (e?.pointerId != null) {
      pointersRef.current.delete(e.pointerId);
      try { canvasRef.current?.releasePointerCapture?.(e.pointerId); } catch {}
    }
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (boxDragRef.current && activeJourney) {
      const b = boxDragRef.current;
      const minX = (Math.min(b.startX, b.curX) - pan.x) / zoom;
      const maxX = (Math.max(b.startX, b.curX) - pan.x) / zoom;
      const minY = (Math.min(b.startY, b.curY) - pan.y) / zoom;
      const maxY = (Math.max(b.startY, b.curY) - pan.y) / zoom;
      const hits = activeJourney.elements
        .filter((el) => el.x + (el.w || 100) >= minX && el.x <= maxX && el.y + (el.h || 80) >= minY && el.y <= maxY)
        .map((el) => el.id);
      setSelectedIds(hits);
      boxDragRef.current = null;
      setSelectionBox(null);
    }
    knotDragRef.current = null;
    handleDragRef.current = null;
    elDragRef.current = null;
    panDragRef.current = null;
  };

  const onWheelZoom = (e) => {
    if (freezeCanvas) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom((z) => Math.max(0.35, Math.min(2.2, +(z + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2))));
    } else {
      setPan((p) => ({ x: p.x - e.deltaX * 0.6, y: p.y - e.deltaY * 0.6 }));
    }
  };

  const filteredJourneys = journeys.filter((j) => !searchQ.trim() || j.name.toLowerCase().includes(searchQ.trim().toLowerCase()));
  const filteredTracks = nexusTracks.filter((t) => !musicSearch.trim() || `${t.title} ${t.artist}`.toLowerCase().includes(musicSearch.trim().toLowerCase()));

  if (!activeJourney) return null;

  return (
    <div
      className="relative flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-950 text-white"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (mode === 'edit' && e.dataTransfer?.files?.length) handleImagePick(e.dataTransfer.files);
      }}
    >
      <SeasonalWorld
        season={activeJourney.season}
        seed={activeJourney.seed}
        opacity={activeJourney.bgOpacity ?? 0.9}
        reducedMotion={Boolean(activeJourney.reducedMotion)}
      />

      <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { handleImagePick(e.target.files); e.target.value = ''; }} />
      <input ref={audioInputRef} type="file" accept="audio/*" className="hidden" onChange={(e) => { handleAudioPick(e.target.files); e.target.value = ''; }} />

      {/* Canvas */}
      <div
        ref={canvasRef}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheelZoom}
        className={`relative flex-1 overflow-hidden touch-none ${
          selectTool && mode === 'edit' ? 'cursor-crosshair' : freezeCanvas ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {/* Marquee Selection Box */}
        {selectionBox && (
          <div
            className="absolute border-2 border-violet-400 bg-violet-500/20 rounded pointer-events-none z-30"
            style={{ left: selectionBox.x, top: selectionBox.y, width: selectionBox.w, height: selectionBox.h }}
          />
        )}

        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
            transition: undefined
          }}
          className="absolute inset-0 pointer-events-none"
        >
          {/* Literal Extendable Glowing Thread Path */}
          {(() => {
            const color = activeJourney.threadColor || '#c4b5fd';
            const d = threadPath.reduce((acc, pt, i) => {
              if (i === 0) return `M ${pt.x} ${pt.y}`;
              const prev = threadPath[i - 1];
              const midX = (prev.x + pt.x) / 2;
              const midY = (prev.y + pt.y) / 2;
              return `${acc} Q ${prev.x} ${midY} ${midX} ${midY} T ${pt.x} ${pt.y}`;
            }, '');
            return (
              <>
                <svg className="absolute left-0 top-0 overflow-visible pointer-events-none" style={{ width: 1, height: 1, zIndex: 0 }}>
                  <path d={d} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" opacity="0.22" />
                  <path d={d} fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round" strokeDasharray="10 8" opacity="0.95" />
                </svg>
                {mode === 'edit' && threadPath.map((pt, idx) => {
                  const isStart = idx === 0;
                  const isEnd = idx === threadPath.length - 1;
                  return (
                    <div
                      key={pt.id || idx}
                      onPointerDown={(e) => startKnotDrag(e, idx)}
                      style={{
                        position: 'absolute',
                        left: `${pt.x}px`,
                        top: `${pt.y}px`,
                        transform: 'translate(-50%, -50%)',
                        zIndex: 4
                      }}
                      title={isStart ? 'Drag Start of thread anywhere' : isEnd ? 'Drag End of thread anywhere' : `Drag thread knot #${idx + 1}`}
                      className={`pointer-events-auto cursor-grab active:cursor-grabbing select-none rounded-full shadow-xl border-2 border-white flex items-center justify-center font-bold text-[10px] ${
                        isStart
                          ? 'px-2.5 h-7 bg-emerald-500 text-zinc-950'
                          : isEnd
                            ? 'px-2.5 h-7 bg-violet-600 text-white'
                            : 'w-6 h-6 bg-zinc-900 text-violet-200'
                      }`}
                    >
                      {isStart ? 'START' : isEnd ? 'END' : idx + 1}
                    </div>
                  );
                })}
              </>
            );
          })()}

          {[...activeJourney.elements]
            .sort((a, b) => (a.z || 1) - (b.z || 1))
            .map((el) => {
              const isSelected = selectedIds.includes(el.id);
              const frameProps = el.type === 'image' ? getFrameStyleProps(el.frame, el.frameColor) : null;
              return (
                <div
                  key={el.id}
                  onPointerDown={(e) => startDragEl(e, el)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (mode === 'edit' && !e.shiftKey && !selectedIds.includes(el.id)) setSelectedIds([el.id]);
                  }}
                  style={{
                    position: 'absolute',
                    left: `${el.x}px`,
                    top: `${el.y}px`,
                    width: `${el.w}px`,
                    minHeight: `${el.h}px`,
                    transform: `rotate(${el.rotation || 0}deg)`,
                    zIndex: el.z || 1
                  }}
                  className={`pointer-events-auto select-none ${
                    mode === 'edit' && isSelected ? 'ring-2 ring-violet-400 ring-offset-2 ring-offset-transparent rounded-xl' : ''
                  } ${mode === 'edit' && !el.locked ? 'cursor-move' : 'cursor-default'}`}
                >
                  {/* DIRECT ROTATE & RESIZE HANDLES ON EVERY SELECTED ELEMENT */}
                  {mode === 'edit' && isSelected && !el.locked && selectedIds.length === 1 && (
                    <>
                      <button
                        type="button"
                        data-handle="rotate"
                        onPointerDown={(e) => startHandleDrag(e, el, 'rotate')}
                        title="Drag to rotate"
                        className="absolute -top-4 -right-4 z-30 h-7 w-7 rounded-full bg-violet-500 hover:bg-violet-400 border-2 border-white text-white shadow-lg flex items-center justify-center cursor-grab"
                      >
                        <RotateCw className="h-3.5 w-3.5 pointer-events-none" />
                      </button>
                      <button
                        type="button"
                        data-handle="resize"
                        onPointerDown={(e) => startHandleDrag(e, el, 'resize')}
                        title="Drag to resize"
                        className="absolute -bottom-3.5 -right-3.5 z-30 h-7 w-7 rounded-full bg-sky-500 hover:bg-sky-400 border-2 border-white text-white shadow-lg flex items-center justify-center cursor-nwse-resize"
                      >
                        <Maximize2 className="h-3.5 w-3.5 pointer-events-none" />
                      </button>
                    </>
                  )}

                  {el.type === 'text' && (
                    <textarea
                      value={el.text || ''}
                      readOnly={mode !== 'edit' || el.locked}
                      onChange={(e) => patchElement(el.id, { text: e.target.value })}
                      rows={2}
                      style={{
                        color: el.color || '#ffffff',
                        fontSize: `${el.fontSize || 28}px`,
                        fontFamily: el.fontStyle === 'hand' ? "'Segoe Script', 'Comic Sans MS', cursive" : 'inherit',
                        textShadow: '0 2px 12px rgba(0,0,0,0.45)'
                      }}
                      className="w-full h-full bg-transparent outline-none resize-none font-bold leading-snug"
                    />
                  )}

                  {el.type === 'sticky' && (() => {
                    const col = STICKY_COLORS.find((c) => c.id === el.colorId) || STICKY_COLORS[0];
                    return (
                      <div
                        style={{
                          background: col.bg,
                          color: col.text,
                          backgroundImage: col.lined ? 'repeating-linear-gradient(transparent, transparent 23px, rgba(0,0,0,0.1) 24px)' : undefined
                        }}
                        className="w-full h-full rounded-md p-3.5 shadow-2xl border border-black/10 relative"
                      >
                        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-12 h-4 bg-white/45 rounded-sm rotate-1 shadow" />
                        <textarea
                          value={el.text || ''}
                          readOnly={mode !== 'edit' || el.locked}
                          onChange={(e) => patchElement(el.id, { text: e.target.value })}
                          className="w-full h-full min-h-[120px] bg-transparent outline-none resize-none text-sm font-medium leading-6"
                          style={{ fontFamily: "'Segoe Script', 'Comic Sans MS', cursive" }}
                        />
                      </div>
                    );
                  })()}

                  {el.type === 'image' && (
                    <div className={`relative w-full ${frameProps.className}`} style={frameProps.style}>
                      {el.tape && <span className="absolute -top-2 left-1/2 -translate-x-1/2 w-14 h-4 bg-amber-100/70 rotate-[-3deg] shadow z-10 pointer-events-none" />}
                      <img src={el.src?.startsWith('data:') ? el.src : resolveAuthMediaUrl(el.src)} alt={el.caption || 'Journey photo'} className="w-full h-auto max-h-[300px] object-cover block" />
                      {el.frame === 'polaroid' && (
                        <input
                          value={el.caption || ''}
                          readOnly={mode !== 'edit' || el.locked}
                          onChange={(e) => patchElement(el.id, { caption: e.target.value })}
                          placeholder="Add caption…"
                          className="mt-1.5 w-full bg-transparent text-center text-xs font-medium text-zinc-700 outline-none"
                        />
                      )}
                    </div>
                  )}

                  {el.type === 'arrow' && (
                    <svg viewBox="0 0 140 70" className="w-full h-full overflow-visible drop-shadow">
                      <defs>
                        <marker id={`ah-${el.id}`} markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
                          <path d="M0,0 L8,4 L0,8 Z" fill={el.color || '#ffffff'} />
                        </marker>
                      </defs>
                      <path
                        d={`M 8 35 Q 70 ${35 + (el.curve ?? -30)} 130 35`}
                        fill="none"
                        stroke={el.color || '#ffffff'}
                        strokeWidth={el.strokeWidth || 3}
                        strokeDasharray={el.dashed ? '8 6' : undefined}
                        strokeLinecap="round"
                        markerEnd={`url(#ah-${el.id})`}
                      />
                    </svg>
                  )}

                  {el.type === 'sticker' && (
                    <div className="flex items-center justify-center w-full h-full leading-none drop-shadow-xl" style={{ fontSize: `${Math.max(28, Math.round((el.w || 72) * 0.72))}px` }}>
                      {el.glyph || '✨'}
                    </div>
                  )}

                  {el.type === 'divider' && <div className="w-full h-1 rounded-full bg-gradient-to-r from-transparent via-white/80 to-transparent my-4 shadow" />}

                  {el.type === 'gallery' && (
                    <div className="rounded-2xl border border-teal-400/35 bg-zinc-950/88 backdrop-blur-xl p-2.5 shadow-2xl space-y-2 w-full">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="text-[11px] font-bold text-teal-200 flex items-center gap-1.5">
                          <Images className="h-3.5 w-3.5" /> Nexus Gallery Window
                        </span>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); openGalleryPicker(); }}
                          className="px-2 py-0.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/35 text-[10px] font-semibold text-teal-200"
                        >
                          + Refresh / Add
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                        {(Array.isArray(el.photos) && el.photos.length > 0 ? el.photos : galleryPhotos.slice(0, 9)).map((f, idx) => {
                          const url = f.downloadUrl || (f.id ? `/api/cloud-files/${f.id}/download` : f.src || '');
                          return (
                            <button
                              key={f.id || idx}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                addElement({
                                  type: 'image',
                                  w: 220,
                                  h: 175,
                                  rotation: Math.round((Math.random() - 0.5) * 10),
                                  src: url,
                                  frame: 'polaroid',
                                  frameColor: '#ffffff',
                                  caption: (f.fileName || '').replace(/\.[^/.]+$/, '').slice(0, 28),
                                  tape: true
                                });
                              }}
                              className="aspect-square rounded-lg overflow-hidden border border-white/15 hover:border-teal-300 transition-colors"
                              title="Tap to drop onto Journey"
                            >
                              <img src={resolveAuthMediaUrl(url)} alt={f.fileName || 'Gallery photo'} className="w-full h-full object-cover" />
                            </button>
                          );
                        })}
                        {(!Array.isArray(el.photos) || el.photos.length === 0) && galleryPhotos.length === 0 && (
                          <div className="col-span-3 py-6 text-center text-[10px] text-zinc-400">
                            Tap "+ Refresh / Add" to load your Nexus Gallery photos here!
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {el.type === 'voice' && (
                    <div className="rounded-2xl border border-white/20 bg-zinc-950/80 backdrop-blur-md px-3.5 py-2.5 shadow-2xl flex items-center gap-3">
                      <button type="button" onClick={() => toggleAudioPlay(el)} className="h-10 w-10 rounded-full bg-violet-500 hover:bg-violet-400 text-white flex items-center justify-center shrink-0">
                        {playingAudioId === el.id ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="text-[11px] font-semibold truncate">{el.title || 'Voice Note'}</div>
                        <div className="flex items-center gap-[3px] h-5 mt-1">
                          {[30, 65, 90, 45, 80, 100, 55, 70, 40, 85, 60, 35].map((ht, i) => (
                            <span key={i} className={`w-[3px] rounded-full ${playingAudioId === el.id ? 'bg-violet-400 animate-pulse' : 'bg-white/45'}`} style={{ height: `${ht}%` }} />
                          ))}
                        </div>
                      </div>
                      <Mic className="h-4 w-4 text-violet-300 shrink-0" />
                    </div>
                  )}

                  {el.type === 'music' && (
                    <div className={`rounded-2xl border bg-gradient-to-br from-violet-950/92 via-indigo-950/92 to-zinc-950/94 backdrop-blur-md p-3.5 shadow-2xl flex items-center gap-3 ${playingAudioId === el.id ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-violet-400/35'}`}>
                      <div className="h-12 w-12 rounded-xl bg-violet-500/30 border border-violet-300/30 flex items-center justify-center shrink-0 overflow-hidden">
                        {el.coverUrl ? <img src={resolveAuthMediaUrl(el.coverUrl)} alt="" className="w-full h-full object-cover" /> : <Music className="h-6 w-6 text-violet-200" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">{el.title || 'Track'}</div>
                        <div className="text-[10px] text-violet-200/80 truncate">{el.artist || 'NexTune'}</div>
                      </div>
                      <button type="button" onClick={() => toggleAudioPlay(el)} className="h-9 w-9 rounded-full bg-white text-zinc-950 hover:bg-violet-100 flex items-center justify-center shrink-0">
                        {playingAudioId === el.id ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>

      {/* Unified Responsive Top Bar (zero overlap on phones!) */}
      <div className="absolute top-0 left-0 right-0 z-20 p-2 sm:p-3 flex items-center justify-between gap-1.5 pointer-events-none">
        <div className="flex items-center gap-1.5 min-w-0 pointer-events-auto">
          {onBack && (
            <button type="button" onClick={onBack} className="p-2 sm:p-2.5 rounded-2xl bg-zinc-950/82 border border-white/15 backdrop-blur-md hover:bg-zinc-900 shrink-0 shadow-xl" title="Back">
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <button type="button" onClick={() => setShowHome((v) => !v)} className="px-2.5 sm:px-3.5 py-2 rounded-2xl bg-zinc-950/82 border border-white/15 backdrop-blur-md hover:bg-zinc-900 flex items-center gap-1.5 shadow-xl min-w-0">
            <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-violet-300 shrink-0" />
            <span className="text-[11px] sm:text-xs font-bold truncate max-w-[82px] sm:max-w-[170px]">{activeJourney.name}</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-70 shrink-0" />
          </button>

          {/* Edit Mode vs View Mode Toggle */}
          <div className="inline-flex rounded-2xl bg-zinc-950/85 border border-white/15 backdrop-blur-md p-0.5 sm:p-1 shadow-xl shrink-0">
            <button
              type="button"
              onClick={() => { setMode('edit'); setTimelinePlaying(false); stopAudioPlayback(); autoPlayedIdRef.current = null; }}
              className={`px-2 sm:px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 ${mode === 'edit' ? 'bg-violet-600 text-white' : 'text-zinc-300 hover:text-white'}`}
              title="Edit Mode"
            >
              <Pencil className="h-3 w-3" /> <span className="hidden sm:inline">Edit</span>
            </button>
            <button
              type="button"
              onClick={() => { setMode('view'); setSelectedIds([]); setSelectTool(false); }}
              className={`px-2 sm:px-2.5 py-1 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 ${mode === 'view' ? 'bg-emerald-600 text-white' : 'text-zinc-300 hover:text-white'}`}
              title="View Mode"
            >
              <Eye className="h-3 w-3" /> <span className="hidden sm:inline">View</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 pointer-events-auto">
          <button
            type="button"
            onClick={fitToJourney}
            className="p-2 rounded-2xl bg-zinc-950/82 border border-white/15 backdrop-blur-md hover:bg-zinc-900 shadow-xl sm:hidden"
            title="Fit Journey on screen"
          >
            <Crosshair className="h-3.5 w-3.5 text-emerald-300" />
          </button>
          <button
            type="button"
            onClick={() => setFreezeCanvas((f) => !f)}
            className={`p-2 sm:px-2.5 sm:py-2 rounded-2xl border backdrop-blur-md text-xs font-semibold inline-flex items-center gap-1.5 shadow-xl ${
              freezeCanvas ? 'bg-sky-500/35 border-sky-400/60 text-sky-100' : 'bg-zinc-950/82 border-white/15 hover:bg-zinc-900'
            }`}
            title={freezeCanvas ? 'Unfreeze canvas panning' : 'Freeze canvas so it does not move when dragging'}
          >
            <Snowflake className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{freezeCanvas ? 'Frozen' : 'Freeze'}</span>
          </button>

          <div className="hidden sm:flex items-center gap-1 rounded-2xl bg-zinc-950/82 border border-white/15 backdrop-blur-md p-1 shadow-xl">
            <button type="button" onClick={handleUndo} disabled={!historyPast.length} className="p-1.5 rounded-xl hover:bg-white/10 disabled:opacity-35" title="Undo"><Undo2 className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={handleRedo} disabled={!historyFuture.length} className="p-1.5 rounded-xl hover:bg-white/10 disabled:opacity-35" title="Redo"><Redo2 className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => setZoom((z) => Math.max(0.32, +(z - 0.15).toFixed(2)))} className="p-1.5 rounded-xl hover:bg-white/10" title="Zoom Out"><ZoomOut className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={fitToJourney} className="px-2 py-1 text-[11px] font-semibold rounded-xl hover:bg-white/10" title="Fit Journey">{Math.round(zoom * 100)}%</button>
            <button type="button" onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))} className="p-1.5 rounded-xl hover:bg-white/10" title="Zoom In"><ZoomIn className="h-3.5 w-3.5" /></button>
          </div>

          <button type="button" onClick={() => setShowThreadPanel((v) => !v)} className="px-2.5 sm:px-3 py-2 rounded-2xl bg-zinc-950/82 border border-white/15 backdrop-blur-md hover:bg-zinc-900 text-xs font-semibold inline-flex items-center gap-1 shadow-xl">
            <MessageSquare className="h-3.5 w-3.5 text-violet-300" />
            <span className="hidden sm:inline">Timeline</span>
            <span className="px-1.5 py-0.2 rounded-full bg-violet-500/80 text-[10px]">{timelineStops.length}</span>
          </button>
        </div>
      </div>

      {/* Floating Mini YouTube Audio Player (for NexTune YouTube music cards) */}
      {playingYoutubeId && (
        <div className="fixed bottom-20 right-3 z-50 w-64 rounded-2xl border border-emerald-400/45 bg-zinc-950/95 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10 text-[11px] font-semibold">
            <span className="truncate text-emerald-300">♪ {playingYoutubeId.title}</span>
            <button type="button" onClick={stopAudioPlayback} className="p-0.5 hover:bg-white/10 rounded"><X className="h-3.5 w-3.5" /></button>
          </div>
          <iframe
            title={playingYoutubeId.title}
            src={`https://www.youtube.com/embed/${playingYoutubeId.videoId}?autoplay=1&rel=0`}
            allow="autoplay; encrypted-media"
            className="w-full h-36 border-0"
          />
        </div>
      )}

      {/* Music Error Toast */}
      {musicError && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-full bg-rose-950/95 border border-rose-400/40 px-4 py-1.5 text-xs text-rose-200 flex items-center gap-2 shadow-2xl">
          <span>{musicError}</span>
          <button type="button" onClick={() => setMusicError('')}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* Edit Mode Floating Toolbar (clean bottom dock on phone, vertical bar on PC) */}
      {mode === 'edit' && (
        <div className="absolute z-20 left-2 right-2 bottom-2 sm:left-3 sm:right-auto sm:top-20 sm:bottom-auto sm:w-[154px] rounded-2xl bg-zinc-950/88 border border-white/15 backdrop-blur-xl p-1.5 sm:p-2 shadow-2xl">
          <div className="flex sm:flex-col gap-1 overflow-x-auto sm:overflow-visible no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectTool((s) => !s)}
              className={`px-2 py-1.5 sm:px-2.5 rounded-xl text-[10px] sm:text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0 ${selectTool ? 'bg-violet-600 text-white' : 'hover:bg-white/10 text-zinc-200'}`}
            >
              <MousePointer2 className="h-3.5 w-3.5" /> <span>Select</span>
            </button>
            <button type="button" onClick={() => addElement({ type: 'text', text: 'New text…', color: '#ffffff', fontSize: 28, fontStyle: 'hand', w: 220, h: 60 })} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0">
              <Type className="h-3.5 w-3.5 text-sky-300" /> <span>Text</span>
            </button>
            <button type="button" onClick={() => addElement({ type: 'sticky', text: 'Idea…', colorId: 'yellow', w: 185, h: 165, rotation: Math.round((Math.random() - 0.5) * 10) })} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0">
              <StickyNote className="h-3.5 w-3.5 text-amber-300" /> <span>Sticky</span>
            </button>
            <button type="button" onClick={() => imageInputRef.current?.click()} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0">
              <ImageIcon className="h-3.5 w-3.5 text-emerald-300" /> <span>Upload</span>
            </button>
            <button type="button" onClick={openGalleryPicker} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0">
              <Images className="h-3.5 w-3.5 text-teal-300" /> <span>Gallery</span>
            </button>
            <button type="button" onClick={() => addElement({ type: 'arrow', w: 140, h: 70, color: '#ffffff', curve: -36, dashed: false, strokeWidth: 3 })} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0">
              <MoveRight className="h-3.5 w-3.5 text-violet-300" /> <span>Arrow</span>
            </button>
            <button type="button" onClick={() => setShowEmojiPanel((v) => !v)} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0">
              <Smile className="h-3.5 w-3.5 text-yellow-300" /> <span>Emoji</span>
            </button>
            <button type="button" onClick={toggleVoiceRecord} className={`px-2 py-1.5 sm:px-2.5 rounded-xl text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0 ${recording ? 'bg-rose-600 animate-pulse' : 'hover:bg-white/10'}`}>
              <Mic className="h-3.5 w-3.5 text-rose-300" /> <span>{recording ? 'Stop' : 'Voice'}</span>
            </button>
            <button type="button" onClick={() => setShowMusicPicker(true)} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0">
              <Music className="h-3.5 w-3.5 text-indigo-300" /> <span>Music</span>
            </button>
            <button type="button" onClick={() => addElement({ type: 'divider', w: 260, h: 28 })} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0">
              <Minus className="h-3.5 w-3.5 text-zinc-300" /> <span>Line</span>
            </button>
            <button type="button" onClick={() => setShowThemePanel((v) => !v)} className="px-2 py-1.5 sm:px-2.5 rounded-xl hover:bg-white/10 text-[10px] sm:text-[11px] font-medium flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-0.5 sm:gap-2 min-w-[48px] sm:min-w-0 shrink-0 sm:border-t sm:border-white/10 sm:mt-1 sm:pt-2">
              <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-300" /> <span>Theme</span>
            </button>
          </div>
        </div>
      )}

      {/* VIEW MODE: Auto-gliding Timeline Player + Auto-Play Music */}
      {mode === 'view' && (() => {
        const playingEl = activeJourney.elements.find((e) => e.id === playingAudioId);
        const speedLabel = timelineSpeed <= 0.7 ? '0.6×' : timelineSpeed >= 1.5 ? '1.8×' : '1×';
        return (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100vw-16px)] max-w-md rounded-2xl sm:rounded-full bg-zinc-950/92 border border-white/20 backdrop-blur-xl px-3 py-2 shadow-2xl space-y-1.5">
            {playingEl && (
              <div className="flex items-center justify-center gap-1.5 text-[10px] text-emerald-300 font-semibold truncate px-2">
                <Music className="h-3 w-3 shrink-0 animate-pulse" />
                <span className="truncate">Playing: {playingEl.title || 'Track'}</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextPlay = !timelinePlaying;
                  if (nextPlay && threadProgress >= 0.99) setThreadProgress(0);
                  setTimelinePlaying(nextPlay);
                  if (!nextPlay) {
                    stopAudioPlayback();
                  } else if (autoPlayMusic) {
                    const mediaEls = activeJourney.elements.filter((e) => (e.type === 'music' || e.type === 'voice') && (e.audioUrl || e.src));
                    const firstMusic = mediaEls.find((e) => e.type === 'music') || mediaEls[0];
                    if (firstMusic && playingAudioId !== firstMusic.id) {
                      autoPlayedIdRef.current = firstMusic.id;
                      playAudioElement(firstMusic, { silent: false });
                    }
                  }
                }}
                className="h-9 w-9 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 flex items-center justify-center shrink-0"
                title={timelinePlaying ? 'Pause Thread Glide' : 'Play Thread Glide & Auto-Play Music'}
              >
                {timelinePlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={threadProgress}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setTimelinePlaying(false);
                  setThreadProgress(v);
                  const totalSeg = Math.max(1, threadPath.length - 1);
                  const scaled = v * totalSeg;
                  const segIdx = Math.min(totalSeg - 1, Math.floor(scaled));
                  const localT = scaled - segIdx;
                  const p0 = threadPath[segIdx];
                  const p1 = threadPath[segIdx + 1];
                  setPan({
                    x: Math.round(window.innerWidth * 0.5 - (p0.x + (p1.x - p0.x) * localT) * zoom),
                    y: Math.round(window.innerHeight * 0.5 - (p0.y + (p1.y - p0.y) * localT) * zoom)
                  });
                }}
                className="flex-1 min-w-[70px] accent-emerald-400"
                title="Scrub along thread"
              />
              <div className="text-[11px] font-semibold w-9 text-right shrink-0">
                {Math.round(threadProgress * 100)}%
              </div>
              <button
                type="button"
                onClick={() => setTimelineSpeed((s) => (s < 0.9 ? 1 : s < 1.5 ? 1.8 : 0.6))}
                className="px-2 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-bold shrink-0"
                title="Change glide speed"
              >
                {speedLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoPlayMusic((on) => {
                    if (on) stopAudioPlayback();
                    return !on;
                  });
                }}
                className={`p-2 rounded-full shrink-0 ${autoPlayMusic ? 'bg-violet-500/35 text-violet-200 border border-violet-400/50' : 'bg-white/10 text-zinc-400'}`}
                title={autoPlayMusic ? 'Auto-play songs ON' : 'Auto-play songs OFF'}
              >
                {autoPlayMusic ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Extend Thread Button (Edit Mode — hidden on mobile when an element is selected to prevent overlap) */}
      {mode === 'edit' && (
        <div className={`${selectedIds.length > 0 ? 'hidden sm:inline-flex' : 'inline-flex'} items-center gap-1.5 absolute bottom-[72px] sm:bottom-4 right-2 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 z-20`}>
          <button
            type="button"
            onClick={handleExtendLiteralThread}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-violet-600/92 hover:bg-violet-500 border border-violet-300/45 text-xs font-semibold shadow-2xl"
          >
            + Extend Thread ({threadPath.length} knots)
          </button>
          {threadPath.length > 2 && (
            <button
              type="button"
              onClick={handleTrimLiteralThread}
              className="px-2.5 py-2 rounded-full bg-zinc-950/85 hover:bg-zinc-900 border border-white/15 text-xs font-semibold shadow-xl"
              title="Remove last thread knot"
            >
              −
            </button>
          )}
        </div>
      )}

      {/* Auto-save status */}
      <div className="hidden sm:flex items-center gap-2 absolute bottom-4 left-3 z-20 px-3 py-1.5 rounded-full bg-zinc-950/75 border border-white/15 backdrop-blur-md text-[11px]">
        <span className={`h-2 w-2 rounded-full ${saveStatus === 'saved' ? 'bg-emerald-400' : saveStatus === 'saving' ? 'bg-amber-400 animate-pulse' : 'bg-rose-400'}`} />
        {saveStatus === 'saved' ? 'Auto-saved!' : saveStatus === 'saving' ? 'Saving…' : 'Saved offline'}
      </div>

      {/* Multi-select Group Bar */}
      {mode === 'edit' && selectedIds.length > 1 && (
        <div className="absolute bottom-[74px] sm:bottom-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-2xl bg-zinc-950/94 border border-violet-400/40 backdrop-blur-md px-3.5 py-2 shadow-2xl text-xs max-w-[95vw]">
          <span className="font-bold text-violet-300">{selectedIds.length} selected</span>
          <span className="text-zinc-400">Drag any to move all</span>
          <button type="button" onClick={deleteSelected} className="px-2.5 py-1 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 text-rose-200 font-semibold inline-flex items-center gap-1">
            <Trash2 className="h-3.5 w-3.5" /> Delete All
          </button>
        </div>
      )}

      {/* Single Element Contextual Toolbar */}
      {mode === 'edit' && selectedEl && (
        <div className="absolute bottom-[74px] sm:bottom-16 left-2 right-2 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-zinc-950/94 border border-white/20 backdrop-blur-md px-2.5 py-2 shadow-2xl sm:max-w-[90vw]">
          {selectedEl.type === 'image' && (
            <>
              <select
                value={selectedEl.frame || 'polaroid'}
                onChange={(e) => patchElement(selectedEl.id, { frame: e.target.value })}
                className="rounded-lg bg-black/60 border border-white/20 text-[11px] px-2 py-1 text-white"
              >
                {FRAME_STYLES.map((f) => <option key={f.id} value={f.id}>Frame: {f.label}</option>)}
              </select>
              <select
                value={selectedEl.frameColor || '#ffffff'}
                onChange={(e) => patchElement(selectedEl.id, { frameColor: e.target.value })}
                className="rounded-lg bg-black/60 border border-white/20 text-[11px] px-2 py-1 text-white"
              >
                {FRAME_COLORS.map((c) => <option key={c.id} value={c.id}>Color: {c.label}</option>)}
              </select>
            </>
          )}
          {selectedEl.type === 'sticky' && STICKY_COLORS.map((c) => (
            <button key={c.id} type="button" onClick={() => patchElement(selectedEl.id, { colorId: c.id })} className={`h-4 w-4 rounded-full border ${selectedEl.colorId === c.id ? 'border-white scale-110' : 'border-black/20'}`} style={{ background: c.bg }} title={c.label} />
          ))}
          {(selectedEl.type === 'text' || selectedEl.type === 'arrow') && TEXT_COLORS.map((c) => (
            <button key={c} type="button" onClick={() => patchElement(selectedEl.id, { color: c })} className={`h-4 w-4 rounded-full border ${selectedEl.color === c ? 'border-white scale-110' : 'border-black/30'}`} style={{ background: c }} />
          ))}
          {selectedEl.type === 'arrow' && (
            <>
              <button type="button" onClick={() => patchElement(selectedEl.id, { dashed: !selectedEl.dashed })} className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px]">{selectedEl.dashed ? 'Solid' : 'Dashed'}</button>
              <button type="button" onClick={() => patchElement(selectedEl.id, { curve: (selectedEl.curve ?? -30) * -1 })} className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px]">Flip</button>
            </>
          )}
          <button type="button" onClick={() => patchElement(selectedEl.id, { z: (selectedEl.z || 1) + 2 })} className="p-1.5 rounded-lg hover:bg-white/10" title="Front"><ArrowUp className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => patchElement(selectedEl.id, { z: Math.max(1, (selectedEl.z || 1) - 2) })} className="p-1.5 rounded-lg hover:bg-white/10" title="Back"><ArrowDown className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => patchElement(selectedEl.id, { locked: !selectedEl.locked })} className="p-1.5 rounded-lg hover:bg-white/10" title="Lock">{selectedEl.locked ? <Lock className="h-3.5 w-3.5 text-amber-300" /> : <Unlock className="h-3.5 w-3.5" />}</button>
          <button type="button" onClick={() => duplicateElement(selectedEl)} className="p-1.5 rounded-lg hover:bg-white/10" title="Duplicate"><Copy className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={deleteSelected} className="p-1.5 rounded-lg hover:bg-rose-500/30 text-rose-300" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* Emoji Panel */}
      {showEmojiPanel && (
        <div className="fixed bottom-20 left-3 sm:left-[174px] z-40 w-72 rounded-2xl bg-zinc-950/95 border border-white/15 backdrop-blur-xl p-3.5 space-y-2.5 shadow-2xl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Drop an Emoji</span>
            <button type="button" onClick={() => setShowEmojiPanel(false)} className="p-1 hover:bg-white/10 rounded-lg"><X className="h-3.5 w-3.5" /></button>
          </div>
          <div className="max-h-60 overflow-y-auto space-y-2.5">
            {EMOJI_GROUPS.map((g) => (
              <div key={g.label}>
                <div className="text-[10px] font-semibold text-zinc-400 mb-1">{g.label}</div>
                <div className="grid grid-cols-6 gap-1">
                  {g.items.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        addElement({ type: 'sticker', w: 72, h: 72, glyph: em });
                        setShowEmojiPanel(false);
                      }}
                      className="text-xl p-1.5 rounded-xl hover:bg-white/15 transition-colors"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Nexus Gallery Photo Picker Window */}
      {showGalleryPicker && (
        <div onClick={() => setShowGalleryPicker(false)} className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-3xl bg-zinc-950/95 border border-white/15 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold flex items-center gap-2"><Images className="h-4 w-4 text-teal-300" /> Nexus Gallery</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    addElement({
                      type: 'gallery',
                      w: 280,
                      h: 220,
                      photos: galleryPhotos.slice(0, 12).map((f) => ({
                        id: f.id,
                        fileName: f.fileName || '',
                        downloadUrl: f.downloadUrl || `/api/cloud-files/${f.id}/download`
                      }))
                    });
                    setShowGalleryPicker(false);
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-[11px] font-bold text-white"
                >
                  + Pin Mini Window
                </button>
                <button type="button" onClick={() => setShowGalleryPicker(false)} className="p-1 hover:bg-white/10 rounded-lg"><X className="h-4 w-4" /></button>
              </div>
            </div>
            {galleryLoading ? (
              <div className="py-10 text-center text-xs text-zinc-400">Loading Gallery photos…</div>
            ) : galleryPhotos.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-400">No shared photos in Gallery yet. Upload photos in Gallery first!</div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-72 overflow-y-auto">
                {galleryPhotos.map((f) => {
                  const url = f.downloadUrl || `/api/cloud-files/${f.id}/download`;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        addElement({
                          type: 'image',
                          w: 240,
                          h: 190,
                          rotation: Math.round((Math.random() - 0.5) * 10),
                          src: url,
                          frame: 'polaroid',
                          frameColor: '#ffffff',
                          caption: (f.fileName || '').replace(/\.[^/.]+$/, '').slice(0, 32),
                          tape: true
                        });
                        setShowGalleryPicker(false);
                      }}
                      className="aspect-square rounded-xl overflow-hidden border border-white/10 hover:border-violet-400 transition-colors"
                    >
                      <img src={resolveAuthMediaUrl(url)} alt={f.fileName} className="w-full h-full object-cover" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* NexTune Music Picker (FIXED: real audioUrl / audio_url!) */}
      {showMusicPicker && (
        <div onClick={() => setShowMusicPicker(false)} className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl bg-zinc-950/95 border border-white/15 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold flex items-center gap-2"><Music className="h-4 w-4 text-violet-300" /> Add from NexTune</div>
              <button type="button" onClick={() => setShowMusicPicker(false)} className="p-1 hover:bg-white/10 rounded-lg"><X className="h-4 w-4" /></button>
            </div>
            <input
              value={musicSearch}
              onChange={(e) => setMusicSearch(e.target.value)}
              placeholder="Search NexTune songs…"
              className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs outline-none"
            />
            <button type="button" onClick={() => { setShowMusicPicker(false); audioInputRef.current?.click(); }} className="w-full py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold">
              Or Upload Audio File
            </button>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {filteredTracks.length === 0 ? (
                <div className="text-xs text-zinc-400 text-center py-5">No NexTune songs found — add songs in NexTune or upload an audio file above!</div>
              ) : (
                filteredTracks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      addElement({
                        type: 'music',
                        w: 270,
                        h: 78,
                        title: t.title || 'Untitled',
                        artist: t.artist || 'NexTune',
                        trackId: t.id || null,
                        streamUrl: t.streamUrl || (t.id && t.sourceType !== 'youtube' ? `/api/music/tracks/${t.id}/stream` : ''),
                        audioUrl: t.streamUrl || t.audioUrl || t.audio_url || '',
                        youtubeVideoId: t.youtubeVideoId || t.videoId || null,
                        sourceType: t.sourceType || t.source_type || 'file',
                        coverUrl: t.coverUrl || t.cover_url || ''
                      });
                      setShowMusicPicker(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center gap-2.5"
                  >
                    <Music className="h-4 w-4 text-violet-300 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{t.title || 'Untitled'}</div>
                      <div className="text-[10px] text-zinc-400 truncate">{t.artist || 'NexTune'}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Journey Switcher */}
      {showHome && (
        <div onClick={() => setShowHome(false)} className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-3xl bg-zinc-950/95 border border-white/15 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Your Journeys</h2>
              <button type="button" onClick={() => setShowHome(false)} className="p-1.5 rounded-xl hover:bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex items-center gap-2">
              <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search journeys…" className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs outline-none" />
              <button type="button" onClick={handleCreateJourney} className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold inline-flex items-center gap-1.5"><Plus className="h-3.5 w-3.5" /> New</button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {filteredJourneys.map((j) => (
                <div key={j.id} onClick={() => { setActiveId(j.id); setShowHome(false); setPan({ x: 0, y: 0 }); setZoom(1); }} className={`cursor-pointer p-3 rounded-2xl border flex items-center justify-between gap-2 ${j.id === activeJourney.id ? 'border-violet-400/60 bg-violet-500/15' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'}`}>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{SEASON_META[j.season]?.emoji || '✨'} {j.name}</div>
                    <div className="text-[10px] text-zinc-400">{j.elements?.length || 0} items · {j.threads?.length || 0} timeline stops</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button type="button" onClick={() => handleDuplicateJourney(j)} className="p-1.5 rounded-lg hover:bg-white/10"><Copy className="h-3.5 w-3.5" /></button>
                    {journeys.length > 1 && <button type="button" onClick={() => handleDeleteJourney(j.id)} className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Themes Panel */}
      {showThemePanel && (
        <div className="fixed bottom-20 left-3 sm:left-[174px] z-40 w-64 rounded-2xl bg-zinc-950/92 border border-white/15 backdrop-blur-md p-4 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold">Living Seasonal World</div>
            <button type="button" onClick={() => setShowThemePanel(false)} className="p-1 hover:bg-white/10 rounded-lg"><X className="h-3.5 w-3.5" /></button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {Object.entries(SEASON_META).map(([key, val]) => (
              <button key={key} type="button" onClick={() => updateActiveJourney({ season: key })} className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border text-left ${activeJourney.season === key ? 'bg-violet-600 border-violet-300/60' : 'bg-white/5 border-white/10 hover:bg-white/10'}`}>
                {val.emoji} {val.label}
              </button>
            ))}
          </div>
          <label className="block space-y-1 text-[10px] text-zinc-300">
            <span>Contrast ({Math.round((activeJourney.bgOpacity ?? 0.9) * 100)}%)</span>
            <input type="range" min={0.25} max={1} step={0.05} value={activeJourney.bgOpacity ?? 0.9} onChange={(e) => updateActiveJourney({ bgOpacity: Number(e.target.value) }, { recordHistory: false })} className="w-full accent-violet-400" />
          </label>
          <button type="button" onClick={() => updateActiveJourney({ seed: Math.floor(Math.random() * 999999) })} className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center justify-center gap-1.5">
            <Shuffle className="h-3.5 w-3.5" /> Randomize Scenery
          </button>
        </div>
      )}

      {/* Right Timeline Thread Panel */}
      {showThreadPanel && (
        <div className="absolute top-0 right-0 bottom-0 z-30 w-full max-w-[300px] bg-zinc-950/90 border-l border-white/15 backdrop-blur-xl flex flex-col shadow-2xl">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
            <div className="text-sm font-bold flex items-center gap-2">Timeline Thread <span className="px-2 py-0.5 rounded-full bg-violet-500/80 text-[10px]">{timelineStops.length}</span></div>
            <button type="button" onClick={() => setShowThreadPanel(false)} className="p-1.5 rounded-xl hover:bg-white/10"><X className="h-4 w-4" /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {timelineStops.map((t, idx) => (
              <div
                key={t.id}
                onClick={() => {
                  setTimelineIndex(idx);
                  setPan({ x: Math.round(window.innerWidth * 0.35 - (t.x || 260) * zoom), y: Math.round(window.innerHeight * 0.32 - (t.y || 100) * zoom) });
                }}
                className={`cursor-pointer rounded-2xl border p-3 space-y-1.5 transition-colors ${
                  idx === timelineIndex % Math.max(1, timelineStops.length) && timelinePlaying ? 'border-emerald-400/60 bg-emerald-500/15' : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                }`}
              >
                <div className="text-[11px] font-bold text-violet-300">#{idx + 1} · {t.author}</div>
                <div className="text-xs text-zinc-100 leading-relaxed">{t.text}</div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateActiveJourney((j) => ({
                      ...j,
                      threads: j.threads.map((x) => (x.id === t.id ? { ...x, likes: (x.likes || 0) + 1 } : x))
                    }), { recordHistory: false });
                  }}
                  className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-pink-300 pt-1"
                >
                  <Heart className="h-3 w-3" /> {t.likes || 0}
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddThreadComment} className="p-3 border-t border-white/10 flex items-center gap-2">
            <input value={threadDraft} onChange={(e) => setThreadDraft(e.target.value)} placeholder="Add timeline stop…" className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs outline-none" />
            <button type="submit" className="p-2 rounded-xl bg-violet-600 hover:bg-violet-500"><Send className="h-3.5 w-3.5" /></button>
          </form>
        </div>
      )}
    </div>
  );
}
