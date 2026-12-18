import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus, Trash2, Columns3, List, Table2, X, Calendar, Link2,
  GanttChart, ChevronLeft, ChevronRight
} from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { TaskDetailDrawer } from './TaskDetailDrawer.jsx';

const COLUMNS = [
  { id: 'backlog', label: 'Backlog', dot: 'bg-slate-400', bar: 'bg-slate-400/70' },
  { id: 'todo', label: 'To Do', dot: 'bg-sky-400', bar: 'bg-sky-400/75' },
  { id: 'in_progress', label: 'In Progress', dot: 'bg-indigo-400', bar: 'bg-indigo-400/80' },
  { id: 'in_review', label: 'In Review', dot: 'bg-violet-400', bar: 'bg-violet-400/75' },
  { id: 'blocked', label: 'Blocked', dot: 'bg-rose-400', bar: 'bg-rose-400/80' },
  { id: 'completed', label: 'Completed', dot: 'bg-emerald-400', bar: 'bg-emerald-400/80' }
];

const COL_MAP = Object.fromEntries(COLUMNS.map((c) => [c.id, c]));

const PRIORITY_CLS = {
  low: 'text-slate-300 border-slate-500/30',
  normal: 'text-sky-300 border-sky-400/30',
  high: 'text-amber-300 border-amber-400/30',
  critical: 'text-rose-300 border-rose-400/30 bg-rose-500/10'
};

export function TasksBoardPanel({ project, members, myRole, onError }) {
  const [tasks, setTasks] = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [phases, setPhases] = useState([]);
  const [view, setView] = useState('kanban');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterAssignee, setFilterAssignee] = useState('');
  const [filterMilestone, setFilterMilestone] = useState('');
  const [dragTaskId, setDragTaskId] = useState(null);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: '', description: '', status: 'todo', priority: 'normal',
    assigneeId: '', milestoneId: '', phaseId: '', parentTaskId: '', startDate: '', dueDate: '', labels: ''
  });

  const canCreate = ['owner', 'admin', 'developer'].includes(myRole);
  const canDelete = ['owner', 'admin'].includes(myRole);

  const loadAll = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (filterPriority) qs.set('priority', filterPriority);
      if (filterAssignee) qs.set('assigneeId', filterAssignee);
      if (filterMilestone) qs.set('milestoneId', filterMilestone);
      const [tRes, mRes, pRes] = await Promise.all([
        apiFetch(`/api/nexprojects/projects/${project.id}/tasks?${qs.toString()}`),
        apiFetch(`/api/nexprojects/projects/${project.id}/milestones`),
        apiFetch(`/api/nexprojects/projects/${project.id}/phases`)
      ]);
      setTasks(tRes.tasks || []);
      setMilestones(mRes.milestones || []);
      setPhases(pRes.phases || []);
    } catch (e) {
      onError?.(e.message || 'Failed to load tasks.');
    }
  }, [project.id, filterPriority, filterAssignee, filterMilestone, onError]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          assigneeId: form.assigneeId || null,
          milestoneId: form.milestoneId || null,
          phaseId: form.phaseId || null,
          parentTaskId: form.parentTaskId || null,
          startDate: form.startDate || null,
          dueDate: form.dueDate || null
        })
      });
      setShowCreate(false);
      setForm({ title: '', description: '', status: 'todo', priority: 'normal', assigneeId: '', milestoneId: '', phaseId: '', parentTaskId: '', startDate: '', dueDate: '', labels: '' });
      loadAll();
    } catch (err) {
      onError?.(err.message || 'Could not create task.');
    }
  };

  const moveTask = async (taskId, nextStatus) => {
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t)));
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      loadAll();
    } catch (err) {
      onError?.(err.message || 'Could not move task.');
      loadAll();
    }
  };

  const deleteTask = async (taskId) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/tasks/${taskId}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      onError?.(err.message || 'Could not delete task.');
    }
  };

  // Calendar grid helper
  const calendarData = useMemo(() => {
    const first = new Date(calMonth.year, calMonth.month, 1);
    const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
    const startPad = first.getDay();
    const cells = [];
    for (let i = 0; i < startPad; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso, tasks: tasks.filter((t) => t.dueDate && String(t.dueDate).slice(0, 10) === iso) });
    }
    const label = first.toLocaleString(undefined, { month: 'long', year: 'numeric' });
    return { cells, label };
  }, [calMonth, tasks]);

  // Timeline bounds helper
  const timelineData = useMemo(() => {
    const dated = tasks.filter((t) => t.startDate || t.dueDate);
    if (dated.length === 0) return { rows: [], minMs: 0, spanMs: 1 };
    let minMs = Infinity;
    let maxMs = -Infinity;
    for (const t of dated) {
      const s = t.startDate ? new Date(`${String(t.startDate).slice(0, 10)}T00:00:00Z`).getTime() : new Date(`${String(t.dueDate).slice(0, 10)}T00:00:00Z`).getTime();
      const e = t.dueDate ? new Date(`${String(t.dueDate).slice(0, 10)}T00:00:00Z`).getTime() : s;
      if (s < minMs) minMs = s;
      if (e > maxMs) maxMs = e;
    }
    const dayMs = 86400000;
    minMs -= dayMs;
    maxMs += dayMs;
    const spanMs = Math.max(dayMs * 7, maxMs - minMs);
    const rows = dated.map((t) => {
      const s = t.startDate ? new Date(`${String(t.startDate).slice(0, 10)}T00:00:00Z`).getTime() : new Date(`${String(t.dueDate).slice(0, 10)}T00:00:00Z`).getTime();
      const e = t.dueDate ? new Date(`${String(t.dueDate).slice(0, 10)}T00:00:00Z`).getTime() : s;
      const leftPct = Math.max(0, Math.min(96, ((s - minMs) / spanMs) * 100));
      const widthPct = Math.max(4, Math.min(100 - leftPct, ((Math.max(e - s, dayMs)) / spanMs) * 100));
      return { ...t, leftPct, widthPct };
    });
    return { rows, minMs, maxMs, spanMs };
  }, [tasks]);

  const shiftMonth = (delta) => {
    setCalMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'kanban', label: 'Kanban', icon: Columns3 },
            { id: 'list', label: 'List', icon: List },
            { id: 'table', label: 'Table', icon: Table2 },
            { id: 'calendar', label: 'Calendar', icon: Calendar },
            { id: 'timeline', label: 'Timeline', icon: GanttChart }
          ].map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setView(v.id)}
              className={`nxo-nav-item inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium ${view === v.id ? 'is-active' : ''}`}
            >
              <v.icon className="h-3.5 w-3.5" /> {v.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)} className="nxo-input px-2 py-1 text-[11px]">
            <option value="">All Priorities</option>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
          <select value={filterAssignee} onChange={(e) => setFilterAssignee(e.target.value)} className="nxo-input px-2 py-1 text-[11px]">
            <option value="">All Assignees</option>
            {members.map((m) => <option key={m.userId} value={m.userId}>{m.displayName || m.username}</option>)}
          </select>
          <select value={filterMilestone} onChange={(e) => setFilterMilestone(e.target.value)} className="nxo-input px-2 py-1 text-[11px]">
            <option value="">All Milestones</option>
            {milestones.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
          {canCreate && (
            <button type="button" onClick={() => setShowCreate(true)} className="nxo-btn nxo-btn-primary !py-1 !px-2.5">
              <Plus className="h-3.5 w-3.5" /> Task
            </button>
          )}
        </div>
      </div>

      {/* KANBAN VIEW */}
      {view === 'kanban' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 items-start">
          {COLUMNS.map((col) => {
            const colTasks = tasks.filter((t) => t.status === col.id);
            return (
              <div
                key={col.id}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragTaskId) {
                    moveTask(dragTaskId, col.id);
                    setDragTaskId(null);
                  }
                }}
                className="rounded-xl bg-black/20 border border-[var(--nxo-border)] p-2 min-h-[180px] space-y-2"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                    <span className={`h-2 w-2 rounded-full ${col.dot}`} />
                    {col.label}
                  </span>
                  <span className="text-[10px] font-mono nx-text-muted">{colTasks.length}</span>
                </div>
                <div className="space-y-1.5">
                  {colTasks.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => setDragTaskId(t.id)}
                      onClick={() => setSelectedTaskId(t.id)}
                      className="nxo-card p-2.5 space-y-1.5 cursor-pointer hover:border-[var(--nxo-accent)]/50"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9px] font-mono nx-text-muted">{t.taskKey}</span>
                        <span className={`nxo-badge !text-[9px] !px-1.5 capitalize ${PRIORITY_CLS[t.priority] || ''}`}>
                          {t.priority}
                        </span>
                      </div>
                      <div className="text-xs font-medium leading-snug">{t.title}</div>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] nx-text-muted pt-0.5">
                        <span className="truncate">{t.assigneeName || 'Unassigned'}</span>
                        {t.dueDate && (
                          <span className="inline-flex items-center gap-0.5 font-mono">
                            <Calendar className="h-2.5 w-2.5" />
                            {String(t.dueDate).slice(5, 10)}
                          </span>
                        )}
                      </div>
                      {(t.dependsOn?.length > 0 || t.subtaskCount > 0 || t.commentCount > 0) && (
                        <div className="flex gap-2 text-[9px] opacity-75">
                          {t.subtaskCount > 0 && <span>↳ {t.subtaskCount}</span>}
                          {t.dependsOn?.length > 0 && <span className="inline-flex items-center gap-0.5"><Link2 className="h-2.5 w-2.5" />{t.dependsOn.length}</span>}
                          {t.commentCount > 0 && <span>💬 {t.commentCount}</span>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LIST VIEW */}
      {view === 'list' && (
        <div className="nxo-card divide-y divide-white/[0.05]">
          {tasks.length === 0 ? (
            <div className="p-8 text-center text-xs nx-text-muted">No tasks match the current filters.</div>
          ) : (
            tasks.map((t) => (
              <div key={t.id} onClick={() => setSelectedTaskId(t.id)} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs cursor-pointer hover:bg-white/[0.03]">
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="text-[10px] font-mono nxo-badge">{t.taskKey}</span>
                  <span className="font-medium truncate">{t.title}</span>
                  {t.milestoneTitle && <span className="nxo-badge !text-[10px]">{t.milestoneTitle}</span>}
                </div>
                <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <select value={t.status} onChange={(e) => moveTask(t.id, e.target.value)} className="nxo-input px-2 py-0.5 text-[11px]">
                    {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                  <span className={`nxo-badge capitalize ${PRIORITY_CLS[t.priority] || ''}`}>{t.priority}</span>
                  {canDelete && (
                    <button type="button" onClick={() => deleteTask(t.id)} className="text-rose-400 hover:text-rose-300 p-1">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TABLE VIEW */}
      {view === 'table' && (
        <div className="nxo-card overflow-x-auto">
          <table className="nxo-table">
            <thead>
              <tr>
                <th>Key</th>
                <th>Title</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Assignee</th>
                <th>Due</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id} onClick={() => setSelectedTaskId(t.id)} className="cursor-pointer">
                  <td className="font-mono text-[10px] nx-text-muted">{t.taskKey}</td>
                  <td className="font-medium text-xs">{t.title}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <select value={t.status} onChange={(e) => moveTask(t.id, e.target.value)} className="nxo-input px-1.5 py-0.5 text-[10px]">
                      {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </td>
                  <td><span className={`nxo-badge capitalize ${PRIORITY_CLS[t.priority] || ''}`}>{t.priority}</span></td>
                  <td className="text-[11px] nx-text-muted">{t.assigneeName || '—'}</td>
                  <td className="font-mono text-[10px] nx-text-muted">{t.dueDate ? String(t.dueDate).slice(0, 10) : '—'}</td>
                  <td className="text-right" onClick={(e) => e.stopPropagation()}>
                    {canDelete && (
                      <button type="button" onClick={() => deleteTask(t.id)} className="text-rose-400 hover:text-rose-300 p-1">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* CALENDAR VIEW */}
      {view === 'calendar' && (
        <div className="nxo-card p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold">{calendarData.label}</div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => shiftMonth(-1)} className="nxo-btn !p-1"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => { const n = new Date(); setCalMonth({ year: n.getFullYear(), month: n.getMonth() }); }} className="nxo-btn !py-1 !px-2 !text-[11px]">Today</button>
              <button type="button" onClick={() => shiftMonth(1)} className="nxo-btn !p-1"><ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-[10px] nx-text-muted text-center font-semibold">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {calendarData.cells.map((cell, idx) =>
              cell ? (
                <div key={cell.iso} className="min-h-[74px] p-1 rounded-lg bg-black/15 border border-[var(--nxo-border)] space-y-1">
                  <div className="text-[10px] font-mono nx-text-muted">{cell.day}</div>
                  {cell.tasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTaskId(t.id)}
                      className={`w-full text-left text-[9px] px-1.5 py-0.5 rounded truncate text-slate-950 font-semibold ${COL_MAP[t.status]?.bar || 'bg-sky-400/70'}`}
                      title={t.title}
                    >
                      {t.taskKey} {t.title}
                    </button>
                  ))}
                </div>
              ) : (
                <div key={`pad-${idx}`} className="min-h-[74px] rounded-lg bg-white/[0.015]" />
              )
            )}
          </div>
        </div>
      )}

      {/* TIMELINE VIEW */}
      {view === 'timeline' && (
        <div className="nxo-card p-4 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] nx-text-muted">
            <span className="font-semibold text-[var(--nxo-text)]">Task Timeline</span>
            {timelineData.rows.length > 0 && (
              <span className="font-mono">
                {new Date(timelineData.minMs).toISOString().slice(0, 10)} → {new Date(timelineData.maxMs).toISOString().slice(0, 10)}
              </span>
            )}
          </div>
          {timelineData.rows.length === 0 ? (
            <div className="p-6 text-center text-xs nx-text-muted">Add a start or due date to tasks to plot them on the timeline.</div>
          ) : (
            <div className="space-y-2">
              {timelineData.rows.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTaskId(t.id)}
                  className="w-full text-left grid grid-cols-12 gap-2 items-center py-1 hover:bg-white/[0.03] rounded-lg px-1"
                >
                  <div className="col-span-4 sm:col-span-3 truncate text-xs">
                    <span className="font-mono text-[10px] nx-text-muted mr-1.5">{t.taskKey}</span>
                    {t.title}
                  </div>
                  <div className="col-span-8 sm:col-span-9 relative h-5 rounded bg-white/[0.05] overflow-hidden">
                    <div
                      className={`absolute top-1 bottom-1 rounded-md ${COL_MAP[t.status]?.bar || 'bg-indigo-400/80'}`}
                      style={{ left: `${t.leftPct}%`, width: `${t.widthPct}%` }}
                      title={`${t.startDate || t.dueDate} → ${t.dueDate || t.startDate}`}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Task Detail Drawer (Subtasks, Dependencies, Comments) */}
      {selectedTaskId && (
        <TaskDetailDrawer
          projectId={project.id}
          taskId={selectedTaskId}
          allTasks={tasks}
          members={members}
          myRole={myRole}
          onClose={() => setSelectedTaskId(null)}
          onChanged={loadAll}
          onError={onError}
        />
      )}

      {/* Create Task Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form onSubmit={handleCreate} className="nxo-card-elevated w-full max-w-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">New Task</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="nx-text-muted hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <input required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Task title" className="nxo-input w-full px-3 py-2" />
            <textarea rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Details…" className="nxo-input w-full px-3 py-2" />
            <div className="grid grid-cols-2 gap-2">
              <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs">
                {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
              <select value={form.assigneeId} onChange={(e) => setForm((f) => ({ ...f, assigneeId: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs col-span-2">
                <option value="">Unassigned</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{m.displayName || m.username}</option>)}
              </select>
              <input type="date" value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs" title="Start date" />
              <input type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs" title="Due date" />
              <select value={form.phaseId} onChange={(e) => setForm((f) => ({ ...f, phaseId: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs">
                <option value="">No Phase</option>
                {phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select value={form.milestoneId} onChange={(e) => setForm((f) => ({ ...f, milestoneId: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs">
                <option value="">No Milestone</option>
                {milestones.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
              </select>
            </div>
            <input value={form.labels} onChange={(e) => setForm((f) => ({ ...f, labels: e.target.value }))} placeholder="Labels (comma-separated)" className="nxo-input w-full px-3 py-1.5 text-xs" />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowCreate(false)} className="nxo-btn">Cancel</button>
              <button type="submit" className="nxo-btn nxo-btn-primary">Create Task</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
