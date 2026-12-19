import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X, Check } from 'lucide-react';

export const MOOD_CATEGORIES = [
  {
    id: 'love',
    label: 'Love',
    moods: [
      { emoji: '🥰', label: 'Loved' },
      { emoji: '💜', label: 'Missing you' },
      { emoji: '😍', label: 'Crushing' },
      { emoji: '😊', label: 'Blushy' },
      { emoji: '🤗', label: 'Want hugs' },
      { emoji: '🦋', label: 'Butterflies' },
      { emoji: '💘', label: 'All yours' },
      { emoji: '🥺', label: 'Clingy' },
      { emoji: '🌹', label: 'Romantic' }
    ]
  },
  {
    id: 'happy',
    label: 'Happy',
    moods: [
      { emoji: '😁', label: 'Happy' },
      { emoji: '🤩', label: 'Excited' },
      { emoji: '🥳', label: 'Celebrating' },
      { emoji: '✨', label: 'Glowing' },
      { emoji: '🙏', label: 'Grateful' },
      { emoji: '🔥', label: 'Hyped' },
      { emoji: '💪', label: 'Proud' },
      { emoji: '😄', label: 'Cheerful' },
      { emoji: '🤪', label: 'Silly' }
    ]
  },
  {
    id: 'chill',
    label: 'Chill',
    moods: [
      { emoji: '☕', label: 'Chill' },
      { emoji: '🛋️', label: 'Cozy' },
      { emoji: '🎧', label: 'Vibing to music' },
      { emoji: '🎬', label: 'Movie mode' },
      { emoji: '😌', label: 'Peaceful' },
      { emoji: '🌙', label: 'Late night vibe' },
      { emoji: '☁️', label: 'Dreamy' },
      { emoji: '🍵', label: 'Sipping tea' },
      { emoji: '🌅', label: 'Refreshing' }
    ]
  },
  {
    id: 'focus',
    label: 'Focus',
    moods: [
      { emoji: '🎯', label: 'Focused' },
      { emoji: '📚', label: 'Studying' },
      { emoji: '💻', label: 'Coding' },
      { emoji: '🛠️', label: 'Building' },
      { emoji: '🧠', label: 'Deep work' },
      { emoji: '🎨', label: 'Creative' },
      { emoji: '⚡', label: 'Motivated' },
      { emoji: '📝', label: 'Planning' },
      { emoji: '🤫', label: 'Busy' }
    ]
  },
  {
    id: 'tired',
    label: 'Tired',
    moods: [
      { emoji: '😴', label: 'Tired' },
      { emoji: '🥱', label: 'Sleepy' },
      { emoji: '🪫', label: 'Low battery' },
      { emoji: '😮‍💨', label: 'Exhausted' },
      { emoji: '🫠', label: 'Melting' },
      { emoji: '🍔', label: 'Hungry' },
      { emoji: '☕', label: 'Need caffeine' },
      { emoji: '🛌', label: 'Bed rotting' },
      { emoji: '😶‍🌫️', label: 'Zoning out' }
    ]
  },
  {
    id: 'sad',
    label: 'Sad',
    moods: [
      { emoji: '😔', label: 'Sad' },
      { emoji: '😢', label: 'Emotional' },
      { emoji: '💔', label: 'Heartbroken' },
      { emoji: '🌧️', label: 'Down' },
      { emoji: '🌀', label: 'Overthinking' },
      { emoji: '😰', label: 'Anxious' },
      { emoji: '🥲', label: 'Nostalgic' },
      { emoji: '🫂', label: 'Need comfort' },
      { emoji: '🤍', label: 'Quiet' }
    ]
  },
  {
    id: 'spicy',
    label: 'Annoyed',
    moods: [
      { emoji: '😒', label: 'Annoyed' },
      { emoji: '😤', label: 'Frustrated' },
      { emoji: '😡', label: 'Angry' },
      { emoji: '🙄', label: 'Over it' },
      { emoji: '😏', label: 'Sassy' },
      { emoji: '🎭', label: 'Dramatic' },
      { emoji: '😬', label: 'Awkward' },
      { emoji: '🤯', label: 'Stressed' },
      { emoji: '🫣', label: 'Shy' }
    ]
  },
  {
    id: 'fun',
    label: 'Fun',
    moods: [
      { emoji: '🎮', label: 'Gaming' },
      { emoji: '😈', label: 'Mischievous' },
      { emoji: '🃏', label: 'Chaotic' },
      { emoji: '🥱', label: 'Bored' },
      { emoji: '🍕', label: 'Craving snacks' },
      { emoji: '🚗', label: 'Out & about' },
      { emoji: '🦉', label: 'Night owl' },
      { emoji: '😎', label: 'Cool mode' },
      { emoji: '👀', label: 'Curious' }
    ]
  }
];

export default function MoodDropdown({ valueEmoji, valueLabel, onSelect, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [activeCat, setActiveCat] = useState('all');
  const [query, setQuery] = useState('');
  const rootRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const visibleGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MOOD_CATEGORIES.filter((cat) => activeCat === 'all' || cat.id === activeCat)
      .map((cat) => ({
        ...cat,
        moods: cat.moods.filter(
          (m) =>
            !q ||
            m.label.toLowerCase().includes(q) ||
            cat.label.toLowerCase().includes(q)
        )
      }))
      .filter((cat) => cat.moods.length > 0);
  }, [activeCat, query]);

  const handlePick = async (emoji, label) => {
    setOpen(false);
    setQuery('');
    await onSelect(emoji, label);
  };

  const hasValue = Boolean(valueEmoji || valueLabel);

  return (
    <div ref={rootRef} className="relative">
      {/* Compact Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] transition text-left disabled:opacity-50"
      >
        <span className="flex items-center gap-2 min-w-0 text-xs sm:text-sm font-medium">
          <span className="text-lg leading-none shrink-0">{valueEmoji || '🙂'}</span>
          <span className="truncate">{valueLabel || 'Choose your mood...'}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 opacity-70 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Compact Floating Dropdown (never covers the whole screen) */}
      {open && (
        <div
          className="absolute left-0 right-0 z-40 mt-2 rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface,#12121a)] shadow-2xl overflow-hidden flex flex-col max-h-80"
          style={{ backdropFilter: 'blur(16px)' }}
        >
          {/* Search + Clear */}
          <div className="p-2.5 border-b border-[var(--nx-border)] flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 opacity-50 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 70+ moods..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs outline-none focus:border-[var(--nx-accent)]"
              />
            </div>
            {hasValue && (
              <button
                type="button"
                onClick={() => handlePick('', '')}
                title="Clear mood"
                className="px-2 py-1.5 rounded-xl border border-[var(--nx-border)] hover:bg-rose-500/15 hover:text-rose-400 text-[11px] font-medium inline-flex items-center gap-1 shrink-0 transition"
              >
                <X className="h-3 w-3" />
                Clear
              </button>
            )}
          </div>

          {/* Category Filter Chips */}
          <div className="px-2.5 py-2 border-b border-[var(--nx-border)] flex gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveCat('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition ${
                activeCat === 'all'
                  ? 'nx-accent-bg'
                  : 'nx-subtle border border-[var(--nx-border)] opacity-75 hover:opacity-100'
              }`}
            >
              All
            </button>
            {MOOD_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCat(cat.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition ${
                  activeCat === cat.id
                    ? 'nx-accent-bg'
                    : 'nx-subtle border border-[var(--nx-border)] opacity-75 hover:opacity-100'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Scrollable Mood Options */}
          <div className="p-2.5 overflow-y-auto space-y-3">
            {visibleGroups.length === 0 ? (
              <p className="text-center text-xs opacity-60 py-4">No matching moods found.</p>
            ) : (
              visibleGroups.map((cat) => (
                <div key={cat.id} className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-55 px-1">
                    {cat.label}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {cat.moods.map((m) => {
                      const isSelected = valueEmoji === m.emoji && valueLabel === m.label;
                      return (
                        <button
                          key={`${cat.id}-${m.label}`}
                          type="button"
                          onClick={() => handlePick(m.emoji, m.label)}
                          className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl text-left text-xs transition border ${
                            isSelected
                              ? 'nx-accent-bg border-fuchsia-400/50 font-semibold'
                              : 'nx-subtle border-transparent hover:border-[var(--nx-border)]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="text-sm leading-none shrink-0">{m.emoji}</span>
                            <span className="truncate">{m.label}</span>
                          </span>
                          {isSelected && <Check className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
