import { useMemo, useState } from 'react';
import { Eye, Lock, Plus, Shuffle, Sparkles, ArrowRight, MessageCircle } from 'lucide-react';
import { DEEPDIVE_CATEGORIES, getDeepDiveDeck } from '../../data/gamesData.js';
import { apiFetch } from '../../api/client.js';

export default function DeepDiveGame({
  state,
  setState,
  currentUser,
  partner,
  saveGame,
  onSound,
  onOpenChat
}) {
  const uid = String(currentUser.id);
  const myName = currentUser.displayName || currentUser.username || 'You';
  const partnerId = partner?.id ? String(partner.id) : null;

  const [category, setCategory] = useState(state?.category || 'all');
  const [textDraft, setTextDraft] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [locking, setLocking] = useState(false);

  const deck = useMemo(() => getDeepDiveDeck(state?.category || 'all'), [state?.category]);
  const card = state?.card || deck[0];
  const myAnswer = state?.answers?.[uid] || null;
  const oppEntry = Object.entries(state?.answers || {}).find(([k]) => String(k) !== uid);
  const oppAnswer = oppEntry?.[1] || null;
  const revealed = Boolean(state?.revealed);

  const drawNewCard = (cat = category, overrideCard = null) => {
    const list = getDeepDiveDeck(cat);
    const chosen =
      overrideCard ||
      list[Math.floor(Math.random() * list.length)] ||
      list[0];
    const next = {
      roundId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      category: cat,
      card: chosen,
      answers: {},
      revealed: false,
      verdict: null
    };
    setTextDraft('');
    setShowCustom(false);
    setCustomPrompt('');
    onSound('move');
    setState(next);
    saveGame('deepdive', next, {
      title: 'Deep Dive & Debates',
      message: `${myName} drew a new card: "${chosen.prompt.slice(0, 48)}..."`,
      kind: 'invite'
    });
  };

  const handleLockChoice = async (choice, text = '') => {
    if (locking || myAnswer) return;
    setLocking(true);
    try {
      const roundId = state?.roundId || `${Date.now()}-init`;
      if (!state?.card) {
        const next = {
          roundId,
          category,
          card,
          answers: { [uid]: { name: myName, choice, text, locked: true, ts: Date.now() } },
          revealed: !partnerId
        };
        setState(next);
        saveGame('deepdive', next);
        onSound('lock');
        return;
      }
      const res = await apiFetch('/api/games/deepdive', {
        method: 'PATCH',
        body: JSON.stringify({
          expectedRoundId: state.roundId,
          ops: [
            {
              path: ['answers', uid],
              value: { name: myName, choice, text, locked: true, ts: Date.now() }
            }
          ],
          revealWhenCountAtPath: { path: ['answers'], minCount: partnerId ? 2 : 1 },
          toast: {
            title: 'Deep Dive & Debates',
            message: `${myName} locked in their answer!`,
            kind: 'move'
          }
        })
      });
      if (res?.state) {
        setState(res.state);
        onSound(res.state.revealed ? 'reveal' : 'lock');
      }
    } catch {
      // Ignore
    } finally {
      setLocking(false);
    }
  };

  const handleForceReveal = () => {
    const next = { ...state, card, revealed: true };
    setState(next);
    saveGame('deepdive', next);
    onSound('reveal');
  };

  const catLabel =
    DEEPDIVE_CATEGORIES.find((c) => c.id === card?.cat)?.label || 'Deep Dive';

  return (
    <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-4 sm:p-6 space-y-4">
      {/* Category Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => {
            setCategory('all');
            drawNewCard('all');
          }}
          className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all ${
            (state?.category || category) === 'all'
              ? 'nx-accent-bg border-transparent'
              : 'nx-subtle border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
          }`}
        >
          All Decks
        </button>
        {DEEPDIVE_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setCategory(c.id);
              drawNewCard(c.id);
            }}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all ${
              (state?.category || category) === c.id
                ? 'nx-accent-bg border-transparent'
                : 'nx-subtle border-[var(--nx-border)] nx-text-muted hover:text-[var(--nx-text)]'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Main Prompt Card */}
      <div className="rounded-3xl border border-[var(--nx-border-strong)] bg-gradient-to-br from-[var(--nx-subtle)] to-[var(--nx-card)] p-5 sm:p-7 space-y-5 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full nx-accent-soft nx-accent-text text-[10px] font-bold uppercase tracking-wider">
            <Sparkles className="h-3 w-3" />
            {catLabel}
          </span>
          <div className="flex items-center gap-1.5">
            {myAnswer && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-bold">
                You locked
              </span>
            )}
            {oppAnswer && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[10px] font-bold">
                {partner?.displayName?.slice(0, 10) || 'Partner'} locked
              </span>
            )}
          </div>
        </div>

        <h2 className="text-lg sm:text-xl font-bold leading-snug tracking-tight">
          {card?.prompt}
        </h2>

        {/* Answer Input / Choice Buttons */}
        {!revealed ? (
          myAnswer ? (
            <div className="rounded-2xl border border-[var(--nx-border)] nx-bg/70 p-4 text-center space-y-2">
              <Lock className="h-5 w-5 mx-auto nx-accent-text" />
              <div className="text-xs font-semibold">Your answer is locked in secretly</div>
              <div className="text-[11px] nx-text-muted">
                {oppAnswer
                  ? 'Both locked in! Revealing...'
                  : `Waiting for ${partner?.displayName || 'partner'} to lock theirs in so you reveal together.`}
              </div>
              {!oppAnswer && (
                <button
                  type="button"
                  onClick={handleForceReveal}
                  className="inline-flex items-center gap-1 mt-1 px-3 py-1 rounded-xl border border-[var(--nx-border)] text-[10px] font-semibold nx-text-muted hover:text-[var(--nx-text)]"
                >
                  <Eye className="h-3 w-3" />
                  Reveal early
                </button>
              )}
            </div>
          ) : card?.type === 'choice' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={locking}
                onClick={() => handleLockChoice('A', card.a)}
                className="text-left rounded-2xl border border-[var(--nx-border)] nx-bg hover:border-[var(--nx-accent)] p-4 transition-all active:scale-[0.98]"
              >
                <div className="text-[10px] font-bold nx-accent-text uppercase mb-1">Option A</div>
                <div className="text-xs sm:text-sm font-semibold">{card.a}</div>
              </button>
              <button
                type="button"
                disabled={locking}
                onClick={() => handleLockChoice('B', card.b)}
                className="text-left rounded-2xl border border-[var(--nx-border)] nx-bg hover:border-[var(--nx-accent)] p-4 transition-all active:scale-[0.98]"
              >
                <div className="text-[10px] font-bold text-rose-400 uppercase mb-1">Option B</div>
                <div className="text-xs sm:text-sm font-semibold">{card.b}</div>
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!textDraft.trim()) return;
                handleLockChoice('TEXT', textDraft.trim().slice(0, 220));
              }}
              className="space-y-2.5"
            >
              <textarea
                rows={2}
                maxLength={220}
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder="Write your honest answer secretly..."
                className="w-full rounded-2xl border border-[var(--nx-border)] nx-bg px-3.5 py-2.5 text-xs outline-none focus:border-[var(--nx-accent)] resize-none"
              />
              <button
                type="submit"
                disabled={!textDraft.trim() || locking}
                className="w-full py-2.5 rounded-2xl nx-accent-bg text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock Answer Secretly
              </button>
            </form>
          )
        ) : (
          /* Joint Reveal */
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-[var(--nx-border-strong)] nx-accent-soft p-3.5 space-y-1">
                <div className="text-[10px] font-bold nx-accent-text uppercase">{myName}</div>
                <div className="text-xs sm:text-sm font-semibold leading-relaxed">
                  {myAnswer?.text || 'No answer locked'}
                </div>
              </div>
              <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 space-y-1">
                <div className="text-[10px] font-bold text-rose-400 uppercase">
                  {oppAnswer?.name || partner?.displayName || 'Partner'}
                </div>
                <div className="text-xs sm:text-sm font-semibold leading-relaxed">
                  {oppAnswer?.text || 'No answer locked'}
                </div>
              </div>
            </div>
            {card?.type === 'choice' && myAnswer?.choice && oppAnswer?.choice && (
              <div className="text-center text-xs font-bold">
                {myAnswer.choice === oppAnswer.choice ? (
                  <span className="text-emerald-400">Same Wavelength! You both picked the same side.</span>
                ) : (
                  <span className="text-amber-400">Debate Time! You picked opposite sides.</span>
                )}
              </div>
            )}
            {onOpenChat && (
              <button
                type="button"
                onClick={onOpenChat}
                className="lg:hidden w-full py-2 rounded-xl border border-[var(--nx-border)] nx-bg text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="h-3.5 w-3.5 nx-accent-text" />
                Banter in Live Chat
              </button>
            )}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowCustom((s) => !s)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs font-semibold"
        >
          <Plus className="h-3.5 w-3.5" />
          Custom Card
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => drawNewCard(category)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs font-semibold hover:border-[var(--nx-accent)]"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Skip
          </button>
          <button
            type="button"
            onClick={() => drawNewCard(category)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold"
          >
            Next Card
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showCustom && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customPrompt.trim()) return;
            drawNewCard('all', {
              cat: 'late_night',
              type: 'text',
              prompt: customPrompt.trim().slice(0, 180)
            });
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            maxLength={180}
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="Write your own question or hot take..."
            className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
          />
          <button
            type="submit"
            disabled={!customPrompt.trim()}
            className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-40"
          >
            Play
          </button>
        </form>
      )}
    </div>
  );
}
