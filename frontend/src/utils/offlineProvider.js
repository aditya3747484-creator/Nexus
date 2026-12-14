import { DEFAULT_RELAY_URL } from './relayClient.js';

// Direct client-side fallback for Nextube & NexTune when Fedora is switched off.
// Tries multiple public Piped and Invidious API instances so Android APK can still discover
// & stream YouTube / YouTube Music directly over the internet even while Fedora is offline.

const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.tokhmi.xyz'
];

const INVIDIOUS_INSTANCES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yewtu.be'
];

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return '';
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function extractVideoId(url = '') {
  const m =
    String(url).match(/[?&]v=([a-zA-Z0-9_-]{6,})/) ||
    String(url).match(/\/shorts\/([a-zA-Z0-9_-]{6,})/) ||
    String(url).match(/\/watch\?v=([a-zA-Z0-9_-]{6,})/);
  return m ? m[1] : null;
}

export async function searchOfflineYouTube(query, { isMusic = false } = {}) {
  const clean = String(query || '').trim();
  if (!clean) return [];
  const filter = isMusic ? 'music_songs' : 'all';

  // 0. Try Nexus Cloudflare Edge search first (fastest, zero CORS issues on APK/Web)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const endpoint = isMusic ? '/relay/media/nextune-search' : '/relay/media/nextube-search';
    const res = await fetch(`${DEFAULT_RELAY_URL}${endpoint}?q=${encodeURIComponent(clean)}`, {
      signal: controller.signal
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.items) && data.items.length > 0) {
        return data.items.slice(0, 24);
      }
    }
  } catch {
    // Fall back to Piped/Invidious
  }

  // 1. Try Piped instances
  for (const base of PIPED_INSTANCES) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `${base}/search?q=${encodeURIComponent(clean)}&filter=${encodeURIComponent(filter)}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      const rawItems = Array.isArray(data?.items) ? data.items : [];
      const mapped = rawItems
        .map((item) => {
          const videoId = extractVideoId(item.url);
          if (!videoId) return null;
          if (isMusic) {
            return {
              videoId,
              title: item.title || 'Untitled Track',
              artist: item.uploaderName || 'YouTube Music',
              thumbnailUrl: item.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
              durationText: formatDuration(item.duration)
            };
          }
          return {
            videoId,
            title: item.title || 'Untitled Video',
            channelTitle: item.uploaderName || 'YouTube',
            channelId: item.uploaderUrl || item.uploaderName || '',
            thumbnailUrl: item.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            durationText: formatDuration(item.duration),
            durationSec: Number(item.duration) || 0,
            isShort: Boolean(item.isShort || (item.duration > 0 && item.duration <= 60))
          };
        })
        .filter(Boolean);

      if (mapped.length > 0) return mapped.slice(0, 24);
    } catch {
      // Try next Piped instance
    }
  }

  // 2. Fallback to Invidious instances
  const invQuery = isMusic ? `${clean} song audio` : clean;
  for (const base of INVIDIOUS_INSTANCES) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `${base}/api/v1/search?q=${encodeURIComponent(invQuery)}&type=video`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const rawItems = await res.json();
      if (!Array.isArray(rawItems)) continue;
      const mapped = rawItems
        .map((item) => {
          const videoId = item.videoId;
          if (!videoId) return null;
          const thumb =
            item.videoThumbnails?.find((t) => t.quality === 'medium' || t.quality === 'high')?.url ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
          if (isMusic) {
            return {
              videoId,
              title: item.title || 'Untitled Track',
              artist: item.author || 'YouTube Music',
              thumbnailUrl: thumb,
              durationText: formatDuration(item.lengthSeconds)
            };
          }
          return {
            videoId,
            title: item.title || 'Untitled Video',
            channelTitle: item.author || 'YouTube',
            channelId: item.authorId || item.author || '',
            thumbnailUrl: thumb,
            durationText: formatDuration(item.lengthSeconds),
            durationSec: Number(item.lengthSeconds) || 0,
            isShort: Boolean(item.lengthSeconds > 0 && item.lengthSeconds <= 60)
          };
        })
        .filter(Boolean);

      if (mapped.length > 0) return mapped.slice(0, 24);
    } catch {
      // Try next Invidious instance
    }
  }

  return [];
}
