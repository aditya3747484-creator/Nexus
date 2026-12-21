import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, ChevronDown, Sparkles } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

const QUICK_REPLIES = ['GG!', 'Nice move!', 'Your turn', 'Rematch?'];

export default function InGameChatBar({ currentUser, socket, gameTitle }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const bottomRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;

  const myId = currentUser?.id;

  useEffect(() => {
    let active = true;
    apiFetch('/api/messages?limit=15')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.messages) ? res.messages : [];
        setMessages(list.slice(-15));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onNew = (msg) => {
      if (!msg?.id) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev.slice(-19), msg];
      });
      const senderId = msg.senderId ?? msg.sender_id;
      if (!openRef.current && senderId && senderId !== myId) {
        setUnread((n) => n + 1);
      }
    };
    socket.on('message:new', onNew);
    return () => {
      socket.off('message:new', onNew);
    };
  }, [socket, myId]);

  useEffect(() => {
    if (open) {
      setUnread(0);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [open, messages.length]);

  const sendText = async (raw) => {
    const body = String(raw || '').trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const res = await apiFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ body })
      });
      const created = res?.message || res;
      if (created?.id) {
        setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev.slice(-19), created]));
      }
      setDraft('');
    } catch {
      // Keep draft so user can retry
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendText(draft);
  };

  return (
    <div className="shrink-0 border-t border-white/10 nx-surface">
      <div className="max-w-3xl mx-auto px-3 sm:px-4">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full py-2.5 flex items-center justify-between gap-2 text-xs font-medium hover:opacity-90 transition-opacity"
        >
          <span className="inline-flex items-center gap-2">
            <MessageCircle className="h-4 w-4 nx-accent-text" />
            <span>In-Game Chat</span>
            {gameTitle && (
              <span className="text-[10px] nx-text-muted hidden sm:inline">• {gameTitle}</span>
            )}
            {unread > 0 && !open && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none">
                {unread}
              </span>
            )}
          </span>
          <ChevronDown
            className={`h-4 w-4 nx-text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          />
        </button>

        {open && (
          <div className="pb-3 space-y-2">
            <div className="h-44 overflow-y-auto rounded-2xl border border-white/10 bg-black/25 p-2.5 space-y-1.5">
              {messages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[11px] nx-text-muted">
                  Messages here sync live with Nexus Chat.
                </div>
              ) : (
                messages.map((m) => {
                  const senderId = m.senderId ?? m.sender_id;
                  const isMine = myId && senderId === myId;
                  const text = m.body || (m.attachments?.length ? '📎 Attachment' : '');
                  if (!text) return null;
                  return (
                    <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-3 py-1.5 text-xs leading-snug break-words ${
                          isMine
                            ? 'nx-accent-bg font-medium'
                            : 'bg-white/10 text-zinc-100 border border-white/10'
                        }`}
                      >
                        {text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <Sparkles className="h-3.5 w-3.5 nx-text-muted shrink-0" />
              {QUICK_REPLIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => sendText(q)}
                  className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium border border-white/10 bg-white/5 hover:bg-white/10 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Say something while playing..."
                className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none focus:border-white/30"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="h-8 w-8 rounded-xl nx-accent-bg flex items-center justify-center shrink-0 disabled:opacity-40 transition-opacity"
                aria-label="Send message"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
