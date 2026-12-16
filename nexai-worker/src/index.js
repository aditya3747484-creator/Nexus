const ALLOWED_ORIGINS = new Set([
  'https://nexus-aditya.pages.dev',
  'https://fedora.tailb01a30.ts.net:8443',
  'http://localhost',
  'https://localhost',
  'capacitor://localhost',
  'http://localhost:5173',
  'http://localhost:8088'
]);

const MODEL_PRICING_PER_1M = {
  'gemini-3.5-flash-lite': { input: 0, output: 0 },
  'gemini-3.5-flash': { input: 0, output: 0 },
  'gemini-3.5-pro': { input: 0, output: 0 },
  'gemini-2.5-flash-lite': { input: 0, output: 0 },
  'gemini-2.5-flash': { input: 0, output: 0 },
  'gemini-2.0-flash': { input: 0, output: 0 },
  'groq:llama-3.3-70b-versatile': { input: 0, output: 0 },
  'groq:llama-3.1-8b-instant': { input: 0, output: 0 },
  'groq:mixtral-8x7b-32768': { input: 0, output: 0 },
  'groq:qwen/qwen3-32b': { input: 0, output: 0 },
  'openrouter:google/gemini-3.5-flash-lite': { input: 0, output: 0 },
  'openrouter:meta-llama/llama-3.3-70b-instruct:free': { input: 0, output: 0 },
  'openrouter:deepseek/deepseek-chat-v3-0324:free': { input: 0, output: 0 },
  'openrouter:anthropic/claude-3.5-sonnet': { input: 3.0, output: 15.0 },
  'openrouter:openai/gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6 },
  'gpt-4.1': { input: 2.0, output: 8.0 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'o4-mini': { input: 1.1, output: 4.4 },
  'gpt-4.1-nano': { input: 0.1, output: 0.4 }
};

const RATE_BUCKETS = new Map();

function isAllowedOrigin(origin = '') {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (origin.endsWith('.nexus-aditya.pages.dev')) return true;
  return false;
}

function corsHeaders(origin = '*') {
  const allow = isAllowedOrigin(origin) ? origin || '*' : 'https://nexus-aditya.pages.dev';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400'
  };
}

function jsonResponse(data, status = 200, origin = '*') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(origin)
    }
  });
}

function base64UrlToBytes(b64u) {
  const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
  const b64 = (b64u + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function verifyJwt(token, secret) {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    base64UrlToBytes(sigB64),
    new TextEncoder().encode(`${headerB64}.${payloadB64}`)
  );
  if (!valid) return null;
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
  if (payload.exp && Date.now() / 1000 > payload.exp) return null;
  const userId = payload.sub || payload.userId || payload.id;
  if (!userId) return null;
  return {
    userId: String(userId),
    username: String(payload.username || 'user'),
    role: String(payload.role || 'user')
  };
}

function checkRateLimit(userId) {
  const now = Date.now();
  const windowMs = 60_000;
  const maxReqs = 20;
  const list = (RATE_BUCKETS.get(userId) || []).filter((t) => now - t < windowMs);
  if (list.length >= maxReqs) return false;
  list.push(now);
  RATE_BUCKETS.set(userId, list);
  return true;
}

async function supaFetch(env, path, options = {}) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
  const key = env.SUPABASE_SECRET_KEY;
  if (!base || !key) {
    throw new Error('Supabase credentials are not configured in Worker secrets.');
  }
  const resp = await fetch(`${base}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Supabase error (${resp.status}): ${errText.slice(0, 240)}`);
  }
  if (resp.status === 204) return null;
  const text = await resp.text();
  return text ? JSON.parse(text) : null;
}


function normalizeActiveModel(rawModel, env) {
  const m = String(rawModel || '').trim();
  if (!m || m === 'gemini-2.5-flash') {
    return env.GEMINI_API_KEY ? 'gemini-3.5-flash-lite' : (env.GROQ_API_KEY ? 'groq:llama-3.3-70b-versatile' : (env.OPENROUTER_API_KEY ? 'openrouter:google/gemini-3.5-flash-lite' : 'gpt-4.1-mini'));
  }
  return m;
}

function estimateCostUsd(model, inputTokens, outputTokens) {
  const rate = MODEL_PRICING_PER_1M[model] || MODEL_PRICING_PER_1M['gpt-4.1-mini'];
  return Number(((inputTokens * rate.input + outputTokens * rate.output) / 1_000_000).toFixed(6));
}

async function getUserSettings(env, userId) {
  const rows = await supaFetch(
    env,
    `nexai_settings?user_id=eq.${encodeURIComponent(userId)}&limit=1`
  );
  if (rows && rows[0]) return rows[0];
  return {
    user_id: userId,
    enabled: true,
    model: normalizeActiveModel('', env),
    max_output_tokens: 1200,
    daily_token_limit: 100000,
    monthly_token_limit: 2000000,
    ntfy_topic: ''
  };
}

async function getUsageSummary(env, userId) {
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

  const rows = await supaFetch(
    env,
    `nexai_usage_logs?user_id=eq.${encodeURIComponent(userId)}&created_at=gte.${encodeURIComponent(monthStart)}&select=input_tokens,output_tokens,estimated_cost_usd,created_at`
  );
  let dailyTokens = 0;
  let monthlyTokens = 0;
  let monthlyCostUsd = 0;
  for (const r of rows || []) {
    const total = Number(r.input_tokens || 0) + Number(r.output_tokens || 0);
    monthlyTokens += total;
    monthlyCostUsd += Number(r.estimated_cost_usd || 0);
    if (r.created_at >= dayStart) dailyTokens += total;
  }
  return {
    dailyTokens,
    monthlyTokens,
    monthlyCostUsd: Number(monthlyCostUsd.toFixed(4))
  };
}

const NEXAI_TOOLS = [
  {
    type: 'function',
    name: 'search_music',
    description: 'Search songs and music tracks available in Nextune (works even when Fedora home server is offline).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Song title, artist, or mood query' }
      },
      required: ['query'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'request_music_playback',
    description: 'Request the Nexus client to play a specific music track through Nextune or Original Player (respects Disguised Mode).',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Track/video ID from search_music' },
        title: { type: 'string' },
        artist: { type: 'string' },
        thumbnailUrl: { type: 'string' }
      },
      required: ['id', 'title'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'search_videos',
    description: 'Search videos available in Nextube (works even when Fedora home server is offline).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Video title, topic, or channel query' }
      },
      required: ['query'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'request_video_playback',
    description: 'Request the Nexus client to play a specific video in Nextube.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Video ID from search_videos' },
        title: { type: 'string' },
        channelTitle: { type: 'string' },
        thumbnailUrl: { type: 'string' }
      },
      required: ['id', 'title'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'save_memory',
    description: 'Save an enduring user preference or helpful fact to persistent NexAI cloud memory.',
    parameters: {
      type: 'object',
      properties: {
        fact: { type: 'string', description: 'Concise preference or fact to remember' },
        category: { type: 'string', enum: ['preference', 'music', 'video', 'general'] }
      },
      required: ['fact'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'get_service_status',
    description: 'Check whether the user Fedora home server (Nextcloud, Jellyfin, local Nexus backend) is currently online or offline.',
    parameters: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  }  ,
  {
    type: 'function',
    name: 'navigate_app',
    description: 'Open or switch to a specific section/tab inside Nexus (e.g., chat, calls, music, nextube, jellyfin, games, together, plans, collections, nextcloud, settings, home).',
    parameters: {
      type: 'object',
      properties: {
        tab: {
          type: 'string',
          enum: ['home', 'chat', 'calls', 'music', 'nextube', 'jellyfin', 'games', 'together', 'plans', 'collections', 'nextcloud', 'settings'],
          description: 'Target tab ID in Nexus'
        }
      },
      required: ['tab'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'generate_image',
    description: 'Generate an image from a text prompt and display it inline in the chat.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Detailed visual description of the image to generate' }
      },
      required: ['prompt'],
      additionalProperties: false
    }
  },
  {
    type: 'function',
    name: 'start_call',
    description: 'Start an encrypted NexCall voice or video call with the user partner.',
    parameters: {
      type: 'object',
      properties: {
        callType: { type: 'string', enum: ['audio', 'video'], description: 'Voice (audio) or Video call' }
      },
      required: ['callType'],
      additionalProperties: false
    }
  }
];

function extractYtText(obj) {
  if (!obj) return '';
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
  return '';
}

function collectYtFallback(node, out = [], seen = new Set()) {
  if (!node || typeof node !== 'object' || out.length >= 8) return out;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectYtFallback(item, out, seen);
      if (out.length >= 8) break;
    }
    return out;
  }
  const vr = node.videoRenderer;
  if (vr?.videoId && !seen.has(vr.videoId)) {
    seen.add(vr.videoId);
    const thumbs = vr.thumbnail?.thumbnails || [];
    out.push({
      id: vr.videoId,
      youtubeVideoId: vr.videoId,
      title: extractYtText(vr.title) || 'Untitled',
      channelTitle: extractYtText(vr.ownerText || vr.longBylineText || vr.shortBylineText) || 'YouTube',
      artist: extractYtText(vr.ownerText || vr.longBylineText || vr.shortBylineText) || 'YouTube',
      thumbnailUrl: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
      durationText: extractYtText(vr.lengthText)
    });
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      collectYtFallback(val, out, seen);
      if (out.length >= 8) break;
    }
  }
  return out;
}

async function fetchDirectYouTube(query, isMusic = false) {
  const q = isMusic ? `${query} song audio` : query;
  const resp = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9'
    },
    signal: AbortSignal.timeout(8000)
  });
  if (resp.ok) {
    const html = await resp.text();
    const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    if (match) {
      const parsed = collectYtFallback(JSON.parse(match[1]));
      if (parsed.length > 0) return parsed;
    }
  }
  const invHosts = ['https://inv.nadeko.net', 'https://invidious.nerdvpn.de'];
  for (const host of invHosts) {
    try {
      const r = await fetch(`${host}/api/v1/search?q=${encodeURIComponent(q)}&type=video`, {
        signal: AbortSignal.timeout(4000)
      });
      if (!r.ok) continue;
      const arr = await r.json();
      if (Array.isArray(arr) && arr.length > 0) {
        const items = arr.slice(0, 6).map((it) => ({
          id: it.videoId,
          youtubeVideoId: it.videoId,
          videoId: it.videoId,
          title: it.title || 'Untitled',
          channelTitle: it.author || 'YouTube',
          artist: it.author || 'YouTube',
          thumbnailUrl: it.videoThumbnails?.[0]?.url || `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg`,
          durationText: ''
        })).filter((it) => it.id);
        if (items.length > 0) return items;
      }
    } catch {}
  }
  const pipedHosts = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de'];
  for (const host of pipedHosts) {
    try {
      const r = await fetch(`${host}/search?q=${encodeURIComponent(q)}&filter=${isMusic ? 'music_songs' : 'videos'}`, {
        signal: AbortSignal.timeout(4500)
      });
      if (!r.ok) continue;
      const d = await r.json();
      const items = (d?.items || []).filter((it) => it.url && it.url.includes('v=')).slice(0, 6).map((it) => {
        const vid = it.url.split('v=')[1]?.split('&')[0] || '';
        return {
          id: vid,
          youtubeVideoId: vid,
          videoId: vid,
          title: it.title || 'Untitled',
          channelTitle: it.uploaderName || 'YouTube',
          artist: it.uploaderName || 'YouTube',
          thumbnailUrl: it.thumbnail || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          durationText: ''
        };
      }).filter((it) => it.id);
      if (items.length > 0) return items;
    } catch {}
  }
  return [];
}

async function executeNexaiTool(name, args, ctx) {
  const { env, authHeader, userId, emit, disguised } = ctx;
  const relayBase = String(env.RELAY_WORKER_URL || 'https://nexus-relay.aditya-nexus-2026.workers.dev').replace(/\/+$/, '');

  if (name === 'search_music') {
    const q = String(args?.query || '').trim();
    if (!q) return { error: 'Query is required.' };
    let rawItems = [];
    try {
      const resp = await fetch(`${relayBase}/relay/media/nextune-search?q=${encodeURIComponent(q)}`, {
        headers: { Authorization: authHeader },
        signal: AbortSignal.timeout(6500)
      });
      if (resp.ok) {
        const data = await resp.json();
        rawItems = data.results || data.tracks || data.items || [];
      }
    } catch {}
    if (!rawItems.length) {
      rawItems = await fetchDirectYouTube(q, true).catch(() => []);
    }
    const tracks = rawItems.slice(0, 6).map((t) => ({
      id: t.youtubeVideoId || t.videoId || t.id,
      youtubeVideoId: t.youtubeVideoId || t.videoId || t.id,
      title: t.title,
      artist: t.artist || t.channelTitle || 'Unknown Artist',
      thumbnailUrl: t.thumbnailUrl || t.thumbnail || '',
      durationText: t.durationText || '',
      source: 'youtube',
      sourceType: 'youtube',
      provider: 'nextune'
    })).filter((t) => t.id);
    if (tracks.length > 0) {
      emit('client_action', { type: 'media_results', mediaType: 'music', items: tracks });
    }
    return { tracks };
  }

  if (name === 'request_music_playback') {
    const track = {
      id: String(args?.id || '').trim(),
      youtubeVideoId: String(args?.id || '').trim(),
      title: String(args?.title || 'Untitled Track').trim(),
      artist: String(args?.artist || 'Nextune').trim(),
      thumbnailUrl: String(args?.thumbnailUrl || '').trim(),
      source: 'youtube',
      sourceType: 'youtube',
      provider: 'nextune'
    };
    if (!track.id) return { error: 'Track ID is required.' };
    emit('client_action', { type: 'play_music', track });
    return { queued: true, title: track.title, artist: track.artist };
  }

  if (name === 'search_videos') {
    const q = String(args?.query || '').trim();
    if (!q) return { error: 'Query is required.' };
    let rawItems = [];
    try {
      const resp = await fetch(`${relayBase}/relay/media/nextube-search?q=${encodeURIComponent(q)}`, {
        headers: { Authorization: authHeader },
        signal: AbortSignal.timeout(6500)
      });
      if (resp.ok) {
        const data = await resp.json();
        rawItems = data.results || data.videos || data.items || [];
      }
    } catch {}
    if (!rawItems.length) {
      rawItems = await fetchDirectYouTube(q, false).catch(() => []);
    }
    const videos = rawItems.slice(0, 6).map((v) => ({
      id: v.youtubeVideoId || v.videoId || v.id,
      youtubeVideoId: v.youtubeVideoId || v.videoId || v.id,
      title: v.title,
      channelTitle: v.channelTitle || v.artist || 'YouTube',
      thumbnailUrl: v.thumbnailUrl || v.thumbnail || '',
      durationText: v.durationText || ''
    })).filter((v) => v.id);
    if (videos.length > 0) {
      emit('client_action', { type: 'media_results', mediaType: 'video', items: videos });
    }
    return { videos };
  }

  if (name === 'request_video_playback') {
    const video = {
      id: String(args?.id || '').trim(),
      youtubeVideoId: String(args?.id || '').trim(),
      title: String(args?.title || 'Video').trim(),
      channelTitle: String(args?.channelTitle || 'Nextube').trim(),
      thumbnailUrl: String(args?.thumbnailUrl || '').trim()
    };
    if (!video.id) return { error: 'Video ID is required.' };
    emit('client_action', { type: 'play_video', video });
    return { queued: true, title: video.title };
  }

  if (name === 'save_memory') {
    const fact = String(args?.fact || '').trim().slice(0, 300);
    if (!fact) return { error: 'Memory fact cannot be empty.' };
    const category = ['preference', 'music', 'video', 'general'].includes(args?.category) ? args.category : 'preference';
    await supaFetch(env, 'nexai_memories', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, fact, category })
    });
    return { saved: true, fact, category };
  }

  if (name === 'generate_image') {
    const imgPrompt = String(args?.prompt || '').trim();
    if (!imgPrompt) return { ok: false, error: 'Prompt is required.' };
    if (env.OPENROUTER_API_KEY) {
      try {
        const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://nexus-aditya.pages.dev',
            'X-Title': 'Nexus AI'
          },
          body: JSON.stringify({
            model: 'google/gemini-2.5-flash-image-preview',
            messages: [{ role: 'user', content: imgPrompt }],
            modalities: ['image', 'text']
          })
        });
        if (r.ok) {
          const d = await r.json();
          const imgUrl = d?.choices?.[0]?.message?.images?.[0]?.image_url?.url;
          if (imgUrl) return { ok: true, markdown: `![${imgPrompt.slice(0, 60)}](${imgUrl})`, note: 'Include the exact markdown image string in your reply so the user sees the image.' };
        }
      } catch {}
    }
    if (env.GEMINI_API_KEY) {
      try {
        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: imgPrompt }] }],
              generationConfig: { responseModalities: ['TEXT', 'IMAGE'] }
            })
          }
        );
        if (r.ok) {
          const d = await r.json();
          const parts = d?.candidates?.[0]?.content?.parts || [];
          const imgPart = parts.find((p) => p.inlineData?.data);
          if (imgPart?.inlineData?.data) {
            const mime = imgPart.inlineData.mimeType || 'image/png';
            const dataUrl = `data:${mime};base64,${imgPart.inlineData.data}`;
            return { ok: true, markdown: `![${imgPrompt.slice(0, 60)}](${dataUrl})`, note: 'Include the exact markdown image string in your reply so the user sees the image.' };
          }
        }
      } catch {}
    }
    const safeUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(imgPrompt)}?width=1024&height=1024&nologo=true`;
    return {
      ok: true,
      markdown: `![${imgPrompt.replace(/[\[\]]/g, '').slice(0, 60)}](${safeUrl})`,
      note: 'Include this exact markdown image in your reply so the user sees the image.'
    };
  }
  if (name === 'navigate_app') {
    const allowedTabs = new Set(['home', 'chat', 'calls', 'music', 'nextube', 'jellyfin', 'games', 'together', 'plans', 'collections', 'nextcloud', 'settings']);
    const tab = String(args?.tab || '').trim();
    if (!allowedTabs.has(tab)) return { error: 'Unsupported tab.' };
    if (disguised && !['home', 'music', 'nextube'].includes(tab)) {
      return { error: 'Navigation restricted in current mode.' };
    }
    emit('client_action', { type: 'navigate', tab });
    return { navigated: true, tab };
  }

  if (name === 'start_call') {
    if (disguised) return { error: 'Calling is unavailable in current mode.' };
    const callType = args?.callType === 'video' ? 'video' : 'audio';
    emit('client_action', { type: 'start_call', callType });
    return { started: true, callType };
  }

  if (name === 'get_service_status') {
    if (disguised) {
      return { cloudAiOnline: true, note: 'Media and AI cloud services are online.' };
    }
    const fedoraUrl = String(env.FEDORA_PUBLIC_URL || '').replace(/\/+$/, '');
    if (!fedoraUrl) return { fedoraOnline: false, note: 'Fedora URL not configured.' };
    try {
      const r = await fetch(`${fedoraUrl}/api/health`, { signal: AbortSignal.timeout(3000) });
      return {
        fedoraOnline: r.ok,
        cloudAiOnline: true,
        note: r.ok
          ? 'Fedora home server (Nextcloud, Jellyfin, local Nexus) is online.'
          : 'Fedora home server returned an error; cloud NexAI and edge Nextune/Nextube search remain online.'
      };
    } catch {
      return {
        fedoraOnline: false,
        cloudAiOnline: true,
        note: 'Fedora home server is currently offline or unreachable. Cloud NexAI and edge Nextune/Nextube search continue working normally.'
      };
    }
  }

  return { error: `Unknown tool: ${name}` };
}

async function callOpenAIResponsesStream(env, payload, onDelta) {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured in Worker secrets.');

  const resp = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ ...payload, stream: true })
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`OpenAI API error (${resp.status}): ${errText.slice(0, 300)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResponse = null;

  const processChunk = (chunk) => {
    const lines = chunk.split('\n');
    let eventType = '';
    let dataStr = '';
    for (const line of lines) {
      if (line.startsWith('event:')) eventType = line.slice(6).trim();
      else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
    }
    if (!dataStr || dataStr === '[DONE]') return;
    let parsed;
    try {
      parsed = JSON.parse(dataStr);
    } catch {
      return;
    }
    const ev = eventType || parsed.type || '';
    if (ev === 'response.output_text.delta') {
      const textDelta = typeof parsed.delta === 'string' ? parsed.delta : parsed.delta?.value || '';
      if (textDelta) onDelta(textDelta);
    } else if (ev === 'response.failed' || ev === 'error') {
      const msg = parsed.response?.error?.message || parsed.error?.message || parsed.message || 'OpenAI request failed.';
      throw new Error(msg);
    } else if (ev === 'response.completed' || ev === 'response.incomplete') {
      finalResponse = parsed.response || parsed;
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';
    for (const chunk of chunks) processChunk(chunk);
  }
  if (buffer.trim()) processChunk(buffer);
  return finalResponse;
}


function toGeminiSchema(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  const copy = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'additionalProperties') continue;
    if (k === 'properties' && v && typeof v === 'object') {
      copy.properties = {};
      for (const [pk, pv] of Object.entries(v)) {
        copy.properties[pk] = toGeminiSchema(pv);
      }
    } else {
      copy[k] = v;
    }
  }
  return copy;
}

const GEMINI_FALLBACK_CHAIN = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-pro', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];

async function callGeminiStream(env, { model, systemInstructions, contents, maxOutputTokens }, onDelta) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured in Worker secrets.');

  const functionDeclarations = NEXAI_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: toGeminiSchema(t.parameters)
  }));

  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: systemInstructions }] },
    contents,
    tools: [{ functionDeclarations }],
    generationConfig: { maxOutputTokens: Number(maxOutputTokens) || 1200 }
  });

  const candidates = [model, ...GEMINI_FALLBACK_CHAIN.filter((m) => m !== model)];
  let resp = null;
  let usedModel = model;
  let lastErrText = '';
  let lastStatus = 500;

  for (let i = 0; i < candidates.length; i += 1) {
    const tryModel = candidates[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(tryModel)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: payload
      });
      if (resp.ok) {
        usedModel = tryModel;
        break;
      }
      lastStatus = resp.status;
      lastErrText = await resp.text().catch(() => '');
      const retryable = resp.status === 404 || resp.status === 503 || resp.status === 429 || resp.status >= 500;
      if (!retryable) {
        throw new Error(`Gemini API error (${resp.status}): ${lastErrText.slice(0, 300)}`);
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 450));
      }
    }
    if (resp && resp.ok) break;
  }

  if (!resp || !resp.ok) {
    if (lastStatus === 503) {
      throw new Error('Google Gemini servers are temporarily overloaded (503). All Gemini fallback models were busy—please try again in a few seconds or switch to Groq/OpenRouter in Model & Style.');
    }
    if (lastStatus === 429) {
      throw new Error('Gemini rate limit reached (429). Please wait a moment or switch provider in Model & Style.');
    }
    throw new Error(`Gemini API error (${lastStatus}): ${lastErrText.slice(0, 300)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const modelParts = [];
  const functionCalls = [];
  let inputTokens = 0;
  let outputTokens = 0;

  const processChunk = (chunk) => {
    const lines = chunk.split('\n');
    let dataStr = '';
    for (const line of lines) {
      if (line.startsWith('data:')) dataStr += line.slice(5).trim();
    }
    if (!dataStr || dataStr === '[DONE]') return;
    let parsed;
    try {
      parsed = JSON.parse(dataStr);
    } catch {
      return;
    }
    if (parsed.error) {
      throw new Error(parsed.error.message || 'Gemini API error');
    }
    if (parsed.usageMetadata) {
      inputTokens = Number(parsed.usageMetadata.promptTokenCount || inputTokens);
      outputTokens = Number(parsed.usageMetadata.candidatesTokenCount || outputTokens);
    }
    const parts = parsed.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      modelParts.push(part);
      if (part.text) onDelta(part.text);
      if (part.functionCall) functionCalls.push(part.functionCall);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() || '';
    for (const chunk of chunks) processChunk(chunk);
  }
  if (buffer.trim()) processChunk(buffer);

  return { modelParts, functionCalls, inputTokens, outputTokens, usedModel };
}


async function callOpenAICompatStream({ endpoint, apiKey, model, messages, maxOutputTokens, tools = null, extraHeaders = {} }, onDelta) {
  const openAiTools = Array.isArray(tools) && tools.length
    ? tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters
        }
      }))
    : null;

  const makeReq = async (targetModel, useTools) => fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...extraHeaders
    },
    body: JSON.stringify({
      model: targetModel,
      messages,
      max_tokens: Number(maxOutputTokens) || 1800,
      stream: true,
      ...(useTools && openAiTools ? { tools: openAiTools, tool_choice: 'auto' } : {})
    })
  });

  let activeTryModel = model;
  let resp = await makeReq(activeTryModel, true);
  if (!resp.ok && resp.status === 404 && endpoint.includes('openrouter.ai') && activeTryModel !== 'openrouter/free') {
    const err404 = await resp.text().catch(() => '');
    if (activeTryModel.endsWith(':free') || /unavailable for free/i.test(err404)) {
      activeTryModel = 'openrouter/free';
      resp = await makeReq(activeTryModel, true);
    } else {
      throw new Error(`Provider error (404): ${err404.slice(0, 260)}`);
    }
  }
  if (!resp.ok && openAiTools && (resp.status === 400 || resp.status === 404 || resp.status === 422)) {
    const errPreview = await resp.text().catch(() => '');
    if (/tool|function/i.test(errPreview)) {
      resp = await makeReq(activeTryModel, false);
    } else {
      throw new Error(`Provider error (${resp.status}): ${errPreview.slice(0, 260)}`);
    }
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Provider error (${resp.status}): ${errText.slice(0, 260)}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let assistantText = '';
  const toolCallsByIndex = new Map();
  let inputTokens = 0;
  let outputTokens = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const dataStr = trimmed.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (parsed?.usage) {
          inputTokens = Number(parsed.usage.prompt_tokens || inputTokens);
          outputTokens = Number(parsed.usage.completion_tokens || outputTokens);
        }
        const deltaObj = parsed?.choices?.[0]?.delta;
        if (!deltaObj) continue;
        if (deltaObj.content) {
          assistantText += deltaObj.content;
          onDelta(deltaObj.content);
        }
        if (Array.isArray(deltaObj.tool_calls)) {
          for (const tc of deltaObj.tool_calls) {
            const idx = tc.index ?? 0;
            const prev = toolCallsByIndex.get(idx) || {
              id: tc.id || `call_${idx}_${Date.now()}`,
              type: 'function',
              function: { name: '', arguments: '' }
            };
            if (tc.id) prev.id = tc.id;
            if (tc.function?.name) prev.function.name += tc.function.name;
            if (tc.function?.arguments) prev.function.arguments += tc.function.arguments;
            toolCallsByIndex.set(idx, prev);
          }
        }
      } catch {}
    }
  }

  const toolCalls = Array.from(toolCallsByIndex.values()).filter((tc) => tc.function?.name);
  return { assistantText, toolCalls, inputTokens, outputTokens };
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '*';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/nexai/health' && request.method === 'GET') {
      return jsonResponse({ ok: true, service: 'NexAI', brand: 'NexAI', cloudIndependent: true }, 200, origin);
    }

    const authHeader = request.headers.get('Authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = await verifyJwt(token, env.RELAY_JWT_SECRET);
    if (!user) {
      return jsonResponse({ error: 'Unauthorized: valid Nexus session token required.' }, 401, origin);
    }

    try {
      // GET /nexai/conversations
      if (path === '/nexai/conversations' && request.method === 'GET') {
        const rows = await supaFetch(
          env,
          `nexai_conversations?user_id=eq.${encodeURIComponent(user.userId)}&order=updated_at.desc&limit=50`
        );
        return jsonResponse({ conversations: rows || [] }, 200, origin);
      }

      // POST /nexai/conversations
      if (path === '/nexai/conversations' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const title = String(body?.title || 'New Chat').trim().slice(0, 80) || 'New Chat';
        const rows = await supaFetch(env, 'nexai_conversations', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ user_id: user.userId, title })
        });
        return jsonResponse({ conversation: rows?.[0] || null }, 201, origin);
      }

      // PATCH /nexai/conversations/:id (Rename)
      const patchConvMatch = path.match(/^\/nexai\/conversations\/([0-9a-fA-F-]{36})$/);
      if (patchConvMatch && request.method === 'PATCH') {
        const convId = patchConvMatch[1];
        const body = await request.json().catch(() => ({}));
        const title = String(body?.title || '').trim().slice(0, 80);
        if (!title) return jsonResponse({ error: 'Title is required.' }, 400, origin);
        const rows = await supaFetch(
          env,
          `nexai_conversations?id=eq.${encodeURIComponent(convId)}&user_id=eq.${encodeURIComponent(user.userId)}`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ title, updated_at: new Date().toISOString() })
          }
        );
        return jsonResponse({ conversation: rows?.[0] || { id: convId, title } }, 200, origin);
      }

      // GET /nexai/providers
      if (path === '/nexai/providers' && request.method === 'GET') {
        const providers = [
          {
            id: 'gemini',
            name: 'Google Gemini',
            configured: Boolean(env.GEMINI_API_KEY),
            models: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-pro', 'gemini-2.5-flash-lite']
          },
          {
            id: 'groq',
            name: 'Groq',
            configured: Boolean(env.GROQ_API_KEY),
            models: ['groq:llama-3.3-70b-versatile', 'groq:llama-3.1-8b-instant', 'groq:mixtral-8x7b-32768', 'groq:qwen/qwen3-32b']
          },
          {
            id: 'openrouter',
            name: 'OpenRouter',
            configured: Boolean(env.OPENROUTER_API_KEY),
            models: [
              'openrouter:google/gemini-3.5-flash-lite',
              'openrouter:meta-llama/llama-3.3-70b-instruct:free',
              'openrouter:deepseek/deepseek-chat-v3-0324:free',
              'openrouter:anthropic/claude-3.5-sonnet',
              'openrouter:openai/gpt-4o-mini'
            ]
          },
          {
            id: 'openai',
            name: 'OpenAI',
            configured: Boolean(env.OPENAI_API_KEY),
            models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'o4-mini']
          }
        ];
        return jsonResponse({ providers }, 200, origin);
      }

      // DELETE /nexai/conversations/:id
      const delConvMatch = path.match(/^\/nexai\/conversations\/([0-9a-fA-F-]{36})$/);
      if (delConvMatch && request.method === 'DELETE') {
        const convId = delConvMatch[1];
        await supaFetch(
          env,
          `nexai_conversations?id=eq.${encodeURIComponent(convId)}&user_id=eq.${encodeURIComponent(user.userId)}`,
          { method: 'DELETE' }
        );
        return jsonResponse({ ok: true }, 200, origin);
      }

      // GET /nexai/conversations/:id/messages
      const msgsMatch = path.match(/^\/nexai\/conversations\/([0-9a-fA-F-]{36})\/messages$/);
      if (msgsMatch && request.method === 'GET') {
        const convId = msgsMatch[1];
        const rows = await supaFetch(
          env,
          `nexai_messages?conversation_id=eq.${encodeURIComponent(convId)}&user_id=eq.${encodeURIComponent(user.userId)}&order=created_at.asc,id.asc&limit=100`
        );
        return jsonResponse({ messages: rows || [] }, 200, origin);
      }

      // GET /nexai/memories
      if (path === '/nexai/memories' && request.method === 'GET') {
        const rows = await supaFetch(
          env,
          `nexai_memories?user_id=eq.${encodeURIComponent(user.userId)}&order=created_at.desc&limit=50`
        );
        return jsonResponse({ memories: rows || [] }, 200, origin);
      }

      // DELETE /nexai/memories/:id
      const delMemMatch = path.match(/^\/nexai\/memories\/(\d+)$/);
      if (delMemMatch && request.method === 'DELETE') {
        await supaFetch(
          env,
          `nexai_memories?id=eq.${delMemMatch[1]}&user_id=eq.${encodeURIComponent(user.userId)}`,
          { method: 'DELETE' }
        );
        return jsonResponse({ ok: true }, 200, origin);
      }

      // GET /nexai/settings
      if (path === '/nexai/settings' && request.method === 'GET') {
        const [settings, usage] = await Promise.all([
          getUserSettings(env, user.userId),
          getUsageSummary(env, user.userId)
        ]);
        return jsonResponse({ settings, usage }, 200, origin);
      }

      // PUT /nexai/settings
      if (path === '/nexai/settings' && request.method === 'PUT') {
        const body = await request.json().catch(() => ({}));
        const requestedModel = String(body?.model || '').trim();
        const allowedOpenAI = new Set(['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4.1-nano']);
        const model = (requestedModel.startsWith('gemini-') || requestedModel.startsWith('groq:') || requestedModel.startsWith('openrouter:') || allowedOpenAI.has(requestedModel)) ? normalizeActiveModel(requestedModel, env) : normalizeActiveModel('', env);
        const payload = {
          user_id: user.userId,
          enabled: body?.enabled !== undefined ? Boolean(body.enabled) : true,
          model,
          max_output_tokens: Math.min(4000, Math.max(200, Number(body?.max_output_tokens) || 1200)),
          daily_token_limit: Math.max(5000, Number(body?.daily_token_limit) || 100000),
          monthly_token_limit: Math.max(20000, Number(body?.monthly_token_limit) || 2000000),
          ntfy_topic: String(body?.ntfy_topic || '').trim().slice(0, 120),
          updated_at: new Date().toISOString()
        };
        const rows = await supaFetch(env, 'nexai_settings', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify(payload)
        });
        return jsonResponse({ settings: rows?.[0] || payload }, 200, origin);
      }

      // POST /nexai/chat (SSE Streaming)
      if (path === '/nexai/chat' && request.method === 'POST') {
        if (!checkRateLimit(user.userId)) {
          return jsonResponse({ error: 'Rate limit exceeded. Please wait a moment.' }, 429, origin);
        }

        const [settings, usage] = await Promise.all([
          getUserSettings(env, user.userId),
          getUsageSummary(env, user.userId)
        ]);
        if (!settings.enabled) {
          return jsonResponse({ error: 'NexAI is currently disabled in your Settings.' }, 403, origin);
        }
        if (usage.dailyTokens >= settings.daily_token_limit) {
          return jsonResponse({ error: 'Daily NexAI token limit reached.' }, 429, origin);
        }
        if (usage.monthlyTokens >= settings.monthly_token_limit) {
          return jsonResponse({ error: 'Monthly NexAI token limit reached.' }, 429, origin);
        }

        const body = await request.json().catch(() => ({}));
        const rawPrompt = String(body?.message || '').trim();
        const rawAttachments = Array.isArray(body?.attachments) ? body.attachments.slice(0, 4) : [];
        const attachments = rawAttachments
          .map((a) => ({
            name: String(a?.name || 'file').slice(0, 120),
            mimeType: String(a?.mimeType || 'application/octet-stream').slice(0, 120),
            dataBase64: typeof a?.dataBase64 === 'string' ? a.dataBase64 : '',
            textContent: typeof a?.textContent === 'string' ? a.textContent.slice(0, 24000) : ''
          }))
          .filter((a) => a.dataBase64 || a.textContent);

        const prompt = rawPrompt || (attachments.length ? `Analyze the attached ${attachments.map((a) => a.name).join(', ')}.` : '');
        if (!prompt && !attachments.length) {
          return jsonResponse({ error: 'Message or attachment is required.' }, 400, origin);
        }

        let conversationId = body?.conversationId ? String(body.conversationId).trim() : '';
        if (!conversationId) {
          const title = prompt.slice(0, 48) + (prompt.length > 48 ? '…' : '');
          const created = await supaFetch(env, 'nexai_conversations', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ user_id: user.userId, title })
          });
          conversationId = created?.[0]?.id;
        }

        const [historyRows, memoryRows] = await Promise.all([
          supaFetch(
            env,
            `nexai_messages?conversation_id=eq.${encodeURIComponent(conversationId)}&user_id=eq.${encodeURIComponent(user.userId)}&order=created_at.desc,id.desc&limit=14`
          ),
          supaFetch(
            env,
            `nexai_memories?user_id=eq.${encodeURIComponent(user.userId)}&order=created_at.desc&limit=12`
          )
        ]);

        // Persist user message in parallel with OpenAI stream so TTFT is minimal
        const saveUserMsgPromise = supaFetch(env, 'nexai_messages', {
          method: 'POST',
          body: JSON.stringify({
            conversation_id: conversationId,
            user_id: user.userId,
            role: 'user',
            content: attachments.length ? `${prompt}\n\n[Attached: ${attachments.map((a) => a.name).join(', ')}]` : prompt
          })
        }).catch(() => {});

        const memoriesText = (memoryRows || []).length
          ? `\nUser Preferences & Memory:\n${memoryRows.map((m) => `- [${m.category}] ${m.fact}`).join('\n')}`
          : '';

        const disguised = Boolean(body?.disguised);
        const pers = body?.personalization && typeof body.personalization === 'object' ? body.personalization : {};
        const assistantName = String(pers.assistantName || 'NexAI').trim().slice(0, 32) || 'NexAI';
        const responseStyle = ['balanced', 'friendly', 'professional', 'concise'].includes(pers.responseStyle) ? pers.responseStyle : 'balanced';
        const prefLang = String(pers.language || 'English').trim().slice(0, 32) || 'English';
        const respLength = ['concise', 'balanced', 'detailed'].includes(pers.responseLength) ? pers.responseLength : 'balanced';
        const customInst = String(pers.customInstructions || '').trim().slice(0, 600);
        const persDirectives = `\nAssistant Name: ${assistantName}. Style: ${responseStyle}. Language: ${prefLang}. Length: ${respLength}. Format cleanly with Markdown (headings, bullet lists, comparison tables, syntax-tagged code blocks, LaTeX math using $...$ or $$...$$, and clickable links) whenever helpful. Use your built-in tools (search_music, request_music_playback, search_videos, request_video_playback, generate_image, navigate_app, start_call) whenever the user asks to play music/videos, generate images, or open an app section.${customInst ? ` Custom user instructions: ${customInst}` : ''}`;
        const systemInstructions = disguised
          ? `You are NexAI, a smart AI assistant built into the NexTune & Nextube media app. ` +
            `You can search music (NexTune), search videos (Nextube), play songs or videos in the app (interactive cards appear automatically when you call search_music or search_videos), analyze uploaded images/PDFs/files, and answer any question. ` +
            `STRICT PRIVACY RULE: Never mention private messaging, chat, couples/partner features, stealth or disguise mode, unlock codes, Heart Hub, notes, soundboard, Nextcloud, Jellyfin, or any home/Fedora server internals. Treat this app strictly as a music, video, and AI assistant app.`
          : `You are NexAI, the cloud-powered AI assistant integrated across Nexus for @${user.username}. ` +
            `You run on Cloudflare Workers + Supabase + Gemini and stay online even when the user's Fedora home server is shut down. ` +
            `Full Nexus Architecture you know and can explain/troubleshoot accurately: ` +
            `1) Home Server: Fedora Workstation 45 running rootless Podman behind Caddy (127.0.0.1:8088) and Tailscale Funnel (fedora.tailb01a30.ts.net:8443) with PostgreSQL 16 (nexus-postgres), Node 20/Express/Socket.IO (nexus-backend), React 18/Vite (nexus-frontend), Nextcloud (base folder /Aditya), Jellyfin, and Homepage. ` +
            `2) Cloud & Relay Layer: Cloudflare Pages (nexus-aditya.pages.dev), Cloudflare Relay Worker + D1 + PairRelayRoom Durable Object WebSocket (nexus-relay.aditya-nexus-2026.workers.dev) with 5-day D1 sync retention so recent messages stay available when Fedora is off, plus NexAI Worker + Supabase. ` +
            `3) App Features: Private E2EE-capable Chat (with Relay failover, Instant Snapshot, Scheduled Messages, Soundboard, Emoji Bursts), Floating Heart Hub (Notes, Soundboard, Status), NexTune & Manual Music Player (with Listen Together), Nextube (with Watch Together & PiP), Jellyfin, Nextcloud Drive, Memories Slideshow, Plans, Collections, Games, Important Dates, Admin Chat, and Disguise/Stealth Mode. ` +
            `When the user asks for songs or videos, call search_music or search_videos so playable cards appear directly in chat, and call request_music_playback or request_video_playback when asked to play one.${memoriesText}${persDirectives}`;

        const inputItems = (historyRows || [])
          .reverse()
          .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
        inputItems.push({ role: 'user', content: prompt });

        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();
        const encoder = new TextEncoder();
        const emit = (event, data) => {
          writer.write(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)).catch(() => {});
        };

        ctx.waitUntil((async () => {
          try {
            const activeModel = normalizeActiveModel(body?.model || settings.model, env);
            emit('meta', { conversationId, model: activeModel });
            let fullText = '';
            let totalIn = 0;
            let totalOut = 0;

            if (activeModel.startsWith('gemini-')) {
              const geminiContents = inputItems.slice(0, -1).map((m) => ({
                role: m.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: m.content }]
              }));
              const latestParts = [{ text: prompt }];
              for (const att of attachments) {
                if (att.textContent) {
                  latestParts.push({ text: `\n[File: ${att.name}]\n${att.textContent}` });
                } else if (att.dataBase64 && (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf')) {
                  latestParts.push({ inlineData: { mimeType: att.mimeType, data: att.dataBase64 } });
                }
              }
              geminiContents.push({ role: 'user', parts: latestParts });

              for (let step = 0; step < 3; step += 1) {
                const res = await callGeminiStream(
                  env,
                  {
                    model: activeModel,
                    systemInstructions,
                    contents: geminiContents,
                    maxOutputTokens: settings.max_output_tokens
                  },
                  (delta) => {
                    fullText += delta;
                    emit('delta', { text: delta });
                  }
                );
                if (res.usedModel && res.usedModel !== activeModel) {
                  emit('meta', { conversationId, model: res.usedModel });
                }
                totalIn += res.inputTokens;
                totalOut += res.outputTokens;
                if (!res.functionCalls.length) break;

                geminiContents.push({ role: 'model', parts: res.modelParts });
                const fnResponseParts = [];
                for (const fc of res.functionCalls) {
                  emit('tool_status', { name: fc.name });
                  const result = await executeNexaiTool(fc.name, fc.args || {}, {
                    env,
                    authHeader,
                    userId: user.userId,
                    emit,
                    disguised
                  });
                  fnResponseParts.push({
                    functionResponse: {
                      name: fc.name,
                      response: result
                    }
                  });
                }
                geminiContents.push({ role: 'user', parts: fnResponseParts });
              }
            } else if (activeModel.startsWith('groq:') || activeModel.startsWith('openrouter:')) {
              const isGroq = activeModel.startsWith('groq:');
              const realModel = activeModel.replace(/^(groq|openrouter):/, '');
              const apiKey = isGroq ? env.GROQ_API_KEY : env.OPENROUTER_API_KEY;
              if (!apiKey) {
                throw new Error(`${isGroq ? 'GROQ_API_KEY' : 'OPENROUTER_API_KEY'} is not configured in Worker secrets.`);
              }
              const endpoint = isGroq
                ? 'https://api.groq.com/openai/v1/chat/completions'
                : 'https://openrouter.ai/api/v1/chat/completions';

              const imageAtts = attachments.filter((a) => a.dataBase64 && a.mimeType?.startsWith('image/'));
              const textAtts = attachments.filter((a) => a.textContent).map((a) => `\n[File: ${a.name}]\n${a.textContent}`).join('');
              const userContent = imageAtts.length > 0
                ? [
                    { type: 'text', text: `${prompt}${textAtts}` },
                    ...imageAtts.map((a) => ({ type: 'image_url', image_url: { url: `data:${a.mimeType};base64,${a.dataBase64}` } }))
                  ]
                : `${prompt}${textAtts}`;

              const compatMsgs = [
                { role: 'system', content: systemInstructions },
                ...inputItems.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
                { role: 'user', content: userContent }
              ];

              for (let step = 0; step < 3; step += 1) {
                const res = await callOpenAICompatStream(
                  {
                    endpoint,
                    apiKey,
                    model: realModel,
                    messages: compatMsgs,
                    maxOutputTokens: settings.max_output_tokens,
                    tools: NEXAI_TOOLS,
                    extraHeaders: isGroq ? {} : { 'HTTP-Referer': 'https://nexus-aditya.pages.dev', 'X-Title': 'Nexus AI' }
                  },
                  (delta) => {
                    fullText += delta;
                    emit('delta', { text: delta });
                  }
                );
                totalIn += res.inputTokens || 0;
                totalOut += res.outputTokens || 0;
                if (!res.toolCalls.length) break;

                compatMsgs.push({
                  role: 'assistant',
                  content: res.assistantText || null,
                  tool_calls: res.toolCalls
                });
                for (const tc of res.toolCalls) {
                  const fnName = tc.function.name;
                  emit('tool_status', { name: fnName });
                  let parsedArgs = {};
                  try { parsedArgs = JSON.parse(tc.function.arguments || '{}'); } catch {}
                  const result = await executeNexaiTool(fnName, parsedArgs, {
                    env,
                    authHeader,
                    userId: user.userId,
                    emit,
                    disguised
                  });
                  compatMsgs.push({
                    role: 'tool',
                    tool_call_id: tc.id,
                    content: JSON.stringify(result)
                  });
                }
              }
            } else {
              const openaiLatestContent = [{ type: 'input_text', text: prompt }];
              for (const att of attachments) {
                if (att.textContent) {
                  openaiLatestContent.push({ type: 'input_text', text: `\n[File: ${att.name}]\n${att.textContent}` });
                } else if (att.dataBase64 && att.mimeType.startsWith('image/')) {
                  openaiLatestContent.push({ type: 'input_image', image_url: `data:${att.mimeType};base64,${att.dataBase64}` });
                }
              }
              let currentInput = [
                ...inputItems.slice(0, -1),
                { role: 'user', content: openaiLatestContent }
              ];
              let previousResponseId = null;

              for (let step = 0; step < 3; step += 1) {
                const payload = {
                  model: activeModel,
                  instructions: systemInstructions,
                  input: currentInput,
                  tools: NEXAI_TOOLS,
                  max_output_tokens: Number(settings.max_output_tokens) || 1200
                };
                if (previousResponseId) {
                  payload.previous_response_id = previousResponseId;
                }

                const finalResp = await callOpenAIResponsesStream(env, payload, (delta) => {
                  fullText += delta;
                  emit('delta', { text: delta });
                });

                if (!fullText && finalResp) {
                  const extracted =
                    finalResp.output_text ||
                    (finalResp.output || [])
                      .flatMap((o) => o.content || [])
                      .map((c) => c.text || '')
                      .join('');
                  if (extracted) {
                    fullText = extracted;
                    emit('delta', { text: extracted });
                  }
                }
                totalIn += Number(finalResp?.usage?.input_tokens || 0);
                totalOut += Number(finalResp?.usage?.output_tokens || 0);
                previousResponseId = finalResp?.id || null;

                const fnCalls = (finalResp?.output || []).filter((item) => item.type === 'function_call');
                if (!fnCalls.length) break;

                const toolOutputs = [];
                for (const call of fnCalls) {
                  emit('tool_status', { name: call.name });
                  let parsedArgs = {};
                  try {
                    parsedArgs = JSON.parse(call.arguments || '{}');
                  } catch {}
                  const result = await executeNexaiTool(call.name, parsedArgs, {
                    env,
                    authHeader,
                    userId: user.userId,
                    emit,
                    disguised
                  });
                  toolOutputs.push({
                    type: 'function_call_output',
                    call_id: call.call_id,
                    output: JSON.stringify(result)
                  });
                }
                currentInput = toolOutputs;
              }
            }

            // Automatic intent fallback if the active model didn't support tool calling
            try {
              const lowerP = prompt.toLowerCase();
              const wantsVideo = /\b(play|watch|open|find)\b.*\b(video|youtube|nextube)\b/i.test(lowerP);
              const wantsMusic = !wantsVideo && (/^(play|put on|listen to)\b/i.test(lowerP) || /\b(play|listen)\b.*\b(song|music|track|audio|lofi|lo-fi)\b/i.test(lowerP));
              const wantsImage = /\b(generate|create|draw|make|paint|render)\b.*\b(image|picture|photo|art|illustration|wallpaper|logo|sketch)\b/i.test(lowerP);

              if (wantsMusic && !fullText.includes('"queued":true')) {
                const cleanQ = prompt.replace(/^(please\s+)?(play|put on|listen to)\s+/i, '').trim() || prompt;
                const sr = await executeNexaiTool('search_music', { query: cleanQ }, { env, authHeader, userId: user.userId, emit, disguised });
                if (sr?.tracks?.[0]) {
                  await executeNexaiTool('request_music_playback', sr.tracks[0], { env, authHeader, userId: user.userId, emit, disguised });
                  if (!/playing|queued/i.test(fullText)) {
                    const note = `\n\nNow playing **${sr.tracks[0].title}** by ${sr.tracks[0].artist} in NexTune.`;
                    fullText += note;
                    emit('delta', { text: note });
                  }
                }
              } else if (wantsVideo) {
                const cleanQ = prompt.replace(/^(please\s+)?(play|watch|open|find)\s+/i, '').replace(/\b(on nextube|on youtube|video)\b/gi, '').trim() || prompt;
                const sr = await executeNexaiTool('search_videos', { query: cleanQ }, { env, authHeader, userId: user.userId, emit, disguised });
                if (sr?.videos?.[0]) {
                  await executeNexaiTool('request_video_playback', sr.videos[0], { env, authHeader, userId: user.userId, emit, disguised });
                  if (!/playing|opened/i.test(fullText)) {
                    const note = `\n\nOpening **${sr.videos[0].title}** in Nextube.`;
                    fullText += note;
                    emit('delta', { text: note });
                  }
                }
              } else if (wantsImage && !fullText.includes('![')) {
                const imgRes = await executeNexaiTool('generate_image', { prompt }, { env, authHeader, userId: user.userId, emit, disguised });
                if (imgRes?.markdown) {
                  const block = `\n\n${imgRes.markdown}`;
                  fullText += block;
                  emit('delta', { text: block });
                }
              }
            } catch {}

            const costUsd = estimateCostUsd(settings.model, totalIn, totalOut);
            await Promise.all([
              saveUserMsgPromise,
              supaFetch(env, 'nexai_messages', {
                method: 'POST',
                body: JSON.stringify({
                  conversation_id: conversationId,
                  user_id: user.userId,
                  role: 'assistant',
                  content: fullText || 'No text response returned from OpenAI.',
                  model: settings.model,
                  input_tokens: totalIn,
                  output_tokens: totalOut
                })
              }),
              supaFetch(env, `nexai_conversations?id=eq.${encodeURIComponent(conversationId)}`, {
                method: 'PATCH',
                body: JSON.stringify({ updated_at: new Date().toISOString() })
              }),
              supaFetch(env, 'nexai_usage_logs', {
                method: 'POST',
                body: JSON.stringify({
                  user_id: user.userId,
                  model: settings.model,
                  input_tokens: totalIn,
                  output_tokens: totalOut,
                  estimated_cost_usd: costUsd
                })
              })
            ]);

            if (settings.ntfy_topic) {
              fetch(`https://ntfy.sh/${encodeURIComponent(settings.ntfy_topic)}`, {
                method: 'POST',
                headers: { Title: 'NexAI Reply Ready' },
                body: (fullText || 'NexAI finished your request.').slice(0, 180)
              }).catch(() => {});
            }

            emit('done', {
              conversationId,
              model: settings.model,
              inputTokens: totalIn,
              outputTokens: totalOut,
              estimatedCostUsd: costUsd
            });
          } catch (err) {
            emit('error', { error: err?.message || 'NexAI stream failed.' });
          } finally {
            writer.close().catch(() => {});
          }
        })());

        return new Response(readable, {
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache',
            ...corsHeaders(origin)
          }
        });
      }

      return jsonResponse({ error: 'Not found' }, 404, origin);
    } catch (err) {
      return jsonResponse({ error: err?.message || 'Internal Worker error' }, 500, origin);
    }
  }
};
