import { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, AlertTriangle, Users, Flag } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

export function ProjectAnalyticsPanel({ project, onError }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    apiFetch(`/api/nexprojects/projects/${project.id}/analytics`)
      .then((res) => { if (alive) setData(res); })
      .catch((e) => { if (alive) onError?.(e.message || 'Failed to load analytics.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [project.id, onError]);

  if (loading) {
    return <div className="nxo-card p-8 text-center text-xs nx-text-muted">Computing project analytics…</div>;
  }
  if (!data) return null;

  const t = data.tasks;
  const ms = data.milestones;
  const workload = data.workload || [];

  const statusBars = [
    { label: 'Backlog', value: t.backlog, color: 'bg-slate-400/80' },
    { label: 'To Do', value: t.todo, color: 'bg-sky-400/80' },
    { label: 'In Progress', value: t.inProgress, color: 'bg-indigo-400/85' },
    { label: 'In Review', value: t.inReview, color: 'bg-violet-400/80' },
    { label: 'Blocked', value: t.blocked, color: 'bg-rose-400/85' },
    { label: 'Completed', value: t.completed, color: 'bg-emerald-400/85' }
  ];

  const kpis = [
    { label: 'Total Tasks', value: t.total, icon: BarChart3, cls: 'text-[var(--nxo-accent)]' },
    { label: 'Completed', value: `${t.completed} (${t.completionPct}%)`, icon: CheckCircle2, cls: 'text-emerald-400' },
    { label: 'Pending', value: t.pending, icon: Clock, cls: 'text-[var(--nxo-accent-secondary)]' },
    { label: 'Overdue', value: t.overdue, icon: AlertTriangle, cls: t.overdue > 0 ? 'text-rose-400' : 'text-slate-400' }
  ];

  const msPct = ms.total > 0 ? Math.round((ms.completed / ms.total) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="nxo-card p-3.5 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] nx-text-muted">{k.label}</div>
                <div className="text-lg font-semibold mt-0.5 tracking-tight">{k.value}</div>
              </div>
              <span className="nx-icon-luxe h-8 w-8 rounded-lg shrink-0">
                <Icon className={`h-4 w-4 ${k.cls}`} />
              </span>
            </div>
          );
        })}
      </div>

      {/* Distribution & Milestones */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 nxo-card p-4 space-y-2.5">
          <div className="text-xs font-semibold">Task Status Distribution</div>
          {statusBars.map((row) => {
            const pct = t.total > 0 ? Math.round((row.value / t.total) * 100) : 0;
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

        <div className="lg:col-span-5 nxo-card p-4 space-y-3">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Flag className="h-3.5 w-3.5 text-[var(--nxo-accent-secondary)]" />
            Milestone Health
          </div>
          <div className="text-2xl font-semibold tracking-tight">{msPct}%</div>
          <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
            <div className="h-full rounded-full bg-[var(--nxo-accent-secondary)]" style={{ width: `${msPct}%` }} />
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="nxo-badge">Total: {ms.total}</span>
            <span className="nxo-badge text-emerald-300 border-emerald-400/30">Done: {ms.completed}</span>
            <span className="nxo-badge text-sky-300 border-sky-400/30">Open: {ms.open}</span>
            {ms.overdue > 0 && (
              <span className="nxo-badge text-rose-300 border-rose-400/30">Overdue: {ms.overdue}</span>
            )}
          </div>
        </div>
      </div>

      {/* Member Workload */}
      <div className="nxo-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--nxo-border)] text-xs font-semibold flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-[var(--nxo-accent)]" />
          Member Workload
        </div>
        <div className="overflow-x-auto">
          <table className="nxo-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Role</th>
                <th className="text-right">Assigned</th>
                <th className="text-right">Completed</th>
                <th className="text-right">Open</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody>
              {workload.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center text-xs nx-text-muted py-6">No project members yet.</td>
                </tr>
              ) : (
                workload.map((m) => {
                  const pct = m.assigned > 0 ? Math.round((m.completed / m.assigned) * 100) : 0;
                  return (
                    <tr key={m.userId}>
                      <td className="font-medium text-xs">{m.name}</td>
                      <td><span className="nxo-badge capitalize">{m.role}</span></td>
                      <td className="text-right font-mono text-xs">{m.assigned}</td>
                      <td className="text-right font-mono text-xs text-emerald-300">{m.completed}</td>
                      <td className="text-right font-mono text-xs">{m.open}</td>
                      <td className="w-32">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-white/[0.06] overflow-hidden">
                            <div className="h-full rounded-full bg-[var(--nxo-accent)]" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-[10px] font-mono nx-text-muted w-7 text-right">{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
