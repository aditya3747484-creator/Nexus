import { Activity, CalendarClock, FolderKanban, Layers, Star, Archive, CheckCircle2 } from 'lucide-react';

export function GlobalOverviewPanel({ overview, loading, onSelectProject }) {
  if (loading) {
    return <div className="nxo-card p-8 text-center text-xs nx-text-muted">Loading dashboard overview…</div>;
  }
  const s = overview?.stats || { total: 0, planning: 0, active: 0, onHold: 0, completed: 0, archived: 0, starred: 0 };
  const byCategory = overview?.byCategory || {};
  const deadlines = overview?.upcomingDeadlines || [];
  const activity = overview?.recentActivity || [];

  const cards = [
    { label: 'Total Projects', value: s.total, icon: FolderKanban, accent: 'text-[var(--nxo-accent)]' },
    { label: 'Active', value: s.active, icon: Layers, accent: 'text-emerald-400' },
    { label: 'Completed', value: s.completed, icon: CheckCircle2, accent: 'text-[var(--nxo-accent-secondary)]' },
    { label: 'Starred', value: s.starred, icon: Star, accent: 'text-amber-400' },
    { label: 'Archived', value: s.archived, icon: Archive, accent: 'text-slate-400' }
  ];

  const statusRows = [
    { label: 'Active', value: s.active, color: 'bg-emerald-400/80' },
    { label: 'Planning', value: s.planning, color: 'bg-sky-400/80' },
    { label: 'On Hold', value: s.onHold, color: 'bg-amber-400/80' },
    { label: 'Completed', value: s.completed, color: 'bg-indigo-400/80' }
  ];

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="nxo-card p-3.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] nx-text-muted">{c.label}</div>
                <div className="text-xl font-semibold mt-0.5 tracking-tight">{c.value}</div>
              </div>
              <span className="nx-icon-luxe h-8 w-8 rounded-lg shrink-0">
                <Icon className={`h-4 w-4 ${c.accent}`} />
              </span>
            </div>
          );
        })}
      </div>

      {/* Distribution & Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 nxo-card p-4 space-y-3">
          <div className="text-xs font-semibold">Project Status Breakdown</div>
          <div className="space-y-2.5">
            {statusRows.map((row) => {
              const pct = s.total > 0 ? Math.round((row.value / s.total) * 100) : 0;
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="nx-text-muted">{row.label}</span>
                    <span className="font-mono">{row.value} ({pct}%)</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div className={`h-full rounded-full ${row.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[var(--nxo-border)]">
            <div className="text-[11px] font-semibold mb-2">Categories</div>
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(byCategory).length === 0 ? (
                <span className="text-[11px] nx-text-muted">No categorized projects yet.</span>
              ) : (
                Object.entries(byCategory).map(([cat, count]) => (
                  <span key={cat} className="nxo-badge capitalize">
                    {cat}: <strong className="ml-0.5">{count}</strong>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Upcoming Deadlines */}
        <div className="lg:col-span-5 nxo-card p-4 space-y-2.5">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5 text-[var(--nxo-accent)]" />
            Upcoming Deadlines
          </div>
          {deadlines.length === 0 ? (
            <p className="text-[11px] nx-text-muted py-4 text-center">No upcoming target dates set.</p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {deadlines.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectProject(d.id)}
                  className="w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-black/15 hover:bg-white/[0.05] border border-[var(--nxo-border)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{d.name}</div>
                    <div className="text-[10px] font-mono nx-text-muted">{d.keyCode}</div>
                  </div>
                  <span className="nxo-badge shrink-0">
                    {new Date(d.targetDate).toLocaleDateString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Cross-Project Activity */}
      <div className="nxo-card p-4 space-y-2.5">
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-[var(--nxo-accent-secondary)]" />
          Recent Ecosystem Activity
        </div>
        {activity.length === 0 ? (
          <p className="text-[11px] nx-text-muted py-3 text-center">No recent activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-white/[0.05]">
            {activity.map((a) => (
              <div key={a.id} className="py-2 flex items-center justify-between gap-3 text-[11px]">
                <div className="min-w-0 truncate">
                  <span className="font-mono text-[10px] nxo-badge mr-2">{a.keyCode || 'PRJ'}</span>
                  <span className="font-medium">{a.actorName || 'System'}:</span>{' '}
                  <span className="nx-text-muted">{a.summary}</span>
                </div>
                <span className="text-[10px] nx-text-muted shrink-0">
                  {new Date(a.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
