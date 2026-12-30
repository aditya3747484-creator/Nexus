import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Home, MessageCircle, Images, Music, Settings, EyeOff, LayoutGrid, NotebookPen, CornerDownLeft, X } from 'lucide-react';

const ICON_MAP = {
  home: Home,
  chat: MessageCircle,
  gallery: Images,
  music: Music,
  settings: Settings,
  disguise: EyeOff,
  launcher: LayoutGrid,
  nexeco: NotebookPen
};

export default function ShortcutPalette({
  open,
  onClose,
  bindings = {},
  onAction,
  canOpenEco = false
}) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef(null);

  const items = useMemo(() => {
    const base = [
      { id: 'home', label: 'Home', desc: 'Go to Nexus Home', shortcut: bindings.home || 'Alt+H' },
      { id: 'chat', label: 'Chat', desc: 'Open Chat & type right away', shortcut: bindings.chat || 'Alt+C' },
      { id: 'gallery', label: 'Gallery', desc: 'Browse shared photos', shortcut: bindings.gallery || 'Alt+G' },
      { id: 'music', label: 'Music / NexTune', desc: 'Open music player', shortcut: bindings.music || 'Alt+M' },
      { id: 'settings', label: 'Settings', desc: 'Themes, shortcuts & privacy', shortcut: bindings.settings || 'Alt+S' },
      { id: 'launcher', label: 'App Launcher', desc: 'Toggle mobile menu drawer', shortcut: bindings.launcher || 'Alt+L' },
      { id: 'disguise', label: 'Instant Disguise', desc: 'Hide Nexus right now', shortcut: bindings.disguise || 'Alt+D' }
    ];
    if (canOpenEco) {
      base.push({ id: 'nexeco', label: 'NexEco Notes', desc: 'Open NexEco Notes & Search', shortcut: bindings.nexeco || 'Alt+E' });
    }
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
    );
  }, [query, bindings, canOpenEco]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIdx(0);
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (selectedIdx >= items.length) setSelectedIdx(0);
  }, [items.length, selectedIdx]);

  if (!open) return null;

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIdx]) {
      e.preventDefault();
      onAction?.(items[selectedIdx].id);
      onClose?.();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose?.();
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[120] bg-black/60 flex items-start justify-center pt-[14vh] px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border nx-card shadow-2xl overflow-hidden animate-modal-in"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b nx-border">
          <Search className="h-4 w-4 nx-text-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Jump to... (try ch, ga, mu, di)"
            className="flex-1 bg-transparent text-sm outline-none placeholder:opacity-50"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 nx-text-muted"
            aria-label="Close quick palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
          {items.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs nx-text-muted">No matching shortcut</div>
          ) : (
            items.map((item, idx) => {
              const Icon = ICON_MAP[item.id] || Search;
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => {
                    onAction?.(item.id);
                    onClose?.();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    active ? 'nx-accent-bg text-white' : 'hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0 opacity-90" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{item.label}</div>
                      <div className={`text-[11px] truncate ${active ? 'text-white/80' : 'nx-text-muted'}`}>
                        {item.desc}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <kbd
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono border ${
                        active ? 'bg-white/20 border-white/30 text-white' : 'nx-border nx-text-muted'
                      }`}
                    >
                      {item.shortcut}
                    </kbd>
                    {active && <CornerDownLeft className="h-3.5 w-3.5 opacity-80" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
