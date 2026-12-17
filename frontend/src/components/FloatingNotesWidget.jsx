import { useCallback, useEffect, useRef, useState } from 'react';
import { getSocket } from '../utils/socket.js';
import {
  Heart,
  Pin,
  Plus,
  Trash2,
  X,
  Clock,
  Send,
  Pencil,
  Check,
  Music,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Disc3,
  StickyNote,
  ExternalLink,
  MessageSquare,
  Volume2,
  VolumeX,
  Upload,
  Eye,
  RefreshCw
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { resolveApiUrl } from '../utils/serverConfig.js';
import { loadE2eeState, encryptText, decryptText, isEncryptedPayload } from '../utils/e2ee.js';
import AddToPlaylistMenu from './AddToPlaylistMenu.jsx';
import { triggerEmojiBurst } from '../utils/emojiBurst.js';

const EXPIRY_OPTIONS = [
  { label: '1h', minutes: 60 },
  { label: '4h', minutes: 240 },
  { label: '12h', minutes: 720 },
  { label: 'Keep', minutes: null }
];

const NOTE_TAGS = ['Quick', 'Idea', 'Date', 'Reminder'];

function getScratchKey(userId) {
  return `nexus_floating_scratch_${userId}`;
}

function formatNoteTime(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function CatHubMascot({ playingWithBall = false, musicPlaying = false }) {
  return (
    <span className={`relative inline-flex items-end ${playingWithBall ? 'nx-cat-playing' : ''}`}>
      <svg
        width="38"
        height="34"
        viewBox="0 0 42 36"
        fill="none"
        aria-hidden="true"
        className="overflow-visible drop-shadow-[0_2px_6px_rgba(0,0,0,0.28)]"
      >
        {/* Swaying tail */}
        <path
          className="nx-cat-tail"
          d="M11 26 C4 25, 3 16, 7 13"
          stroke="#f59e0b"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Body */}
        <ellipse cx="19" cy="26" rx="9.5" ry="7.2" fill="#fff7ed" stroke="#f59e0b" strokeWidth="1.2" />
        {/* Warm tabby patch on side */}
        <path d="M12.5 23 C14 21, 17 21.5, 16.5 25 C15 26, 12.5 25.5, 12.5 23Z" fill="#fbbf24" opacity="0.7" />

        {/* Collar with tiny glowing charm */}
        <path d="M12.5 21.5 Q19 24.2 25.5 21.5" stroke={musicPlaying ? '#10b981' : '#ec4899'} strokeWidth="2.1" strokeLinecap="round" />
        <circle cx="19" cy="23.4" r="1.9" fill={musicPlaying ? '#34d399' : '#fbbf24'} />

        {/* Head group */}
        <g className="nx-cat-head">
          {/* Left ear */}
          <g className="nx-cat-ear-l">
            <path d="M11.5 14 L9.5 5.5 L17 10.5 Z" fill="#fff7ed" stroke="#f59e0b" strokeWidth="1.1" strokeLinejoin="round" />
            <path d="M11.6 12.2 L10.7 7.6 L15.1 10.5 Z" fill="#fda4af" />
          </g>
          {/* Right ear */}
          <g className="nx-cat-ear-r">
            <path d="M26.5 14 L28.5 5.5 L21 10.5 Z" fill="#fff7ed" stroke="#f59e0b" strokeWidth="1.1" strokeLinejoin="round" />
            <path d="M26.4 12.2 L27.3 7.6 L22.9 10.5 Z" fill="#fda4af" />
          </g>

          {/* Face */}
          <ellipse cx="19" cy="15.5" rx="9" ry="7.2" fill="#fff7ed" stroke="#f59e0b" strokeWidth="1.2" />
          {/* Forehead tabby stripes */}
          <path d="M16.6 9.3 L17.3 11.4 M19 8.7 L19 11.1 M21.4 9.3 L20.7 11.4" stroke="#f59e0b" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />

          {/* Cheek blush */}
          <ellipse cx="13.2" cy="17.2" rx="1.7" ry="1" fill="#fb7185" opacity="0.45" />
          <ellipse cx="24.8" cy="17.2" rx="1.7" ry="1" fill="#fb7185" opacity="0.45" />

          {/* Blinking eyes */}
          <ellipse className="nx-cat-eye" cx="15.3" cy="15.2" rx="1.45" ry="1.65" fill="#1e1b4b" />
          <ellipse className="nx-cat-eye" cx="22.7" cy="15.2" rx="1.45" ry="1.65" fill="#1e1b4b" />
          {/* Eye sparkle */}
          <circle cx="15.8" cy="14.6" r="0.55" fill="#ffffff" />
          <circle cx="23.2" cy="14.6" r="0.55" fill="#ffffff" />

          {/* Tiny pink nose & smile */}
          <path d="M18.1 17 L19.9 17 L19 18 Z" fill="#f43f5e" />
          <path d="M17.2 18.6 Q18.1 19.6 19 18.6 Q19.9 19.6 20.8 18.6" stroke="#78350f" strokeWidth="0.95" strokeLinecap="round" fill="none" />

          {/* Whiskers */}
          <path d="M10.8 16.2 L7.2 15.6 M10.9 17.6 L7.5 18.1" stroke="#d97706" strokeWidth="0.85" strokeLinecap="round" opacity="0.8" />
          <path d="M27.2 16.2 L30.8 15.6 M27.1 17.6 L30.5 18.1" stroke="#d97706" strokeWidth="0.85" strokeLinecap="round" opacity="0.8" />
        </g>

        {/* Paws */}
        <ellipse cx="14.5" cy="31.5" rx="2.7" ry="1.8" fill="#fff7ed" stroke="#f59e0b" strokeWidth="1" />
        <g className={playingWithBall ? 'nx-cat-paw-bat' : ''}>
          <ellipse
            cx={playingWithBall ? 25.5 : 23.5}
            cy={playingWithBall ? 28.5 : 31.5}
            rx="2.7"
            ry="1.8"
            fill="#fff7ed"
            stroke="#f59e0b"
            strokeWidth="1"
          />
        </g>
      </svg>

      {/* Bouncing red yarn ball shown when there is a notification */}
      {playingWithBall && (
        <span className="nx-cat-ball-wrap absolute -right-2.5 bottom-0.5 pointer-events-none">
          <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="nx-cat-ball-spin drop-shadow-[0_2px_6px_rgba(239,68,68,0.65)]">
            <circle cx="9" cy="9" r="7.5" fill="url(#nxRedBallGrad)" />
            <path d="M3 8.5 Q9 4 15 9.5" stroke="#fecaca" strokeWidth="1.1" strokeLinecap="round" opacity="0.7" />
            <path d="M5 13.5 Q9 7 14 4" stroke="#991b1b" strokeWidth="1" strokeLinecap="round" opacity="0.5" />
            <circle cx="6.2" cy="5.8" r="1.5" fill="#ffffff" opacity="0.72" />
            <defs>
              <radialGradient id="nxRedBallGrad" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#ff6b6b" />
                <stop offset="55%" stopColor="#ef4444" />
                <stop offset="100%" stopColor="#b91c1c" />
              </radialGradient>
            </defs>
          </svg>
        </span>
      )}
    </span>
  );
}

export default function FloatingNotesWidget({
  currentUser,
  currentTrack,
  isPlaying,
  onTogglePlay,
  onNextTrack,
  onPrevTrack,
  onPlayTrack,
  activeMusicPlayer = 'original',
  onOpenMusic,
  onOpenChat
}) {
  const [open, setOpen] = useState(false);
  const [hubTab, setHubTab] = useState('notes'); // 'notes' | 'music'
  const [pos, setPos] = useState(() => {
    try {
      const saved = localStorage.getItem('nexus_floating_btn_pos');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          return parsed;
        }
      }
    } catch {
      // Ignore
    }
    return null;
  });
  const btnRef = useRef(null);
  const dragRef = useRef({ active: false, moved: false, suppressClick: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const openedAtRef = useRef(0);
  const [partner, setPartner] = useState(null);
  const [myLiveNote, setMyLiveNote] = useState('');
  const [partnerLiveNote, setPartnerLiveNote] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [noteExpiry, setNoteExpiry] = useState(240);
  const [savingLive, setSavingLive] = useState(false);

  const [scratchNotes, setScratchNotes] = useState(() => {
    try {
      const raw = localStorage.getItem(getScratchKey(currentUser.id));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [newTitle, setNewTitle] = useState('');
  const [newScratch, setNewScratch] = useState('');
  const [newTag, setNewTag] = useState('Quick');
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [quickTracks, setQuickTracks] = useState([]);
  const [musicToast, setMusicToast] = useState('');
  const [chatMsgs, setChatMsgs] = useState([]);
  const [chatBodies, setChatBodies] = useState({});
  const [chatDraft, setChatDraft] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [hasNewPartnerNote, setHasNewPartnerNote] = useState(false);
  const [partnerNoteToast, setPartnerNoteToast] = useState('');
  const partnerNoteTimerRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;
  const hubTabRef = useRef(hubTab);
  hubTabRef.current = hubTab;
  const chatScrollRef = useRef(null);
  const [soundClips, setSoundClips] = useState([]);
  const [loadingSounds, setLoadingSounds] = useState(false);
  const [showAddSound, setShowAddSound] = useState(false);
  const [newSoundName, setNewSoundName] = useState('');
  const [newSoundEmoji, setNewSoundEmoji] = useState('🔊');
  const [newSoundFile, setNewSoundFile] = useState(null);
  const [savingSound, setSavingSound] = useState(false);
  const [soundError, setSoundError] = useState('');
  const [playingSoundId, setPlayingSoundId] = useState(null);
  const [soundsMuted, setSoundsMuted] = useState(() => {
    try {
      return localStorage.getItem('nexus_soundboard_muted') === 'true';
    } catch {
      return false;
    }
  });
  const soundAudioRef = useRef(null);
  const [activityPartner, setActivityPartner] = useState(null);
  const [activityLive, setActivityLive] = useState(null);
  const [activityHistory, setActivityHistory] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);

  const loadHubActivity = useCallback(async ({ silent = false } = {}) => {
    if (!currentUser?.activityAllowed) return;
    if (!silent) setActivityLoading(true);
    try {
      const res = await apiFetch('/api/activity/partner');
      setActivityPartner(res.partner || null);
      setActivityLive(res.live || null);
      setActivityHistory(res.history || []);
    } catch {
      // Ignore transient errors
    } finally {
      if (!silent) setActivityLoading(false);
    }
  }, [currentUser?.activityAllowed]);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/messages/partner').catch(() => ({ partner: null })),
      apiFetch('/api/status/live').catch(() => ({ mine: null, partner: null }))
    ]).then(([pRes, lRes]) => {
      setPartner(pRes.partner || null);
      setMyLiveNote(lRes.mine?.floatingNote || '');
      setNoteInput(lRes.mine?.floatingNote || '');
      const pNote = lRes.partner?.floatingNote || '';
      const pUpdated = lRes.partner?.updatedAt || '';
      setPartnerLiveNote(pNote);
      try {
        const lastSeen = localStorage.getItem(`nexus_seen_partner_note_${currentUser.id}`) || '';
        if (pNote && pUpdated && pUpdated !== lastSeen) {
          setHasNewPartnerNote(true);
        }
      } catch {}
    });

    const socket = getSocket();
    const onLiveUpdated = ({ userId, status }) => {
      if (userId === currentUser.id) {
        setMyLiveNote(status?.floatingNote || '');
      } else {
        const nextNote = status?.floatingNote || '';
        setPartnerLiveNote(nextNote);
        if (nextNote && (!openRef.current || hubTabRef.current !== 'notes')) {
          setHasNewPartnerNote(true);
          setPartnerNoteToast(nextNote);
          if (partnerNoteTimerRef.current) clearTimeout(partnerNoteTimerRef.current);
          partnerNoteTimerRef.current = setTimeout(() => setPartnerNoteToast(''), 6000);
        }
      }
    };
    const onNewMsg = (msg) => {
      if (msg?.senderId === currentUser.id) return;
      setChatMsgs((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-15)));
      setUnreadChatCount((c) => c + 1);
    };
    socket.on('status:live_updated', onLiveUpdated);
    socket.on('message:new', onNewMsg);

    const syncVisibilityPresence = () => {
      if (!socket.connected) return;
      if (document.visibilityState === 'hidden') {
        socket.emit('presence:away');
      } else {
        socket.emit('presence:active');
      }
    };
    const handlePageHide = () => {
      if (socket.connected) socket.emit('presence:away');
    };

    document.addEventListener('visibilitychange', syncVisibilityPresence);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('focus', syncVisibilityPresence);

    return () => {
      document.removeEventListener('visibilitychange', syncVisibilityPresence);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('focus', syncVisibilityPresence);
      socket.off('status:live_updated', onLiveUpdated);
      socket.off('message:new', onNewMsg);
    };
  }, [currentUser.id]);

  useEffect(() => {
    if (!open || hubTab !== 'music') return;
    if (activeMusicPlayer === 'nextune') {
      apiFetch('/api/nextune/library')
        .then((res) => {
          const combined = [...(res.liked || []), ...(res.history || [])];
          const seen = new Set();
          const list = [];
          for (const item of combined) {
            if (!item.videoId || seen.has(item.videoId)) continue;
            seen.add(item.videoId);
            list.push({
              id: `nextune:${item.videoId}`,
              provider: 'nextune',
              sourceType: 'youtube',
              youtubeVideoId: item.videoId,
              youtubeId: item.videoId,
              videoId: item.videoId,
              title: item.title,
              artist: item.artist,
              coverUrl: item.thumbnailUrl
            });
            if (list.length >= 12) break;
          }
          setQuickTracks(list);
        })
        .catch(() => {});
    } else {
      apiFetch('/api/music/tracks')
        .then((res) => setQuickTracks((res.tracks || []).slice(0, 12)))
        .catch(() => {});
    }
  }, [open, hubTab, activeMusicPlayer]);

  useEffect(() => {
    if (open && hubTab === 'notes') {
      setHasNewPartnerNote(false);
      setPartnerNoteToast('');
      try {
        localStorage.setItem(`nexus_seen_partner_note_${currentUser.id}`, new Date().toISOString());
      } catch {}
    }
  }, [open, hubTab, currentUser.id]);

  useEffect(() => {
    if (!open || hubTab !== 'chat') return;
    setUnreadChatCount(0);
    apiFetch('/api/messages?limit=15')
      .then((res) => {
        setChatMsgs((res.messages || []).slice(-15));
        setTimeout(() => {
          chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight });
        }, 40);
      })
      .catch(() => {});
  }, [open, hubTab]);

  useEffect(() => {
    if (chatMsgs.length === 0) return;
    let cancelled = false;
    (async () => {
      const e2ee = await loadE2eeState(currentUser.id).catch(() => ({ key: null, enabled: false }));
      const nextMap = {};
      for (const m of chatMsgs) {
        if (!m.body || m.isDeleted) continue;
        if (isEncryptedPayload(m.body)) {
          if (e2ee.key) {
            const dec = await decryptText(m.body, e2ee.key);
            nextMap[m.id] = typeof dec === 'string' ? dec : (dec?.text || 'Encrypted message');
          } else {
            nextMap[m.id] = 'Encrypted message';
          }
        } else {
          nextMap[m.id] = m.body;
        }
      }
      if (!cancelled) setChatBodies(nextMap);
    })();
    return () => {
      cancelled = true;
    };
  }, [chatMsgs, currentUser.id]);

  const loadSoundClips = useCallback(() => {
    setLoadingSounds(true);
    setSoundError('');
    apiFetch('/api/soundboard')
      .then((res) => setSoundClips(res.clips || []))
      .catch((err) => setSoundError(err?.message || 'Could not load soundboard.'))
      .finally(() => setLoadingSounds(false));
  }, []);

  useEffect(() => {
    if (!open || hubTab !== 'sounds') return;
    loadSoundClips();
  }, [open, hubTab, loadSoundClips]);

  useEffect(() => {
    if (!open || hubTab !== 'activity' || !currentUser?.activityAllowed) return undefined;
    loadHubActivity({ silent: false });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadHubActivity({ silent: true });
    }, 4000);
    const sock = getSocket();
    const onAct = (entry) => {
      if (!entry) return;
      setActivityLive(entry);
      setActivityPartner((prev) => (prev && prev.id === entry.userId ? { ...prev, isOnline: true } : prev));
      setActivityHistory((prev) => {
        const top = prev[0];
        if (top && top.tab === entry.tab && (top.detail || '') === (entry.detail || '') && Boolean(top.disguised) === Boolean(entry.disguised)) {
          return prev;
        }
        return [{ id: `live-${Date.now()}`, tab: entry.tab, detail: entry.detail, disguised: entry.disguised, created_at: entry.updatedAt || new Date().toISOString() }, ...prev].slice(0, 20);
      });
    };
    const onPres = ({ userId, isOnline }) => {
      setActivityPartner((prev) => (prev && prev.id === userId ? { ...prev, isOnline } : prev));
    };
    sock.on('activity:update', onAct);
    sock.on('presence:update', onPres);
    return () => {
      clearInterval(timer);
      sock.off('activity:update', onAct);
      sock.off('presence:update', onPres);
    };
  }, [open, hubTab, currentUser?.activityAllowed, loadHubActivity]);

  const handlePlaySoundPad = async (clip) => {
    if (!clip?.id) return;
    setPlayingSoundId(clip.id);
    setSoundError('');
    setTimeout(() => setPlayingSoundId((cur) => (cur === clip.id ? null : cur)), 1400);
    triggerEmojiBurst(clip.emoji || '🔊', { broadcast: false, source: 'soundboard' });
    try {
      getSocket()?.emit('soundboard:play', {
        clipId: clip.id,
        name: clip.name,
        emoji: clip.emoji || '🔊'
      });
    } catch {}
    try {
      if (soundAudioRef.current) {
        soundAudioRef.current.pause();
      }
      const resp = await fetch(resolveApiUrl(`/api/soundboard/${clip.id}/audio`), { credentials: 'include' });
      if (!resp.ok) throw new Error('Audio unavailable');
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const audio = new Audio(objUrl);
      soundAudioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(objUrl);
      await audio.play();
    } catch (err) {
      setSoundError(err?.message || 'Could not play sound.');
    }
  };

  const handleSoundFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSoundError('');
    if (file.size > 4 * 1024 * 1024) {
      setSoundError('Audio file must be under 4MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setNewSoundFile({
        mimeType: file.type || 'audio/mpeg',
        audioBase64: String(reader.result || '')
      });
      if (!newSoundName.trim()) {
        setNewSoundName(file.name.replace(/\.[^.]+$/, '').slice(0, 40));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateSound = async (e) => {
    e.preventDefault();
    if (!newSoundName.trim() || !newSoundFile?.audioBase64 || savingSound) return;
    setSavingSound(true);
    setSoundError('');
    try {
      const res = await apiFetch('/api/soundboard', {
        method: 'POST',
        body: JSON.stringify({
          name: newSoundName.trim(),
          emoji: newSoundEmoji.trim() || '🔊',
          mimeType: newSoundFile.mimeType,
          audioBase64: newSoundFile.audioBase64
        })
      });
      if (res?.clip) {
        setSoundClips((prev) => [res.clip, ...prev]);
      }
      setNewSoundName('');
      setNewSoundEmoji('🔊');
      setNewSoundFile(null);
      setShowAddSound(false);
    } catch (err) {
      setSoundError(err?.message || 'Could not save sound.');
    } finally {
      setSavingSound(false);
    }
  };

  const handleUpdateSoundEmoji = async (clip) => {
    const nextEmoji = window.prompt(`Set emoji for "${clip.name}"`, clip.emoji || '🔊');
    if (!nextEmoji || !nextEmoji.trim()) return;
    try {
      const res = await apiFetch(`/api/soundboard/${clip.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ emoji: nextEmoji.trim().slice(0, 16) })
      });
      if (res?.clip) {
        setSoundClips((prev) => prev.map((c) => (c.id === clip.id ? res.clip : c)));
      }
    } catch {}
  };

  const handleDeleteSound = async (clipId) => {
    try {
      await apiFetch(`/api/soundboard/${clipId}`, { method: 'DELETE' });
      setSoundClips((prev) => prev.filter((c) => c.id !== clipId));
    } catch {}
  };

  const toggleSoundsMuted = () => {
    const next = !soundsMuted;
    setSoundsMuted(next);
    try { localStorage.setItem('nexus_soundboard_muted', String(next)); } catch {}
  };

  const handleSendHubChat = async (e) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text || sendingChat) return;
    setSendingChat(true);
    try {
      const e2ee = await loadE2eeState(currentUser.id).catch(() => ({ key: null, enabled: false }));
      const bodyToSend = e2ee.enabled && e2ee.key ? await encryptText(text, e2ee.key) : text;
      const res = await apiFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ body: bodyToSend })
      });
      if (res?.message) {
        setChatMsgs((prev) => [...prev, res.message].slice(-15));
        setChatDraft('');
        setTimeout(() => {
          chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: 'smooth' });
        }, 40);
      }
    } catch {
      // Ignore transient error
    } finally {
      setSendingChat(false);
    }
  };

  const clampPosition = (x, y) => {
    const el = btnRef.current;
    const w = el?.offsetWidth || 60;
    const h = el?.offsetHeight || 40;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    return {
      x: Math.min(Math.max(8, x), maxX),
      y: Math.min(Math.max(64, y), maxY)
    };
  };

  useEffect(() => {
    setPos((prev) => (prev ? clampPosition(prev.x, prev.y) : prev));
    const onResize = () => {
      setPos((prev) => (prev ? clampPosition(prev.x, prev.y) : prev));
    };
    const onOpenNotes = () => {
      setHubTab('notes');
      setOpen(true);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('nexus:open-notes', onOpenNotes);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('nexus:open-notes', onOpenNotes);
    };
  }, []);

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const rect = btnRef.current?.getBoundingClientRect();
    const origX = pos ? pos.x : rect ? rect.left : window.innerWidth - 90;
    const origY = pos ? pos.y : rect ? rect.top : 56;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
      lastPos: pos
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved) {
      const next = clampPosition(dragRef.current.origX + dx, dragRef.current.origY + dy);
      dragRef.current.lastPos = next;
      setPos(next);
    }
  };

  const handlePointerUp = () => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    const finalPos = dragRef.current.lastPos;
    dragRef.current.active = false;
    dragRef.current.suppressClick = wasMoved;
    if (wasMoved && finalPos) {
      localStorage.setItem('nexus_floating_btn_pos', JSON.stringify(finalPos));
    }
  };

  const handleBtnClick = () => {
    if (dragRef.current.suppressClick) {
      dragRef.current.suppressClick = false;
      return;
    }
    setOpen((prev) => {
      const next = !prev;
      if (next) openedAtRef.current = Date.now();
      return next;
    });
  };

  const persistScratch = (next) => {
    setScratchNotes(next);
    localStorage.setItem(getScratchKey(currentUser.id), JSON.stringify(next));
  };

  const handleSaveLiveNote = async (e) => {
    e.preventDefault();
    if (!noteInput.trim() || savingLive) return;
    setSavingLive(true);
    try {
      const res = await apiFetch('/api/status/floating', {
        method: 'PUT',
        body: JSON.stringify({
          floatingNote: noteInput.trim(),
          expiresInMinutes: noteExpiry
        })
      });
      setMyLiveNote(res.status?.floatingNote || '');
    } finally {
      setSavingLive(false);
    }
  };

  const handleClearLiveNote = async () => {
    setSavingLive(true);
    try {
      await apiFetch('/api/status/floating', {
        method: 'PUT',
        body: JSON.stringify({ floatingNote: '', expiresInMinutes: null })
      });
      setMyLiveNote('');
      setNoteInput('');
    } finally {
      setSavingLive(false);
    }
  };

  const handleAddScratch = (e) => {
    e?.preventDefault();
    if (!newScratch.trim()) return;
    const item = {
      id: `note-${Date.now()}`,
      title: newTitle.trim(),
      tag: newTag,
      text: newScratch.trim(),
      pinned: false,
      createdAt: Date.now()
    };
    persistScratch([item, ...scratchNotes]);
    setNewTitle('');
    setNewScratch('');
  };

  const togglePinScratch = (id) => {
    const next = scratchNotes
      .map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
    persistScratch(next);
  };

  const deleteScratch = (id) => {
    persistScratch(scratchNotes.filter((n) => n.id !== id));
  };

  const saveEditScratch = (id) => {
    if (!editText.trim()) return;
    persistScratch(
      scratchNotes.map((n) => (n.id === id ? { ...n, text: editText.trim() } : n))
    );
    setEditingId(null);
    setEditText('');
  };

  return (
    <>
      {/* Global Draggable Floating Cat Hub Button */}
      <button
        ref={btnRef}
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={handleBtnClick}
        style={pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : undefined}
        title="Cat Hub: Notes, Music & Quick Chat (drag to move anywhere)"
        aria-label="Open Cat Hub (Notes, Music & Quick Chat)"
        className={`fixed z-50 touch-none select-none cursor-grab active:cursor-grabbing group inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1.5 rounded-full border border-white/25 bg-gradient-to-br from-emerald-500/85 via-sky-500/85 to-violet-500/85 text-white text-xs font-semibold shadow-xl shadow-indigo-500/25 backdrop-blur-md transition-transform hover:scale-105 ${
          pos ? '' : 'bottom-24 right-3 md:bottom-6 md:right-5'
        } ${unreadChatCount > 0 || hasNewPartnerNote ? 'ring-2 ring-rose-400/70 shadow-rose-500/35' : ''}`}
      >
        <CatHubMascot playingWithBall={unreadChatCount > 0 || hasNewPartnerNote} musicPlaying={isPlaying} />
        <span className="hidden sm:inline tracking-tight drop-shadow-xs">
          {isPlaying ? 'Playing' : 'Cat Hub'}
        </span>
        {unreadChatCount > 0 ? (
          <span className="absolute -top-1.5 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-md ring-2 ring-white/80 animate-bounce">
            {unreadChatCount > 9 ? '9+' : unreadChatCount}
          </span>
        ) : hasNewPartnerNote ? (
          <span className="absolute -top-2 -right-1.5 px-1.5 py-0.5 rounded-full bg-amber-400 text-zinc-950 text-[9px] font-extrabold uppercase tracking-wide shadow-md ring-1 ring-white/70 animate-bounce">
            Note
          </span>
        ) : (partnerLiveNote || myLiveNote) ? (
          <span className="h-2 w-2 rounded-full bg-emerald-300 ring-2 ring-white/60 animate-pulse" />
        ) : null}
      </button>

      {partnerNoteToast && !open && (
        <button
          type="button"
          onClick={() => {
            setHubTab('notes');
            setOpen(true);
            setPartnerNoteToast('');
            setHasNewPartnerNote(false);
          }}
          className="fixed bottom-36 right-3 md:bottom-20 md:right-5 z-50 max-w-[260px] text-left rounded-2xl border border-amber-400/40 nx-surface px-3.5 py-2.5 shadow-2xl animate-modal-in flex items-start gap-2"
        >
          <StickyNote className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
              New Note from {partner?.displayName || 'Partner'}
            </div>
            <div className="text-xs font-medium truncate">{partnerNoteToast}</div>
          </div>
        </button>
      )}

      {open && (
        <div
          onClick={() => {
            if (Date.now() - openedAtRef.current < 350) return;
            setOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-start justify-end p-3 sm:p-5 pt-16 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl nx-surface border border-[var(--nx-border)] shadow-2xl overflow-hidden animate-modal-in flex flex-col max-h-[84vh]"
          >
            {/* Header + Tabs */}
            <div className="px-4 py-3 border-b border-[var(--nx-border)] flex items-center justify-between gap-2">
              <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setHubTab('notes')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    hubTab === 'notes'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Notes
                  {hasNewPartnerNote && <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />}
                </button>
                <button
                  type="button"
                  onClick={() => setHubTab('music')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    hubTab === 'music'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Music className="h-3.5 w-3.5" />
                  Music
                  {isPlaying && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                </button>
                <button
                  type="button"
                  onClick={() => setHubTab('sounds')}
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    hubTab === 'sounds'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Sounds</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHubTab('chat')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    hubTab === 'chat'
                      ? 'nx-accent-bg'
                      : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Chat
                  {unreadChatCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                      {unreadChatCount}
                    </span>
                  )}
                </button>
                {currentUser?.activityAllowed && (
                  <button
                    type="button"
                    onClick={() => setHubTab('activity')}
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                      hubTab === 'activity'
                        ? 'nx-accent-bg'
                        : 'nx-text-muted hover:bg-black/5 dark:hover:bg-white/5'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Live</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Cat Hub"
                className="p-1.5 rounded-lg nx-text-muted hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            {hubTab === 'notes' && (
              <div className="p-4 space-y-4 overflow-y-auto">
                {/* Shared Live Busy Note */}
                <div className="rounded-2xl border border-[var(--nx-border)] bg-black/[0.02] dark:bg-white/[0.03] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                      Live Busy Note (Shared)
                    </span>
                    {myLiveNote && (
                      <button
                        type="button"
                        onClick={handleClearLiveNote}
                        className="text-[11px] text-rose-500 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {partnerLiveNote && (
                    <div className="rounded-xl border border-[var(--nx-border)] nx-card px-3 py-2 text-xs">
                      <span className="font-semibold nx-accent-text">
                        {partner?.displayName || 'Partner'}:
                      </span>{' '}
                      {partnerLiveNote}
                    </div>
                  )}

                  <form onSubmit={handleSaveLiveNote} className="space-y-2">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        maxLength={140}
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="Quick status note for your partner..."
                        className="flex-1 rounded-xl border border-[var(--nx-border)] bg-transparent px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                      />
                      <button
                        type="submit"
                        disabled={savingLive || !noteInput.trim()}
                        className="px-3 py-2 rounded-xl nx-accent-bg text-xs font-medium disabled:opacity-50"
                        title="Share live note"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-3 w-3 nx-text-muted" />
                      {EXPIRY_OPTIONS.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setNoteExpiry(opt.minutes)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors ${
                            noteExpiry === opt.minutes
                              ? 'nx-accent-bg border-transparent'
                              : 'border-[var(--nx-border)] nx-text-muted'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </form>
                </div>

                {/* Personal Rich Note Pad */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                      Personal Notes ({scratchNotes.length})
                    </span>
                    <div className="flex items-center gap-1">
                      {NOTE_TAGS.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setNewTag(tag)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors ${
                            newTag === tag
                              ? 'nx-accent-bg'
                              : 'border border-[var(--nx-border)] nx-text-muted'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  <form
                    onSubmit={handleAddScratch}
                    className="rounded-2xl border border-[var(--nx-border)] p-3 space-y-2 bg-black/[0.02] dark:bg-white/[0.02]"
                  >
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Title (optional)"
                      className="w-full bg-transparent text-xs font-semibold outline-none placeholder:nx-text-muted"
                    />
                    <textarea
                      rows={3}
                      value={newScratch}
                      onChange={(e) => setNewScratch(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          handleAddScratch(e);
                        }
                      }}
                      placeholder="Write a note, reminder, or thought... (Ctrl+Enter to save)"
                      className="w-full resize-none bg-transparent text-xs leading-relaxed outline-none placeholder:nx-text-muted"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!newScratch.trim()}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Save Note
                      </button>
                    </div>
                  </form>

                  {scratchNotes.length === 0 ? (
                    <p className="text-xs nx-text-muted text-center py-4">
                      No personal notes yet. Jot anything down above!
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {scratchNotes.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-2xl border p-3 text-xs space-y-1.5 ${
                            n.pinned
                              ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                              : 'border-[var(--nx-border)] nx-card'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {n.tag && (
                                <span className="px-1.5 py-0.5 rounded-md nx-accent-pill text-[10px] font-medium shrink-0">
                                  {n.tag}
                                </span>
                              )}
                              {n.title && <span className="font-semibold truncate">{n.title}</span>}
                            </div>
                            <span className="text-[10px] nx-text-muted shrink-0">
                              {formatNoteTime(n.createdAt)}
                            </span>
                          </div>

                          {editingId === n.id ? (
                            <div className="space-y-2 pt-1">
                              <textarea
                                rows={3}
                                value={editText}
                                onChange={(e) => setEditText(e.target.value)}
                                className="w-full rounded-xl border border-[var(--nx-border)] bg-transparent px-2.5 py-1.5 text-xs outline-none resize-none"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="px-2.5 py-1 rounded-lg border border-[var(--nx-border)] text-[11px]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => saveEditScratch(n.id)}
                                  className="px-2.5 py-1 rounded-lg nx-accent-bg text-[11px] font-medium inline-flex items-center gap-1"
                                >
                                  <Check className="h-3 w-3" /> Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <p className="flex-1 whitespace-pre-wrap break-words leading-relaxed">
                                {n.text}
                              </p>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => togglePinScratch(n.id)}
                                  className={`p-1 rounded-lg ${
                                    n.pinned ? 'nx-accent-text' : 'nx-text-muted hover:text-[var(--nx-text)]'
                                  }`}
                                  title="Pin note"
                                >
                                  <Pin className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(n.id);
                                    setEditText(n.text);
                                  }}
                                  className="p-1 rounded-lg nx-text-muted hover:text-[var(--nx-text)]"
                                  title="Edit note"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteScratch(n.id)}
                                  className="p-1 rounded-lg nx-text-muted hover:text-rose-500"
                                  title="Delete note"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {hubTab === 'music' && (
              /* Music Mini-Hub Tab */
              <div className="p-4 space-y-4 overflow-y-auto">
                {musicToast && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-500">
                    {musicToast}
                  </div>
                )}

                {currentTrack ? (
                  <div className="rounded-2xl border border-[var(--nx-border)] nx-card p-3.5 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 rounded-xl nx-accent-bg flex items-center justify-center shrink-0 overflow-hidden">
                        {currentTrack.coverUrl ? (
                          <img src={currentTrack.coverUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Disc3 className={`h-6 w-6 ${isPlaying ? 'animate-spin' : ''}`} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{currentTrack.title}</div>
                        <div className="text-xs nx-text-muted truncate">{currentTrack.artist}</div>
                      </div>
                      <AddToPlaylistMenu
                        track={currentTrack}
                        onAdded={(plName) => setMusicToast(`Added to "${plName}"`)}
                      />
                    </div>

                    <div className="flex items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={onPrevTrack}
                        className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]"
                        aria-label="Previous track"
                      >
                        <SkipBack className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={onTogglePlay}
                        className="h-10 w-10 rounded-full nx-accent-bg flex items-center justify-center shadow"
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                      >
                        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={onNextTrack}
                        className="p-2 rounded-xl border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]"
                        aria-label="Next track"
                      >
                        <SkipForward className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[var(--nx-border)] p-4 text-center space-y-1">
                    <p className="text-xs font-medium">Nothing playing right now</p>
                    <p className="text-[11px] nx-text-muted">Pick a song below to start listening while you chat.</p>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted">
                      Quick Play Library
                    </span>
                    {onOpenMusic && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onOpenMusic();
                        }}
                        className="inline-flex items-center gap-1 text-[11px] nx-accent-text hover:underline"
                      >
                        Open Music <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {quickTracks.length === 0 ? (
                    <p className="text-xs nx-text-muted text-center py-4">
                      No tracks in shared library yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {quickTracks.map((t) => {
                        const active = currentTrack?.id === t.id;
                        return (
                          <div
                            key={t.id}
                            className={`flex items-center justify-between gap-2 p-2 rounded-xl border text-xs ${
                              active ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]' : 'border-[var(--nx-border)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (active) onTogglePlay?.();
                                else onPlayTrack?.(t, quickTracks);
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                            >
                              <span className="h-8 w-8 rounded-lg nx-accent-bg flex items-center justify-center shrink-0">
                                {active && isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
                              </span>
                              <div className="min-w-0">
                                <div className="font-medium truncate">{t.title}</div>
                                <div className="text-[10px] nx-text-muted truncate">{t.artist}</div>
                              </div>
                            </button>
                            <AddToPlaylistMenu
                              track={t}
                              onAdded={(plName) => setMusicToast(`Added to "${plName}"`)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {hubTab === 'activity' && currentUser?.activityAllowed && (
              <div className="p-4 space-y-3 overflow-y-auto max-h-[60vh]">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Eye className="h-3.5 w-3.5 text-cyan-400" />
                      <span>{activityPartner?.displayName || activityPartner?.username || 'Partner'} Live Monitor</span>
                    </div>
                    <div className="text-[11px] nx-text-muted">
                      {activityPartner?.isOnline ? 'Online · auto-checking every 4s' : 'Offline · auto-checking every 4s'}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={activityLoading}
                    onClick={() => loadHubActivity({ silent: false })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-[11px] font-semibold hover:border-[var(--nx-accent)] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${activityLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>

                <div className={`rounded-2xl border p-3.5 space-y-1 ${
                  activityLive?.disguised
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-[var(--nx-border)] nx-subtle'
                }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] uppercase tracking-wider font-semibold opacity-75">
                      {activityLive?.disguised ? 'Stealth Status' : 'Currently In'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      activityPartner?.isOnline ? 'bg-emerald-500/20 text-emerald-400' : 'bg-zinc-500/20 text-zinc-400'
                    }`}>
                      {activityPartner?.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <div className="text-sm font-bold">
                    {activityLive?.disguised ? 'In Disguised Mode' : (activityLive?.tab ? `In ${activityLive.tab}` : 'No live session yet')}
                  </div>
                  {activityLive?.detail && !activityLive?.disguised && (
                    <div className="text-xs nx-text-muted truncate">{activityLive.detail}</div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider nx-text-muted">Recent Activity</div>
                  {activityHistory.length === 0 ? (
                    <p className="text-xs nx-text-muted py-3 text-center">No recent activity recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-[var(--nx-border)] max-h-44 overflow-y-auto text-xs">
                      {activityHistory.map((item) => (
                        <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className={`font-semibold truncate ${item.disguised ? 'text-amber-300' : ''}`}>
                              {item.disguised ? 'In Disguised Mode' : item.tab}
                            </div>
                            {item.detail && !item.disguised && (
                              <div className="text-[11px] nx-text-muted truncate">{item.detail}</div>
                            )}
                          </div>
                          <span className="text-[10px] nx-text-muted shrink-0">
                            {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {hubTab === 'chat' && (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="px-4 py-2 border-b border-[var(--nx-border)] flex items-center justify-between">
                  <span className="text-[11px] font-medium nx-text-muted">
                    Quick Chat with {partner?.displayName || 'Partner'}
                  </span>
                  {onOpenChat && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenChat();
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold nx-accent-text hover:underline"
                    >
                      Full Chat <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[48vh]">
                  {chatMsgs.length === 0 ? (
                    <p className="text-xs nx-text-muted text-center py-6">No recent messages.</p>
                  ) : (
                    chatMsgs.map((m) => {
                      const mine = m.senderId === currentUser.id;
                      const bodyText = m.isDeleted
                        ? 'Message deleted'
                        : chatBodies[m.id] || (m.attachments?.length ? '📎 Attachment' : '...');
                      return (
                        <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs ${
                              mine ? 'nx-accent-bg' : 'nx-subtle border border-[var(--nx-border)]'
                            }`}
                          >
                            <div className="whitespace-pre-wrap break-words">{bodyText}</div>
                          </div>
                          <span className="text-[9px] nx-text-muted mt-0.5 px-1">
                            {formatNoteTime(m.createdAt)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleSendHubChat}
                  className="p-3 border-t border-[var(--nx-border)] flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    placeholder="Quick reply..."
                    className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                  />
                  <button
                    type="submit"
                    disabled={!chatDraft.trim() || sendingChat}
                    className="p-2 rounded-xl nx-accent-bg disabled:opacity-50"
                    aria-label="Send quick reply"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            )}

            {hubTab === 'sounds' && (
              <div className="p-4 space-y-3.5 overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold">Discord-Style Soundboard</div>
                    <div className="text-[11px] nx-text-muted">Tap a pad to play &amp; burst for both of you</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={toggleSoundsMuted}
                      title={soundsMuted ? 'Unmute incoming sounds' : 'Mute incoming sounds'}
                      className={`p-2 rounded-xl border text-xs transition-colors ${
                        soundsMuted
                          ? 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                          : 'border-[var(--nx-border)] nx-subtle nx-text-muted'
                      }`}
                    >
                      {soundsMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddSound((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl nx-accent-bg text-xs font-bold shadow-sm"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Sound</span>
                    </button>
                  </div>
                </div>

                {showAddSound && (
                  <form
                    onSubmit={handleCreateSound}
                    className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3.5 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newSoundEmoji}
                        onChange={(e) => setNewSoundEmoji(e.target.value)}
                        maxLength={8}
                        aria-label="Sound emoji"
                        className="w-12 text-center text-lg rounded-xl border border-[var(--nx-border)] bg-black/20 py-1.5 outline-none"
                      />
                      <input
                        type="text"
                        value={newSoundName}
                        onChange={(e) => setNewSoundName(e.target.value)}
                        placeholder="Sound name (e.g. Vine Boom)"
                        className="flex-1 rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {['🔊', '🎉', '💀', '😭', '🔥', '💖', '👏', '🚨', '🎺', '🥁', '😂', '✨'].map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setNewSoundEmoji(em)}
                          className={`h-7 w-7 rounded-lg text-sm flex items-center justify-center border transition-all ${
                            newSoundEmoji === em
                              ? 'border-[var(--nx-accent)] bg-[var(--nx-accent)]/20 scale-105'
                              : 'border-[var(--nx-border)] hover:bg-black/10 dark:hover:bg-white/10'
                          }`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>

                    <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--nx-border-strong)] py-2.5 px-3 text-xs font-semibold cursor-pointer hover:bg-black/5 dark:hover:bg-white/5">
                      <Upload className="h-3.5 w-3.5 nx-accent-text" />
                      <span className="truncate">
                        {newSoundFile ? 'Audio selected — ready to save' : 'Choose audio file (MP3, WAV, OGG, M4A)'}
                      </span>
                      <input
                        type="file"
                        accept="audio/*"
                        onChange={handleSoundFileChange}
                        className="hidden"
                      />
                    </label>

                    {soundError && <div className="text-[11px] text-rose-400">{soundError}</div>}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddSound(false)}
                        className="px-3 py-1.5 rounded-xl text-xs nx-text-muted"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!newSoundName.trim() || !newSoundFile?.audioBase64 || savingSound}
                        className="px-3.5 py-1.5 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-40"
                      >
                        {savingSound ? 'Saving...' : 'Save Pad'}
                      </button>
                    </div>
                  </form>
                )}

                {soundError && !showAddSound && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-400 flex items-center justify-between gap-2">
                    <span>{soundError}</span>
                    <button type="button" onClick={loadSoundClips} className="underline font-semibold">Retry</button>
                  </div>
                )}

                {loadingSounds ? (
                  <div className="py-8 text-center text-xs nx-text-muted">Loading soundboard...</div>
                ) : soundClips.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--nx-border)] py-8 px-4 text-center space-y-1.5">
                    <div className="text-2xl">🎛️</div>
                    <div className="text-xs font-semibold">No sounds added yet</div>
                    <p className="text-[11px] nx-text-muted">
                      Tap &ldquo;Add Sound&rdquo; to upload clips and assign custom emojis.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {soundClips.map((clip) => {
                      const active = playingSoundId === clip.id;
                      return (
                        <div
                          key={clip.id}
                          onClick={() => handlePlaySoundPad(clip)}
                          className={`group relative rounded-2xl border p-3 text-center cursor-pointer transition-all select-none ${
                            active
                              ? 'border-[var(--nx-accent)] bg-[var(--nx-accent)]/20 scale-[0.97] shadow-lg'
                              : 'border-[var(--nx-border)] nx-card-interactive'
                          }`}
                        >
                          <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleUpdateSoundEmoji(clip)}
                              title="Change emoji"
                              className="p-1 rounded-lg hover:bg-black/15 dark:hover:bg-white/15 nx-text-muted"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSound(clip.id)}
                              title="Delete sound"
                              className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                          <div className={`text-2xl mb-1 transition-transform ${active ? 'scale-125' : ''}`}>
                            {clip.emoji || '🔊'}
                          </div>
                          <div className="text-xs font-bold truncate">{clip.name}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
