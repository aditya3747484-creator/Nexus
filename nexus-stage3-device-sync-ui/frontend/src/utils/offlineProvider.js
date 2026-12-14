// Direct client-side fallback for Nextube & NexTune when Fedora is switched off.
// Uses public Piped API instances so Android APK can still discover & stream YouTube/YT Music
// directly over the internet even while the home server is offline.

const PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://pipedapi.moomoo.me'
];

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return '';
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function extractVideoId(url = '') {
  const m = String(url).match(/[?&]v=([a-zA-Z0-9_-]{6,})/) || String(url).match(/\/shorts\/([a-zA-Z0-9_-]{6,})/);
  return m ? m[1] : null;
}

export async function searchOfflineYouTube(query, { isMusic = false } = {}) {
  const clean = String(query || '').trim();
  if (!clean) return [];
  const filter = isMusic ? 'music_songs' : 'all';

  for (const base of PIPED_INSTANCES) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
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

      if (mapped.length > 0) return mapped.slice(0, 20);
    } catch {
      // Try next Piped instance
    }
  }
  return [];
}
