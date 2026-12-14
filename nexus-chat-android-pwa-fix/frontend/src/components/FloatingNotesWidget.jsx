import { useEffect, useRef, useState } from 'react';
import { getSocket } from '../utils/socket.js';
import {
  StickyNote,
  Pin,
  Plus,
  Trash2,
  X,
  Clock,
  Send,
  Pencil,
  Check
} from 'lucide-react';
import { apiFetch } from '../api/client.js';

const EXPIRY_OPTIONS = [
  { label: '1h', minutes: 60 },
  { label: '4h', minutes: 240 },
  { label: '12h', minutes: 720 },
  { label: 'Keep', minutes: null }
];

function getScratchKey(userId) {
  return `nexus_floating_scratch_${userId}`;
}

export default function FloatingNotesWidget({ currentUser }) {
  const [open, setOpen] = useState(false);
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
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origX: 0, origY: 0 });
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
  const [newScratch, setNewScratch] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch('/api/messages/partner').catch(() => ({ partner: null })),
      apiFetch('/api/status/live').catch(() => ({ mine: null, partner: null }))
    ]).then(([pRes, lRes]) => {
      setPartner(pRes.partner || null);
      setMyLiveNote(lRes.mine?.floatingNote || '');
      setNoteInput(lRes.mine?.floatingNote || '');
      setPartnerLiveNote(lRes.partner?.floatingNote || '');
    });

    const socket = getSocket();
    const onLiveUpdated = ({ userId, status }) => {
      if (userId === currentUser.id) {
        setMyLiveNote(status?.floatingNote || '');
      } else {
        setPartnerLiveNote(status?.floatingNote || '');
      }
    };
    socket.on('status:live_updated', onLiveUpdated);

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
    };
  }, [currentUser.id]);

  const clampPosition = (x, y) => {
    const el = btnRef.current;
    const w = el?.offsetWidth || 72;
    const h = el?.offsetHeight || 36;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    return {
      x: Math.min(Math.max(8, x), maxX),
      y: Math.min(Math.max(8, y), maxY)
    };
  };

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => (prev ? clampPosition(prev.x, prev.y) : prev));
    };
    const onOpenNotes = () => setOpen(true);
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
    if (wasMoved && finalPos) {
      localStorage.setItem('nexus_floating_btn_pos', JSON.stringify(finalPos));
    } else if (!wasMoved) {
      setOpen((prev) => !prev);
    }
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
    e.preventDefault();
    if (!newScratch.trim()) return;
    const item = {
      id: `note-${Date.now()}`,
      text: newScratch.trim(),
      pinned: false,
      createdAt: Date.now()
    };
    persistScratch([item, ...scratchNotes]);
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
      {/* Global Draggable Floating Notes Button */}
      <button
        ref={btnRef}
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : undefined}
        title="Floating Notes (drag to move anywhere)"
        aria-label="Open Floating Notes"
        className={`fixed z-40 touch-none select-none cursor-grab active:cursor-grabbing inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-violet-600/90 hover:bg-violet-500 text-white text-xs font-medium shadow-lg shadow-violet-900/30 backdrop-blur-md transition-shadow ${
          pos ? '' : 'top-14 right-3 md:top-4 md:right-5'
        }`}
      >
        <StickyNote className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Notes</span>
        {(partnerLiveNote || myLiveNote) && (
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
        )}
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-start justify-end p-3 sm:p-5 pt-16 md:pt-16 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#12111c] border border-zinc-200 dark:border-violet-900/50 shadow-2xl overflow-hidden animate-modal-in flex flex-col max-h-[80vh]"
          >
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/80 dark:bg-[#161424]">
              <div className="flex items-center gap-2">
                <StickyNote className="h-4 w-4 text-violet-500" />
                <span className="text-sm font-semibold">Floating Notes</span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              {/* Live Shared Busy Note */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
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
                  <div className="px-3 py-2 rounded-2xl bg-violet-500/10 border border-violet-500/20 text-xs flex items-center gap-2 text-violet-800 dark:text-violet-200">
                    <Pin className="h-3.5 w-3.5 text-violet-500 shrink-0" />
                    <span className="truncate">
                      <strong>{partner?.displayName || 'Partner'}:</strong> {partnerLiveNote}
                    </span>
                  </div>
                )}

                <form onSubmit={handleSaveLiveNote} className="space-y-2">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={160}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Post a busy note (e.g. In class 📚)..."
                      className="flex-1 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3 py-2 text-xs outline-none focus:border-violet-500"
                    />
                    <button
                      type="submit"
                      disabled={!noteInput.trim() || savingLive}
                      className="p-2 rounded-xl bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1 text-[11px]">
                    <Clock className="h-3 w-3 text-zinc-400 mr-1" />
                    {EXPIRY_OPTIONS.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setNoteExpiry(opt.minutes)}
                        className={`px-2 py-0.5 rounded-lg font-medium ${
                          noteExpiry === opt.minutes
                            ? 'bg-violet-600 text-white'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </form>
              </div>

              {/* Quick Scratchpad Notes */}
              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Quick Scratchpad
                </span>

                <form onSubmit={handleAddScratch} className="flex gap-1.5">
                  <input
                    type="text"
                    value={newScratch}
                    onChange={(e) => setNewScratch(e.target.value)}
                    placeholder="Jot down a quick note..."
                    className="flex-1 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3 py-2 text-xs outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={!newScratch.trim()}
                    className="p-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </form>

                {scratchNotes.length === 0 ? (
                  <p className="text-[11px] text-zinc-500 text-center py-3">
                    No quick notes saved yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {scratchNotes.map((note) => (
                      <div
                        key={note.id}
                        className={`rounded-xl border px-3 py-2 text-xs flex items-start justify-between gap-2 ${
                          note.pinned
                            ? 'bg-violet-500/10 border-violet-500/30'
                            : 'bg-zinc-50 dark:bg-[#0b0a12] border-zinc-200 dark:border-zinc-800'
                        }`}
                      >
                        {editingId === note.id ? (
                          <div className="flex-1 flex gap-1">
                            <input
                              type="text"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              className="flex-1 bg-transparent border-b border-violet-500 outline-none text-xs"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => saveEditScratch(note.id)}
                              className="text-emerald-500 p-0.5"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="flex-1 break-words">{note.text}</span>
                        )}

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => togglePinScratch(note.id)}
                            title={note.pinned ? 'Unpin' : 'Pin'}
                            className={`p-1 rounded ${
                              note.pinned ? 'text-violet-500' : 'text-zinc-400 hover:text-zinc-600'
                            }`}
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(note.id);
                              setEditText(note.text);
                            }}
                            title="Edit"
                            className="p-1 rounded text-zinc-400 hover:text-indigo-500"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteScratch(note.id)}
                            title="Delete"
                            className="p-1 rounded text-zinc-400 hover:text-rose-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
