const QUEUE_KEY = 'nexus_nextune_queue_v1';
const EVENT_NAME = 'nexus:queue-updated';

export function getLocalQueue() {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveLocalQueue(nextQueue) {
  const safe = Array.isArray(nextQueue) ? nextQueue : [];
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(safe));
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { queue: safe } }));
  } catch {}
  return safe;
}

export function addToLocalQueue(track) {
  if (!track) return getLocalQueue();
  const list = getLocalQueue();
  const id = track.id || track.videoId || track.youtubeVideoId || `${track.title}-${Date.now()}`;
  const entry = {
    queueId: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    id,
    title: track.title || 'Untitled',
    artist: track.artist || 'NexTune',
    coverUrl: track.coverUrl || track.cover_url || track.thumbnail || '',
    streamUrl: track.streamUrl || track.audioUrl || track.audio_url || '',
    youtubeVideoId: track.youtubeVideoId || track.videoId || null,
    sourceType: track.sourceType || track.source_type || (track.videoId || track.youtubeVideoId ? 'youtube' : 'file'),
    rawTrack: track
  };
  return saveLocalQueue([...list, entry]);
}

export function removeFromLocalQueue(queueId) {
  return saveLocalQueue(getLocalQueue().filter((q) => q.queueId !== queueId));
}

export function clearLocalQueue() {
  return saveLocalQueue([]);
}

export function subscribeLocalQueue(cb) {
  const handler = (e) => cb(e?.detail?.queue ?? getLocalQueue());
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener('storage', handler);
  };
}
