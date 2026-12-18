import { useState } from 'react';
import { Save, Archive, RotateCcw, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

const CATEGORIES = [
  { id: 'software', label: 'Software Dev' },
  { id: 'web', label: 'Web App' },
  { id: 'mobile', label: 'Mobile App' },
  { id: 'desktop', label: 'Desktop App' },
  { id: 'research', label: 'Research' },
  { id: 'infrastructure', label: 'Infrastructure' },
  { id: 'business', label: 'Business' },
  { id: 'personal', label: 'Personal' },
  { id: 'other', label: 'Other' }
];

const STATUSES = [
  { id: 'planning', label: 'Planning' },
  { id: 'active', label: 'Active' },
  { id: 'on_hold', label: 'On Hold' },
  { id: 'completed', label: 'Completed' },
  { id: 'archived', label: 'Archived' }
];

export function ProjectSettingsPanel({ project, canEdit, isOwner, onSaved, onDeleted, onError }) {
  const [form, setForm] = useState({
    name: project.name || '',
    description: project.description || '',
    category: project.category || 'software',
    status: project.status || 'planning',
    priority: project.priority || 'normal',
    visibility: project.visibility || 'private',
    startDate: project.startDate ? String(project.startDate).slice(0, 10) : '',
    targetDate: project.targetDate ? String(project.targetDate).slice(0, 10) : '',
    objectives: (project.objectives || []).join(', '),
    technologies: (project.technologies || []).join(', '),
    tags: (project.tags || []).join(', '),
    repoUrl: project.repoUrl || '',
    docsUrl: project.docsUrl || ''
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  const handleSave = async (e) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setSavedMsg('');
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          startDate: form.startDate || null,
          targetDate: form.targetDate || null
        })
      });
      setSavedMsg('Settings saved.');
      onSaved?.();
    } catch (err) {
      onError?.(err.message || 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async () => {
    const endpoint = project.archivedAt ? 'restore' : 'archive';
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/${endpoint}`, { method: 'POST' });
      onSaved?.();
    } catch (err) {
      onError?.(err.message || 'Permission denied.');
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Soft-delete "${project.name}"?`)) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}`, { method: 'DELETE' });
      onDeleted?.();
    } catch (err) {
      onError?.(err.message || 'Could not delete project.');
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-3 text-xs">
      <div className="space-y-1">
        <label className="text-[10px] nx-text-muted uppercase font-semibold">Project Name</label>
        <input
          disabled={!canEdit}
          required
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          className="nxo-input w-full px-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="space-y-1">
        <label className="text-[10px] nx-text-muted uppercase font-semibold">Description</label>
        <textarea
          disabled={!canEdit}
          rows={2}
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          className="nxo-input w-full px-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="text-[10px] nx-text-muted uppercase font-semibold">Category</label>
          <select disabled={!canEdit} value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} className="nxo-input w-full px-2 py-1.5 text-xs">
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] nx-text-muted uppercase font-semibold">Status</label>
          <select disabled={!canEdit} value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="nxo-input w-full px-2 py-1.5 text-xs">
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] nx-text-muted uppercase font-semibold">Priority</label>
          <select disabled={!canEdit} value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))} className="nxo-input w-full px-2 py-1.5 text-xs">
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] nx-text-muted uppercase font-semibold">Visibility</label>
          <select disabled={!canEdit} value={form.visibility} onChange={(e) => setForm((f) => ({ ...f, visibility: e.target.value }))} className="nxo-input w-full px-2 py-1.5 text-xs">
            <option value="private">Private</option>
            <option value="workspace">Workspace Members</option>
            <option value="public">Public</option>
          </select>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] nx-text-muted uppercase font-semibold">Start Date</label>
          <input type="date" disabled={!canEdit} value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))} className="nxo-input w-full px-2 py-1.5 text-xs" />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] nx-text-muted uppercase font-semibold">Target Date</label>
          <input type="date" disabled={!canEdit} value={form.targetDate} onChange={(e) => setForm((f) => ({ ...f, targetDate: e.target.value }))} className="nxo-input w-full px-2 py-1.5 text-xs" />
        </div>
      </div>

      <input disabled={!canEdit} value={form.objectives} onChange={(e) => setForm((f) => ({ ...f, objectives: e.target.value }))} placeholder="Objectives (comma-separated)" className="nxo-input w-full px-2.5 py-1.5 text-xs" />
      <input disabled={!canEdit} value={form.technologies} onChange={(e) => setForm((f) => ({ ...f, technologies: e.target.value }))} placeholder="Technologies (e.g. React, Postgres, Podman)" className="nxo-input w-full px-2.5 py-1.5 text-xs" />
      <input disabled={!canEdit} value={form.tags} onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))} placeholder="Tags (comma-separated)" className="nxo-input w-full px-2.5 py-1.5 text-xs" />
      <input disabled={!canEdit} value={form.repoUrl} onChange={(e) => setForm((f) => ({ ...f, repoUrl: e.target.value }))} placeholder="Repository URL (https://...)" className="nxo-input w-full px-2.5 py-1.5 text-xs" />
      <input disabled={!canEdit} value={form.docsUrl} onChange={(e) => setForm((f) => ({ ...f, docsUrl: e.target.value }))} placeholder="Documentation URL (https://...)" className="nxo-input w-full px-2.5 py-1.5 text-xs" />

      {canEdit && (
        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-emerald-400">{savedMsg}</span>
          <button type="submit" disabled={saving} className="nxo-btn nxo-btn-primary">
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      )}

      {isOwner && (
        <div className="pt-3 border-t border-[var(--nxo-border)] flex flex-wrap gap-2">
          <button type="button" onClick={handleArchiveToggle} className="nxo-btn">
            {project.archivedAt ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
            {project.archivedAt ? 'Restore Project' : 'Archive Project'}
          </button>
          <button type="button" onClick={handleDelete} className="nxo-btn !border-rose-400/30 !text-rose-300">
            <Trash2 className="h-3.5 w-3.5" /> Delete Project
          </button>
        </div>
      )}
    </form>
  );
}
