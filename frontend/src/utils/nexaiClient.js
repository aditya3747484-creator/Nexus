import { loadCachedRelaySession } from './relayClient.js';

export const DEFAULT_NEXAI_URL =
  import.meta.env.VITE_NEXAI_URL || 'https://nexai-worker.aditya-nexus-2026.workers.dev';

export function getNexaiBaseUrl() {
  try {
    const custom = localStorage.getItem('nexus_nexai_url');
    if (custom && /^https?:\/\//i.test(custom)) return custom.replace(/\/+$/, '');
  } catch {}
  return DEFAULT_NEXAI_URL.replace(/\/+$/, '');
}

async function getNexaiToken() {
  const session = await loadCachedRelaySession();
  return session?.token || '';
}

export async function nexaiFetch(path, options = {}) {
  const token = await getNexaiToken();
  if (!token) {
    throw new Error('No cloud session token found. Sign in once while online to initialize cloud access.');
  }
  const resp = await fetch(`${getNexaiBaseUrl()}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data?.error || `NexAI error (${resp.status})`);
  }
  return data;
}

export async function streamNexaiChat({
  conversationId,
  message,
  attachments = [],
  disguised = false,
  model = '',
  personalization = null,
  signal,
  onMeta,
  onDelta,
  onToolStatus,
  onClientAction,
  onDone,
  onError
}) {
  const token = await getNexaiToken();
  if (!token) {
    throw new Error('No cloud session token found. Sign in once while online to initialize cloud access.');
  }
  const resp = await fetch(`${getNexaiBaseUrl()}/nexai/chat`, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      conversationId: conversationId || null,
      message,
      attachments,
      disguised: Boolean(disguised),
      ...(model ? { model } : {}),
      ...(personalization ? { personalization } : {})
    })
  });

  if (!resp.ok || !resp.body) {
    const errData = await resp.json().catch(() => ({}));
    throw new Error(errData?.error || `NexAI stream failed (${resp.status})`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';
    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      let event = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      let data;
      try {
        data = JSON.parse(dataStr);
      } catch {
        continue;
      }
      if (event === 'meta') onMeta?.(data);
      else if (event === 'delta') onDelta?.(data?.text || '');
      else if (event === 'tool_status') onToolStatus?.(data);
      else if (event === 'client_action') onClientAction?.(data);
      else if (event === 'done') onDone?.(data);
      else if (event === 'error') onError?.(new Error(data?.error || 'NexAI error'));
    }
  }
}
