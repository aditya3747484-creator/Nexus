export const PRESENCE_STATUSES = [
  { key: 'active', emoji: '🟢', label: 'Active Now', dotClass: 'bg-emerald-400', textClass: 'text-emerald-400', bgClass: 'bg-emerald-500/15 border-emerald-500/30' },
  { key: 'away', emoji: '🌙', label: 'Away', dotClass: 'bg-amber-400', textClass: 'text-amber-300', bgClass: 'bg-amber-500/15 border-amber-500/30' },
  { key: 'busy', emoji: '🔴', label: 'Busy', dotClass: 'bg-rose-500', textClass: 'text-rose-400', bgClass: 'bg-rose-500/15 border-rose-500/30' },
  { key: 'dnd', emoji: '🚫', label: 'Do Not Disturb', dotClass: 'bg-red-500', textClass: 'text-red-400', bgClass: 'bg-red-500/15 border-red-500/30' },
  { key: 'studying', emoji: '📚', label: 'Studying', dotClass: 'bg-sky-400', textClass: 'text-sky-300', bgClass: 'bg-sky-500/15 border-sky-500/30' },
  { key: 'working', emoji: '💻', label: 'Working', dotClass: 'bg-indigo-400', textClass: 'text-indigo-300', bgClass: 'bg-indigo-500/15 border-indigo-500/30' },
  { key: 'gaming', emoji: '🎮', label: 'Gaming', dotClass: 'bg-violet-400', textClass: 'text-violet-300', bgClass: 'bg-violet-500/15 border-violet-500/30' },
  { key: 'sleeping', emoji: '😴', label: 'Sleeping', dotClass: 'bg-slate-400', textClass: 'text-slate-300', bgClass: 'bg-slate-500/15 border-slate-500/30' },
  { key: 'vacation', emoji: '🏖️', label: 'On Vacation', dotClass: 'bg-cyan-400', textClass: 'text-cyan-300', bgClass: 'bg-cyan-500/15 border-cyan-500/30' },
  { key: 'invisible', emoji: '⚫', label: 'Invisible', dotClass: 'bg-zinc-500', textClass: 'text-zinc-400', bgClass: 'bg-zinc-500/15 border-zinc-500/30' },
  { key: 'custom', emoji: '✏️', label: 'Custom Status', dotClass: 'bg-fuchsia-400', textClass: 'text-fuchsia-300', bgClass: 'bg-fuchsia-500/15 border-fuchsia-500/30' }
];

export const PRESENCE_BY_KEY = Object.fromEntries(PRESENCE_STATUSES.map((s) => [s.key, s]));

export const STATUS_DURATIONS = [
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hour' },
  { minutes: 240, label: '4 hours' },
  { minutes: 480, label: '8 hours' },
  { minutes: 1440, label: '24 hours' },
  { minutes: null, label: 'Until cleared' }
];

export const CUSTOM_EMOJI_SUGGESTIONS = ['✨', '🎧', '☕', '🔥', '💜', '🧠', '🍿', '🚀', '🎵', '🏃', '🍕', '😌'];

export function getStatusMeta(key) {
  return PRESENCE_BY_KEY[key] || PRESENCE_BY_KEY.active;
}

export function resolveEffectiveStatus(availability) {
  if (!availability) return null;
  if (availability.expiresAt && new Date(availability.expiresAt).getTime() <= Date.now()) {
    return getStatusMeta(availability.defaultStatus || 'active');
  }
  const meta = getStatusMeta(availability.key || 'active');
  if (availability.key === 'custom') {
    return {
      ...meta,
      emoji: availability.emoji || '✨',
      label: availability.text || 'Custom Status'
    };
  }
  return {
    ...meta,
    emoji: availability.emoji || meta.emoji,
    label: availability.text || meta.label
  };
}
