import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Shield,
  Send,
  Sparkles,
  BookmarkCheck,
  RefreshCw,
  MessageSquarePlus
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { getSocket } from '../utils/socket.js';

const CATEGORIES = [
  { id: 'feature', label: 'Feature Request' },
  { id: 'bug', label: 'Bug Report' },
  { id: 'access', label: 'Access / Nextcloud' },
  { id: 'general', label: 'General Enquiry' }
];

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function AdminChatView({ currentUser, onBack }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [isEnquiry, setIsEnquiry] = useState(false);
  const [category, setCategory] = useState('feature');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  const loadMessages = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin-chat/messages');
      setMessages(res.messages || []);
    } catch (err) {
      setError(err.message || 'Could not load Admin Chat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMessages();
    const socket = getSocket();
    const onMsg = (msg) => {
      if (msg.userId !== currentUser.id) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    socket.on('admin_chat:message', onMsg);
    return () => {
      socket.off('admin_chat:message', onMsg);
    };
  }, [currentUser.id, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    const clean = body.trim();
    if (!clean || sending) return;
    setSending(true);
    setError('');
    try {
      const res = await apiFetch('/api/admin-chat/messages', {
        method: 'POST',
        body: JSON.stringify({
          body: clean,
          messageType: isEnquiry ? 'enquiry' : 'chat',
          enquiryCategory: isEnquiry ? category : null
        })
      });
      if (res.message) {
        setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      }
      setBody('');
      if (isEnquiry) setIsEnquiry(false);
    } catch (err) {
      setError(err.message || 'Failed to send.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 nx-bg">
      {/* Header matching main ChatView */}
      <header className="shrink-0 border-b nx-surface px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-xl border nx-card-interactive shrink-0"
              aria-label="Back to Hub"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="h-10 w-10 rounded-full nx-accent-bg flex items-center justify-center shadow-sm shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold truncate">Admin Chat &amp; Requests</h1>
            <p className="text-[11px] nx-text-muted truncate">
              Chat directly with Admin or submit an app enquiry
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadMessages}
          className="p-2 rounded-xl border nx-card-interactive"
          title="Refresh"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-3">
        {loading ? (
          <div className="text-center py-12 text-xs nx-text-muted">Loading Admin Chat...</div>
        ) : messages.length === 0 ? (
          <div className="max-w-md mx-auto mt-10 rounded-3xl border nx-card p-6 text-center space-y-2">
            <Shield className="h-8 w-8 mx-auto nx-accent-text" />
            <h2 className="text-sm font-bold">Direct Line to Admin</h2>
            <p className="text-xs nx-text-muted">
              Send a message or toggle &quot;Add Enquiry&quot; below to submit a feature request, bug report, or Nextcloud access request.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.senderRole === 'user';
            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm shadow-sm ${
                    mine
                      ? 'nx-accent-bg rounded-br-md'
                      : 'border nx-card rounded-bl-md'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                    <span className="text-[10px] font-bold opacity-80">
                      {mine ? (currentUser.displayName || currentUser.username) : 'Administrator'}
                    </span>
                    {m.messageType === 'enquiry' && (
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                        mine ? 'bg-black/25 text-white' : 'bg-amber-500/20 text-amber-400'
                      }`}>
                        <Sparkles className="h-2.5 w-2.5" />
                        {m.enquiryCategory || 'Enquiry'}
                      </span>
                    )}
                    {m.savedToNoteId && (
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                        mine ? 'bg-emerald-500/30 text-white' : 'bg-emerald-500/15 text-emerald-400'
                      }`}>
                        <BookmarkCheck className="h-2.5 w-2.5" />
                        Noted by Admin
                      </span>
                    )}
                  </div>
                  <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{m.body}</p>
                  <div className={`text-[10px] mt-1 text-right ${mine ? 'opacity-75' : 'nx-text-muted'}`}>
                    {formatTime(m.createdAt)}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="shrink-0 border-t nx-surface p-3 sm:p-4 space-y-2 pb-safe">
        {error && <p className="text-xs text-rose-400">{error}</p>}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsEnquiry((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold transition-all ${
              isEnquiry
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-400'
                : 'border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
            }`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>{isEnquiry ? 'App Enquiry Mode: ON' : 'Add Enquiry / Request'}</span>
          </button>
          {isEnquiry && (
            <div className="flex items-center gap-1 flex-wrap">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                    category === cat.id
                      ? 'nx-accent-bg border-transparent'
                      : 'border-[var(--nx-border)] nx-text-muted'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleSend} className="flex items-end gap-2">
          <textarea
            rows={1}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend(e);
              }
            }}
            placeholder={
              isEnquiry
                ? 'Describe your app request, bug, or enquiry...'
                : 'Message Admin...'
            }
            className="flex-1 resize-none rounded-2xl border border-[var(--nx-border)] bg-black/20 px-3.5 py-2.5 text-xs sm:text-sm outline-none focus:border-[var(--nx-accent)] max-h-28"
          />
          <button
            type="submit"
            disabled={sending || !body.trim()}
            className="h-10 px-4 rounded-2xl nx-accent-bg inline-flex items-center gap-1.5 text-xs font-bold disabled:opacity-50 shrink-0"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{isEnquiry ? 'Send Enquiry' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
