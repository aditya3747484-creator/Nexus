import { getSocket } from './socket.js';

export const QUICK_REACT_EMOJIS = ['❤️', '🔥', '😍', '😂', '😭', '👏'];

export function triggerEmojiBurst(emoji, { broadcast = true, source = 'reaction' } = {}) {
  const clean = String(emoji || '').trim();
  if (!clean || typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('nexus:emoji-burst', { detail: { emoji: clean } }));
  if (broadcast) {
    try {
      getSocket()?.emit('emoji:burst', { emoji: clean, source });
    } catch {
      // Ignore socket errors when offline
    }
  }
}
