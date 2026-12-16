import { apiFetch } from '../api/client.js';
import { isNativeApp, getApiBase } from './serverConfig.js';
import { getOrCreateDeviceId, generateClientUuid } from './relayClient.js';
import { applyEventsToProfile, RECOMMENDER_ALGO_VERSION } from './recommender.js';
import {
  cleanupExpiredTempCache,
  enqueueActivityEvent,
  getLocalModel,
  getPendingActivityEvents,
  getSyncMeta,
  removeAckedEvents,
  saveLocalModel,
  setSyncMeta
} from './nexusLocalDb.js';

let syncTimer = null;
let syncInFlight = false;
let activeUserId = null;
let deviceRegisteredForUser = null;


export function getActiveUserId() {
  if (activeUserId) return activeUserId;
  try {
    const cached = localStorage.getItem('nexus_cached_user');
    if (cached) return JSON.parse(cached)?.id || null;
  } catch {
    // Ignore
  }
  return null;
}

export async function recordActivity(userId, eventInput) {
  if (!userId || !eventInput?.contentId) return null;
  const event = {
    eventId: generateClientUuid(),
    userId,
    deviceId: getOrCreateDeviceId(),
    provider: eventInput.provider || 'youtube',
    module: eventInput.module || 'nextube',
    contentId: String(eventInput.contentId),
    activityType: eventInput.activityType || 'watch',
    durationSec: Math.max(0, Math.round(Number(eventInput.durationSec) || 0)),
    completionPct: Math.min(100, Math.max(0, Number(eventInput.completionPct) || 0)),
    topic: eventInput.topic || null,
    artist: eventInput.artist || null,
    title: eventInput.title || null,
    metadata: eventInput.metadata || {},
    timestamp: new Date().toISOString()
  };

  // Stage 1: Persist activity locally in queue
  await enqueueActivityEvent(event);

  // Immediately update local recommendation profile for offline continuity
  const currentModel = (await getLocalModel(userId)) || {
    modelVersion: 0,
    profile: { algoVersion: RECOMMENDER_ALGO_VERSION, topics: {}, artists: {}, channels: {} },
    nextubeRecs: [],
    nextuneRecs: []
  };
  const updatedProfile = applyEventsToProfile(currentModel.profile, [event]);
  await saveLocalModel(userId, { ...currentModel, profile: updatedProfile });
  await setSyncMeta(userId, { localUpdated: true, syncState: 'locally_updated' });
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nexus:sync-updated'));

  // Attempt background sync without blocking UI
  if (typeof navigator === 'undefined' || navigator.onLine) {
    runSyncCycle(userId).catch(() => {});
  }
  return event;
}

export async function runSyncCycle(userId = activeUserId) {
  if (!userId || syncInFlight) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

  syncInFlight = true;
  const deviceId = getOrCreateDeviceId();

  try {
    // Check Fedora reachability
    await apiFetch('/api/sync/ping', { timeoutMs: 4000 });

    if (deviceRegisteredForUser !== userId) {
      const native = isNativeApp();
      const label = native ? 'Nexus Android APK' : (typeof navigator !== 'undefined' && /Android|iPhone|iPad/i.test(navigator.userAgent) ? 'Mobile Web' : 'Desktop Web');
      await apiFetch('/api/sync/register-device', {
        method: 'POST',
        body: JSON.stringify({
          deviceId,
          deviceName: label,
          platform: native ? 'android' : 'web',
          appVersion: '2.4'
        })
      }).then(() => {
        deviceRegisteredForUser = userId;
      }).catch(() => {});
    }

    const pending = await getPendingActivityEvents(userId, 150);
    const meta = await getSyncMeta(userId);
    let latestModel = null;
    let latestVersion = meta.authoritativeVersion || 0;

    // Stage 2-4: Upload pending events -> Fedora calculates authoritative model
    if (pending.length > 0) {
      await setSyncMeta(userId, { syncState: 'waiting_sync' });
      const res = await apiFetch('/api/sync/events', {
        method: 'POST',
        body: JSON.stringify({ deviceId, events: pending })
      });
      if (Array.isArray(res?.acceptedEventIds) && res.acceptedEventIds.length > 0) {
        await removeAckedEvents(res.acceptedEventIds);
      }
      if (res?.model) {
        latestModel = res.model;
        latestVersion = res.modelVersion || res.model.modelVersion || latestVersion;
      }
    } else {
      // Stage 5: Check if Fedora has a newer authoritative version
      const stateRes = await apiFetch(
        `/api/sync/state?deviceId=${encodeURIComponent(deviceId)}&knownVersion=${encodeURIComponent(latestVersion)}`
      );
      if (!stateRes?.upToDate && stateRes?.model) {
        latestModel = stateRes.model;
        latestVersion = stateRes.modelVersion || stateRes.model.modelVersion || latestVersion;
      }
    }

    if (latestModel) {
      await setSyncMeta(userId, { syncState: 'applying_update' });
      await saveLocalModel(userId, latestModel);

      // Stage 6: Explicit client acknowledgement to Fedora
      await apiFetch('/api/sync/ack', {
        method: 'POST',
        body: JSON.stringify({ deviceId, modelVersion: latestVersion })
      });

      const viaSecondary = isUsingSecondary();
      const nowIso = new Date().toISOString();
      try {
        const logKey = `nexus_secondary_sync_log_${userId}`;
        const prevLog = JSON.parse(localStorage.getItem(logKey) || '[]');
        const nextLog = viaSecondary
          ? [{ target: 'secondary', syncedAt: nowIso, eventCount: pending.length, syncedToFedora: false }, ...prevLog].slice(0, 20)
          : prevLog.map((e) => ({ ...e, syncedToFedora: true, fedoraSyncedAt: e.fedoraSyncedAt || nowIso }));
        localStorage.setItem(logKey, JSON.stringify(nextLog));
      } catch {}
      await setSyncMeta(userId, {
        authoritativeVersion: latestVersion,
        localUpdated: false,
        syncState: 'current',
        lastSyncTarget: viaSecondary ? 'secondary' : 'primary',
        lastSyncAt: nowIso
      });
    } else if (pending.length === 0) {
      const viaSecondary = isUsingSecondary();
      const nowIso = new Date().toISOString();
      if (!viaSecondary) {
        try {
          const logKey = `nexus_secondary_sync_log_${userId}`;
          const prevLog = JSON.parse(localStorage.getItem(logKey) || '[]');
          const nextLog = prevLog.map((e) => ({ ...e, syncedToFedora: true, fedoraSyncedAt: e.fedoraSyncedAt || nowIso }));
          localStorage.setItem(logKey, JSON.stringify(nextLog));
        } catch {}
      }
      await setSyncMeta(userId, {
        localUpdated: false,
        syncState: 'current',
        lastSyncTarget: viaSecondary ? 'secondary' : 'primary',
        lastSyncAt: nowIso
      });
    }

    // Stage 7: Safe temporary cache cleanup
    await cleanupExpiredTempCache();
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nexus:sync-updated'));
    return { ok: true, modelVersion: latestVersion };
  } catch {
    return null;
  } finally {
    syncInFlight = false;
  }
}

export function startSyncEngine(userId) {
  if (!userId) return () => {};
  activeUserId = userId;

  runSyncCycle(userId).catch(() => {});

  if (syncTimer) clearInterval(syncTimer);
  syncTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      runSyncCycle(userId).catch(() => {});
    }
  }, 45000);

  const onOnline = () => runSyncCycle(userId).catch(() => {});
  const onVisible = () => {
    if (document.visibilityState === 'visible') runSyncCycle(userId).catch(() => {});
  };

  let capAppHandle = null;
  let capNetHandle = null;
  if (isNativeApp()) {
    const capPlugins = typeof window !== 'undefined' ? window.Capacitor?.Plugins : null;
    if (capPlugins?.App?.addListener) {
      try {
        Promise.resolve(
          capPlugins.App.addListener('appStateChange', ({ isActive }) => {
            if (isActive) runSyncCycle(userId).catch(() => {});
          })
        ).then((h) => { capAppHandle = h; }).catch(() => {});
      } catch {}
    }
    if (capPlugins?.Network?.addListener) {
      try {
        Promise.resolve(
          capPlugins.Network.addListener('networkStatusChange', (status) => {
            if (status?.connected) runSyncCycle(userId).catch(() => {});
          })
        ).then((h) => { capNetHandle = h; }).catch(() => {});
      } catch {}
    }
  }

  const onSwitched = () => runSyncCycle(userId).catch(() => {});
  window.addEventListener('online', onOnline);
  window.addEventListener('nexus-server-switched', onSwitched);
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
    window.removeEventListener('online', onOnline);
    window.removeEventListener('nexus-server-switched', onSwitched);
    document.removeEventListener('visibilitychange', onVisible);
    capAppHandle?.remove?.();
    capNetHandle?.remove?.();
  };
}


export async function getSyncStatusSummary(userId = getActiveUserId()) {
  if (!userId) return null;
  const [meta, pending, model] = await Promise.all([
    getSyncMeta(userId).catch(() => ({})),
    getPendingActivityEvents(userId, 500).catch(() => []),
    getLocalModel(userId).catch(() => null)
  ]);
  const topEntries = (mapObj) =>
    Object.entries(mapObj || {})
      .filter(([, score]) => Number(score) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 4)
      .map(([name, score]) => ({ name, score: Math.round(Number(score) * 10) / 10 }));
  return {
    deviceId: getOrCreateDeviceId(),
    isNative: isNativeApp(),
    apiBase: getApiBase(),
    authoritativeVersion: meta?.authoritativeVersion || 0,
    localUpdated: Boolean(meta?.localUpdated),
    syncState: meta?.syncState || 'current',
    lastSyncAt: meta?.lastSyncAt || null,
    pendingCount: Array.isArray(pending) ? pending.length : 0,
    topTopics: topEntries(model?.profile?.topics),
    topArtists: topEntries(model?.profile?.artists),
    topChannels: topEntries(model?.profile?.channels)
  };
}
