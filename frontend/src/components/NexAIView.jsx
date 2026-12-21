import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Sparkles,
  Plus,
  Trash2,
  Send,
  Square,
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
  Play,
  RotateCcw,
  ThumbsUp,
  ThumbsDown,
  Volume2,
  VolumeX,
  Pencil,
  Search,
  Bot,
  Cpu,
  Download
} from 'lucide-react';
import { nexaiFetch, streamNexaiChat, getNexaiBaseUrl } from '../utils/nexaiClient.js';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'csv', 'json', 'js', 'jsx', 'ts', 'tsx', 'py', 'html', 'css', 'sql', 'yml', 'yaml', 'xml', 'log', 'sh'
]);

const DEFAULT_PROVIDERS = [
  { id: 'gemini', name: 'Google Gemini', configured: true, models: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-pro', 'gemini-2.5-flash-lite'] },
  { id: 'groq', name: 'Groq', configured: false, models: ['groq:llama-3.3-70b-versatile', 'groq:llama-3.1-8b-instant', 'groq:mixtral-8x7b-32768', 'groq:qwen/qwen3-32b'] },
  { id: 'openrouter', name: 'OpenRouter', configured: false, models: ['openrouter:openrouter/free', 'openrouter:google/gemini-2.5-flash', 'openrouter:meta-llama/llama-3.3-70b-instruct', 'openrouter:deepseek/deepseek-chat-v3-0324', 'openrouter:openai/gpt-4o-mini', 'openrouter:anthropic/claude-3.5-sonnet'] },
  { id: 'deepseek', name: 'DeepSeek', configured: false, models: ['deepseek:deepseek-chat', 'deepseek:deepseek-reasoner'] },
  { id: 'openai', name: 'OpenAI', configured: false, models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'o4-mini'] }
];

const SUGGESTION_PROMPTS = [
  { label: 'Play chill music', prompt: 'Find and play some chill lo-fi music on NexTune' },
  { label: 'Find tech videos', prompt: 'Search Nextube for the latest AI and coding videos' },
  { label: 'Compare in a table', prompt: 'Compare React, Vue, and Svelte in a clean Markdown table' },
  { label: 'Check Fedora server', prompt: 'Check the status of my Fedora home server and cloud services' }
];

const LANG_EXT = {
  python: 'py', py: 'py', javascript: 'js', js: 'js', jsx: 'jsx', typescript: 'ts', ts: 'ts', tsx: 'tsx',
  html: 'html', css: 'css', json: 'json', csv: 'csv', sql: 'sql', markdown: 'md', md: 'md',
  bash: 'sh', sh: 'sh', yaml: 'yml', yml: 'yml', xml: 'xml', java: 'java', cpp: 'cpp', c: 'c'
};

function triggerTextDownload(filename, content, mimeType = 'text/plain;charset=utf-8') {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {}
}

function renderKatexHtml(expr, displayMode) {
  try {
    if (typeof window !== 'undefined' && window.katex?.renderToString) {
      return window.katex.renderToString(expr, { displayMode, throwOnError: false });
    }
  } catch {}
  return null;
}

function CodeBlock({ lang, code }) {
  const [copied, setCopied] = useState(false);
  const ext = LANG_EXT[String(lang || '').trim().toLowerCase()] || 'txt';
  return (
    <div className="my-2.5 rounded-xl overflow-hidden border border-[var(--nx-border)] nx-subtle">
      <div className="flex items-center justify-between px-3 py-1.5 nx-surface border-b border-white/10 text-[10px] nx-text-muted font-mono">
        <span className="uppercase tracking-wider">{lang || 'code'}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => triggerTextDownload(`nexai-file.${ext}`, code)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-white/10 nx-text-muted transition-colors"
            title={`Download as .${ext}`}
          >
            <Download className="h-3 w-3" />
            <span>.{ext}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(code).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-white/10 nx-text-muted transition-colors"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre className="p-3 overflow-x-auto text-[12px] font-mono leading-relaxed text-[var(--nx-text)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInlineFormatting(line) {
  const tokenRe = /(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|\$\$[^$]+\$\$|\$[^$\n]+\$|\\\([^)]+\\\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const tokens = String(line).split(tokenRe);
  return tokens.map((tok, i) => {
    const imgMatch = tok.match(/^!\[([^\]]*)\]\(((?:https?:\/\/|data:image\/)[^)]+)\)$/);
    if (imgMatch) {
      return (
        <div key={i} className="my-2 inline-block max-w-full">
          <img
            src={imgMatch[2]}
            alt={imgMatch[1] || 'Image'}
            className="max-h-72 rounded-xl border border-[var(--nx-border)] object-contain bg-black/30"
          />
          <a
            href={imgMatch[2]}
            download="nexai-image.png"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--nx-accent)] hover:underline"
          >
            <Download className="h-3 w-3" />
            <span>Download Image</span>
          </a>
        </div>
      );
    }
    if ((tok.startsWith('$$') && tok.endsWith('$$') && tok.length > 4) || (tok.startsWith('$') && tok.endsWith('$') && tok.length > 2) || (tok.startsWith('\\(') && tok.endsWith('\\)') && tok.length > 4)) {
      const isDisp = tok.startsWith('$$');
      const expr = isDisp ? tok.slice(2, -2).trim() : tok.startsWith('$') ? tok.slice(1, -1).trim() : tok.slice(2, -2).trim();
      const html = renderKatexHtml(expr, isDisp);
      if (html) {
        return <span key={i} className={isDisp ? 'block my-2 overflow-x-auto' : 'inline-block align-middle px-0.5'} dangerouslySetInnerHTML={{ __html: html }} />;
      }
      return <code key={i} className="px-1.5 py-0.5 rounded nx-subtle text-[var(--nx-accent)] font-mono text-xs">{expr}</code>;
    }
    const linkMatch = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-400 underline underline-offset-2 hover:text-[var(--nx-accent)] break-all"
        >
          {linkMatch[1]}
        </a>
      );
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={i} className="font-semibold text-white">{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return <em key={i} className="italic text-[var(--nx-text)]">{tok.slice(1, -1)}</em>;
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={i} className="px-1.5 py-0.5 rounded-md nx-subtle border border-[var(--nx-border)] text-[var(--nx-accent)] font-mono text-[11px] break-all">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return tok;
  });
}

function RichMarkdown({ text = '' }) {
  const parts = String(text).split(/(```[\s\S]*?```)/g);
  return (
    <div className="min-w-0 max-w-full space-y-2 break-words [overflow-wrap:anywhere] text-[13.5px] leading-relaxed text-[var(--nx-text)]">
      {parts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const raw = part.slice(3, -3);
          const firstNl = raw.indexOf('\n');
          const lang = firstNl > -1 ? raw.slice(0, firstNl).trim() : '';
          const code = firstNl > -1 ? raw.slice(firstNl + 1) : raw;
          return <CodeBlock key={idx} lang={lang} code={code} />;
        }

        const lines = part.split('\n');
        const blocks = [];
        let i = 0;
        while (i < lines.length) {
          const line = lines[i];
          // Table detection
          if (
            line.trim().startsWith('|') &&
            i + 1 < lines.length &&
            /^\s*\|?[\s:-]+\|/.test(lines[i + 1])
          ) {
            const headerCells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
            i += 2; // skip header & separator
            const rows = [];
            while (i < lines.length && lines[i].trim().startsWith('|')) {
              const cells = lines[i].trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
              rows.push(cells);
              i += 1;
            }
            const csvText = [headerCells, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
            blocks.push(
              <div key={`tbl-${i}`} className="my-2 overflow-hidden rounded-xl border border-[var(--nx-border)] nx-subtle">
                <div className="flex items-center justify-between px-3 py-1 nx-surface border-b border-white/10 text-[10px] nx-text-muted">
                  <span>Table ({rows.length} rows)</span>
                  <button
                    type="button"
                    onClick={() => triggerTextDownload('nexai-table.csv', csvText, 'text/csv;charset=utf-8')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-white/10 nx-text-muted"
                  >
                    <Download className="h-3 w-3" />
                    <span>CSV</span>
                  </button>
                </div>
                <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="nx-accent-pill border-b border-[var(--nx-border)]">
                      {headerCells.map((h, hi) => (
                        <th key={hi} className="px-3 py-2 font-semibold text-[var(--nx-accent)] whitespace-nowrap">
                          {renderInlineFormatting(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {rows.map((r, ri) => (
                      <tr key={ri} className="hover:bg-white/[0.02]">
                        {headerCells.map((_, ci) => (
                          <td key={ci} className="px-3 py-2 text-[var(--nx-text)] align-top">
                            {renderInlineFormatting(r[ci] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            );
            continue;
          }

          if (line.trim().startsWith('$$') || line.trim().startsWith('\\[')) {
            const endDelim = line.trim().startsWith('$$') ? '$$' : '\\]';
            let mathBuf = line.trim().slice(2);
            if (mathBuf.endsWith(endDelim) && mathBuf.length >= 2) {
              mathBuf = mathBuf.slice(0, -2);
              i += 1;
            } else {
              i += 1;
              while (i < lines.length && !lines[i].includes(endDelim)) {
                mathBuf += '\n' + lines[i];
                i += 1;
              }
              if (i < lines.length) {
                mathBuf += '\n' + lines[i].split(endDelim)[0];
                i += 1;
              }
            }
            const html = renderKatexHtml(mathBuf.trim(), true);
            blocks.push(
              html ? (
                <div key={`math-${i}`} className="my-2 overflow-x-auto py-1 text-center" dangerouslySetInnerHTML={{ __html: html }} />
              ) : (
                <pre key={`math-${i}`} className="my-2 p-2.5 rounded-xl nx-subtle text-[var(--nx-accent)] font-mono text-xs overflow-x-auto">{mathBuf.trim()}</pre>
              )
            );
            continue;
          }

          if (!line.trim()) {
            blocks.push(<div key={`sp-${i}`} className="h-1" />);
          } else if (line.startsWith('### ')) {
            blocks.push(<h4 key={`h3-${i}`} className="text-sm font-bold text-[var(--nx-accent)] pt-1.5">{renderInlineFormatting(line.slice(4))}</h4>);
          } else if (line.startsWith('## ')) {
            blocks.push(<h3 key={`h2-${i}`} className="text-[15px] font-bold text-white pt-2">{renderInlineFormatting(line.slice(3))}</h3>);
          } else if (line.startsWith('# ')) {
            blocks.push(<h2 key={`h1-${i}`} className="text-base font-extrabold text-white pt-2">{renderInlineFormatting(line.slice(2))}</h2>);
          } else if (line.startsWith('> ')) {
            blocks.push(
              <blockquote key={`bq-${i}`} className="border-l-2 border-cyan-400/60 pl-3 py-0.5 nx-text-muted italic">
                {renderInlineFormatting(line.slice(2))}
              </blockquote>
            );
          } else if (/^\s*[-*]\s+/.test(line)) {
            blocks.push(
              <div key={`ul-${i}`} className="flex items-start gap-2 pl-1">
                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[var(--nx-accent)] shrink-0" />
                <div className="min-w-0 flex-1">{renderInlineFormatting(line.replace(/^\s*[-*]\s+/, ''))}</div>
              </div>
            );
          } else if (/^\s*\d+\.\s+/.test(line)) {
            const numMatch = line.match(/^\s*(\d+\.)\s+(.*)$/);
            blocks.push(
              <div key={`ol-${i}`} className="flex items-start gap-2 pl-1">
                <span className="font-semibold text-[var(--nx-accent)] shrink-0">{numMatch?.[1]}</span>
                <div className="min-w-0 flex-1">{renderInlineFormatting(numMatch?.[2] || line)}</div>
              </div>
            );
          } else {
            blocks.push(<div key={`p-${i}`}>{renderInlineFormatting(line)}</div>);
          }
          i += 1;
        }
        return <div key={idx} className="space-y-1">{blocks}</div>;
      })}
    </div>
  );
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

export default function NexAIView({ currentUser, disguised = false, onBack, onPlayMusic, onPlayVideo, onNavigate, onStartCall }) {
  const persKey = `nexus_nexai_pers_${currentUser?.id || 'default'}`;
  const [conversations, setConversations] = useState([]);
  const [convSearch, setConvSearch] = useState('');
  const [activeConvId, setActiveConvId] = useState('');
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [toolStatus, setToolStatus] = useState('');
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [feedbackMap, setFeedbackMap] = useState({});
  const [speakingId, setSpeakingId] = useState(null);

  const [showSidebar, setShowSidebar] = useState(false);
  const [panelMode, setPanelMode] = useState('chat'); // 'chat' | 'memory' | 'settings'
  const [memories, setMemories] = useState([]);
  const [providers, setProviders] = useState(DEFAULT_PROVIDERS);
  const [settings, setSettings] = useState({
    enabled: true,
    model: 'gemini-2.5-flash',
    max_output_tokens: 1600,
    daily_token_limit: 100000,
    monthly_token_limit: 2000000,
    ntfy_topic: ''
  });
  const [personalization, setPersonalization] = useState(() => {
    try {
      const raw = localStorage.getItem(persKey);
      return raw
        ? JSON.parse(raw)
        : { assistantName: 'NexAI', responseStyle: 'balanced', language: 'English', responseLength: 'balanced', customInstructions: '' };
    } catch {
      return { assistantName: 'NexAI', responseStyle: 'balanced', language: 'English', responseLength: 'balanced', customInstructions: '' };
    }
  });
  const [usage, setUsage] = useState({ dailyTokens: 0, monthlyTokens: 0, monthlyCostUsd: 0 });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');
  const [workerUrlInput, setWorkerUrlInput] = useState(() => getNexaiBaseUrl());

  const bottomRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const textareaRef = useRef(null);
  const abortRef = useRef(null);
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
      const [sRes, mRes, pRes] = await Promise.all([
        nexaiFetch('/nexai/settings'),
        nexaiFetch('/nexai/memories'),
        nexaiFetch('/nexai/providers').catch(() => null)
      ]);
      if (sRes?.settings) {
        const normModel = sRes.settings.model === 'gemini-3.5-flash-lite' || sRes.settings.model === 'gemini-3.5-flash'
          ? 'gemini-2.5-flash'
          : sRes.settings.model;
        setSettings({ ...sRes.settings, model: normModel });
      }
      if (sRes?.usage) setUsage(sRes.usage);
      setMemories(mRes?.memories || []);
      if (Array.isArray(pRes?.providers)) setProviders(pRes.providers);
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
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, streaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [input]);

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => (c.title || 'New Chat').toLowerCase().includes(q));
  }, [conversations, convSearch]);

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

  const handleStopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setToolStatus('');
  };

  const runPrompt = async (promptText, outgoingAtts = [], skipAddingUserMsg = false) => {
    const prompt = String(promptText || '').trim();
    if ((!prompt && outgoingAtts.length === 0) || streaming) return;
    setError('');
    setStreaming(true);
    setToolStatus('');

    const displayPrompt = prompt || `Analyze ${outgoingAtts.map((a) => a.name).join(', ')}`;
    const tempUserId = `u-${Date.now()}`;
    const tempAiId = `a-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      ...(skipAddingUserMsg ? [] : [{
        id: tempUserId,
        role: 'user',
        content: displayPrompt,
        created_at: new Date().toISOString(),
        localAttachments: outgoingAtts.map((a) => ({
          name: a.name,
          isImage: a.isImage,
          previewUrl: a.previewUrl
        }))
      }]),
      { id: tempAiId, role: 'assistant', content: '', created_at: new Date().toISOString() }
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamNexaiChat({
        conversationId: activeConvId || null,
        message: prompt,
        disguised,
        model: settings.model,
        personalization,
        signal: controller.signal,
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
          setToolStatus(st?.name ? `Running ${st.name.replace(/_/g, ' ')}...` : '');
        },
        onClientAction: (action) => {
          if (action?.type === 'play_music' && action.track) {
            onPlayMusic?.(action.track);
          } else if (action?.type === 'play_video' && action.video) {
            onPlayVideo?.(action.video);
          } else if (action?.type === 'navigate' && action.tab) {
            onNavigate?.(action.tab);
          } else if (action?.type === 'start_call' && action.callType) {
            onStartCall?.(action.callType);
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
      if (err?.name !== 'AbortError') {
        setError(err.message || 'Could not reach NexAI cloud gateway.');
        setMessages((prev) => prev.filter((m) => m.id !== tempAiId || m.content));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
      setToolStatus('');
    }
  };

  const handleSend = async (e) => {
    e?.preventDefault?.();
    const prompt = input.trim();
    if ((!prompt && attachments.length === 0) || streaming) return;
    const outgoingAtts = attachments;
    setInput('');
    setAttachments([]);
    await runPrompt(prompt, outgoingAtts, false);
  };

  const handleRegenerate = async (aiIdx) => {
    if (streaming) return;
    let lastUserText = '';
    for (let i = aiIdx - 1; i >= 0; i -= 1) {
      if (messages[i]?.role === 'user') {
        lastUserText = messages[i].content;
        break;
      }
    }
    if (!lastUserText) return;
    setMessages((prev) => prev.slice(0, aiIdx));
    await runPrompt(lastUserText, [], true);
  };

  const toggleSpeak = (msgId, text) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text || '').replace(/```[\s\S]*?```/g, 'Code block.'));
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utter);
  };

  const handleRenameSubmit = async (convId) => {
    const title = renameText.trim();
    setRenamingId(null);
    if (!title) return;
    try {
      await nexaiFetch(`/nexai/conversations/${convId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title })
      });
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, title } : c)));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="flex-1 flex h-full min-h-0 bg-transparent text-[var(--nx-text)] relative overflow-hidden">
      {/* Subtle Cyan/Blue Ambient Glow */}
      <div className="pointer-events-none absolute -top-28 left-1/3 h-72 w-72 rounded-full nx-accent-pill blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-1/4 h-72 w-72 rounded-full bg-blue-600/10 blur-3xl" />

      {/* Mobile Sidebar Backdrop */}
      {showSidebar && (
        <div
          onClick={() => setShowSidebar(false)}
          className="md:hidden fixed inset-0 z-30 bg-black/60 backdrop-blur-xs"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`${
          showSidebar ? 'fixed inset-y-0 left-0 z-40 flex shadow-2xl' : 'hidden md:flex'
        } w-72 shrink-0 flex-col border-r border-[var(--nx-border)] nx-surface/90 backdrop-blur-xl`}
      >
        <div className="p-3.5 border-b border-[var(--nx-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white flex items-center justify-center shadow-md shadow-cyan-500/20">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight text-white">{personalization.assistantName || 'NexAI'}</div>
                <div className="text-[10px] text-[var(--nx-accent)]/75 font-medium">Nexus 2.0 Intelligence</div>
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl nx-accent-pill hover:nx-accent-pill border border-[var(--nx-border-strong)] text-[var(--nx-accent)] text-[11px] font-semibold transition-colors"
                title="New Chat"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSidebar(false)}
                className="md:hidden p-1.5 rounded-xl border border-white/10 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder="Search chats..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl nx-card border border-white/10 text-xs text-[var(--nx-text)] placeholder:nx-text-muted outline-none focus:border-[var(--nx-accent)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredConversations.length === 0 ? (
            <p className="text-xs nx-text-muted p-4 text-center">
              {convSearch ? 'No matching chats.' : 'Start a new conversation.'}
            </p>
          ) : (
            filteredConversations.map((c) => {
              const isActive = activeConvId === c.id && panelMode === 'chat';
              return (
                <div
                  key={c.id}
                  onClick={() => {
                    if (renamingId === c.id) return;
                    setActiveConvId(c.id);
                    setPanelMode('chat');
                    setShowSidebar(false);
                  }}
                  className={`group flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs cursor-pointer transition-all ${
                    isActive
                      ? 'nx-accent-pill border border-[var(--nx-border-strong)] text-white font-semibold'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-[var(--nx-text)] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <MessageSquare className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-cyan-400' : 'opacity-70'}`} />
                    {renamingId === c.id ? (
                      <input
                        autoFocus
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onBlur={() => handleRenameSubmit(c.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRenameSubmit(c.id);
                          else if (e.key === 'Escape') setRenamingId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full nx-bg border border-[var(--nx-accent)] rounded px-1.5 py-0.5 text-xs text-white outline-none"
                      />
                    ) : (
                      <span className="truncate">{c.title || 'New Chat'}</span>
                    )}
                  </div>

                  {confirmDeleteId === c.id ? (
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={async () => {
                          setConfirmDeleteId(null);
                          try {
                            await nexaiFetch(`/nexai/conversations/${c.id}`, { method: 'DELETE' });
                            setConversations((prev) => prev.filter((item) => item.id !== c.id));
                            if (activeConvId === c.id) {
                              setActiveConvId('');
                              setMessages([]);
                            }
                          } catch {}
                        }}
                        className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold"
                      >
                        Del
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1 py-0.5 rounded bg-white/10 text-[10px]"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingId(c.id);
                          setRenameText(c.title || 'New Chat');
                        }}
                        className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-[var(--nx-accent)]"
                        title="Rename chat"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(c.id);
                        }}
                        className="p-1 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                        title="Delete chat"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-[var(--nx-border)] grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setPanelMode('memory');
              setShowSidebar(false);
            }}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-[11px] font-semibold border transition-colors ${
              panelMode === 'memory'
                ? 'nx-accent-pill border-[var(--nx-accent)] text-[var(--nx-accent)]'
                : 'border-white/10 nx-card nx-text-muted hover:border-[var(--nx-border-strong)]'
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
            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-[11px] font-semibold border transition-colors ${
              panelMode === 'settings'
                ? 'nx-accent-pill border-[var(--nx-accent)] text-[var(--nx-accent)]'
                : 'border-white/10 nx-card nx-text-muted hover:border-[var(--nx-border-strong)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 h-full">
        {/* Header */}
        <header className="shrink-0 border-b border-[var(--nx-border)] bg-[#080F1F]/80 backdrop-blur-xl px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="p-2 rounded-xl border border-white/10 nx-card hover:border-[var(--nx-border-strong)] nx-text-muted"
                aria-label="Back to Hub"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSidebar(true)}
              className="md:hidden p-2 rounded-xl border border-white/10 nx-card nx-text-muted"
              aria-label="Conversations"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white truncate">
                  {personalization.assistantName || 'NexAI'}
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold nx-accent-pill text-[var(--nx-accent)] border border-cyan-500/25 max-w-[135px] sm:max-w-none">
                  <Cloud className="h-2.5 w-2.5 shrink-0" />
                  <span className="truncate">{settings.model}</span>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPanelMode((m) => (m === 'settings' ? 'chat' : 'settings'))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-white/10 nx-card hover:border-[var(--nx-border-strong)] text-xs font-medium text-[var(--nx-text)] shrink-0"
          >
            <Cpu className="h-3.5 w-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Model &amp; Style</span>
          </button>
        </header>

        {/* MEMORY PANEL */}
        {panelMode === 'memory' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-2xl mx-auto space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Brain className="h-4 w-4 text-cyan-400" />
                  Saved Cloud Memory
                </h2>
                <button
                  type="button"
                  onClick={() => setPanelMode('chat')}
                  className="px-3 py-1.5 rounded-xl nx-accent-pill border border-[var(--nx-border-strong)] text-[var(--nx-accent)] text-xs font-semibold"
                >
                  Back to Chat
                </button>
              </div>
              {memories.length === 0 ? (
                <div className="rounded-2xl border border-white/10 nx-surface p-8 text-center text-xs text-slate-400">
                  No saved memories yet. Ask NexAI to remember your preferences anytime!
                </div>
              ) : (
                <div className="space-y-2">
                  {memories.map((mem) => (
                    <div key={mem.id} className="rounded-2xl border border-white/10 nx-surface p-3.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase nx-accent-pill text-[var(--nx-accent)]">
                          {mem.category}
                        </span>
                        <p className="text-xs sm:text-sm mt-1.5 text-[var(--nx-text)]">{mem.fact}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await nexaiFetch(`/nexai/memories/${mem.id}`, { method: 'DELETE' }).catch(() => {});
                          setMemories((prev) => prev.filter((m) => m.id !== mem.id));
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : panelMode === 'settings' ? (
          /* SETTINGS & PERSONALIZATION PANEL */
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-2xl mx-auto space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-cyan-400" />
                  AI Provider &amp; Personalization
                </h2>
                <button
                  type="button"
                  onClick={() => setPanelMode('chat')}
                  className="px-3 py-1.5 rounded-xl nx-accent-pill border border-[var(--nx-border-strong)] text-[var(--nx-accent)] text-xs font-semibold"
                >
                  Back to Chat
                </button>
              </div>

              {/* Provider & Model */}
              <div className="rounded-2xl border border-[var(--nx-border)] nx-surface p-5 space-y-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--nx-accent)]">Provider &amp; Model</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {providers.map((prov) => (
                    <div
                      key={prov.id}
                      className={`rounded-xl border p-3 space-y-2 ${
                        prov.configured ? 'border-cyan-500/25 bg-[#0E1830]' : 'border-white/10 bg-[#091020] opacity-70'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{prov.name}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          prov.configured ? 'bg-emerald-500/15 text-emerald-400' : 'bg-white/10 text-slate-400'
                        }`}>
                          {prov.configured ? 'Ready' : 'No Key'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {prov.models.map((m) => (
                          <button
                            key={m}
                            type="button"
                            disabled={!prov.configured}
                            onClick={() => setSettings((s) => ({ ...s, model: m }))}
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors disabled:cursor-not-allowed ${
                              settings.model === m
                                ? 'bg-cyan-500 text-slate-950 font-bold'
                                : 'bg-white/5 nx-text-muted hover:bg-white/10'
                            }`}
                          >
                            {m.replace(/^(groq|openrouter):/, '')}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="pt-1">
                  <label className="block text-[11px] text-slate-400 mb-1">Custom Model ID (optional — e.g. gemini-3.5-flash, groq:..., openrouter:...)</label>
                  <input
                    type="text"
                    value={settings.model}
                    onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}
                    placeholder="gemini-3.5-flash-lite"
                    className="w-full rounded-xl bg-[#080F1F] border border-white/10 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              {/* Personalization */}
              <div className="rounded-2xl border border-[var(--nx-border)] nx-surface p-5 space-y-3.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--nx-accent)]">Personalization</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Assistant Name</label>
                    <input
                      type="text"
                      maxLength={32}
                      value={personalization.assistantName}
                      onChange={(e) => setPersonalization((p) => ({ ...p, assistantName: e.target.value }))}
                      className="w-full rounded-xl nx-bg border border-white/10 px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Preferred Language</label>
                    <input
                      type="text"
                      maxLength={32}
                      value={personalization.language}
                      onChange={(e) => setPersonalization((p) => ({ ...p, language: e.target.value }))}
                      className="w-full rounded-xl nx-bg border border-white/10 px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Response Style</label>
                    <select
                      value={personalization.responseStyle}
                      onChange={(e) => setPersonalization((p) => ({ ...p, responseStyle: e.target.value }))}
                      className="w-full rounded-xl nx-bg border border-white/10 px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                    >
                      <option value="balanced">Balanced</option>
                      <option value="friendly">Friendly</option>
                      <option value="professional">Professional</option>
                      <option value="concise">Concise</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Response Length</label>
                    <select
                      value={personalization.responseLength}
                      onChange={(e) => setPersonalization((p) => ({ ...p, responseLength: e.target.value }))}
                      className="w-full rounded-xl nx-bg border border-white/10 px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                    >
                      <option value="concise">Concise</option>
                      <option value="balanced">Balanced</option>
                      <option value="detailed">Detailed</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Custom Instructions</label>
                  <textarea
                    rows={3}
                    maxLength={600}
                    value={personalization.customInstructions}
                    onChange={(e) => setPersonalization((p) => ({ ...p, customInstructions: e.target.value }))}
                    placeholder="e.g. Always include examples, explain step-by-step, or keep replies crisp..."
                    className="w-full rounded-xl nx-bg border border-white/10 px-3 py-2 text-xs text-white outline-none focus:border-cyan-500 resize-none"
                  />
                </div>
              </div>

              {/* Usage & Worker URL */}
              <div className="rounded-2xl border border-white/10 nx-surface p-5 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Daily Tokens: <strong className="text-white">{usage.dailyTokens.toLocaleString()}</strong> / {settings.daily_token_limit.toLocaleString()}</span>
                  <span className="text-slate-400">Monthly: <strong className="text-white">{usage.monthlyTokens.toLocaleString()}</strong></span>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">NexAI Worker URL</label>
                  <input
                    type="url"
                    value={workerUrlInput}
                    onChange={(e) => setWorkerUrlInput(e.target.value)}
                    className="w-full rounded-xl nx-bg border border-white/10 px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                </div>
                {settingsSavedMsg && <p className="text-xs text-emerald-400">{settingsSavedMsg}</p>}
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={async () => {
                    setSavingSettings(true);
                    setSettingsSavedMsg('');
                    try {
                      localStorage.setItem(persKey, JSON.stringify(personalization));
                      if (workerUrlInput.trim()) localStorage.setItem('nexus_nexai_url', workerUrlInput.trim());
                      const res = await nexaiFetch('/nexai/settings', {
                        method: 'PUT',
                        body: JSON.stringify(settings)
                      });
                      if (res.settings) setSettings(res.settings);
                      setSettingsSavedMsg('Settings & personalization saved.');
                    } catch (err) {
                      setError(err.message);
                    } finally {
                      setSavingSettings(false);
                    }
                  }}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 font-bold text-xs shadow-md"
                >
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* MAIN CHAT AREA */
          <>
            <div ref={messagesContainerRef} className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-5">
              <div className="max-w-3xl mx-auto space-y-5">
                {messages.length === 0 ? (
                  <div className="py-10 sm:py-16 text-center space-y-6">
                    <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-cyan-500/20">
                      <Bot className="h-7 w-7" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-xl sm:text-2xl font-bold text-white">
                        How can {personalization.assistantName || 'NexAI'} help?
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                        Powered by {settings.model}. Ask anything, analyze files or images, play music &amp; videos, or control Nexus.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl mx-auto text-left">
                      {SUGGESTION_PROMPTS.map((s) => (
                        <button
                          key={s.label}
                          type="button"
                          onClick={() => runPrompt(s.prompt)}
                          className="rounded-2xl border border-[var(--nx-border)] nx-surface hover:border-cyan-400/40 hover:bg-[#0F1B33] p-3.5 transition-all"
                        >
                          <div className="text-xs font-semibold text-[var(--nx-accent)]">{s.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{s.prompt}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m, idx) => {
                    const isUser = m.role === 'user';
                    const isLastStreamingAi = !isUser && streaming && idx === messages.length - 1;
                    return (
                      <div
                        key={m.id || idx}
                        className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isUser && (
                          <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                            <Sparkles className="h-4 w-4" />
                          </div>
                        )}
                        <div className={`min-w-0 ${isUser ? 'max-w-[85%] sm:max-w-[75%]' : 'flex-1 max-w-full'}`}>
                          <div
                            className={`rounded-2xl px-4 py-3 ${
                              isUser
                                ? 'bg-gradient-to-br from-cyan-600 to-blue-700 text-white shadow-md'
                                : 'nx-surface/90 border border-[var(--nx-border)] text-[var(--nx-text)]'
                            }`}
                          >
                            {isUser ? (
                              <div className="space-y-2 text-[13.5px] whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                {m.localAttachments?.length > 0 && (
                                  <div className="flex flex-wrap gap-2">
                                    {m.localAttachments.map((att, aIdx) =>
                                      att.isImage && att.previewUrl ? (
                                        <img
                                          key={aIdx}
                                          src={att.previewUrl}
                                          alt={att.name}
                                          className="max-h-40 rounded-xl border border-white/20 object-cover"
                                        />
                                      ) : (
                                        <span key={aIdx} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/25 text-[11px]">
                                          <FileText className="h-3 w-3" />
                                          {att.name}
                                        </span>
                                      )
                                    )}
                                  </div>
                                )}
                                <div>{m.content}</div>
                              </div>
                            ) : (
                              <>
                                {m.content ? (
                                  <RichMarkdown text={m.content} />
                                ) : isLastStreamingAi ? (
                                  <div className="flex items-center gap-2 text-xs text-[var(--nx-accent)]">
                                    <span className="h-2 w-2 rounded-full bg-[var(--nx-accent)] animate-ping" />
                                    <span>{toolStatus || 'Thinking...'}</span>
                                  </div>
                                ) : null}

                                {/* Playable Music / Video Cards */}
                                {m.mediaResults?.items?.length > 0 && (
                                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {m.mediaResults.items.map((item) => (
                                      <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => {
                                          if (m.mediaResults.mediaType === 'music') onPlayMusic?.(item);
                                          else onPlayVideo?.(item);
                                        }}
                                        className="flex items-center gap-2.5 p-2 rounded-xl nx-bg border border-[var(--nx-border)] hover:border-cyan-400/50 text-left transition-colors"
                                      >
                                        {item.thumbnailUrl ? (
                                          <img src={item.thumbnailUrl} alt="" className="h-11 w-14 rounded-lg object-cover shrink-0" />
                                        ) : (
                                          <div className="h-11 w-14 rounded-lg nx-accent-pill flex items-center justify-center shrink-0">
                                            {m.mediaResults.mediaType === 'music' ? <Music className="h-4 w-4 text-cyan-400" /> : <Tv className="h-4 w-4 text-cyan-400" />}
                                          </div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                          <div className="text-xs font-semibold text-white truncate">{item.title}</div>
                                          <div className="text-[10px] text-slate-400 truncate">{item.artist || item.channelTitle}</div>
                                        </div>
                                        <Play className="h-4 w-4 text-cyan-400 shrink-0" />
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </div>

                          {/* AI Response Controls */}
                          {!isUser && m.content && !isLastStreamingAi && (
                            <div className="flex items-center gap-1 mt-1.5 px-1 text-slate-400">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(m.content).catch(() => {});
                                  setCopiedId(m.id || idx);
                                  setTimeout(() => setCopiedId(null), 1500);
                                }}
                                title="Copy response"
                                className="p-1.5 rounded-lg hover:bg-white/5 hover:text-[var(--nx-accent)] transition-colors"
                              >
                                {copiedId === (m.id || idx) ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRegenerate(idx)}
                                title="Regenerate response"
                                className="p-1.5 rounded-lg hover:bg-white/5 hover:text-[var(--nx-accent)] transition-colors"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setFeedbackMap((f) => ({ ...f, [m.id || idx]: f[m.id || idx] === 'up' ? null : 'up' }))}
                                title="Like"
                                className={`p-1.5 rounded-lg hover:bg-white/5 transition-colors ${feedbackMap[m.id || idx] === 'up' ? 'text-emerald-400' : ''}`}
                              >
                                <ThumbsUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setFeedbackMap((f) => ({ ...f, [m.id || idx]: f[m.id || idx] === 'down' ? null : 'down' }))}
                                title="Dislike"
                                className={`p-1.5 rounded-lg hover:bg-white/5 transition-colors ${feedbackMap[m.id || idx] === 'down' ? 'text-rose-400' : ''}`}
                              >
                                <ThumbsDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleSpeak(m.id || idx, m.content)}
                                title={speakingId === (m.id || idx) ? 'Stop reading' : 'Read aloud'}
                                className="p-1.5 rounded-lg hover:bg-white/5 hover:text-[var(--nx-accent)] transition-colors"
                              >
                                {speakingId === (m.id || idx) ? <VolumeX className="h-3.5 w-3.5 text-cyan-400" /> : <Volume2 className="h-3.5 w-3.5" />}
                              </button>
                              {m.created_at && (
                                <span className="ml-auto text-[10px] nx-text-muted">
                                  {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>
            </div>

            {error && (
              <div className="mx-4 mb-2 max-w-3xl sm:mx-auto rounded-xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2 text-xs text-rose-300 flex items-center justify-between gap-2">
                <span>{error}</span>
                <button type="button" onClick={() => setError('')} className="text-rose-200 hover:text-white">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Modern Composer */}
            <div className="shrink-0 border-t border-[var(--nx-border)] bg-[#080F1F]/90 backdrop-blur-xl px-3 sm:px-6 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <form onSubmit={handleSend} className="max-w-3xl mx-auto space-y-2">
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((att) => (
                      <div key={att.id} className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl nx-card border border-cyan-500/25 text-xs">
                        {att.isImage && att.previewUrl ? (
                          <img src={att.previewUrl} alt="" className="h-6 w-6 rounded object-cover" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-cyan-400" />
                        )}
                        <span className="max-w-[140px] truncate text-[var(--nx-text)]">{att.name}</span>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                          className="text-slate-400 hover:text-rose-400"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-end gap-2 rounded-2xl border border-cyan-500/25 nx-surface px-2.5 py-2 focus-within:border-cyan-400/60 transition-colors">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowAttachMenu((v) => !v)}
                      className="p-2 rounded-xl text-slate-400 hover:text-[var(--nx-accent)] hover:bg-white/5 transition-colors"
                      title="Attach image, PDF, or text file"
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>
                    {showAttachMenu && (
                      <div className="absolute bottom-12 left-0 z-30 w-44 rounded-2xl border border-[var(--nx-border)] nx-card p-1.5 shadow-2xl space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            imageInputRef.current?.click();
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[var(--nx-text)] hover:bg-white/5"
                        >
                          <ImagePlus className="h-3.5 w-3.5 text-cyan-400" />
                          <span>Upload Image</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAttachMenu(false);
                            fileInputRef.current?.click();
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[var(--nx-text)] hover:bg-white/5"
                        >
                          <FileText className="h-3.5 w-3.5 text-cyan-400" />
                          <span>Upload PDF / Text</span>
                        </button>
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
                      accept=".pdf,.txt,.md,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql,.yml,.yaml,.xml,.log,.sh,application/pdf,text/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        handleFilesSelected(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>

                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={`Message ${personalization.assistantName || 'NexAI'}...`}
                    className="flex-1 bg-transparent text-[13.5px] text-white placeholder:nx-text-muted outline-none resize-none max-h-[150px] py-1.5"
                  />

                  {streaming ? (
                    <button
                      type="button"
                      onClick={handleStopGeneration}
                      title="Stop generating"
                      className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30 transition-colors shrink-0"
                    >
                      <Square className="h-4 w-4 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim() && attachments.length === 0}
                      title="Send message"
                      className="p-2.5 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-slate-950 font-bold disabled:opacity-35 hover:opacity-95 transition-opacity shrink-0"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
