import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, Send, X, Sparkles } from 'lucide-react';

export const QUICK_REACTIONS = ['😂', '🔥', 'GG', 'Nice!', 'No way!', 'Ouch!'];

function formatTime(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function ChatBody({
  messages,
  currentUserId,
  gameKey,
  gameTitle,
  onSend,
  showFilter = true,
  onClose = null,
  inputRef = null
}) {
  const [text, setText] = useState('');
  const [scope, setScope] = useState('game'); // 'game' | 'all'
  const endRef = useRef(null);

  const visibleMessages = useMemo(() => {
    const list = Array.isArray(messages) ? messages : [];
    if (scope === 'all') return list.slice(-60);
    return list.filter((m) => m.gameKey === gameKey || !m.gameKey).slice(-60);
  }, [messages, scope, gameKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [visibleMessages.length]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    onSend(cleaned, false);
    setText('');
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-3 border-b border-[var(--nx-border)]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 rounded-xl nx-accent-soft flex items-center justify-center shrink-0">
            <MessageSquare className="h-3.5 w-3.5 nx-accent-text" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">Live Chat</div>
            <div className="text-[10px] nx-text-muted truncate">{gameTitle || 'Arcade'}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {showFilter && (
            <div className="flex items-center rounded-lg p-0.5 nx-subtle border border-[var(--nx-border)] text-[10px] font-medium">
              <button
                type="button"
                onClick={() => setScope('game')}
                className={`px-2 py-0.5 rounded-md transition-colors ${
                  scope === 'game' ? 'nx-accent-bg' : 'nx-text-muted hover:text-[var(--nx-text)]'
                }`}
              >
                Here
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-2 py-0.5 rounded-md transition-colors ${
                  scope === 'all' ? 'nx-accent-bg' : 'nx-text-muted hover:text-[var(--nx-text)]'
                }`}
              >
                All
              </button>
            </div>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat"
              className="p-1.5 rounded-xl nx-subtle border border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2 min-h-0">
        {visibleMessages.length === 0 ? (
          <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center px-3 py-6 space-y-1.5">
            <Sparkles className="h-5 w-5 nx-text-muted opacity-60" />
            <div className="text-xs font-medium nx-text-muted">No banter yet</div>
            <div className="text-[11px] nx-text-muted opacity-75">
              Tap a quick reaction or drop a message below.
            </div>
          </div>
        ) : (
          visibleMessages.map((m) => {
            const mine = String(m.senderId) === String(currentUserId);
            if (m.isReaction) {
              return (
                <div
                  key={m.id}
                  className={`flex items-center gap-1.5 ${mine ? 'justify-end' : 'justify-start'}`}
                >
                  <span className="text-[10px] nx-text-muted">{mine ? 'You' : m.senderName}</span>
                  <span
                    className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${
                      mine
                        ? 'nx-accent-soft border-[var(--nx-border-strong)] nx-accent-text'
                        : 'nx-subtle border-[var(--nx-border)]'
                    }`}
                  >
                    {m.text}
                  </span>
                </div>
              );
            }
            return (
              <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div className="flex items-center gap-1.5 px-1 mb-0.5">
                  <span className="text-[10px] font-medium nx-text-muted">
                    {mine ? 'You' : m.senderName}
                  </span>
                  {scope === 'all' && m.gameKey && m.gameKey !== gameKey && (
                    <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.2 rounded nx-subtle nx-text-muted">
                      {m.gameKey}
                    </span>
                  )}
                  <span className="text-[9px] nx-text-muted opacity-70">{formatTime(m.createdAt)}</span>
                </div>
                <div
                  className={`max-w-[88%] rounded-2xl px-3 py-1.5 text-xs leading-relaxed break-words border ${
                    mine
                      ? 'nx-accent-bg border-transparent rounded-br-sm'
                      : 'nx-subtle border-[var(--nx-border)] rounded-bl-sm'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Reaction Chips */}
      <div className="shrink-0 px-3 pt-2 pb-1.5 border-t border-[var(--nx-border)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {QUICK_REACTIONS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onSend(chip, true)}
            className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold nx-subtle border border-[var(--nx-border)] hover:border-[var(--nx-accent)] active:scale-95 transition-all"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="shrink-0 px-3 pb-3 pt-1 flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          maxLength={280}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Say something..."
          className="flex-1 min-w-0 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)] transition-colors"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          aria-label="Send message"
          className="h-8 w-8 rounded-xl nx-accent-bg flex items-center justify-center shrink-0 disabled:opacity-40 transition-opacity"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}

export default function GameChatPanel({
  messages,
  currentUserId,
  gameKey,
  gameTitle,
  onSend,
  mobileOpen,
  onCloseMobile
}) {
  const inputRef = useRef(null);

  useEffect(() => {
    if (mobileOpen) {
      const t = setTimeout(() => inputRef.current?.focus(), 160);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [mobileOpen]);

  return (
    <>
      {/* Desktop compact glass side panel */}
      <aside className="hidden lg:flex flex-col w-80 xl:w-[340px] shrink-0 rounded-3xl border border-[var(--nx-border)] nx-card backdrop-blur-md shadow-xl h-[calc(100vh-140px)] max-h-[680px] sticky top-0 overflow-hidden">
        <ChatBody
          messages={messages}
          currentUserId={currentUserId}
          gameKey={gameKey}
          gameTitle={gameTitle}
          onSend={onSend}
        />
      </aside>

      {/* Mobile collapsible slide-up drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <button
            type="button"
            aria-label="Close chat overlay"
            onClick={onCloseMobile}
            className="flex-1 bg-black/55 backdrop-blur-[2px]"
          />
          <div className="rounded-t-3xl border-t border-x border-[var(--nx-border)] nx-card shadow-2xl h-[62vh] max-h-[520px] min-h-[340px] flex flex-col overflow-hidden animate-in slide-in-from-bottom duration-200">
            <div className="shrink-0 flex justify-center pt-2 pb-0.5">
              <span className="h-1 w-10 rounded-full bg-[var(--nx-border-strong)]" />
            </div>
            <ChatBody
              messages={messages}
              currentUserId={currentUserId}
              gameKey={gameKey}
              gameTitle={gameTitle}
              onSend={onSend}
              onClose={onCloseMobile}
              inputRef={inputRef}
            />
          </div>
        </div>
      )}
    </>
  );
}
