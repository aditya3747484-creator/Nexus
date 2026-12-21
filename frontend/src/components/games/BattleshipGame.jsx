import { useEffect, useMemo, useState } from 'react';
import { Anchor, Crosshair, RotateCcw, RotateCw, Shuffle, Trophy, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

const SIZE = 8;
const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const FLEET_TEMPLATE = [
  { id: 'carrier', name: 'Carrier', length: 4 },
  { id: 'cruiser', name: 'Cruiser', length: 3 },
  { id: 'destroyer', name: 'Destroyer', length: 3 },
  { id: 'submarine', name: 'Submarine', length: 2 },
  { id: 'patrol', name: 'Patrol Boat', length: 2 }
];

function cellsFit(placedShips, r, c, length, vertical) {
  const cells = [];
  const occupied = new Set();
  for (const s of placedShips) {
    for (const [sr, sc] of s.cells || []) occupied.add(`${sr},${sc}`);
  }
  for (let i = 0; i < length; i += 1) {
    const nr = r + (vertical ? i : 0);
    const nc = c + (vertical ? 0 : i);
    if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) return null;
    if (occupied.has(`${nr},${nc}`)) return null;
    cells.push([nr, nc]);
  }
  return cells;
}

function generateRandomFleet() {
  const ships = [];
  for (const tpl of FLEET_TEMPLATE) {
    let placed = false;
    for (let tries = 0; tries < 200; tries += 1) {
      const vertical = Math.random() < 0.5;
      const r = Math.floor(Math.random() * SIZE);
      const c = Math.floor(Math.random() * SIZE);
      const cells = cellsFit(ships, r, c, tpl.length, vertical);
      if (cells) {
        ships.push({ ...tpl, cells });
        placed = true;
        break;
      }
    }
    if (!placed) return generateRandomFleet();
  }
  return ships;
}

export default function BattleshipGame({
  state,
  setState,
  currentUser,
  partner,
  saveGame,
  onSound
}) {
  const uid = String(currentUser.id);
  const partnerId = partner?.id ? String(partner.id) : null;
  const phase = state?.phase || 'setup';
  const myReady = Boolean((state?.readyIds || []).includes(uid));
  const oppId = (state?.readyIds || []).find((id) => String(id) !== uid) || partnerId;
  const oppReady = Boolean(oppId && (state?.readyIds || []).includes(oppId));

  const [draftShips, setDraftShips] = useState(() => generateRandomFleet());
  const [selectedShipId, setSelectedShipId] = useState(FLEET_TEMPLATE[0].id);
  const [vertical, setVertical] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (phase === 'setup' && !myReady && state?.ships?.[uid]?.length) {
      setDraftShips(state.ships[uid]);
    }
  }, [phase, myReady, state, uid]);

  const myShips = useMemo(() => {
    if (myReady && Array.isArray(state?.ships?.[uid])) return state.ships[uid];
    return draftShips;
  }, [myReady, state, uid, draftShips]);

  const myShipCells = useMemo(() => {
    const map = new Map();
    for (const s of myShips) {
      for (const [r, c] of s.cells || []) map.set(`${r},${c}`, s);
    }
    return map;
  }, [myShips]);

  const shotsOnMe = useMemo(() => {
    const map = new Map();
    for (const s of state?.shotsTakenByOpponent?.[uid] || []) map.set(`${s.r},${s.c}`, s);
    return map;
  }, [state, uid]);

  const shotsOnOpp = useMemo(() => {
    const map = new Map();
    if (!oppId) return map;
    for (const s of state?.shotsTakenByOpponent?.[oppId] || []) map.set(`${s.r},${s.c}`, s);
    return map;
  }, [state, oppId]);

  const oppShipReveal = useMemo(() => {
    const map = new Set();
    if (phase !== 'finished' || !oppId) return map;
    for (const s of state?.ships?.[oppId] || []) {
      for (const [r, c] of s.cells || []) map.add(`${r},${c}`);
    }
    return map;
  }, [phase, state, oppId]);

  const myTurn = phase === 'playing' && String(state?.turnId) === uid;
  const oppFleetSummary = oppId ? state?.fleetSummary?.[oppId] || [] : [];

  const placeShipAt = (r, c) => {
    if (phase !== 'setup' || myReady) return;
    const tpl = FLEET_TEMPLATE.find((s) => s.id === selectedShipId);
    if (!tpl) return;
    const others = draftShips.filter((s) => s.id !== tpl.id);
    const cells = cellsFit(others, r, c, tpl.length, vertical);
    if (!cells) {
      setError('Ship doesn’t fit there — try rotating or picking another square.');
      onSound('wrong');
      return;
    }
    setError('');
    setDraftShips([...others, { ...tpl, cells }]);
    onSound('pop');
    const idx = FLEET_TEMPLATE.findIndex((s) => s.id === tpl.id);
    const nextTpl = FLEET_TEMPLATE[(idx + 1) % FLEET_TEMPLATE.length];
    setSelectedShipId(nextTpl.id);
  };

  const handleReady = async () => {
    if (draftShips.length !== FLEET_TEMPLATE.length) {
      setError('Place all 5 ships first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch('/api/games/battleship/ready', {
        method: 'POST',
        body: JSON.stringify({ ships: draftShips })
      });
      if (res?.state) setState(res.state);
      onSound('lock');
    } catch (err) {
      setError(err?.message || 'Could not lock fleet.');
      onSound('wrong');
    } finally {
      setBusy(false);
    }
  };

  const handleFire = async (r, c) => {
    if (!myTurn || busy) return;
    if (shotsOnOpp.has(`${r},${c}`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch('/api/games/battleship/fire', {
        method: 'POST',
        body: JSON.stringify({ r, c })
      });
      if (res?.state) {
        setState(res.state);
        const last = res.state.lastShot;
        if (res.state.phase === 'finished') onSound('win');
        else if (last?.sunkShipName) onSound('sunk');
        else if (last?.hit) onSound('hit');
        else onSound('miss');
      }
    } catch (err) {
      setError(err?.message || 'Shot failed.');
      onSound('wrong');
    } finally {
      setBusy(false);
    }
  };

  const handleRematch = () => {
    const fresh = {
      roundId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      phase: 'setup',
      ships: {},
      readyIds: [],
      playerNames: {},
      shotsTakenByOpponent: {},
      turnId: null,
      lastShot: null,
      winnerId: null,
      winnerName: null
    };
    setDraftShips(generateRandomFleet());
    setError('');
    onSound('move');
    setState(fresh);
    saveGame('battleship', fresh, {
      title: 'Battleship',
      message: `${currentUser.displayName || currentUser.username} started a new naval match!`,
      kind: 'invite'
    });
  };

  return (
    <div className="rounded-3xl border border-[var(--nx-border)] nx-card p-4 sm:p-6 space-y-4">
      {/* Header / Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="text-sm font-bold flex items-center gap-1.5">
            {phase === 'finished' ? (
              <>
                <Trophy className="h-4 w-4 text-amber-400" />
                {String(state.winnerId) === uid ? 'Victory — Fleet Sunk!' : `${state.winnerName || 'Partner'} won!`}
              </>
            ) : phase === 'setup' ? (
              <>
                <Anchor className="h-4 w-4 nx-accent-text" />
                {myReady ? 'Fleet locked! Waiting for partner...' : 'Deploy your 5-ship fleet'}
              </>
            ) : (
              <>
                <Crosshair className={`h-4 w-4 ${myTurn ? 'text-emerald-400' : 'nx-text-muted'}`} />
                {myTurn ? 'Your turn — Fire on enemy waters!' : `Waiting for ${partner?.displayName || 'partner'} to fire...`}
              </>
            )}
          </div>
          {state?.lastShot && phase !== 'setup' && (
            <div className="text-[11px] nx-text-muted">
              Last shot: <strong>{state.lastShot.byName}</strong> fired{' '}
              <strong>
                {COLS[state.lastShot.c]}
                {state.lastShot.r + 1}
              </strong>{' '}
              —{' '}
              {state.lastShot.sunkShipName ? (
                <span className="text-rose-400 font-bold">SUNK {state.lastShot.sunkShipName}!</span>
              ) : state.lastShot.hit ? (
                <span className="text-amber-400 font-semibold">HIT! (shoots again)</span>
              ) : (
                <span>Miss</span>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={handleRematch}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs font-semibold hover:border-[var(--nx-accent)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {phase === 'finished' ? 'Rematch' : 'New'}
        </button>
      </div>

      {error && <div className="text-xs text-rose-400 text-center font-medium">{error}</div>}

      {/* Setup Phase */}
      {phase === 'setup' && (
        <div className="space-y-3.5">
          {!myReady && (
            <div className="flex flex-wrap items-center gap-1.5">
              {FLEET_TEMPLATE.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedShipId(s.id)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-all ${
                    selectedShipId === s.id
                      ? 'nx-accent-bg border-transparent'
                      : 'nx-subtle border-[var(--nx-border)] hover:border-[var(--nx-accent)]'
                  }`}
                >
                  {s.name} ({s.length})
                </button>
              ))}
              <button
                type="button"
                onClick={() => setVertical((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-[11px] font-semibold"
              >
                <RotateCw className="h-3 w-3" />
                {vertical ? 'Vertical' : 'Horizontal'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftShips(generateRandomFleet());
                  onSound('pop');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-[11px] font-semibold"
              >
                <Shuffle className="h-3 w-3" />
                Randomize
              </button>
            </div>
          )}

          <div className="max-w-[330px] mx-auto">
            <div className="grid grid-cols-9 gap-1 text-[10px] nx-text-muted text-center mb-1">
              <div />
              {COLS.map((ch) => (
                <div key={ch} className="font-semibold">
                  {ch}
                </div>
              ))}
            </div>
            <div className="space-y-1">
              {Array.from({ length: SIZE }).map((_, r) => (
                <div key={r} className="grid grid-cols-9 gap-1">
                  <div className="flex items-center justify-center text-[10px] nx-text-muted font-semibold">
                    {r + 1}
                  </div>
                  {Array.from({ length: SIZE }).map((__, c) => {
                    const ship = myShipCells.get(`${r},${c}`);
                    const isSelected = ship?.id === selectedShipId && !myReady;
                    return (
                      <button
                        key={c}
                        type="button"
                        disabled={myReady}
                        onClick={() => placeShipAt(r, c)}
                        className={`aspect-square rounded-lg border transition-all ${
                          ship
                            ? isSelected
                              ? 'nx-accent-bg border-white/60 shadow-sm'
                              : 'bg-sky-500/45 border-sky-400/60'
                            : 'nx-subtle border-[var(--nx-border)] hover:border-[var(--nx-accent)]'
                        }`}
                        aria-label={`Row ${r + 1} Col ${COLS[c]}`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] nx-text-muted flex items-center gap-1.5">
              {oppReady ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  {partner?.displayName || 'Partner'} is ready!
                </>
              ) : (
                'Waiting for partner to lock fleet...'
              )}
            </span>
            {!myReady && (
              <button
                type="button"
                disabled={busy}
                onClick={handleReady}
                className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
              >
                Lock Fleet & Ready
              </button>
            )}
          </div>
        </div>
      )}

      {/* Playing / Finished Phase */}
      {phase !== 'setup' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Enemy Waters */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1.5">
                <Crosshair className="h-3.5 w-3.5 text-rose-400" />
                Enemy Waters
              </span>
              {myTurn && <span className="text-[10px] text-emerald-400 font-bold">Tap to fire</span>}
            </div>
            <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle/50 p-2">
              <div className="grid grid-cols-9 gap-0.5 text-[9px] nx-text-muted text-center mb-0.5">
                <div />
                {COLS.map((ch) => (
                  <div key={ch}>{ch}</div>
                ))}
              </div>
              <div className="space-y-0.5">
                {Array.from({ length: SIZE }).map((_, r) => (
                  <div key={r} className="grid grid-cols-9 gap-0.5">
                    <div className="flex items-center justify-center text-[9px] nx-text-muted">
                      {r + 1}
                    </div>
                    {Array.from({ length: SIZE }).map((__, c) => {
                      const key = `${r},${c}`;
                      const shot = shotsOnOpp.get(key);
                      const revealedShip = oppShipReveal.has(key);
                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={!myTurn || Boolean(shot) || busy || phase !== 'playing'}
                          onClick={() => handleFire(r, c)}
                          className={`aspect-square rounded-md border flex items-center justify-center text-[10px] font-bold transition-all ${
                            shot?.hit
                              ? 'bg-rose-500 border-rose-300 text-white'
                              : shot
                              ? 'bg-slate-600/60 border-slate-500/40 text-slate-300'
                              : revealedShip
                              ? 'bg-sky-500/35 border-sky-400/50'
                              : 'nx-bg border-[var(--nx-border)] hover:border-rose-400'
                          }`}
                        >
                          {shot?.hit ? '✕' : shot ? '•' : ''}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {oppFleetSummary.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {oppFleetSummary.map((s) => (
                  <span
                    key={s.id}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      s.sunk
                        ? 'bg-rose-500/15 border-rose-500/30 text-rose-400 line-through'
                        : 'nx-subtle border-[var(--nx-border)] nx-text-muted'
                    }`}
                  >
                    {s.name} ({s.length})
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Your Fleet */}
          <div className="space-y-2">
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Anchor className="h-3.5 w-3.5 nx-accent-text" />
              Your Fleet
            </div>
            <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle/50 p-2">
              <div className="grid grid-cols-9 gap-0.5 text-[9px] nx-text-muted text-center mb-0.5">
                <div />
                {COLS.map((ch) => (
                  <div key={ch}>{ch}</div>
                ))}
              </div>
              <div className="space-y-0.5">
                {Array.from({ length: SIZE }).map((_, r) => (
                  <div key={r} className="grid grid-cols-9 gap-0.5">
                    <div className="flex items-center justify-center text-[9px] nx-text-muted">
                      {r + 1}
                    </div>
                    {Array.from({ length: SIZE }).map((__, c) => {
                      const key = `${r},${c}`;
                      const ship = myShipCells.get(key);
                      const shot = shotsOnMe.get(key);
                      return (
                        <div
                          key={c}
                          className={`aspect-square rounded-md border flex items-center justify-center text-[10px] font-bold ${
                            shot?.hit
                              ? 'bg-rose-500 border-rose-300 text-white'
                              : shot
                              ? 'bg-slate-600/60 border-slate-500/40 text-slate-300'
                              : ship
                              ? 'bg-sky-500/45 border-sky-400/60'
                              : 'nx-bg border-[var(--nx-border)]'
                          }`}
                        >
                          {shot?.hit ? '✕' : shot ? '•' : ''}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
