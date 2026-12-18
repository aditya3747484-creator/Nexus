import { useCallback, useEffect, useState } from 'react';
import { GitBranch, ExternalLink, Save, Trash2, Plug } from 'lucide-react';
import { apiFetch } from '../../api/client.js';

export function DevIntegrationsPanel({ project, myRole, onError }) {
  const [items, setItems] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const canEdit = ['owner', 'admin'].includes(myRole);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/nexprojects/projects/${project.id}/integrations`);
      const list = res.integrations || [];
      setItems(list);
      const nextDrafts = {};
      for (const it of list) {
        nextDrafts[it.id] = {
          enabled: it.enabled,
          url: it.config?.url || '',
          repoSlug: it.config?.repoSlug || '',
          branch: it.config?.branch || ''
        };
      }
      setDrafts(nextDrafts);
    } catch (e) {
      onError?.(e.message || 'Failed to load integrations.');
    }
  }, [project.id, onError]);

  useEffect(() => { load(); }, [load]);

  const updateDraft = (id, patch) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const saveProvider = async (id) => {
    const d = drafts[id];
    if (!d) return;
    setSavingId(id);
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/integrations/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled: d.enabled,
          config: { url: d.url, repoSlug: d.repoSlug, branch: d.branch }
        })
      });
      await load();
    } catch (err) {
      onError?.(err.message || 'Could not save integration.');
    } finally {
      setSavingId('');
    }
  };

  const removeProvider = async (id) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${project.id}/integrations/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      onError?.(err.message || 'Could not disconnect integration.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="text-[11px] nx-text-muted">
        Connect external dev tools as non-secret links & adapters. NexProjects keeps working even when external services are offline.
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {items.map((it) => {
          const d = drafts[it.id] || { enabled: false, url: '', repoSlug: '', branch: '' };
          return (
            <div key={it.id} className="nxo-card p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    {it.id === 'code_server' ? <Plug className="h-3.5 w-3.5 text-[var(--nxo-accent-secondary)]" /> : <GitBranch className="h-3.5 w-3.5 text-[var(--nxo-accent)]" />}
                    {it.label}
                  </div>
                  <p className="text-[10px] nx-text-muted mt-0.5">{it.desc}</p>
                </div>
                <span className={`nxo-badge shrink-0 ${it.connected && it.enabled ? 'text-emerald-300 border-emerald-400/30 bg-emerald-500/10' : ''}`}>
                  {it.connected && it.enabled ? 'Connected' : 'Optional'}
                </span>
              </div>

              <div className="space-y-1.5">
                <input
                  disabled={!canEdit}
                  value={d.url}
                  onChange={(e) => updateDraft(it.id, { url: e.target.value, enabled: true })}
                  placeholder="https://… (repo or tool URL)"
                  className="nxo-input w-full px-2.5 py-1.5 text-xs"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    disabled={!canEdit}
                    value={d.repoSlug}
                    onChange={(e) => updateDraft(it.id, { repoSlug: e.target.value })}
                    placeholder="owner/repo (optional)"
                    className="nxo-input px-2.5 py-1 text-[11px]"
                  />
                  <input
                    disabled={!canEdit}
                    value={d.branch}
                    onChange={(e) => updateDraft(it.id, { branch: e.target.value })}
                    placeholder="branch (e.g. main)"
                    className="nxo-input px-2.5 py-1 text-[11px]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1.5">
                  {d.url && /^https?:\/\//i.test(d.url) && (
                    <a href={d.url} target="_blank" rel="noreferrer" className="nxo-btn !py-1 !px-2 !text-[11px]">
                      <ExternalLink className="h-3 w-3" /> Open
                    </a>
                  )}
                  {canEdit && it.connected && (
                    <button type="button" onClick={() => removeProvider(it.id)} className="nxo-btn !py-1 !px-2 !text-[11px] !text-rose-300">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    disabled={savingId === it.id}
                    onClick={() => saveProvider(it.id)}
                    className="nxo-btn nxo-btn-primary !py-1 !px-2.5 !text-[11px]"
                  >
                    <Save className="h-3 w-3" />
                    {savingId === it.id ? 'Saving…' : 'Save'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
