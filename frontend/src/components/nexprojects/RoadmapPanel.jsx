import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, CheckCircle2, AlertTriangle, Flag, Layers } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

export function RoadmapPanel({ project, myRole, onError }) {
  const [phases, setPhases] = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [phaseName, setPhaseName] = useState('');
  const [msTitle, setMsTitle] = useState('');
  const [msDue, setMsDue] = useState('');
  const [msPhaseId, setMsPhaseId] = useState('');

  const isAdmin = ['owner', 'admin'].includes(myRole);

  const load = useCallback(async () => {
    try {
      const [pRes, mRes] = await Promise.all([
        apiFetch(`/api/nexprojects/projects/${project.id}/phases`),
        apiFetch(`/api/nexprojects/projects/${project.id}/milestones`)
      ]);
      setPhases(pRes.phases || []);
      setMilestones(mRes.milestones || []);
    } catch (e) {
      onError?.(e.message || 'Failed to load roadmap.');
    }
  }, [project.id, onError]);

  useEffect(() => { load(); }, [load]);

  const addPhase = async (e) => {
    e.preventDefault();
    if (!phaseName.trim()) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/phases`, {
        method: 'POST',
        body: JSON.stringify({ name: phaseName })
      });
      setPhaseName('');
      load();
    } catch (err) { onError?.(err.message || 'Could not add phase.'); }
  };

  const deletePhase = async (phaseId) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/phases/${phaseId}`, { method: 'DELETE' });
      load();
    } catch (err) { onError?.(err.message || 'Could not remove phase.'); }
  };

  const addMilestone = async (e) => {
    e.preventDefault();
    if (!msTitle.trim()) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/milestones`, {
        method: 'POST',
        body: JSON.stringify({ title: msTitle, dueDate: msDue || null, phaseId: msPhaseId || null })
      });
      setMsTitle('');
      setMsDue('');
      load();
    } catch (err) { onError?.(err.message || 'Could not add milestone.'); }
  };

  const toggleMilestone = async (m) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/milestones/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: m.status === 'completed' ? 'open' : 'completed' })
      });
      load();
    } catch (err) { onError?.(err.message || 'Could not update milestone.'); }
  };

  const deleteMilestone = async (id) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/milestones/${id}`, { method: 'DELETE' });
      load();
    } catch (err) { onError?.(err.message || 'Could not remove milestone.'); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Development Phases */}
      <div className="nxo-card p-4 space-y-3">
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-[var(--nxo-accent)]" />
          Development Phases ({phases.length})
        </div>
        {isAdmin && (
          <form onSubmit={addPhase} className="flex gap-1.5">
            <input
              value={phaseName}
              onChange={(e) => setPhaseName(e.target.value)}
              placeholder="e.g. Phase 1: Authentication"
              className="nxo-input px-2.5 py-1.5 text-xs flex-1 min-w-0"
            />
            <button type="submit" disabled={!phaseName.trim()} className="nxo-btn nxo-btn-primary !px-2.5">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </form>
        )}
        {phases.length === 0 ? (
          <p className="text-[11px] nx-text-muted py-3">No phases defined yet.</p>
        ) : (
          <div className="space-y-2">
            {phases.map((p) => {
              const pct = p.taskCount > 0 ? Math.round((p.completedCount / p.taskCount) * 100) : 0;
              return (
                <div key={p.id} className="p-2.5 rounded-xl bg-black/15 border border-[var(--nxo-border)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium">{p.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="nxo-badge font-mono !text-[10px]">{p.completedCount}/{p.taskCount} tasks</span>
                      {isAdmin && (
                        <button type="button" onClick={() => deletePhase(p.id)} className="text-rose-400 hover:text-rose-300">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div className="h-full rounded-full bg-[var(--nxo-accent)]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Milestones */}
      <div className="nxo-card p-4 space-y-3">
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <Flag className="h-3.5 w-3.5 text-[var(--nxo-accent-secondary)]" />
          Milestones ({milestones.length})
        </div>
        {isAdmin && (
          <form onSubmit={addMilestone} className="space-y-1.5">
            <div className="flex gap-1.5">
              <input value={msTitle} onChange={(e) => setMsTitle(e.target.value)} placeholder="Milestone title…" className="nxo-input px-2.5 py-1.5 text-xs flex-1 min-w-0" />
              <input type="date" value={msDue} onChange={(e) => setMsDue(e.target.value)} className="nxo-input px-2 py-1.5 text-xs" />
              <button type="submit" disabled={!msTitle.trim()} className="nxo-btn nxo-btn-primary !px-2.5"><Plus className="h-3.5 w-3.5" /></button>
            </div>
            {phases.length > 0 && (
              <select value={msPhaseId} onChange={(e) => setMsPhaseId(e.target.value)} className="nxo-input px-2 py-1 text-[11px] w-full">
                <option value="">Attach to phase (optional)</option>
                {phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
          </form>
        )}
        {milestones.length === 0 ? (
          <p className="text-[11px] nx-text-muted py-3">No milestones yet.</p>
        ) : (
          <div className="space-y-2">
            {milestones.map((m) => (
              <div key={m.id} className="p-2.5 rounded-xl bg-black/15 border border-[var(--nxo-border)] space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button type="button" onClick={() => toggleMilestone(m)} className="inline-flex items-center gap-1.5 text-xs font-medium text-left">
                      <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${m.status === 'completed' ? 'text-emerald-400' : 'opacity-40'}`} />
                      <span className={m.status === 'completed' ? 'line-through opacity-65' : ''}>{m.title}</span>
                    </button>
                    <div className="flex flex-wrap gap-1.5 mt-1 text-[10px] nx-text-muted">
                      {m.phaseName && <span className="nxo-badge !text-[9px]">{m.phaseName}</span>}
                      {m.dueDate && <span className="font-mono">Due {String(m.dueDate).slice(0, 10)}</span>}
                      {(m.isOverdue || (m.dueDate && m.status !== 'completed' && String(m.dueDate).slice(0, 10) < new Date().toISOString().slice(0, 10))) && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-400/40">
                          <AlertTriangle className="h-2.5 w-2.5" /> Overdue
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="nxo-badge font-mono !text-[10px]">{m.progressPct}%</span>
                    {isAdmin && (
                      <button type="button" onClick={() => deleteMilestone(m.id)} className="text-rose-400 hover:text-rose-300">
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div className="h-full rounded-full bg-[var(--nxo-accent-secondary)]" style={{ width: `${m.progressPct}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
