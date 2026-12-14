export function parseYouTubeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let normalized = rawUrl.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const isYt =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com';

  if (!isYt) return null;

  let videoId = null;
  let type = 'video';
  const playlistId = parsed.searchParams.get('list') || null;

  if (host === 'youtu.be') {
    videoId = parsed.pathname.split('/').filter(Boolean)[0] || null;
  } else if (parsed.pathname.startsWith('/shorts/')) {
    videoId = parsed.pathname.split('/')[2] || null;
    type = 'short';
  } else if (parsed.pathname.startsWith('/live/')) {
    videoId = parsed.pathname.split('/')[2] || null;
  } else if (parsed.pathname.startsWith('/embed/')) {
    videoId = parsed.pathname.split('/')[2] || null;
  } else if (parsed.pathname === '/playlist' && playlistId) {
    type = 'playlist';
  } else {
    videoId = parsed.searchParams.get('v') || null;
  }

  if (videoId) {
    videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
  }
  if (!videoId && !playlistId) return null;

  const embedUrl =
    type === 'playlist' && !videoId
      ? `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(playlistId)}`
      : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}${
          playlistId ? `?list=${encodeURIComponent(playlistId)}` : ''
        }`;

  const watchUrl =
    type === 'playlist' && !videoId
      ? `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`
      : type === 'short'
      ? `https://www.youtube.com/shorts/${encodeURIComponent(videoId)}`
      : `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

  const thumbnailUrl = videoId
    ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`
    : null;

  return {
    type,
    videoId,
    playlistId,
    embedUrl,
    watchUrl,
    thumbnailUrl
  };
}

export function extractYouTubeFromText(text) {
  if (!text || typeof text !== 'string') return [];
  const regex = /((?:https?:\/\/|www\.)[^\s<]+)/gi;
  const seen = new Set();
  const results = [];
  let match;

  while ((match = regex.exec(text)) !== null) {
    let url = match[0];
    while (/[.,)!?\]]$/.test(url)) {
      url = url.slice(0, -1);
    }
    const yt = parseYouTubeUrl(url);
    if (yt) {
      const key = `${yt.type}:${yt.videoId || yt.playlistId}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push(yt);
      }
    }
  }
  return results;
}
