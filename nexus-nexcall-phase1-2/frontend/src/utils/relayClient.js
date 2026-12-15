import { apiFetch } from '../api/client.js';
import { getRelayMeta, setRelayMeta } from './relayDb.js';

const DEVICE_ID_KEY = 'nexus_device_id';
const RELAY_SESSION_LS_KEY = 'nexus_relay_session';
export const DEFAULT_RELAY_URL = 'https://nexus-relay.aditya-nexus-2026.workers.dev';

export function getOrCreateDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return `dev-${Date.now()}`;
  }
}

export function generateClientUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function loadCachedRelaySession() {
  const fromDb = await getRelayMeta('relaySession');
  if (fromDb?.token && fromDb?.relayUrl) return fromDb;
  try {
    const raw = localStorage.getItem(RELAY_SESSION_LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function loginViaRelay(username, password) {
  const cached = await loadCachedRelaySession();
  const relayUrl = cached?.relayUrl || DEFAULT_RELAY_URL;
  const deviceId = getOrCreateDeviceId();

  const res = await fetch(`${relayUrl}/relay/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, deviceId })
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Relay login failed (${res.status})`);
    err.status = res.status;
    throw err;
  }

  const relaySession = {
    token: data.token,
    deviceId: data.deviceId || deviceId,
    relayUrl,
    partnerId: data.partnerId || null,
    partner: data.partner || null,
    expiresAt: data.expiresAt || null
  };

  await setRelayMeta('relaySession', relaySession);
  try {
    localStorage.setItem(RELAY_SESSION_LS_KEY, JSON.stringify(relaySession));
    if (data.user) {
      localStorage.setItem('nexus_cached_user', JSON.stringify(data.user));
      if (data.partner) {
        localStorage.setItem(`nexus_cached_partner_${data.user.id}`, JSON.stringify(data.partner));
      }
    }
  } catch {
    // Ignore storage errors
  }

  return data;
}

export async function ensureRelaySession(userId = null) {
  const cached = await loadCachedRelaySession();
  const deviceId = getOrCreateDeviceId();

  try {
    const data = await apiFetch('/api/auth/relay-token', {
      method: 'POST',
      body: JSON.stringify({
        deviceId,
        deviceLabel: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : 'Browser'
      })
    });
    if (data?.token && data?.relayUrl) {
      await setRelayMeta('relaySession', data);
      try {
        localStorage.setItem(RELAY_SESSION_LS_KEY, JSON.stringify(data));
        if (userId && data.partner) {
          localStorage.setItem(`nexus_cached_partner_${userId}`, JSON.stringify(data.partner));
        }
      } catch {
        // Ignore
      }
      return data;
    }
  } catch {
    // Fedora is offline; fall back to cached device token
  }
  return cached;
}

export async function submitToRelay(relaySession, payload) {
  if (!relaySession?.relayUrl || !relaySession?.token) {
    throw new Error('Relay session not initialized yet.');
  }

  const res = await fetch(`${relaySession.relayUrl}/relay/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${relaySession.token}`
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000)
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Relay error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function pullPendingFromRelay(relaySession, sinceIso = '1970-01-01T00:00:00.000Z') {
  if (!relaySession?.relayUrl || !relaySession?.token) {
    return { messages: [], fedoraStatus: 'offline' };
  }

  const res = await fetch(
    `${relaySession.relayUrl}/relay/messages/pending?since=${encodeURIComponent(sinceIso)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${relaySession.token}`
      },
      signal: AbortSignal.timeout(8000)
    }
  );

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Relay pull error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function ackRelayDelivery(relaySession, { deliveredIds = [], readIds = [] }) {
  if (!relaySession?.relayUrl || !relaySession?.token) return;
  if (deliveredIds.length === 0 && readIds.length === 0) return;

  await fetch(`${relaySession.relayUrl}/relay/messages/ack-delivery`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${relaySession.token}`
    },
    body: JSON.stringify({ deliveredIds, readIds })
  }).catch(() => {});
}

export async function fetchRelayHealth(relayUrl) {
  if (!relayUrl) return null;
  try {
    const res = await fetch(`${relayUrl}/relay/health`, { method: 'GET' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export function connectRelayWebSocket(relaySession, { onMessage, onDelivery, onSynced, onStatus } = {}) {
  if (!relaySession?.relayUrl || !relaySession?.token || typeof WebSocket === 'undefined') {
    return () => {};
  }

  let closedByClient = false;
  let ws = null;
  let pingTimer = null;
  let reconnectTimer = null;
  let attempt = 0;

  const wsBase = relaySession.relayUrl.replace(/^http/i, 'ws').replace(/\/+$/, '');
  const wsUrl = `${wsBase}/relay/ws?token=${encodeURIComponent(relaySession.token)}`;

  const connect = () => {
    if (closedByClient) return;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      attempt = 0;
      onStatus?.(true);
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: 'ping' }));
          } catch {}
        }
      }, 25_000);
    };

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data?.type === 'relay:message' && data.message) {
          onMessage?.(data.message);
        } else if (data?.type === 'relay:delivery') {
          onDelivery?.(data);
        } else if (data?.type === 'relay:synced') {
          onSynced?.(data);
        } else if (typeof data?.type === 'string' && data.type.startsWith('call:')) {
          window.dispatchEvent(new CustomEvent('nexus:call-signal', { detail: data }));
        }
      } catch {}
    };

    ws.onclose = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      onStatus?.(false);
      if (!closedByClient) scheduleReconnect();
    };

    ws.onerror = () => {
      try { ws?.close(); } catch {}
    };
  };

  const scheduleReconnect = () => {
    if (closedByClient) return;
    attempt += 1;
    const delay = Math.min(15_000, 1000 * Math.pow(1.6, Math.min(attempt, 6)));
    reconnectTimer = setTimeout(connect, delay);
  };

  connect();

  return () => {
    closedByClient = true;
    if (pingTimer) clearInterval(pingTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    try { ws?.close(1000, 'Cleanup'); } catch {}
  };
}
