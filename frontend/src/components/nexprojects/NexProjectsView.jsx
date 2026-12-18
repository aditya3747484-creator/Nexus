import { useCallback, useEffect, useState } from 'react';
import {
  FolderKanban,
  Plus,
  Star,
  Copy,
  Users,
  Activity,
  Trash2,
  X,
  Building2,
  Search,
  LayoutDashboard,
  Settings,
  Columns3,
  Flag,
  FolderOpen,
  Plug,
  BarChart3
} from 'lucide-react';
import { apiFetch } from '../../api/client.js';
import { GlobalOverviewPanel } from './GlobalOverviewPanel.jsx';
import { ProjectDashboardPanel } from './ProjectDashboardPanel.jsx';
import { ProjectSettingsPanel } from './ProjectSettingsPanel.jsx';
import { TasksBoardPanel } from './TasksBoardPanel.jsx';
import { RoadmapPanel } from './RoadmapPanel.jsx';
import { ProjectIntegrationsPanel } from './ProjectIntegrationsPanel.jsx';
import { DevIntegrationsPanel } from './DevIntegrationsPanel.jsx';
import { ProjectAnalyticsPanel } from './ProjectAnalyticsPanel.jsx';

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

const STATUS_BADGES = {
  planning: 'text-sky-300 border-sky-400/30 bg-sky-500/10',
  active: 'text-emerald-300 border-emerald-400/30 bg-emerald-500/10',
  on_hold: 'text-amber-300 border-amber-400/30 bg-amber-500/10',
  completed: 'text-indigo-300 border-indigo-400/30 bg-indigo-500/10',
  archived: 'text-slate-400 border-slate-500/30 bg-slate-500/10'
};

const NAV_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'all', label: 'All Projects' },
  { id: 'mine', label: 'My Projects' },
  { id: 'shared', label: 'Shared With Me' },
  { id: 'starred', label: 'Starred' },
  { id: 'archived', label: 'Archived' }
];

const ROLES = ['viewer', 'contributor', 'developer', 'admin', 'owner'];

export function NexProjectsView() {
  const [workspaces, setWorkspaces] = useState([]);
  const [selectedWs, setSelectedWs] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [searchQ, setSearchQ] = useState('');
  const [projects, setProjects] = useState([]);
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Selected project drawer
  const [detail, setDetail] = useState(null);
  const [detailTab, setDetailTab] = useState('overview');
  const [detailLoading, setDetailLoading] = useState(false);

  // Modals
  const [showNewWs, setShowNewWs] = useState(false);
  const [wsForm, setWsForm] = useState({ name: '', description: '', type: 'team' });
  const [showNewProj, setShowNewProj] = useState(false);
  const [projForm, setProjForm] = useState({
    name: '', keyCode: '', category: 'software', priority: 'normal',
    visibility: 'private', status: 'planning', description: '', repoUrl: '', docsUrl: '', tags: ''
  });
  const [inviteUserId, setInviteUserId] = useState('');
  const [inviteRole, setInviteRole] = useState('developer');

  const loadWorkspaces = useCallback(async () => {
    try {
      const res = await apiFetch('/api/nexprojects/workspaces');
      setWorkspaces(res.workspaces || []);
    } catch (e) {
      setError(e.message || 'Failed to load workspaces.');
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      const res = await apiFetch('/api/nexprojects/users');
      setUsers(res.users || []);
    } catch {}
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const qs = selectedWs ? `?workspaceId=${encodeURIComponent(selectedWs)}` : '';
      const res = await apiFetch(`/api/nexprojects/overview${qs}`);
      setOverview(res);
    } catch (e) {
      setError(e.message || 'Failed to load overview.');
    } finally {
      setLoading(false);
    }
  }, [selectedWs]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ filter: activeTab === 'overview' ? 'all' : activeTab });
      if (selectedWs) qs.set('workspaceId', selectedWs);
      if (searchQ.trim()) qs.set('q', searchQ.trim());
      const res = await apiFetch(`/api/nexprojects/projects?${qs.toString()}`);
      setProjects(res.projects || []);
    } catch (e) {
      setError(e.message || 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  }, [selectedWs, activeTab, searchQ]);

  useEffect(() => {
    loadWorkspaces();
    loadUsers();
  }, [loadWorkspaces, loadUsers]);

  useEffect(() => {
    if (activeTab === 'overview') {
      loadOverview();
    } else {
      loadProjects();
    }
  }, [activeTab, loadOverview, loadProjects]);

  const refreshCurrentView = async () => {
    await loadWorkspaces();
    if (activeTab === 'overview') await loadOverview();
    else await loadProjects();
  };

  const openProject = async (id, tab = 'overview') => {
    setDetailTab(tab);
    setDetailLoading(true);
    try {
      const res = await apiFetch(`/api/nexprojects/projects/${id}`);
      setDetail(res);
    } catch (e) {
      setError(e.message || 'Could not open project.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreateWorkspace = async (e) => {
    e.preventDefault();
    if (!wsForm.name.trim()) return;
    try {
      const res = await apiFetch('/api/nexprojects/workspaces', {
        method: 'POST',
        body: JSON.stringify(wsForm)
      });
      setShowNewWs(false);
      setWsForm({ name: '', description: '', type: 'team' });
      await loadWorkspaces();
      if (res.workspace?.id) setSelectedWs(res.workspace.id);
    } catch (err) {
      setError(err.message || 'Could not create workspace.');
    }
  };

  const handleCreateProject = async (e) => {
    e.preventDefault();
    if (!projForm.name.trim()) return;
    try {
      const res = await apiFetch('/api/nexprojects/projects', {
        method: 'POST',
        body: JSON.stringify({ ...projForm, workspaceId: selectedWs || undefined })
      });
      setShowNewProj(false);
      setProjForm({
        name: '', keyCode: '', category: 'software', priority: 'normal',
        visibility: 'private', status: 'planning', description: '', repoUrl: '', docsUrl: '', tags: ''
      });
      await refreshCurrentView();
      if (res.project?.id) openProject(res.project.id, 'overview');
    } catch (err) {
      setError(err.message || 'Could not create project.');
    }
  };

  const toggleStar = async (id) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${id}/star`, { method: 'POST' });
      await refreshCurrentView();
      if (detail?.project?.id === id) openProject(id, detailTab);
    } catch (err) {
      setError(err.message || 'Failed to update star.');
    }
  };

  const handleDuplicate = async (project) => {
    try {
      const res = await apiFetch(`/api/nexprojects/projects/${project.id}/duplicate`, { method: 'POST' });
      await refreshCurrentView();
      if (res.project?.id) openProject(res.project.id, 'overview');
    } catch (err) {
      setError(err.message || 'Could not duplicate project.');
    }
  };

  const handleInviteMember = async (e) => {
    e.preventDefault();
    if (!detail?.project?.id || !inviteUserId) return;
    try {
      await apiFetch(`/api/nexprojects/projects/${detail.project.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ userId: inviteUserId, role: inviteRole })
      });
      setInviteUserId('');
      openProject(detail.project.id, 'team');
    } catch (err) {
      setError(err.message || 'Could not add member.');
    }
  };

  const handleRoleChange = async (userId, role) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${detail.project.id}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role })
      });
      openProject(detail.project.id, 'team');
    } catch (err) {
      setError(err.message || 'Could not update role.');
    }
  };

  const handleRemoveMember = async (userId) => {
    try {
      await apiFetch(`/api/nexprojects/projects/${detail.project.id}/members/${userId}`, {
        method: 'DELETE'
      });
      openProject(detail.project.id, 'team');
    } catch (err) {
      setError(err.message || 'Could not remove member.');
    }
  };

  const canEdit = detail?.project?.myRole === 'owner' || detail?.project?.myRole === 'admin';
  const isOwner = detail?.project?.myRole === 'owner';

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      {/* Header Toolbar */}
      <div className="nxo-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="nx-icon-luxe is-active h-9 w-9 rounded-xl shrink-0">
            <FolderKanban className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-tight">NexProjects</h2>
              <span className="nxo-badge text-emerald-300 border-emerald-400/30 bg-emerald-500/10">v1.0 · Complete</span>
            </div>
            <p className="text-[11px] nx-text-muted truncate">
              Global overview, customizable widgets, roles & full project settings.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 nx-text-muted" />
            <select
              value={selectedWs}
              onChange={(e) => setSelectedWs(e.target.value)}
              className="nxo-input px-2.5 py-1.5 text-xs"
            >
              <option value="">All Workspaces</option>
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.projectCount ?? 0})
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={() => setShowNewWs(true)} className="nxo-btn">
            <Plus className="h-3.5 w-3.5" />
            Workspace
          </button>
          <button type="button" onClick={() => setShowNewProj(true)} className="nxo-btn nxo-btn-primary">
            <Plus className="h-3.5 w-3.5" />
            New Project
          </button>
        </div>
      </div>

      {error && (
        <div className="nxo-card px-3.5 py-2.5 text-xs text-rose-300 border-rose-400/30 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {NAV_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`nxo-nav-item inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ${activeTab === t.id ? 'is-active' : ''}`}
            >
              {t.icon && <t.icon className="h-3.5 w-3.5" />}
              {t.label}
            </button>
          ))}
        </div>
        {activeTab !== 'overview' && (
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 nx-text-muted" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Filter projects…"
              className="nxo-input pl-8 pr-3 py-1.5 text-xs w-48"
            />
          </div>
        )}
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className={detail && (detailTab === 'tasks' || detailTab === 'roadmap' || detailTab === 'integrations' || detailTab === 'analytics') ? 'hidden' : detail ? 'lg:col-span-7' : 'lg:col-span-12'}>
          {activeTab === 'overview' ? (
            <GlobalOverviewPanel
              overview={overview}
              loading={loading}
              onSelectProject={(id) => openProject(id, 'overview')}
            />
          ) : (
            <div className="nxo-card overflow-hidden">
              {loading ? (
                <div className="p-8 text-center text-xs nx-text-muted">Loading projects…</div>
              ) : projects.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <FolderKanban className="h-8 w-8 mx-auto opacity-40" />
                  <div className="text-sm font-medium">No projects in this view yet</div>
                  <p className="text-xs nx-text-muted">
                    Create a project or switch workspaces to see more items.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="nxo-table">
                    <thead>
                      <tr>
                        <th>Project</th>
                        <th>Status</th>
                        <th className="hidden sm:table-cell">Category</th>
                        <th className="hidden md:table-cell">Role</th>
                        <th className="text-right">Team</th>
                      </tr>
                    </thead>
                    <tbody>
                      {projects.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => openProject(p.id, 'overview')}
                          className={`cursor-pointer ${detail?.project?.id === p.id ? 'bg-white/[0.05]' : ''}`}
                        >
                          <td>
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleStar(p.id);
                                }}
                                className={p.starred ? 'text-amber-400' : 'nx-text-muted hover:text-amber-300'}
                                title="Toggle Star"
                              >
                                <Star className="h-3.5 w-3.5" fill={p.starred ? 'currentColor' : 'none'} />
                              </button>
                              <div className="min-w-0">
                                <div className="font-semibold text-xs truncate">{p.name}</div>
                                <div className="text-[10px] font-mono nx-text-muted">{p.keyCode}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`nxo-badge capitalize ${STATUS_BADGES[p.status] || ''}`}>
                              {p.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="hidden sm:table-cell text-[11px] nx-text-muted capitalize">
                            {p.category}
                          </td>
                          <td className="hidden md:table-cell">
                            <span className="nxo-badge capitalize">{p.myRole}</span>
                          </td>
                          <td className="text-right text-[11px] nx-text-muted">
                            {p.memberCount} <Users className="inline h-3 w-3 ml-0.5" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Project Detail Drawer */}
        {detail && (
          <div className={`${detailTab === 'tasks' || detailTab === 'roadmap' || detailTab === 'integrations' || detailTab === 'analytics' ? 'lg:col-span-12' : 'lg:col-span-5'} nxo-card-elevated p-4 space-y-3.5`}>
            {detailLoading ? (
              <div className="p-6 text-center text-xs nx-text-muted">Loading project…</div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono nxo-badge">{detail.project.keyCode}</span>
                      <span className={`nxo-badge capitalize ${STATUS_BADGES[detail.project.status] || ''}`}>
                        {detail.project.status.replace('_', ' ')}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold mt-1.5 truncate">{detail.project.name}</h3>
                    {detail.project.description && (
                      <p className="text-xs nx-text-muted mt-0.5 line-clamp-2">{detail.project.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => toggleStar(detail.project.id)} className="nxo-btn !p-1.5" title="Star">
                      <Star className="h-3.5 w-3.5" fill={detail.project.starred ? 'currentColor' : 'none'} />
                    </button>
                    {['owner', 'admin', 'developer'].includes(detail.project.myRole) && (
                      <button type="button" onClick={() => handleDuplicate(detail.project)} className="nxo-btn !p-1.5" title="Duplicate">
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button type="button" onClick={() => setDetail(null)} className="nxo-btn !p-1.5" title="Close">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Drawer Tabs */}
                <div className="flex flex-wrap gap-1 border-b border-[var(--nxo-border)] pb-2">
                  {[
                    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
                    { id: 'tasks', label: 'Tasks', icon: Columns3 },
                    { id: 'roadmap', label: 'Roadmap', icon: Flag },
                    { id: 'docs', label: 'Docs & Files', icon: FolderOpen },
                    { id: 'integrations', label: 'Integrations', icon: Plug },
                    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
                    { id: 'team', label: 'Team', icon: Users },
                    { id: 'activity', label: 'Activity', icon: Activity },
                    { id: 'settings', label: 'Settings', icon: Settings }
                  ].map((dt) => (
                    <button
                      key={dt.id}
                      type="button"
                      onClick={() => setDetailTab(dt.id)}
                      className={`nxo-nav-item inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium shrink-0 ${detailTab === dt.id ? 'is-active' : ''}`}
                    >
                      <dt.icon className="h-3 w-3" /> {dt.label}
                    </button>
                  ))}
                </div>

                {detailTab === 'overview' && (
                  <ProjectDashboardPanel
                    project={detail.project}
                    members={detail.members}
                    activity={detail.activity}
                    canEdit={canEdit}
                    onError={setError}
                  />
                )}

                {detailTab === 'tasks' && (
                  <TasksBoardPanel
                    project={detail.project}
                    members={detail.members}
                    myRole={detail.project.myRole}
                    onError={setError}
                  />
                )}

                {detailTab === 'roadmap' && (
                  <RoadmapPanel
                    project={detail.project}
                    myRole={detail.project.myRole}
                    onError={setError}
                  />
                )}

                {detailTab === 'docs' && (
                  <ProjectIntegrationsPanel
                    project={detail.project}
                    myRole={detail.project.myRole}
                    onError={setError}
                  />
                )}

                {detailTab === 'team' && (
                  <div className="space-y-2.5">
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {detail.members.map((m) => (
                        <div key={m.userId} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/15 border border-[var(--nxo-border)]">
                          <div className="min-w-0">
                            <div className="text-xs font-medium truncate">{m.displayName || m.username}</div>
                            <div className="text-[10px] nx-text-muted">@{m.username}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {canEdit && m.userId !== detail.project.ownerId ? (
                              <>
                                <select
                                  value={m.role}
                                  onChange={(e) => handleRoleChange(m.userId, e.target.value)}
                                  className="nxo-input px-1.5 py-0.5 text-[10px]"
                                >
                                  {ROLES.filter((r) => isOwner || r !== 'owner').map((r) => (
                                    <option key={r} value={r}>{r}</option>
                                  ))}
                                </select>
                                <button type="button" onClick={() => handleRemoveMember(m.userId)} className="text-rose-400 hover:text-rose-300 p-1">
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </>
                            ) : (
                              <span className="nxo-badge capitalize">{m.role}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {canEdit && (
                      <form onSubmit={handleInviteMember} className="flex gap-1.5">
                        <select
                          value={inviteUserId}
                          onChange={(e) => setInviteUserId(e.target.value)}
                          className="nxo-input px-2 py-1 text-xs flex-1 min-w-0"
                        >
                          <option value="">Invite NexEco user…</option>
                          {users
                            .filter((u) => !detail.members.some((m) => m.userId === u.id))
                            .map((u) => (
                              <option key={u.id} value={u.id}>{u.displayName} (@{u.username})</option>
                            ))}
                        </select>
                        <select
                          value={inviteRole}
                          onChange={(e) => setInviteRole(e.target.value)}
                          className="nxo-input px-2 py-1 text-xs"
                        >
                          {ROLES.filter((r) => isOwner || r !== 'owner').map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                        <button type="submit" disabled={!inviteUserId} className="nxo-btn nxo-btn-primary !px-2.5">
                          Add
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {detailTab === 'activity' && (
                  <div className="space-y-1.5 max-h-72 overflow-y-auto text-[11px]">
                    {detail.activity.length === 0 ? (
                      <div className="nx-text-muted py-4 text-center">No activity recorded yet.</div>
                    ) : (
                      detail.activity.map((a) => (
                        <div key={a.id} className="flex items-start justify-between gap-2 py-1.5 border-b border-white/[0.04]">
                          <span className="truncate"><span className="font-medium">{a.actorName || 'System'}:</span> {a.summary}</span>
                          <span className="text-[10px] nx-text-muted shrink-0">{new Date(a.createdAt).toLocaleDateString()}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {detailTab === 'settings' && (
                  <ProjectSettingsPanel
                    key={detail.project.id + (detail.project.updatedAt || '')}
                    project={detail.project}
                    canEdit={canEdit}
                    isOwner={isOwner}
                    onSaved={() => {
                      refreshCurrentView();
                      openProject(detail.project.id, 'settings');
                    }}
                    onDeleted={() => {
                      setDetail(null);
                      refreshCurrentView();
                    }}
                    onError={setError}
                  />
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Create Workspace Modal */}
      {showNewWs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form onSubmit={handleCreateWorkspace} className="nxo-card-elevated w-full max-w-md p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Create Workspace</h3>
              <button type="button" onClick={() => setShowNewWs(false)} className="nx-text-muted hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input required value={wsForm.name} onChange={(e) => setWsForm((f) => ({ ...f, name: e.target.value }))} placeholder="Workspace name" className="nxo-input w-full px-3 py-2" />
            <textarea rows={2} value={wsForm.description} onChange={(e) => setWsForm((f) => ({ ...f, description: e.target.value }))} placeholder="Short description…" className="nxo-input w-full px-3 py-2" />
            <select value={wsForm.type} onChange={(e) => setWsForm((f) => ({ ...f, type: e.target.value }))} className="nxo-input w-full px-3 py-2">
              <option value="organization">Organization</option>
              <option value="team">Team</option>
              <option value="shared">Shared Project Workspace</option>
              <option value="personal">Personal</option>
            </select>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowNewWs(false)} className="nxo-btn">Cancel</button>
              <button type="submit" className="nxo-btn nxo-btn-primary">Create Workspace</button>
            </div>
          </form>
        </div>
      )}

      {/* Create Project Modal */}
      {showNewProj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form onSubmit={handleCreateProject} className="nxo-card-elevated w-full max-w-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Create Project</h3>
              <button type="button" onClick={() => setShowNewProj(false)} className="nx-text-muted hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input required value={projForm.name} onChange={(e) => setProjForm((f) => ({ ...f, name: e.target.value }))} placeholder="Project name" className="nxo-input sm:col-span-2 px-3 py-2" />
              <input value={projForm.keyCode} onChange={(e) => setProjForm((f) => ({ ...f, keyCode: e.target.value.toUpperCase() }))} placeholder="KEY (auto)" className="nxo-input px-3 py-2 font-mono" />
            </div>
            <textarea rows={2} value={projForm.description} onChange={(e) => setProjForm((f) => ({ ...f, description: e.target.value }))} placeholder="Objectives & summary…" className="nxo-input w-full px-3 py-2" />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <select value={projForm.category} onChange={(e) => setProjForm((f) => ({ ...f, category: e.target.value }))} className="nxo-input px-2.5 py-1.5 text-xs">
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select value={projForm.priority} onChange={(e) => setProjForm((f) => ({ ...f, priority: e.target.value }))} className="nxo-input px-2.5 py-1.5 text-xs">
                <option value="low">Low Priority</option>
                <option value="normal">Normal Priority</option>
                <option value="high">High Priority</option>
                <option value="critical">Critical Priority</option>
              </select>
              <select value={projForm.visibility} onChange={(e) => setProjForm((f) => ({ ...f, visibility: e.target.value }))} className="nxo-input px-2.5 py-1.5 text-xs col-span-2 sm:col-span-1">
                <option value="private">Private</option>
                <option value="workspace">Workspace Members</option>
                <option value="public">Public</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={projForm.repoUrl} onChange={(e) => setProjForm((f) => ({ ...f, repoUrl: e.target.value }))} placeholder="Repository URL (optional)" className="nxo-input px-3 py-1.5 text-xs" />
              <input value={projForm.tags} onChange={(e) => setProjForm((f) => ({ ...f, tags: e.target.value }))} placeholder="Tags (comma-separated)" className="nxo-input px-3 py-1.5 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowNewProj(false)} className="nxo-btn">Cancel</button>
              <button type="submit" className="nxo-btn nxo-btn-primary">Create Project</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
