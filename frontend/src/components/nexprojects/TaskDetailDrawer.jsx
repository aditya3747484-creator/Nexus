import { useCallback, useEffect, useState } from 'react';
import { X, Save, Plus, Trash2, CheckCircle2, Link2, MessageSquare, ListTree } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

const STATUSES = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'in_review', label: 'In Review' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'completed', label: 'Completed' }
];

export function TaskDetailDrawer({ projectId, taskId, allTasks, members, myRole, onClose, onChanged, onError }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [newSubTitle, setNewSubTitle] = useState('');
  const [newDepId, setNewDepId] = useState('');
  const [newComment, setNewComment] = useState('');

  const canEdit = ['owner', 'admin', 'developer'].includes(myRole);
  const canComment = ['owner', 'admin', 'developer', 'contributor'].includes(myRole);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/nexprojects/projects/${projectId}/tasks/${taskId}`);
      setData(res);
      setForm({
        title: res.task.title || '',
        description: res.task.description || '',
        status: res.task.status || 'todo',
        priority: res.task.priority || 'normal',
        assigneeId: res.task.assigneeId || '',
        startDate: res.task.startDate || '',
        dueDate: res.task.dueDate || ''
      });
    } catch (e) {
      onError?.(e.message || 'Could not load task details.');
    } finally {
      setLoading(false);
    }
  }, [projectId, taskId, onError]);

  useEffect(() => { load(); }, [load]);

  const saveTask = async (e) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      await apiFetch(`/api/nexprojects/projects/${projectId}/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...form,
          assigneeId: form.assigneeId || null,
          startDate: form.startDate || null,
          dueDate: form.dueDate || null
        })
      });
      await load();
      onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Could not update task.');
    } finally {
      setSaving(false);
    }
  };

  const addSubtask = async (e) => {
    e.preventDefault();
    if (!newSubTitle.trim()) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${projectId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({ title: newSubTitle.trim(), parentTaskId: taskId, status: 'todo' })
      });
      setNewSubTitle('');
      await load();
      onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Could not add subtask.');
    }
  };

  const toggleSubtask = async (sub) => {
    const nextStatus = sub.status === 'completed' ? 'todo' : 'completed';
    try {
      await apiFetch(`/api/nexprojects/projects/${projectId}/tasks/${sub.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      await load();
      onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Could not update subtask.');
    }
  };

  const addDependency = async (e) => {
    e.preventDefault();
    if (!newDepId) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${projectId}/tasks/${taskId}/dependencies`, {
        method: 'POST',
        body: JSON.stringify({ dependsOnTaskId: newDepId })
      });
      setNewDepId('');
      await load();
      onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Could not add dependency.');
    }
  };

  const removeDependency = async (depId) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${projectId}/tasks/${taskId}/dependencies/${depId}`, {
        method: 'DELETE'
      });
      await load();
      onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Could not remove dependency.');
    }
  };

  const addComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${projectId}/tasks/${taskId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: newComment.trim() })
      });
      setNewComment('');
      await load();
      onChanged?.();
    } catch (err) {
      onError?.(err.message || 'Could not post comment.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm">
      <div className="nxo-card-elevated !rounded-none !rounded-l-2xl w-full max-w-lg h-full overflow-y-auto p-5 space-y-4">
        {loading || !data || !form ? (
          <div className="p-8 text-center text-xs nx-text-muted">Loading task…</div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="nxo-badge font-mono">{data.task.taskKey}</span>
              <button type="button" onClick={onClose} className="nxo-btn !p-1.5">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={saveTask} className="space-y-2.5 text-xs">
              <input
                disabled={!canEdit}
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="nxo-input w-full px-3 py-2 text-sm font-semibold"
              />
              <textarea
                disabled={!canEdit}
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Task description…"
                className="nxo-input w-full px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select disabled={!canEdit} value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs">
                  {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
                <select disabled={!canEdit} value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs">
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
                <select disabled={!canEdit} value={form.assigneeId} onChange={(e) => setForm((f) => ({ ...f, assigneeId: e.target.value }))} className="nxo-input px-2 py-1.5 text-xs col-span-2">
                  <option value="">Unassigned</option>
                  {members.map((m) => <option key={m.userId} value={m.userId}>{m.displayName || m.username}</option>)}
                </select>
                <div className="space-y-0.5">
                  <label className="text-[10px] nx-text-muted">Start Date</label>
                  <input type="date" disabled={!canEdit} value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className="nxo-input w-full px-2 py-1 text-xs" />
                </div>
                <div className="space-y-0.5">
                  <label className="text-[10px] nx-text-muted">Due Date</label>
                  <input type="date" disabled={!canEdit} value={form.dueDate} onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))} className="nxo-input w-full px-2 py-1 text-xs" />
                </div>
              </div>
              {canEdit && (
                <div className="flex justify-end">
                  <button type="submit" disabled={saving} className="nxo-btn nxo-btn-primary">
                    <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Changes'}
                  </button>
                </div>
              )}
            </form>

            {/* Subtasks */}
            <div className="pt-3 border-t border-[var(--nxo-border)] space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <ListTree className="h-3.5 w-3.5 text-[var(--nxo-accent)]" />
                Subtasks ({data.subtasks.length})
              </div>
              <div className="space-y-1">
                {data.subtasks.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSubtask(s)}
                    className="w-full text-left flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/15 border border-[var(--nxo-border)] text-xs"
                  >
                    <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${s.status === 'completed' ? 'text-emerald-400' : 'opacity-40'}`} />
                    <span className={`truncate ${s.status === 'completed' ? 'line-through opacity-60' : ''}`}>{s.title}</span>
                  </button>
                ))}
              </div>
              {canEdit && (
                <form onSubmit={addSubtask} className="flex gap-1.5">
                  <input value={newSubTitle} onChange={(e) => setNewSubTitle(e.target.value)} placeholder="Add subtask…" className="nxo-input px-2.5 py-1 text-xs flex-1 min-w-0" />
                  <button type="submit" disabled={!newSubTitle.trim()} className="nxo-btn !px-2.5 !py-1"><Plus className="h-3.5 w-3.5" /></button>
                </form>
              )}
            </div>

            {/* Dependencies */}
            <div className="pt-3 border-t border-[var(--nxo-border)] space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Link2 className="h-3.5 w-3.5 text-[var(--nxo-accent-secondary)]" />
                Depends On ({data.dependencies.length})
              </div>
              <div className="space-y-1">
                {data.dependencies.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/15 border border-[var(--nxo-border)] text-xs">
                    <span className="truncate"><span className="font-mono text-[10px] nx-text-muted mr-1.5">{d.taskKey}</span>{d.title}</span>
                    {canEdit && (
                      <button type="button" onClick={() => removeDependency(d.id)} className="text-rose-400 hover:text-rose-300">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {canEdit && (
                <form onSubmit={addDependency} className="flex gap-1.5">
                  <select value={newDepId} onChange={(e) => setNewDepId(e.target.value)} className="nxo-input px-2 py-1 text-xs flex-1 min-w-0">
                    <option value="">Link blocking task…</option>
                    {allTasks
                      .filter((t) => t.id !== taskId && !data.dependencies.some((d) => d.id === t.id))
                      .map((t) => <option key={t.id} value={t.id}>{t.taskKey}: {t.title}</option>)}
                  </select>
                  <button type="submit" disabled={!newDepId} className="nxo-btn !px-2.5 !py-1">Link</button>
                </form>
              )}
            </div>

            {/* Comments */}
            <div className="pt-3 border-t border-[var(--nxo-border)] space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
                Comments ({data.comments.length})
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {data.comments.length === 0 ? (
                  <p className="text-[11px] nx-text-muted">No comments yet.</p>
                ) : (
                  data.comments.map((c) => (
                    <div key={c.id} className="p-2 rounded-lg bg-black/15 border border-[var(--nxo-border)] text-xs space-y-0.5">
                      <div className="flex justify-between text-[10px] nx-text-muted">
                        <span className="font-medium text-[var(--nxo-text)]">{c.authorName || 'Member'}</span>
                        <span>{new Date(c.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="text-[11px]">{c.body}</p>
                    </div>
                  ))
                )}
              </div>
              {canComment && (
                <form onSubmit={addComment} className="flex gap-1.5">
                  <input value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Write a comment…" className="nxo-input px-2.5 py-1.5 text-xs flex-1 min-w-0" />
                  <button type="submit" disabled={!newComment.trim()} className="nxo-btn nxo-btn-primary !px-3 !py-1.5">Post</button>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
