import { useCallback, useEffect, useState } from 'react';
import { FileText, FolderOpen, Download, Plus, Trash2, ExternalLink } from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { resolveApiUrl } from '../../utils/serverConfig.js';

const SECTIONS = ['Overview', 'Architecture', 'Specs', 'Setup', 'Meeting Notes', 'Issues', 'Research'];

export function ProjectIntegrationsPanel({ project, myRole, onError }) {
  const [docs, setDocs] = useState([]);
  const [availableNotes, setAvailableNotes] = useState([]);
  const [files, setFiles] = useState([]);
  const [noteId, setNoteId] = useState('');
  const [sectionLabel, setSectionLabel] = useState('Architecture');
  const [fileName, setFileName] = useState('');
  const [filePath, setFilePath] = useState('');
  const [fileUrl, setFileUrl] = useState('');

  const canLinkDocs = ['owner', 'admin', 'developer', 'contributor'].includes(myRole);
  const canManage = ['owner', 'admin', 'developer'].includes(myRole);

  const load = useCallback(async () => {
    try {
      const [dRes, nRes, fRes] = await Promise.all([
        apiFetch(`/api/nexprojects/projects/${project.id}/docs`),
        apiFetch('/api/nexprojects/available-notes'),
        apiFetch(`/api/nexprojects/projects/${project.id}/files`)
      ]);
      setDocs(dRes.docs || []);
      setAvailableNotes(nRes.notes || []);
      setFiles(fRes.files || []);
    } catch (e) {
      onError?.(e.message || 'Failed to load integrations.');
    }
  }, [project.id, onError]);

  useEffect(() => { load(); }, [load]);

  const linkNote = async (e) => {
    e.preventDefault();
    if (!noteId) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/docs`, {
        method: 'POST',
        body: JSON.stringify({ noteId, sectionLabel })
      });
      setNoteId('');
      load();
    } catch (err) { onError?.(err.message || 'Could not link note.'); }
  };

  const unlinkNote = async (id) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/docs/${id}`, { method: 'DELETE' });
      load();
    } catch (err) { onError?.(err.message || 'Could not unlink note.'); }
  };

  const addFile = async (e) => {
    e.preventDefault();
    if (!fileName.trim()) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/files`, {
        method: 'POST',
        body: JSON.stringify({ name: fileName, nextcloudPath: filePath, url: fileUrl })
      });
      setFileName('');
      setFilePath('');
      setFileUrl('');
      load();
    } catch (err) { onError?.(err.message || 'Could not attach file link.'); }
  };

  const deleteFile = async (id) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/files/${id}`, { method: 'DELETE' });
      load();
    } catch (err) { onError?.(err.message || 'Could not remove file link.'); }
  };

  const downloadExport = async (format) => {
    try {
      const url = resolveApiUrl(`/api/nexprojects/projects/${project.id}/export?format=${format}`);
      const resp = await fetch(url, { credentials: 'include' });
      if (!resp.ok) throw new Error('Export failed.');
      const blob = await resp.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = format === 'csv' ? `${project.keyCode}-tasks.csv` : `${project.keyCode}-export.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      onError?.(err.message || 'Export failed.');
    }
  };

  return (
    <div className="space-y-4">
      {/* NexNotes Documentation */}
      <div className="nxo-card p-3.5 space-y-2.5">
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5 text-[var(--nxo-accent)]" />
          NexNotes Documentation ({docs.length})
        </div>
        {canLinkDocs && (
          <form onSubmit={linkNote} className="flex flex-wrap gap-1.5">
            <select value={noteId} onChange={(e) => setNoteId(e.target.value)} className="nxo-input px-2 py-1 text-xs flex-1 min-w-[140px]">
              <option value="">Link existing NexNote…</option>
              {availableNotes
                .filter((n) => !docs.some((d) => d.noteId === n.id))
                .map((n) => (
                  <option key={n.id} value={n.id}>{n.title}</option>
                ))}
            </select>
            <select value={sectionLabel} onChange={(e) => setSectionLabel(e.target.value)} className="nxo-input px-2 py-1 text-xs">
              {SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="submit" disabled={!noteId} className="nxo-btn nxo-btn-primary !px-2.5 !py-1">
              <Plus className="h-3 w-3" /> Link
            </button>
          </form>
        )}
        {docs.length === 0 ? (
          <p className="text-[11px] nx-text-muted">No NexNotes linked yet.</p>
        ) : (
          <div className="space-y-1.5">
            {docs.map((d) => (
              <div key={d.noteId} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/15 border border-[var(--nxo-border)] text-xs">
                <div className="min-w-0">
                  <div className="font-medium truncate">{d.title}</div>
                  <div className="text-[10px] nx-text-muted">{d.sectionLabel} · {d.folder}</div>
                </div>
                {canManage && (
                  <button type="button" onClick={() => unlinkNote(d.noteId)} className="text-rose-400 hover:text-rose-300 p-1">
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Nextcloud Files */}
      <div className="nxo-card p-3.5 space-y-2.5">
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <FolderOpen className="h-3.5 w-3.5 text-[var(--nxo-accent-secondary)]" />
          Nextcloud Files ({files.length})
        </div>
        {canManage && (
          <form onSubmit={addFile} className="space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <input value={fileName} onChange={(e) => setFileName(e.target.value)} placeholder="File or folder name" className="nxo-input px-2.5 py-1 text-xs" />
              <input value={filePath} onChange={(e) => setFilePath(e.target.value)} placeholder="Nextcloud path (e.g. /Projects/Nexus)" className="nxo-input px-2.5 py-1 text-xs" />
            </div>
            <div className="flex gap-1.5">
              <input value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} placeholder="Share URL (https://… optional)" className="nxo-input px-2.5 py-1 text-xs flex-1 min-w-0" />
              <button type="submit" disabled={!fileName.trim()} className="nxo-btn nxo-btn-primary !px-2.5 !py-1">
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>
          </form>
        )}
        {files.length === 0 ? (
          <p className="text-[11px] nx-text-muted">No Nextcloud file links added yet.</p>
        ) : (
          <div className="space-y-1.5">
            {files.map((f) => (
              <div key={f.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/15 border border-[var(--nxo-border)] text-xs">
                <div className="min-w-0">
                  <div className="font-medium truncate">{f.name}</div>
                  {f.nextcloudPath && <div className="text-[10px] font-mono nx-text-muted truncate">{f.nextcloudPath}</div>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {f.url && (
                    <a href={f.url} target="_blank" rel="noreferrer" className="nxo-btn !p-1">
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {canManage && (
                    <button type="button" onClick={() => deleteFile(f.id)} className="text-rose-400 hover:text-rose-300 p-1">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* NexExport */}
      <div className="nxo-card p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            NexExport
          </div>
          <p className="text-[10px] nx-text-muted">Download this project's data anytime.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => downloadExport('json')} className="nxo-btn">Export JSON</button>
          <button type="button" onClick={() => downloadExport('csv')} className="nxo-btn nxo-btn-primary">Export Tasks CSV</button>
        </div>
      </div>
    </div>
  );
}
