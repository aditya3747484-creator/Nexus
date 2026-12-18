import { useEffect, useState } from 'react';
import {
  SlidersHorizontal,
  Megaphone,
  Users,
  Calendar,
  ExternalLink,
  Activity,
  Trash2,
  Plus,
  Layers
} from 'lucide-react';
import { apiFetch } from '../../api/client.js';

const WIDGET_META = [
  { id: 'status', label: 'Status & Objectives' },
  { id: 'team', label: 'Team Snapshot' },
  { id: 'dates', label: 'Timeline Dates' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'links', label: 'Repo & Docs Links' },
  { id: 'activity', label: 'Recent Activity' }
];

export function ProjectDashboardPanel({ project, members, activity, canEdit, onError }) {
  const [widgets, setWidgets] = useState(WIDGET_META.map((w) => w.id));
  const [announcements, setAnnouncements] = useState([]);
  const [customizing, setCustomizing] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/nexprojects/projects/${project.id}/widgets`)
      .then((res) => {
        if (!alive) return;
        if (Array.isArray(res.widgets)) setWidgets(res.widgets);
        if (Array.isArray(res.announcements)) setAnnouncements(res.announcements);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [project.id]);

  const toggleWidget = async (id) => {
    const next = widgets.includes(id) ? widgets.filter((w) => w !== id) : [...widgets, id];
    setWidgets(next);
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/widgets`, {
        method: 'PUT',
        body: JSON.stringify({ widgets: next })
      });
    } catch (err) {
      onError?.(err.message || 'Could not save widget layout.');
    }
  };

  const postAnnouncement = async (e) => {
    e.preventDefault();
    if (!annTitle.trim()) return;
    try {
      const res = await apiFetch(`/api/nexprojects/projects/${project.id}/announcements`, {
        method: 'POST',
        body: JSON.stringify({ title: annTitle, body: annBody })
      });
      setAnnouncements(res.announcements || []);
      setAnnTitle('');
      setAnnBody('');
    } catch (err) {
      onError?.(err.message || 'Could not post announcement.');
    }
  };

  const deleteAnnouncement = async (annId) => {
    try {
      const res = await apiFetch(`/api/nexprojects/projects/${project.id}/announcements/${annId}`, {
        method: 'DELETE'
      });
      setAnnouncements(res.announcements || []);
    } catch (err) {
      onError?.(err.message || 'Could not remove announcement.');
    }
  };

  const show = (id) => widgets.includes(id);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] nx-text-muted">Customizable Overview</span>
        <button type="button" onClick={() => setCustomizing((v) => !v)} className="nxo-btn !py-1 !px-2 !text-[11px]">
          <SlidersHorizontal className="h-3 w-3" />
          {customizing ? 'Done' : 'Widgets'}
        </button>
      </div>

      {customizing && (
        <div className="nxo-card p-3 flex flex-wrap gap-1.5">
          {WIDGET_META.map((w) => {
            const on = show(w.id);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => toggleWidget(w.id)}
                className={`nxo-badge cursor-pointer ${on ? 'border-[var(--nxo-accent)] text-[var(--nxo-accent)] bg-[var(--nxo-accent-soft)]' : 'opacity-55'}`}
              >
                {on ? '✓ ' : '+ '}{w.label}
              </button>
            );
          })}
        </div>
      )}

      {show('status') && (
        <div className="p-3 rounded-xl bg-black/15 border border-[var(--nxo-border)] space-y-2">
          <div className="text-[11px] font-semibold flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-[var(--nxo-accent)]" />
            Status & Objectives
          </div>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            <span className="nxo-badge capitalize">Category: {project.category}</span>
            <span className="nxo-badge capitalize">Priority: {project.priority}</span>
            <span className="nxo-badge capitalize">Visibility: {project.visibility}</span>
          </div>
          {project.objectives?.length > 0 && (
            <ul className="list-disc list-inside text-[11px] nx-text-muted space-y-0.5 pt-1">
              {project.objectives.map((obj, idx) => <li key={idx}>{obj}</li>)}
            </ul>
          )}
          {project.technologies?.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {project.technologies.map((tech) => (
                <span key={tech} className="nxo-badge font-mono !text-[10px]">{tech}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {show('dates') && (
        <div className="p-3 rounded-xl bg-black/15 border border-[var(--nxo-border)] flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Calendar className="h-3.5 w-3.5 text-[var(--nxo-accent-secondary)]" />
            Dates
          </span>
          <span className="nx-text-muted font-mono text-[10px]">
            {project.startDate ? new Date(project.startDate).toLocaleDateString() : 'No start'} →{' '}
            {project.targetDate ? new Date(project.targetDate).toLocaleDateString() : 'No target'}
          </span>
        </div>
      )}

      {show('team') && (
        <div className="p-3 rounded-xl bg-black/15 border border-[var(--nxo-border)] space-y-1.5">
          <div className="text-[11px] font-semibold flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-[var(--nxo-accent)]" />
            Team Snapshot ({members.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {members.map((m) => (
              <span key={m.userId} className="nxo-badge">
                {m.displayName || m.username} · <span className="opacity-70 capitalize">{m.role}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {show('announcements') && (
        <div className="p-3 rounded-xl bg-black/15 border border-[var(--nxo-border)] space-y-2">
          <div className="text-[11px] font-semibold flex items-center gap-1.5">
            <Megaphone className="h-3.5 w-3.5 text-amber-400" />
            Announcements ({announcements.length})
          </div>
          {canEdit && (
            <form onSubmit={postAnnouncement} className="space-y-1.5">
              <div className="flex gap-1.5">
                <input
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Announcement title…"
                  className="nxo-input px-2.5 py-1 text-xs flex-1 min-w-0"
                />
                <button type="submit" disabled={!annTitle.trim()} className="nxo-btn nxo-btn-primary !px-2 !py-1">
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              {annTitle.trim() && (
                <input
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Details (optional)…"
                  className="nxo-input px-2.5 py-1 text-xs w-full"
                />
              )}
            </form>
          )}
          {announcements.length === 0 ? (
            <p className="text-[11px] nx-text-muted">No announcements yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {announcements.map((a) => (
                <div key={a.id} className="flex items-start justify-between gap-2 text-[11px] py-1 border-b border-white/[0.05] last:border-0">
                  <div className="min-w-0">
                    <div className="font-semibold">{a.title}</div>
                    {a.body && <div className="nx-text-muted text-[10px]">{a.body}</div>}
                    <div className="text-[10px] opacity-60">{a.authorName} · {new Date(a.createdAt).toLocaleDateString()}</div>
                  </div>
                  {canEdit && (
                    <button type="button" onClick={() => deleteAnnouncement(a.id)} className="text-rose-400 hover:text-rose-300 p-0.5 shrink-0">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {show('links') && (project.repoUrl || project.docsUrl) && (
        <div className="flex flex-wrap gap-2">
          {project.repoUrl && (
            <a href={project.repoUrl} target="_blank" rel="noreferrer" className="nxo-btn">
              <ExternalLink className="h-3.5 w-3.5" /> Repository
            </a>
          )}
          {project.docsUrl && (
            <a href={project.docsUrl} target="_blank" rel="noreferrer" className="nxo-btn">
              <ExternalLink className="h-3.5 w-3.5" /> Documentation
            </a>
          )}
        </div>
      )}

      {show('activity') && (
        <div className="p-3 rounded-xl bg-black/15 border border-[var(--nxo-border)] space-y-1.5">
          <div className="text-[11px] font-semibold flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-[var(--nxo-accent-secondary)]" />
            Recent Activity
          </div>
          {activity.length === 0 ? (
            <p className="text-[11px] nx-text-muted">No activity yet.</p>
          ) : (
            <div className="space-y-1 max-h-32 overflow-y-auto text-[11px]">
              {activity.slice(0, 8).map((a) => (
                <div key={a.id} className="flex justify-between gap-2 py-0.5 border-b border-white/[0.04] last:border-0">
                  <span className="truncate"><span className="font-medium">{a.actorName || 'System'}:</span> {a.summary}</span>
                  <span className="text-[10px] nx-text-muted shrink-0">{new Date(a.createdAt).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
