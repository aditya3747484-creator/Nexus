// Shared deterministic recommendation scoring engine (mirrored in frontend/src/utils/recommender.js)
export const RECOMMENDER_ALGO_VERSION = 1;

export const SIGNAL_WEIGHTS = {
  like: 6.0,
  save: 5.5,
  follow: 5.0,
  topic: 4.5,
  watch_complete: 4.0,
  play_complete: 4.0,
  watch: 2.0,
  play: 2.0,
  search: 1.8,
  skip_early: -0.6, // Gentle negative signal; never punishes a topic from one skip
  skip_late: 0.4
};

export function scoreActivityDelta(evt) {
  const type = String(evt?.activityType || evt?.activity_type || '').toLowerCase();
  const completion = Number(evt?.completionPct ?? evt?.completion_pct ?? 0);
  const duration = Number(evt?.durationSec ?? evt?.duration_sec ?? 0);

  if (type === 'like') return SIGNAL_WEIGHTS.like;
  if (type === 'save') return SIGNAL_WEIGHTS.save;
  if (type === 'follow') return SIGNAL_WEIGHTS.follow;
  if (type === 'topic') return SIGNAL_WEIGHTS.topic;
  if (type === 'search') return SIGNAL_WEIGHTS.search;
  if (type === 'skip') {
    return completion >= 45 || duration >= 45 ? SIGNAL_WEIGHTS.skip_late : SIGNAL_WEIGHTS.skip_early;
  }
  if (type === 'watch' || type === 'play') {
    if (completion >= 75) return type === 'watch' ? SIGNAL_WEIGHTS.watch_complete : SIGNAL_WEIGHTS.play_complete;
    if (completion >= 25 || duration >= 30) return SIGNAL_WEIGHTS.watch;
    return 0.6;
  }
  return 0.5;
}

export function applyEventsToProfile(baseProfile, events = []) {
  const topics = { ...(baseProfile?.topics || {}) };
  const artists = { ...(baseProfile?.artists || {}) };
  const channels = { ...(baseProfile?.channels || {}) };

  for (const evt of events) {
    const delta = scoreActivityDelta(evt);
    const topic = String(evt?.topic || '').trim().toLowerCase();
    const artist = String(evt?.artist || '').trim();
    const channel = String(evt?.metadata?.channelTitle || evt?.channelTitle || '').trim();

    if (topic) {
      topics[topic] = Math.max(0.1, Number(((topics[topic] || 1.0) + delta).toFixed(3)));
    }
    if (artist) {
      artists[artist] = Math.max(0.1, Number(((artists[artist] || 1.0) + delta).toFixed(3)));
    }
    if (channel) {
      channels[channel] = Math.max(0.1, Number(((channels[channel] || 1.0) + delta).toFixed(3)));
    }
  }

  return {
    algoVersion: RECOMMENDER_ALGO_VERSION,
    topics,
    artists,
    channels,
    updatedAt: new Date().toISOString()
  };
}

export function rankItemsWithProfile(items = [], profile = {}, options = {}) {
  const topics = profile?.topics || {};
  const artists = profile?.artists || {};
  const channels = profile?.channels || {};
  const maxPerGroup = options.maxConsecutiveSameGroup || 2;

  const scored = items.map((item) => {
    const tKey = String(item.topic || '').trim().toLowerCase();
    const aKey = String(item.artist || '').trim();
    const cKey = String(item.channelTitle || '').trim();

    let score = 1.0;
    if (tKey && topics[tKey]) score += topics[tKey] * 1.4;
    if (aKey && artists[aKey]) score += artists[aKey] * 1.6;
    if (cKey && channels[cKey]) score += channels[cKey] * 1.5;

    // Slight freshness / diversity jitter
    if (item.publishedAt || item.createdAt) {
      const ageDays = Math.max(0, (Date.now() - new Date(item.publishedAt || item.createdAt).getTime()) / 86400000);
      score += Math.max(0, 1.5 - ageDays * 0.05);
    }

    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);

  // Diversity pass: avoid > maxPerGroup consecutive items from same topic/artist
  const result = [];
  const deferred = [];
  let lastGroup = '';
  let streak = 0;

  for (const entry of scored) {
    const grp = String(entry.item.topic || entry.item.artist || entry.item.channelTitle || '').toLowerCase();
    if (grp && grp === lastGroup && streak >= maxPerGroup) {
      deferred.push(entry);
    } else {
      result.push(entry.item);
      if (grp && grp === lastGroup) streak += 1;
      else {
        lastGroup = grp;
        streak = 1;
      }
    }
  }
  for (const entry of deferred) {
    result.push(entry.item);
  }
  return result;
}
