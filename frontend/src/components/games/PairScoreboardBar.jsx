import { Flame, Trophy } from 'lucide-react';

export default function PairScoreboardBar({
  scoreboard,
  gameKey,
  currentUserId,
  partnerId,
  partnerName,
  myName
}) {
  const entry = gameKey ? scoreboard?.perGame?.[gameKey] : scoreboard?.overall;
  const myWins = entry?.wins?.[String(currentUserId)] || 0;
  const partnerWins = partnerId ? entry?.wins?.[String(partnerId)] || 0 : 0;
  const draws = entry?.draws || 0;
  const streak = entry?.currentStreak;
  const hasStreak = streak && streak.count >= 2 && streak.userId;
  const streakOwner =
    hasStreak && String(streak.userId) === String(currentUserId) ? 'You' : partnerName || 'Partner';

  return (
    <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle/80 backdrop-blur-sm px-3 py-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5">
          <Trophy className="h-3.5 w-3.5 nx-accent-text shrink-0" />
          <span className="font-semibold truncate max-w-[90px]">{myName || 'You'}</span>
          <span className="px-1.5 py-0.5 rounded-md nx-accent-soft nx-accent-text font-bold tabular-nums">
            {myWins}
          </span>
        </div>
        <span className="text-[11px] nx-text-muted tabular-nums">{draws} draw{draws === 1 ? '' : 's'}</span>
        <div className="flex items-center gap-1.5">
          <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-400 font-bold tabular-nums">
            {partnerWins}
          </span>
          <span className="font-semibold truncate max-w-[90px]">{partnerName || 'Partner'}</span>
        </div>
      </div>
      {hasStreak ? (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[10px] font-bold">
          <Flame className="h-3 w-3" />
          {streakOwner} · {streak.count} streak
        </span>
      ) : (
        <span className="text-[10px] nx-text-muted tabular-nums">
          {entry?.played || myWins + partnerWins + draws} played
        </span>
      )}
    </div>
  );
}
