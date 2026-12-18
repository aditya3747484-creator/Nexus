import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Columns3, List, Table2, X, Calendar, Link2 } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

const COLUMNS = [
  { id: 'backlog', label: 'Backlog', dot: 'bg-slate-400' },
  { id: 'todo', label: 'To Do', dot: 'bg-sky-400' },
  { id: 'in_progress', label: 'In Progress', dot: 'bg-indigo-400' },
  { id: 'in_review', label: 'In Review', dot: 'bg-violet-400' },
  { id: 'blocked', label: 'Blocked', dot: 'bg-rose-400' },
  { id: 'completed', label: 'Completed', dot: 'bg-emerald-400' }
];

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
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: '', description: '', status: 'todo', priority: 'normal',
    assigneeId: '', milestoneId: '', phaseId: '', parentTaskId: '', dueDate: '', labels: ''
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

  useEffect(() => {
    loadAll();
  }, [loadAll]);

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
          dueDate: form.dueDate || null
        })
      });
      setShowCreate(false);
      setForm({ title: '', description: '', status: 'todo', priority: 'normal', assigneeId: '', milestoneId: '', phaseId: '', parentTaskId: '', dueDate: '', labels: '' });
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

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'kanban', label: 'Kanban', icon: Columns3 },
            { id: 'list', label: 'List', icon: List },
            { id: 'table', label: 'Table', icon: Table2 }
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
                      className="nxo-card p-2.5 space-y-1.5 cursor-grab active:cursor-grabbing"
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
                      {(t.dependsOn?.length > 0 || t.subtaskCount > 0) && (
                        <div className="flex gap-1.5 text-[9px] opacity-70">
                          {t.subtaskCount > 0 && <span>↳ {t.subtaskCount} sub</span>}
                          {t.dependsOn?.length > 0 && <span className="inline-flex items-center gap-0.5"><Link2 className="h-2.5 w-2.5" />{t.dependsOn.length}</span>}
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
              <div key={t.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex items-center gap-2.5">
                  <span className="text-[10px] font-mono nxo-badge">{t.taskKey}</span>
                  <span className="font-medium truncate">{t.title}</span>
                  {t.milestoneTitle && <span className="nxo-badge !text-[10px]">{t.milestoneTitle}</span>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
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
                <tr key={t.id}>
                  <td className="font-mono text-[10px] nx-text-muted">{t.taskKey}</td>
                  <td className="font-medium text-xs">{t.title}</td>
                  <td>
                    <select value={t.status} onChange={(e) => moveTask(t.id, e.target.value)} className="nxo-input px-1.5 py-0.5 text-[10px]">
                      {COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </td>
                  <td><span className={`nxo-badge capitalize ${PRIORITY_CLS[t.priority] || ''}`}>{t.priority}</span></td>
                  <td className="text-[11px] nx-text-muted">{t.assigneeName || '—'}</td>
                  <td className="font-mono text-[10px] nx-text-muted">{t.dueDate ? String(t.dueDate).slice(0, 10) : '—'}</td>
                  <td className="text-right">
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
              <select value={form.assigneeId} onChange={(e) => setForm((f) => ({ ...f, assigneeId: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs">
                <option value="">Unassigned</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{m.displayName || m.username}</option>)}
              </select>
              <input type="date" value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs" />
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
