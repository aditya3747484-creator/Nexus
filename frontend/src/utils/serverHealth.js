import {
  getSecondaryConfig,
  isUsingSecondary,
  resolvePrimaryApiUrl,
  saveSecondaryConfig,
  setActiveServerTarget
} from './serverConfig.js';
import { getSocket, resetSocketForServerSwitch } from './socket.js';

const DEFAULT_RELAY_URL = 'https://nexus-relay.aditya-nexus-2026.workers.dev';
const PRIMARY_PROBE_TIMEOUT_MS = 4500;
const PRIMARY_FAILURES_BEFORE_FAILOVER = 3;
const PRIMARY_FAILURE_SPACING_MS = 1500;
const PRIMARY_SUCCESSES_TO_RETURN = 1;
const PRIMARY_SUCCESS_SPACING_MS = 1000;
const SWITCH_COOLDOWN_MS = 8000;
const SOFT_PROBE_DEBOUNCE_MS = 3000;

async function probeRelayHealth() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${DEFAULT_RELAY_URL}/relay/health`, {
      method: 'GET',
      signal: controller.signal
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function probeHealthEndpoint(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal
    });
    if (!res.ok) {
      const errData = res.status === 503 ? await res.json().catch(() => null) : null;
      return { ok: false, status: res.status, data: errData };
    }
    const data = await res.json().catch(() => null);
    if (data?.status === 'ok') {
      return { ok: true, data };
    }
    return { ok: false, data };
  } catch {
    return { ok: false, data: null };
  } finally {
    clearTimeout(timer);
  }
}

let currentState = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  mode: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  isSecondary: isUsingSecondary(),
  checkedAt: 0
};

const listeners = new Set();
let inFlightProbe = null;
let monitorStarted = false;
let isSwitching = false;
let consecutiveFailures = 0;
let primaryConsecutiveFailures = 0;
let primaryConsecutiveSuccesses = 0;
let lastPrimaryFailureAt = 0;
let lastPrimarySuccessAt = 0;
let lastSwitchAt = 0;
let lastSoftProbeAt = 0;
let lastPrimaryPolicyCheckAt = 0;
let pendingRetryTimer = null;

function clearRetryTimer() {
  if (pendingRetryTimer) {
    clearTimeout(pendingRetryTimer);
    pendingRetryTimer = null;
  }
}

function scheduleRetry(delayMs, opts = {}) {
  clearRetryTimer();
  pendingRetryTimer = setTimeout(() => {
    pendingRetryTimer = null;
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      checkServerHealthNow(opts);
    }
  }, delayMs);
}

function notify() {
  for (const fn of listeners) {
    try {
      fn(currentState);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function setState(nextOnline, nextMode, nextIsSecondary = isUsingSecondary()) {
  const changed =
    currentState.online !== nextOnline ||
    currentState.mode !== nextMode ||
    currentState.isSecondary !== nextIsSecondary;
  currentState = {
    online: nextOnline,
    mode: nextMode,
    isSecondary: nextIsSecondary,
    checkedAt: Date.now()
  };
  if (changed) notify();
}

function performSwitch(target) {
  const switched = setActiveServerTarget(target);
  if (!switched) return false;
  isSwitching = true;
  lastSwitchAt = Date.now();
  try {
    resetSocketForServerSwitch();
  } finally {
    setTimeout(() => {
      isSwitching = false;
    }, 800);
  }
  return true;
}

export function getServerStatus() {
  return currentState;
}

export function subscribeServerStatus(listener) {
  listeners.add(listener);
  try {
    listener(currentState);
  } catch {
    // Ignore
  }
  return () => listeners.delete(listener);
}

export function markServerOnline() {
  consecutiveFailures = 0;
  if (!isUsingSecondary()) {
    primaryConsecutiveFailures = 0;
  }
  setState(true, 'online', isUsingSecondary());
}

export function markServerOfflineNow() {
  // Never yank a healthy Primary or Secondary straight into Cloud Relay.
  // Let the spaced hysteresis probe verify whether both servers are actually down.
  markServerOfflineMaybe();
}

export function applyRoutingModeNow({ secondaryUrl, routingMode } = {}) {
  clearRetryTimer();
  const next = saveSecondaryConfig({
    secondaryUrl: secondaryUrl ?? getSecondaryConfig().secondaryUrl,
    routingMode: routingMode ?? getSecondaryConfig().routingMode
  });
  primaryConsecutiveFailures = 0;
  primaryConsecutiveSuccesses = 0;
  consecutiveFailures = 0;
  lastPrimaryPolicyCheckAt = 0;
  lastSwitchAt = 0;

  if (next.routingMode === 'secondary' && next.secondaryUrl) {
    performSwitch('secondary');
    setState(true, 'online', true);
  } else {
    performSwitch('primary');
    setState(true, 'online', false);
  }

  checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, forcePrimaryCheck: true, bypassCooldown: true });
  return next;
}

export async function checkServerHealthNow({
  timeoutMs = PRIMARY_PROBE_TIMEOUT_MS,
  forceImmediateOffline = false,
  forcePrimaryCheck = false,
  bypassCooldown = false
} = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    clearRetryTimer();
    consecutiveFailures = 2;
    setState(false, 'offline', false);
    return currentState;
  }

  if (inFlightProbe) return inFlightProbe;
  if (!bypassCooldown && (isSwitching || Date.now() - lastSwitchAt < SWITCH_COOLDOWN_MS)) {
    return currentState;
  }

  const effectivePrimaryTimeout = Math.max(3500, timeoutMs);

  inFlightProbe = (async () => {
    const primaryHealthUrl = resolvePrimaryApiUrl('/api/health');
    let secCfg = getSecondaryConfig();

    const shouldCheckPrimaryPolicy =
      forcePrimaryCheck ||
      secCfg.routingMode !== 'secondary' ||
      Date.now() - lastPrimaryPolicyCheckAt > 25000;

    if (shouldCheckPrimaryPolicy) {
      lastPrimaryPolicyCheckAt = Date.now();
      const primary = await probeHealthEndpoint(primaryHealthUrl, effectivePrimaryTimeout);

      if (primary.ok) {
        primaryConsecutiveFailures = 0;
        consecutiveFailures = 0;

        // Only trust routing policy from the real Primary (Fedora) instance
        if (!primary.data?.isSecondaryInstance && primary.data?.secondaryRouting) {
          secCfg = saveSecondaryConfig(primary.data.secondaryRouting);
        }

        // Forced Secondary mode by Admin
        if (secCfg.routingMode === 'secondary' && secCfg.secondaryUrl) {
          const sec = await probeHealthEndpoint(`${secCfg.secondaryUrl}/api/health`, 12000);
          if (sec.ok) {
            performSwitch('secondary');
            setState(true, 'online', true);
            return currentState;
          }
        }

        // If currently on Secondary in 'auto' mode, require 2 spaced healthy Primary checks before switching back
        if (secCfg.routingMode === 'auto' && isUsingSecondary() && !bypassCooldown) {
          const now = Date.now();
          if (now - lastPrimarySuccessAt >= PRIMARY_SUCCESS_SPACING_MS) {
            primaryConsecutiveSuccesses += 1;
            lastPrimarySuccessAt = now;
          }
          if (primaryConsecutiveSuccesses < PRIMARY_SUCCESSES_TO_RETURN) {
            scheduleRetry(PRIMARY_SUCCESS_SPACING_MS + 200, {
              timeoutMs: PRIMARY_PROBE_TIMEOUT_MS,
              forcePrimaryCheck: true,
              bypassCooldown: true
            });
            return currentState;
          }
        }

        primaryConsecutiveSuccesses = 0;
        performSwitch('primary');
        setState(true, 'online', Boolean(primary.data?.isSecondaryInstance));
        return currentState;
      } else {
        primaryConsecutiveSuccesses = 0;
        if (primary.status === 503 && primary.data?.status === 'shutdown') {
          primaryConsecutiveFailures = PRIMARY_FAILURES_BEFORE_FAILOVER;
        } else {
          const now = Date.now();
          if (now - lastPrimaryFailureAt >= PRIMARY_FAILURE_SPACING_MS) {
            primaryConsecutiveFailures += 1;
            lastPrimaryFailureAt = now;
          }
        }
      }
    }

    // Never switch to Secondary when Admin locked Routing to 'primary'
    if (secCfg.routingMode === 'primary') {
      performSwitch('primary');
      consecutiveFailures += 1;
      if (currentState.online && !forceImmediateOffline && consecutiveFailures < 3) {
        scheduleRetry(PRIMARY_FAILURE_SPACING_MS, {
          timeoutMs: PRIMARY_PROBE_TIMEOUT_MS,
          forcePrimaryCheck: true
        });
        return currentState;
      }
      const relay = await probeRelayHealth();
      setState(false, relay?.ok || relay?.relay === 'online' ? 'relay' : 'offline', false);
      return currentState;
    }

    // Strict hysteresis before switching Primary -> Secondary in 'auto' mode
    const canFailoverToSecondary =
      secCfg.routingMode === 'secondary' ||
      (secCfg.routingMode === 'auto' &&
        (isUsingSecondary() || primaryConsecutiveFailures >= PRIMARY_FAILURES_BEFORE_FAILOVER));

    if (!canFailoverToSecondary) {
      scheduleRetry(PRIMARY_FAILURE_SPACING_MS, {
        timeoutMs: PRIMARY_PROBE_TIMEOUT_MS,
        forcePrimaryCheck: true
      });
      return currentState;
    }

    if (secCfg.secondaryUrl) {
      const sec = await probeHealthEndpoint(`${secCfg.secondaryUrl}/api/health`, 12000);
      if (sec.ok) {
        performSwitch('secondary');
        consecutiveFailures = 0;
        setState(true, 'online', true);
        return currentState;
      }
    }

    consecutiveFailures += 1;
    if (currentState.online && !forceImmediateOffline && consecutiveFailures < 2) {
      scheduleRetry(PRIMARY_FAILURE_SPACING_MS, { timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
      return currentState;
    }

    performSwitch('primary');
    const relay = await probeRelayHealth();
    setState(false, relay?.ok || relay?.relay === 'online' ? 'relay' : 'offline', false);
    return currentState;
  })().finally(() => {
    inFlightProbe = null;
  });

  return inFlightProbe;
}

export function markServerOfflineMaybe() {
  const now = Date.now();
  if (isSwitching || now - lastSwitchAt < SWITCH_COOLDOWN_MS) return;
  if (now - lastSoftProbeAt < SOFT_PROBE_DEBOUNCE_MS) return;
  lastSoftProbeAt = now;
  checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
}

export function startServerHealthMonitor() {
  if (monitorStarted || typeof window === 'undefined') return;
  monitorStarted = true;

  let boundSocket = null;
  const onSockConnect = () => markServerOnline();
  const onSockDisconnect = (reason) => {
    // Never trigger a failover probe when WE intentionally disconnected the socket to switch servers
    if (reason === 'io client disconnect' || isSwitching) return;
    markServerOfflineMaybe();
  };
  const onSockConnectError = () => {
    if (isSwitching) return;
    markServerOfflineMaybe();
  };
  const onRoutingUpdated = (payload) => {
    if (payload && typeof payload === 'object') {
      applyRoutingModeNow({
        secondaryUrl: payload.secondaryUrl,
        routingMode: payload.routingMode
      });
    }
  };
  const attachSocket = (sock) => {
    if (boundSocket && boundSocket !== sock) {
      boundSocket.off('connect', onSockConnect);
      boundSocket.off('disconnect', onSockDisconnect);
      boundSocket.off('connect_error', onSockConnectError);
      boundSocket.off('server:routing_updated', onRoutingUpdated);
    }
    boundSocket = sock;
    if (!sock) return;
    sock.on('connect', onSockConnect);
    sock.on('disconnect', onSockDisconnect);
    sock.on('connect_error', onSockConnectError);
    sock.on('server:routing_updated', onRoutingUpdated);
  };

  const socket = getSocket();
  attachSocket(socket);
  if (socket.connected) {
    markServerOnline();
  } else {
    checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, bypassCooldown: true });
  }

  window.addEventListener('nexus-server-switched', () => {
    attachSocket(getSocket());
  });

  window.addEventListener('online', () => {
    checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, forcePrimaryCheck: true, bypassCooldown: true });
  });
  window.addEventListener('offline', () => {
    clearRetryTimer();
    consecutiveFailures = 2;
    setState(false, 'offline', false);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (isUsingSecondary()) {
        checkServerHealthNow({
          timeoutMs: PRIMARY_PROBE_TIMEOUT_MS,
          forcePrimaryCheck: true,
          bypassCooldown: true
        });
      } else {
        markServerOfflineMaybe();
      }
    }
  });

  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (!currentState.online) {
      checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS, forcePrimaryCheck: true });
    }
  }, 6000);

  // While on Secondary, actively check Primary every 12s so phones auto-return immediately
  setInterval(async () => {
    if (document.visibilityState !== 'visible') return;
    if (currentState.online && isUsingSecondary()) {
      if (typeof window !== 'undefined' && window.location?.hostname?.endsWith('.pages.dev') && !new URLSearchParams(window.location.search).has('stay')) {
        try {
          const r = await fetch('/api/primary-health', { cache: 'no-store' });
          if (r.ok) {
            const d = await r.json().catch(() => null);
            if (d?.ok && d?.url) {
              window.location.replace(`${d.url}${window.location.pathname}${window.location.search}`);
              return;
            }
          }
        } catch {
          // still offline or unavailable
        }
      }
      checkServerHealthNow({
        timeoutMs: PRIMARY_PROBE_TIMEOUT_MS,
        forcePrimaryCheck: true,
        bypassCooldown: true
      });
    }
  }, 12000);

  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (currentState.online && !isUsingSecondary()) {
      checkServerHealthNow({ timeoutMs: PRIMARY_PROBE_TIMEOUT_MS });
    }
  }, 35000);
}
