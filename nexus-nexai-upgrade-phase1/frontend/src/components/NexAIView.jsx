import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Sparkles,
  Plus,
  Trash2,
  Send,
  Copy,
  Check,
  SlidersHorizontal,
  Brain,
  MessageSquare,
  X,
  Menu,
  Cloud,
  Paperclip,
  ImagePlus,
  FileText,
  Music,
  Tv,
  Server,
  Play
} from 'lucide-react';
import { nexaiFetch, streamNexaiChat, getNexaiBaseUrl } from '../utils/nexaiClient.js';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'csv', 'json', 'js', 'jsx', 'ts', 'tsx', 'py', 'html', 'css', 'sql', 'yml', 'yaml', 'xml', 'log', 'sh'
]);

function renderInlineFormatting(line) {
  const tokens = String(line).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={i} className="font-bold">{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded-md bg-black/30 font-mono text-[11px] break-all">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return tok;
  });
}

function formatMessageText(text = '') {
  const parts = String(text).split(/(```[\s\S]*?```)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('```') && part.endsWith('```')) {
      const inner = part.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
      return (
        <pre
          key={idx}
          className="my-2 w-full max-w-full overflow-x-auto rounded-xl bg-black/45 border border-white/10 p-3 text-[11px] font-mono leading-relaxed"
        >
          <code>{inner}</code>
        </pre>
      );
    }
    const lines = part.split('\n');
    return (
      <div key={idx} className="min-w-0 max-w-full space-y-1 break-words [overflow-wrap:anywhere]">
        {lines.map((line, lIdx) => {
          if (!line.trim()) return <div key={lIdx} className="h-1" />;
          if (line.startsWith('### ')) {
            return <div key={lIdx} className="text-sm font-bold pt-1">{renderInlineFormatting(line.slice(4))}</div>;
          }
          if (line.startsWith('## ')) {
            return <div key={lIdx} className="text-sm sm:text-base font-extrabold pt-1">{renderInlineFormatting(line.slice(3))}</div>;
          }
          return <div key={lIdx}>{renderInlineFormatting(line)}</div>;
        })}
      </div>
    );
  });
}

async function readAttachmentFile(file) {
  const name = file.name || 'file';
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const mimeType = file.type || (ext === 'pdf' ? 'application/pdf' : 'text/plain');
  const isImage = mimeType.startsWith('image/');
  const isText = mimeType.startsWith('text/') || TEXT_EXTENSIONS.has(ext);

  if (file.size > 8 * 1024 * 1024) {
    throw new Error(`${name} exceeds the 8 MB attachment limit.`);
  }

  if (isText) {
    const textContent = await file.text();
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      mimeType,
      isImage: false,
      textContent: textContent.slice(0, 24000),
      previewUrl: ''
    };
  }

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read ${name}`));
    reader.readAsDataURL(file);
  });
  const commaIdx = dataUrl.indexOf(',');
  const dataBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    mimeType,
    isImage,
    dataBase64,
    previewUrl: isImage ? dataUrl : ''
  };
}

export default function NexAIView({ currentUser, disguised = false, onBack, onPlayMusic, onPlayVideo }) {
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState('');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [toolStatus, setToolStatus] = useState('');
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [showSidebar, setShowSidebar] = useState(false);
  const [panelMode, setPanelMode] = useState('chat'); // 'chat' | 'memory' | 'settings'
  const [memories, setMemories] = useState([]);
  const [settings, setSettings] = useState({
    enabled: true,
    model: 'gemini-3.5-flash-lite',
    max_output_tokens: 1200,
    daily_token_limit: 100000,
    monthly_token_limit: 2000000,
    ntfy_topic: ''
  });
  const [usage, setUsage] = useState({ dailyTokens: 0, monthlyTokens: 0, monthlyCostUsd: 0 });
  const [savingSettings, setSavingSettings] = useState(false);
  const [workerUrlInput, setWorkerUrlInput] = useState(() => getNexaiBaseUrl());
  const bottomRef = useRef(null);
  const skipConvFetchRef = useRef(false);
  const imageInputRef = useRef(null);
  const fileInputRef = useRef(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await nexaiFetch('/nexai/conversations');
      setConversations(res.conversations || []);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadSettingsAndMemories = useCallback(async () => {
    try {
      const [sRes, mRes] = await Promise.all([
        nexaiFetch('/nexai/settings'),
        nexaiFetch('/nexai/memories')
      ]);
      if (sRes.settings) setSettings(sRes.settings);
      if (sRes.usage) setUsage(sRes.usage);
      setMemories(mRes.memories || []);
    } catch {}
  }, []);

  useEffect(() => {
    loadConversations();
    loadSettingsAndMemories();
  }, [loadConversations, loadSettingsAndMemories]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    if (skipConvFetchRef.current) {
      skipConvFetchRef.current = false;
      return;
    }
    let active = true;
    nexaiFetch(`/nexai/conversations/${activeConvId}/messages`)
      .then((res) => {
        if (active) setMessages(res.messages || []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streaming]);

  const handleFilesSelected = async (fileList) => {
    const selected = Array.from(fileList || []).slice(0, Math.max(0, 4 - attachments.length));
    if (!selected.length) return;
    setError('');
    try {
      const parsed = await Promise.all(selected.map(readAttachmentFile));
      setAttachments((prev) => [...prev, ...parsed].slice(0, 4));
    } catch (err) {
      setError(err.message || 'Could not attach file.');
    }
  };

  const handleSend = async (e) => {
    e?.preventDefault?.();
    const prompt = input.trim();
    if ((!prompt && attachments.length === 0) || streaming) return;
    setError('');
    const outgoingAtts = attachments;
    setInput('');
    setAttachments([]);
    setStreaming(true);
    setToolStatus('');

    const displayPrompt = prompt || `Analyze ${outgoingAtts.map((a) => a.name).join(', ')}`;
    const tempUserId = `u-${Date.now()}`;
    const tempAiId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: 'user',
        content: displayPrompt,
        localAttachments: outgoingAtts.map((a) => ({
          name: a.name,
          isImage: a.isImage,
          previewUrl: a.previewUrl
        }))
      },
      { id: tempAiId, role: 'assistant', content: '' }
    ]);

    try {
      await streamNexaiChat({
        conversationId: activeConvId || null,
        message: prompt,
        disguised,
        attachments: outgoingAtts.map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          dataBase64: a.dataBase64 || '',
          textContent: a.textContent || ''
        })),
        onMeta: (meta) => {
          if (meta?.conversationId && !activeConvId) {
            skipConvFetchRef.current = true;
            setActiveConvId(meta.conversationId);
            loadConversations();
          }
        },
        onDelta: (delta) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === tempAiId ? { ...m, content: m.content + delta } : m))
          );
        },
        onToolStatus: (st) => {
          setToolStatus(st?.name ? `Using ${st.name.replace(/_/g, ' ')}...` : '');
        },
        onClientAction: (action) => {
          if (action?.type === 'play_music' && action.track) {
            onPlayMusic?.(action.track);
          } else if (action?.type === 'play_video' && action.video) {
            onPlayVideo?.(action.video);
          } else if (action?.type === 'media_results' && Array.isArray(action.items)) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAiId
                  ? { ...m, mediaResults: { mediaType: action.mediaType, items: action.items } }
                  : m
              )
            );
          }
        },
        onDone: () => {
          setToolStatus('');
          loadConversations();
          loadSettingsAndMemories();
        },
        onError: (err) => {
          setError(err.message);
        }
      });
    } catch (err) {
      setError(err.message || 'Could not reach NexAI cloud gateway.');
      setMessages((prev) => prev.filter((m) => m.id !== tempAiId || m.content));
    } finally {
      setStreaming(false);
      setToolStatus('');
    }
  };

  return (
    <div className="flex-1 flex h-full min-h-0 nx-bg relative overflow-hidden">
      {/* Sidebar (Desktop + Mobile Drawer) */}
      <aside
        className={`${
          showSidebar ? 'fixed inset-y-0 left-0 z-40 flex shadow-2xl' : 'hidden md:flex'
        } w-72 shrink-0 flex-col border-r border-[var(--nx-border)] nx-surface`}
      >
        <div className="p-4 border-b border-[var(--nx-border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl nx-accent-bg flex items-center justify-center shadow-sm">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-extrabold tracking-tight">NexAI</div>
              <div className="text-[10px] nx-text-muted font-medium">Cloud Intelligence</div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveConvId('');
                setMessages([]);
                setPanelMode('chat');
                setShowSidebar(false);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border nx-card-interactive text-[11px] font-semibold"
              title="New Chat"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSidebar(false)}
              className="md:hidden p-1.5 rounded-xl border nx-card-interactive"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {conversations.length === 0 ? (
            <p className="text-xs nx-text-muted p-4 text-center">Start your first NexAI chat.</p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs cursor-pointer transition-all ${
                  activeConvId === c.id && panelMode === 'chat'
                    ? 'nx-accent-bg font-semibold shadow-sm'
                    : 'hover:bg-black/15 nx-text-muted'
                }`}
                onClick={() => {
                  setActiveConvId(c.id);
                  setPanelMode('chat');
                  setShowSidebar(false);
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-80" />
                  <span className="truncate">{c.title || 'New Chat'}</span>
                </div>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation();
                    try {
                      await nexaiFetch(`/nexai/conversations/${c.id}`, { method: 'DELETE' });
                      setConversations((prev) => prev.filter((item) => item.id !== c.id));
                      if (activeConvId === c.id) {
                        setActiveConvId('');
                        setMessages([]);
                      }
                    } catch {}
                  }}
                  className="opacity-60 hover:opacity-100 p-1 rounded-lg"
                  title="Delete conversation"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="p-3 border-t border-[var(--nx-border)] grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setPanelMode('memory');
              setShowSidebar(false);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-[11px] font-semibold border ${
              panelMode === 'memory' ? 'nx-accent-bg border-transparent' : 'nx-card-interactive'
            }`}
          >
            <Brain className="h-3.5 w-3.5" />
            <span>Memory ({memories.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPanelMode('settings');
              setShowSidebar(false);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-[11px] font-semibold border ${
              panelMode === 'settings' ? 'nx-accent-bg border-transparent' : 'nx-card-interactive'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <header className="shrink-0 border-b nx-surface px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-2 rounded-xl border nx-card-interactive"
                aria-label="Back to Hub"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSidebar(true)}
              className="md:hidden p-2 rounded-xl border nx-card-interactive"
              aria-label="Conversations"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight">NexAI</h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                  <Cloud className="h-2.5 w-2.5" />
                  Cloud
                </span>
              </div>
              <p className="text-[11px] nx-text-muted truncate">{settings.model}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPanelMode(panelMode === 'memory' ? 'chat' : 'memory')}
              className={`hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                panelMode === 'memory' ? 'nx-accent-bg border-transparent' : 'nx-card-interactive'
              }`}
            >
              <Brain className="h-3.5 w-3.5" />
              <span>Memory</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelMode(panelMode === 'settings' ? 'chat' : 'settings')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                panelMode === 'settings' ? 'nx-accent-bg border-transparent' : 'nx-card-interactive'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Usage &amp; Limits</span>
            </button>
          </div>
        </header>

        {panelMode === 'memory' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-3xl w-full mx-auto space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">NexAI Memory</h2>
                <p className="text-xs nx-text-muted">Saved preferences synced in your cloud database.</p>
              </div>
              <button
                type="button"
                onClick={() => setPanelMode('chat')}
                className="px-3.5 py-1.5 rounded-xl nx-accent-bg text-xs font-bold"
              >
                Back to Chat
              </button>
            </div>
            {memories.length === 0 ? (
              <div className="rounded-3xl border nx-card p-8 text-center text-xs nx-text-muted">
                No saved memories yet. Tell NexAI things you want it to remember.
              </div>
            ) : (
              <div className="space-y-2.5">
                {memories.map((mem) => (
                  <div key={mem.id} className="flex items-center justify-between gap-3 rounded-2xl border nx-card p-4">
                    <div className="min-w-0">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase nx-accent-pill mr-2">
                        {mem.category}
                      </span>
                      <span className="text-xs sm:text-sm">{mem.fact}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await nexaiFetch(`/nexai/memories/${mem.id}`, { method: 'DELETE' });
                        setMemories((prev) => prev.filter((m) => m.id !== mem.id));
                      }}
                      className="p-2 rounded-xl border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : panelMode === 'settings' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-3xl w-full mx-auto space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">NexAI Usage &amp; Controls</h2>
                <p className="text-xs nx-text-muted">Model selection, token limits, and cloud gateway.</p>
              </div>
              <button
                type="button"
                onClick={() => setPanelMode('chat')}
                className="px-3.5 py-1.5 rounded-xl nx-accent-bg text-xs font-bold"
              >
                Back to Chat
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl border nx-card p-4">
                <div className="text-[11px] nx-text-muted">Today&apos;s Tokens</div>
                <div className="text-lg font-bold mt-1">{usage.dailyTokens.toLocaleString()}</div>
              </div>
              <div className="rounded-2xl border nx-card p-4">
                <div className="text-[11px] nx-text-muted">Monthly Tokens</div>
                <div className="text-lg font-bold mt-1">{usage.monthlyTokens.toLocaleString()}</div>
              </div>
              <div className="rounded-2xl border nx-card p-4">
                <div className="text-[11px] nx-text-muted">Est. Monthly Cost</div>
                <div className="text-lg font-bold mt-1">${Number(usage.monthlyCostUsd || 0).toFixed(4)}</div>
              </div>
            </div>

            <div className="rounded-2xl border nx-card p-5 space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Cloudflare Worker URL</label>
                <input
                  type="url"
                  value={workerUrlInput}
                  onChange={(e) => setWorkerUrlInput(e.target.value)}
                  className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold">AI Model</label>
                  <select
                    value={settings.model}
                    onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none"
                  >
                    <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Free Tier · Recommended)</option>
                    <option value="gemini-3.5-flash">gemini-3.5-flash (Free Tier)</option>
                    <option value="gpt-4.1-mini">gpt-4.1-mini (OpenAI)</option>
                    <option value="gpt-4.1-nano">gpt-4.1-nano (OpenAI)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Max Output Tokens</label>
                  <input
                    type="number"
                    value={settings.max_output_tokens}
                    onChange={(e) => setSettings((s) => ({ ...s, max_output_tokens: Number(e.target.value) }))}
                    className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Daily Token Limit</label>
                  <input
                    type="number"
                    value={settings.daily_token_limit}
                    onChange={(e) => setSettings((s) => ({ ...s, daily_token_limit: Number(e.target.value) }))}
                    className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">ntfy Topic (Optional Push Alerts)</label>
                  <input
                    type="text"
                    value={settings.ntfy_topic || ''}
                    onChange={(e) => setSettings((s) => ({ ...s, ntfy_topic: e.target.value }))}
                    placeholder="e.g. nexus-aditya-alerts"
                    className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.enabled)}
                    onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
                  />
                  <span>Enable NexAI</span>
                </label>
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={async () => {
                    setSavingSettings(true);
                    try {
                      localStorage.setItem('nexus_nexai_url', workerUrlInput.trim());
                      const res = await nexaiFetch('/nexai/settings', {
                        method: 'PUT',
                        body: JSON.stringify(settings)
                      });
                      if (res.settings) setSettings(res.settings);
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setSavingSettings(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50"
                >
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 sm:px-6 py-4 sm:py-5">
              <div className="w-full max-w-3xl mx-auto space-y-3.5 sm:space-y-4 min-w-0">
                {messages.length === 0 ? (
                  <div className="mt-6 sm:mt-12 space-y-5">
                    <div className="rounded-3xl border nx-card p-6 sm:p-8 text-center space-y-3 shadow-sm">
                      <div className="h-14 w-14 mx-auto rounded-2xl nx-accent-bg flex items-center justify-center shadow-md">
                        <Sparkles className="h-7 w-7" />
                      </div>
                      <h2 className="text-xl font-extrabold tracking-tight">NexAI</h2>
                      <p className="text-xs sm:text-sm nx-text-muted max-w-md mx-auto leading-relaxed">
                        {disguised ? 'Your AI assistant inside NexTune & Nextube. Ask anything, upload images or files, or search songs and videos to play.' : 'Your cloud assistant inside Nexus. Ask anything, upload images or documents, search Nextune & Nextube, or check your server—even when Fedora is offline.'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {[
                        { icon: Music, label: 'Recommend chill lo-fi tracks and play one on Nextune' },
                        { icon: Tv, label: 'Find a great space documentary on Nextube' },
                        { icon: ImagePlus, label: 'Analyze an image, screenshot, or PDF I attach' },
                        disguised
                          ? { icon: FileText, label: 'Summarize or explain a document I attach' }
                          : { icon: Server, label: 'Check if my Fedora home server is online' }
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.label}
                            type="button"
                            onClick={() => setInput(item.label)}
                            className="flex items-center gap-3 text-left rounded-2xl border nx-card-interactive p-3.5 text-xs font-medium transition-all"
                          >
                            <div className="h-8 w-8 rounded-xl bg-black/20 flex items-center justify-center shrink-0 nx-accent-text">
                              <Icon className="h-4 w-4" />
                            </div>
                            <span className="leading-snug">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isUser = m.role === 'user';
                    return (
                      <div key={m.id} className={`flex flex-col w-full min-w-0 ${isUser ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`min-w-0 overflow-hidden rounded-2xl px-3.5 sm:px-4 py-3 text-[13px] sm:text-sm shadow-sm ${
                            isUser
                              ? 'max-w-[92%] sm:max-w-[78%] nx-accent-bg rounded-br-md'
                              : 'w-full sm:w-auto max-w-full sm:max-w-[85%] border nx-card rounded-bl-md'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-4 mb-1.5">
                            <span className="text-[10px] font-bold opacity-80">
                              {isUser ? `@${currentUser?.username || 'you'}` : 'NexAI'}
                            </span>
                            {!isUser && m.content && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(m.content);
                                  setCopiedId(m.id);
                                  setTimeout(() => setCopiedId(null), 1500);
                                }}
                                className="opacity-60 hover:opacity-100 inline-flex items-center gap-1 text-[10px]"
                                title="Copy response"
                              >
                                {copiedId === m.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-400" />
                                    <span className="text-emerald-400">Copied</span>
                                  </>
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>

                          {Array.isArray(m.localAttachments) && m.localAttachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-2">
                              {m.localAttachments.map((att, i) =>
                                att.isImage && att.previewUrl ? (
                                  <img
                                    key={i}
                                    src={att.previewUrl}
                                    alt={att.name}
                                    className="h-24 w-24 object-cover rounded-xl border border-white/20"
                                  />
                                ) : (
                                  <span
                                    key={i}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/25 text-[11px] font-medium"
                                  >
                                    <FileText className="h-3 w-3" />
                                    {att.name}
                                  </span>
                                )
                              )}
                            </div>
                          )}

                          <div className="leading-relaxed min-w-0 max-w-full break-words [overflow-wrap:anywhere]">
                            {m.content ? formatMessageText(m.content) : <span className="opacity-60 animate-pulse">Thinking...</span>}
                          </div>

                          {m.mediaResults?.items?.length > 0 && (
                            <div className="mt-3 space-y-2 border-t border-[var(--nx-border)] pt-2.5">
                              <div className="text-[10px] font-bold uppercase tracking-wider nx-text-muted">
                                {m.mediaResults.mediaType === 'music' ? 'NexTune Results' : 'Nextube Results'}
                              </div>
                              <div className="grid grid-cols-1 gap-2">
                                {m.mediaResults.items.map((item) => (
                                  <div
                                    key={item.id}
                                    className="flex items-center gap-2.5 rounded-xl border border-[var(--nx-border)] bg-black/25 p-2 min-w-0"
                                  >
                                    {item.thumbnailUrl && (
                                      <img
                                        src={item.thumbnailUrl}
                                        alt={item.title}
                                        className="h-12 w-16 rounded-lg object-cover shrink-0 bg-black/40"
                                      />
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-semibold truncate">{item.title}</div>
                                      <div className="text-[11px] nx-text-muted truncate">
                                        {item.artist || item.channelTitle || ''}
                                        {item.durationText ? ` • ${item.durationText}` : ''}
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        m.mediaResults.mediaType === 'music'
                                          ? onPlayMusic?.(item)
                                          : onPlayVideo?.(item)
                                      }
                                      className="h-8 px-2.5 rounded-lg nx-accent-bg inline-flex items-center gap-1 text-[11px] font-bold shrink-0"
                                    >
                                      <Play className="h-3 w-3 fill-current" />
                                      <span>Play</span>
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                {toolStatus && (
                  <div className="text-[11px] nx-text-muted flex items-center gap-1.5 px-2">
                    <Sparkles className="h-3 w-3 animate-spin" />
                    <span>{toolStatus}</span>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            </div>

            {/* Composer */}
            <div className="shrink-0 border-t nx-surface p-3 sm:p-4 pb-safe">
              <div className="max-w-3xl mx-auto space-y-2">
                {error && <p className="text-xs text-rose-400">{error}</p>}

                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 pb-1">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="relative flex items-center gap-2 rounded-xl border border-[var(--nx-border)] bg-black/25 px-2.5 py-1.5 text-xs"
                      >
                        {att.isImage && att.previewUrl ? (
                          <img src={att.previewUrl} alt={att.name} className="h-8 w-8 rounded-lg object-cover" />
                        ) : (
                          <FileText className="h-4 w-4 nx-accent-text shrink-0" />
                        )}
                        <span className="max-w-[140px] truncate text-[11px] font-medium">{att.name}</span>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                          className="p-0.5 rounded-full hover:bg-white/10"
                          aria-label="Remove attachment"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql,.yml,.yaml,.log"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                />

                <form onSubmit={handleSend} className="relative flex items-center gap-2">
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      disabled={streaming || attachments.length >= 4}
                      onClick={() => setShowAttachMenu((v) => !v)}
                      className="h-10 w-10 rounded-full border nx-card-interactive flex items-center justify-center disabled:opacity-40"
                      title="Attach image or file"
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>
                    {showAttachMenu && (
                      <div className="absolute bottom-12 left-0 z-30 w-44 rounded-2xl border border-[var(--nx-border)] nx-surface shadow-2xl p-1.5 space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            imageInputRef.current?.click();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-black/20 text-left"
                        >
                          <ImagePlus className="h-4 w-4 nx-accent-text" />
                          <span>Photo / Image</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            fileInputRef.current?.click();
                          }}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-black/20 text-left"
                        >
                          <FileText className="h-4 w-4 nx-accent-text" />
                          <span>PDF / File</span>
                        </button>
                      </div>
                    )}
                  </div>
                  <textarea
                    rows={1}
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value);
                      e.target.style.height = 'auto';
                      e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend(e);
                      }
                    }}
                    placeholder="Ask NexAI anything..."
                    className="flex-1 min-w-0 resize-none rounded-2xl border border-[var(--nx-border)] bg-black/25 px-3.5 py-2.5 text-sm leading-5 outline-none focus:border-[var(--nx-accent)] min-h-[42px] max-h-32 overflow-y-auto"
                  />
                  <button
                    type="submit"
                    disabled={streaming || (!input.trim() && attachments.length === 0)}
                    className="h-10 w-10 sm:w-auto sm:px-4 rounded-full sm:rounded-2xl nx-accent-bg inline-flex items-center justify-center gap-1.5 text-xs font-bold disabled:opacity-50 shrink-0"
                  >
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">{streaming ? 'Streaming' : 'Send'}</span>
                  </button>
                </form>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
