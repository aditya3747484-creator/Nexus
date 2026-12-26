import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Shield,
  UserPlus,
  KeyRound,
  Activity,
  Database,
  Cpu,
  RefreshCw,
  Layers,
  Power,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  Laptop,
  Tablet,
  MonitorSmartphone,
  LogIn,
  XCircle,
  LogOut,
  Users,
  Clock,
  Globe,
  Trash2,
  Sparkles,
  HardDrive,
  ShieldCheck,
  Link2,
  Unlink,
  Pencil,
  Send,
  Download,
  Megaphone,
  Pin,
  Cloud,
  Server,
  Lock,
  Eye,
  EyeOff,
  MessageSquare,
  StickyNote,
  BookmarkPlus,
  BookmarkCheck
} from 'lucide-react';
import { apiFetch, apiFetchPrimary } from '../api/client.js';
import { getSocket } from '../utils/socket.js';
import { saveSecondaryConfig } from '../utils/serverConfig.js';
import { applyRoutingModeNow, checkServerHealthNow } from '../utils/serverHealth.js';
import { APP_VERSION } from '../utils/appVersion.js';
import AdminDiagnosisPanel from './AdminDiagnosisPanel.jsx';
import NexusGuardianPanel from './NexusGuardianPanel.jsx';
import AdminB2Manager from './AdminB2Manager.jsx';

function DeviceIcon({ type = '' }) {
  const lower = type.toLowerCase();
  if (lower.includes('mobile') || lower.includes('phone')) {
    return <Smartphone className="h-4 w-4 nx-accent-text" />;
  }
  if (lower.includes('tablet')) {
    return <Tablet className="h-4 w-4 nx-accent-text" />;
  }
  return <Laptop className="h-4 w-4 nx-accent-text" />;
}

function formatDateTime(iso) {
  if (!iso) return 'Never';
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatUptime(seconds = 0) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${seconds % 60}s`;
}

export default function AdminDashboard() {
  const [subTab, setSubTab] = useState('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false); // 'overview' | 'sessions' | 'accounts' | 'activity' | 'diagnosis' | 'database'
  const [adminActivity, setAdminActivity] = useState({ users: [], logs: [] });
  const [refreshingActivity, setRefreshingActivity] = useState(false);
  const [togglingActivityId, setTogglingActivityId] = useState('');
  const [users, setUsers] = useState([]);
  const [system, setSystem] = useState(null);
  const [sessionsData, setSessionsData] = useState({ sessions: [], activeDevicesByUser: [] });
  const [loginData, setLoginData] = useState({
    loginEvents: [],
    summary: { total_24h: 0, success_24h: 0, failed_24h: 0 }
  });
  const [dbData, setDbData] = useState(null);
  const [loginFilter, setLoginFilter] = useState('all'); // 'all' | 'success' | 'failed'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cleaningAction, setCleaningAction] = useState('');
  const [backingUp, setBackingUp] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [shuttingDown, setShuttingDown] = useState(false);
  const [confirmAction, setConfirmAction] = useState('');
  const [newUserForm, setNewUserForm] = useState({ username: '', displayName: '', email: '', password: '', partnerId: '' });
  const [newPairForm, setNewPairForm] = useState({
    user1: { username: '', displayName: '', email: '', password: '' },
    user2: { username: '', displayName: '', email: '', password: '' }
  });
  const [pairSelect, setPairSelect] = useState({});
  const [editingUser, setEditingUser] = useState(null);
  const [recoveryOutput, setRecoveryOutput] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [broadcastMessage, setBroadcastMessage] = useState('A new Nexus update is ready! Tap Reload to update Web/PWA, or download the latest Android APK.');
  const [broadcastApkUrl, setBroadcastApkUrl] = useState('https://github.com/aditya3747484-creator/Nexus/releases/latest/download/Nexus-debug.apk');
  const [secondaryState, setSecondaryState] = useState(null);
  const [secUrlInput, setSecUrlInput] = useState('');
  const [secSecretInput, setSecSecretInput] = useState('');
  const [secModeInput, setSecModeInput] = useState('auto');
  const [secKeepAliveInput, setSecKeepAliveInput] = useState(true);
  const [secMaxMbInput, setSecMaxMbInput] = useState(400);
  const [savingSec, setSavingSec] = useState(false);
  const [syncingSec, setSyncingSec] = useState(false);
  const [testingSecPing, setTestingSecPing] = useState(false);
  const [secPingResult, setSecPingResult] = useState(null);
  const [testingSecFull, setTestingSecFull] = useState(false);
  const [testingFailover, setTestingFailover] = useState(false);
  const [failoverCheck, setFailoverCheck] = useState(null);
  const [secFullResult, setSecFullResult] = useState(null);
  const [restartingSec, setRestartingSec] = useState(false);
  const [shuttingDownSec, setShuttingDownSec] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [announcements, setAnnouncements] = useState([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPriority, setAnnPriority] = useState('normal');
  const [annPinned, setAnnPinned] = useState(false);
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  const [ncConfig, setNcConfig] = useState({ serverUrl: 'http://host.containers.internal:8080', username: '', appPassword: '', baseFolder: '/' });
  const [ncConfigured, setNcConfigured] = useState(false);
  const [savingNcConfig, setSavingNcConfig] = useState(false);
  const [testingNcConfig, setTestingNcConfig] = useState(false);
  const [showNcPassword, setShowNcPassword] = useState(false);
  const ncConfigInitializedRef = useRef(false);
  const [chatThreads, setChatThreads] = useState([]);
  const [selectedThreadUserId, setSelectedThreadUserId] = useState('');
  const [threadMessages, setThreadMessages] = useState([]);
  const [loadingThreadMsgs, setLoadingThreadMsgs] = useState(false);
  const [adminChatInput, setAdminChatInput] = useState('');
  const [adminChatEnquiryMode, setAdminChatEnquiryMode] = useState(false);
  const [adminChatCategory, setAdminChatCategory] = useState('feature');
  const [sendingAdminChat, setSendingAdminChat] = useState(false);
  const [adminNotes, setAdminNotes] = useState([]);
  const [newNoteForm, setNewNoteForm] = useState({ title: '', category: 'general', content: '' });
  const [savingNote, setSavingNote] = useState(false);

  const loadAll = useCallback(async (filter = loginFilter) => {
    setRefreshing(true);
    try {
      const [uRes, sRes, sessRes, loginRes, dbRes, actRes, secRes, annRes, ncRes, chatThreadsRes, notesRes] = await Promise.all([
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/system'),
        apiFetch('/api/admin/sessions'),
        apiFetch(`/api/admin/login-events?status=${encodeURIComponent(filter)}&limit=100`),
        apiFetch('/api/admin/database'),
        apiFetch('/api/admin/activity').catch(() => ({ users: [], logs: [] })),
        apiFetchPrimary('/api/admin/secondary/status').catch(() => null),
        apiFetch('/api/admin/announcements').catch(() => ({ announcements: [] })),
        apiFetch('/api/admin/nextcloud/config').catch(() => null),
        apiFetch('/api/admin-chat/threads').catch(() => ({ threads: [] })),
        apiFetch('/api/admin-chat/notes').catch(() => ({ notes: [] }))
      ]);
      setUsers(uRes.users || []);
      setSystem(sRes);
      setSessionsData({
        sessions: sessRes.sessions || [],
        activeDevicesByUser: sessRes.activeDevicesByUser || []
      });
      setLoginData({
        loginEvents: loginRes.loginEvents || [],
        summary: loginRes.summary || { total_24h: 0, success_24h: 0, failed_24h: 0 }
      });
      setDbData(dbRes);
      if (actRes) setAdminActivity(actRes);
      if (secRes?.config) {
        setSecondaryState(secRes);
        setSecUrlInput(secRes.config.secondaryUrl || '');
        setSecModeInput(secRes.config.routingMode || 'auto');
        setSecKeepAliveInput(Boolean(secRes.config.keepAliveEnabled));
        setSecMaxMbInput(Number(secRes.config.maxDbMb || 400));
        if (secRes.config.secondaryUrl) {
          saveSecondaryConfig({
            secondaryUrl: secRes.config.secondaryUrl,
            routingMode: secRes.config.routingMode || 'auto'
          });
        }
      }
      setAnnouncements(annRes.announcements || []);
      const loadedThreads = chatThreadsRes?.threads || [];
      setChatThreads(loadedThreads);
      setSelectedThreadUserId((prev) => prev || loadedThreads[0]?.id || '');
      setAdminNotes(notesRes?.notes || []);
      if (ncRes) {
        setNcConfigured(Boolean(ncRes.configured));
        if (!ncConfigInitializedRef.current) {
          ncConfigInitializedRef.current = true;
          setNcConfig((prev) => ({
            serverUrl: ncRes.serverUrl || prev.serverUrl,
            username: ncRes.username || '',
            appPassword: '',
            baseFolder: ncRes.baseFolder || '/'
          }));
        }
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loginFilter]);

  useEffect(() => {
    loadAll(loginFilter);
  }, [loadAll, loginFilter]);

  useEffect(() => {
    if (subTab !== 'accounts' && subTab !== 'overview') return;
    const id = setInterval(() => {
      loadAll(loginFilter);
    }, 8000);
    return () => clearInterval(id);
  }, [subTab, loadAll, loginFilter]);

  const handleRestartServer = async () => {
    if (restarting) return;
    setRestarting(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/restart-server', { method: 'POST' });
      setFeedback({ type: 'success', text: res.message || 'Server restarting... Reconnecting shortly.' });
      setTimeout(() => {
        setRestarting(false);
        loadAll();
      }, 5000);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
      setRestarting(false);
    }
  };

  const handleShutdownServer = async () => {
    if (shuttingDown) return;
    if (!window.confirm('Shut down Nexus server? Connected users will switch to Relay/Offline until you click Restart Server.')) {
      return;
    }
    setShuttingDown(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/shutdown-server', { method: 'POST' });
      setFeedback({ type: 'success', text: res.message || 'Nexus server shut down.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setShuttingDown(false);
    }
  };

  const handlePendriveBackup = async () => {
    if (backingUp) return;
    setBackingUp(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/admin/backup-pendrive', {
        method: 'POST',
        timeoutMs: 180000
      });
      const mb = res.sizeBytes ? ` (${(res.sizeBytes / (1024 * 1024)).toFixed(2)} MB)` : '';
      setFeedback({ type: 'success', text: `${res.message || 'Backup complete!'}${mb}` });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setBackingUp(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(newUserForm)
      });
      setNewUserForm({ username: '', displayName: '', email: '', password: '', partnerId: '' });
      setFeedback({ type: 'success', text: 'Messaging account created.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCreatePair = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/api/admin/pairs', {
        method: 'POST',
        body: JSON.stringify(newPairForm)
      });
      setNewPairForm({
        user1: { username: '', displayName: '', email: '', password: '' },
        user2: { username: '', displayName: '', email: '', password: '' }
      });
      setFeedback({ type: 'success', text: 'Connected pair of 2 accounts created!' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleLinkPair = async (userId1, userId2) => {
    if (!userId1 || !userId2) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/api/admin/pairs/link', {
        method: 'POST',
        body: JSON.stringify({ userId1, userId2 })
      });
      setPairSelect({});
      setFeedback({ type: 'success', text: 'Accounts linked into a connected pair.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleUnlinkPair = async (userId) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch('/api/admin/pairs/unlink', {
        method: 'POST',
        body: JSON.stringify({ userId })
      });
      setFeedback({ type: 'success', text: 'Pair unlinked.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleSaveEditUser = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          username: editingUser.username,
          displayName: editingUser.displayName,
          email: editingUser.email,
          password: editingUser.password || undefined
        })
      });
      setEditingUser(null);
      setFeedback({ type: 'success', text: 'Account updated.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleRemoteWipeUser = async (targetUser) => {
    if (!window.confirm(`Remotely clear ALL cache & log out @${targetUser.username} on every device?`)) return;
    try {
      const res = await apiFetch(`/api/admin/users/${targetUser.id}/remote-wipe`, { method: 'POST' });
      setNotice({
        type: 'success',
        text: `Remote cache wipe sent to @${targetUser.username} (${res.revokedSessions || 0} sessions & ${res.revokedRelay || 0} relay devices revoked).`
      });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleKillUserApp = async (targetUser) => {
    if (!window.confirm(`STOP the entire app for @${targetUser.username}? This clears cache, revokes all sessions & relay devices, and disables the account until you re-enable it.`)) return;
    try {
      const res = await apiFetch(`/api/admin/users/${targetUser.id}/kill-app`, { method: 'POST' });
      setNotice({
        type: 'success',
        text: `App stopped & wiped for @${targetUser.username} (${res.revokedSessions || 0} sessions revoked). Tap Enable anytime to restore.`
      });
      await loadAll();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleRevokeUserSessions = async (targetUser) => {
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch(`/api/admin/users/${targetUser.id}/revoke-sessions`, {
        method: 'POST'
      });
      setFeedback({
        type: 'success',
        text: `Revoked ${res.revokedCount || 0} active session(s) for @${targetUser.username}.`
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteUser = async (targetUser) => {
    if (!window.confirm(`Permanently delete @${targetUser.username} and all their messages/data? This cannot be undone.`)) {
      return;
    }
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/admin/users/${targetUser.id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', text: `@${targetUser.username} deleted.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleToggleStatus = async (targetUser) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/admin/users/${targetUser.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !targetUser.is_active })
      });
      setFeedback({
        type: 'success',
        text: `@${targetUser.username} ${!targetUser.is_active ? 'enabled' : 'disabled'}.`
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleGenerateRecoveryCode = async (targetUser) => {
    setFeedback({ type: '', text: '' });
    try {
      const data = await apiFetch(`/api/admin/users/${targetUser.id}/recovery-code`, {
        method: 'POST'
      });
      setRecoveryOutput(data);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleRevokeSession = async (sid, username) => {
    setFeedback({ type: '', text: '' });
    try {
      await apiFetch(`/api/admin/sessions/${encodeURIComponent(sid)}`, {
        method: 'DELETE'
      });
      setFeedback({ type: 'success', text: `Session revoked for @${username}.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDbCleanup = async (action) => {
    setFeedback({ type: '', text: '' });
    setCleaningAction(action);
    setConfirmAction('');
    try {
      const res = await apiFetch('/api/admin/database/cleanup', {
        method: 'POST',
        body: JSON.stringify({ action })
      });
      setFeedback({ type: 'success', text: res.message || 'Database cleanup completed.' });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setCleaningAction('');
    }
  };

  const activeSessions = sessionsData.sessions.filter((s) => !s.isRevoked);
  const revokedSessions = sessionsData.sessions.filter((s) => s.isRevoked);

  const safeCacheCount = dbData?.cleanable
    ? (dbData.cleanable.expired_or_revoked_sessions || 0) +
      (dbData.cleanable.expired_statuses || 0) +
      (dbData.cleanable.used_or_expired_tokens || 0) +
      (dbData.cleanable.finished_scheduled_messages || 0) +
      (dbData.cleanable.old_read_notifications || 0) +
      (dbData.cleanable.old_login_events || 0)
    : 0;

  useEffect(() => {
    if (!selectedThreadUserId) {
      setThreadMessages([]);
      return;
    }
    let active = true;
    setLoadingThreadMsgs(true);
    apiFetch(`/api/admin-chat/threads/${selectedThreadUserId}/messages`)
      .then((res) => {
        if (active) setThreadMessages(res.messages || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingThreadMsgs(false);
      });
    return () => {
      active = false;
    };
  }, [selectedThreadUserId]);

  const refreshAdminActivity = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setRefreshingActivity(true);
    try {
      const r = await apiFetch('/api/admin/activity');
      setAdminActivity(r || { users: [], logs: [] });
    } catch {
      // Ignore transient errors during silent poll
    } finally {
      if (!silent) setRefreshingActivity(false);
    }
  }, []);

  useEffect(() => {
    if (subTab !== 'activity') return undefined;
    refreshAdminActivity({ silent: false });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshAdminActivity({ silent: true });
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [subTab, refreshAdminActivity]);

  useEffect(() => {
    const socket = getSocket();
    const onAdminChatMsg = (msg) => {
      if (msg.userId === selectedThreadUserId) {
        setThreadMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
      apiFetch('/api/admin-chat/threads')
        .then((res) => setChatThreads(res.threads || []))
        .catch(() => {});
    };
    const onNotesUpdated = () => {
      apiFetch('/api/admin-chat/notes')
        .then((res) => setAdminNotes(res.notes || []))
        .catch(() => {});
    };
    socket.on('admin_chat:message', onAdminChatMsg);
    const onAdminActivityUpdate = (entry) => {
      if (!entry?.userId) return;
      setAdminActivity((prev) => ({
        users: (prev.users || []).map((u) => (u.id === entry.userId ? { ...u, live: entry, isOnline: true } : u)),
        logs: [
          {
            id: `live-${Date.now()}`,
            user_id: entry.userId,
            username: (prev.users || []).find((u) => u.id === entry.userId)?.username || '',
            display_name: (prev.users || []).find((u) => u.id === entry.userId)?.display_name || '',
            tab: entry.tab,
            detail: entry.detail,
            disguised: entry.disguised,
            created_at: entry.updatedAt || new Date().toISOString()
          },
          ...(prev.logs || [])
        ].slice(0, 50)
      }));
    };
    socket.on('admin_notes:updated', onNotesUpdated);
    socket.on('activity:update', onAdminActivityUpdate);
    return () => {
      socket.off('admin_chat:message', onAdminChatMsg);
      socket.off('admin_notes:updated', onNotesUpdated);
      socket.off('activity:update', onAdminActivityUpdate);
    };
  }, [selectedThreadUserId]);

  const tabGroups = [
    {
      title: 'System & Cloud',
      items: [
        { id: 'overview', label: 'Overview', icon: Activity },
        { id: 'secondary', label: 'Secondary Server', icon: Server, badge: secondaryState?.probe?.configured ? (secondaryState?.probe?.online ? 'ON' : 'OFF') : null },
        { id: 'guardian', label: 'Nexus Guardian', icon: ShieldCheck },
        { id: 'diagnosis', label: 'Diagnosis Mode', icon: HardDrive },
        { id: 'b2', label: 'Backblaze B2', icon: Cloud },
        { id: 'database', label: 'Database & Cleanup', icon: Database }
      ]
    },
    {
      title: 'People & Access',
      items: [
        { id: 'accounts', label: 'Accounts', icon: Users, badge: users.length },
        { id: 'sessions', label: 'Sessions & Logins', icon: MonitorSmartphone, badge: activeSessions.length },
        { id: 'activity', label: 'Activity Monitor', icon: Eye }
      ]
    },
    {
      title: 'Communication',
      items: [
        { id: 'announcements', label: 'Announcements', icon: Megaphone, badge: announcements.length },
        { id: 'admin-chat', label: 'Admin Chat', icon: MessageSquare },
        { id: 'notes', label: 'Notes', icon: StickyNote, badge: adminNotes.length }
      ]
    }
  ];
  const tabs = tabGroups.flatMap((g) => g.items);
  const activeTabMeta = tabs.find((t) => t.id === subTab) || tabs[0];

  if (loading && !system) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm nx-text-muted">
        Loading administration panel...
      </div>
    );
  }

  return (
    <main className="flex-1 overflow-y-auto max-w-6xl w-full mx-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5 pb-24 md:pb-8">
      {/* Header Banner */}
      <section className="rounded-2xl border nx-banner p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl nx-accent-bg flex items-center justify-center shadow-sm shrink-0">
            <Shield className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">
              Nexus Administration <span className="text-xs font-medium nx-accent-text">v{APP_VERSION}</span>
            </h1>
            <p className="text-xs nx-banner-sub truncate">
              System health, secondary failover, accounts &amp; database control
            </p>
          </div>
        </div>
        <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleShutdownServer}
            disabled={shuttingDown}
            className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-[11px] sm:text-xs font-medium transition-colors disabled:opacity-50"
          >
            <Power className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{shuttingDown ? 'Stopping...' : 'Shutdown'}</span>
          </button>
          <button
            type="button"
            onClick={handleRestartServer}
            disabled={restarting}
            className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 text-[11px] sm:text-xs font-medium transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${restarting ? 'animate-spin' : ''}`} />
            <span className="truncate">{restarting ? 'Restarting...' : 'Restart'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('nexus:open-nexeco'))}
            className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 via-sky-500 to-violet-500 text-white text-[11px] sm:text-xs font-semibold shadow-sm hover:opacity-95 transition-opacity"
            title="Open NexEco workspace directly"
          >
            <Layers className="h-3.5 w-3.5 shrink-0" />
            <span>Open NexEco</span>
          </button>
          <button
            type="button"
            onClick={() => loadAll()}
            disabled={refreshing}
            className="flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-xl border nx-card-interactive text-[11px] sm:text-xs font-medium transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {/* Mobile Section Hub Switcher */}
      <div className="md:hidden space-y-2.5">
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          className="w-full rounded-2xl border nx-card px-4 py-3 flex items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            {(() => {
              const ActiveIcon = activeTabMeta.icon;
              return <ActiveIcon className="h-4 w-4 nx-accent-text shrink-0" />;
            })()}
            <span className="text-sm font-semibold truncate">{activeTabMeta.label}</span>
          </span>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-[var(--nx-border)] bg-black/20 shrink-0">
            {mobileNavOpen ? 'Close ▴' : 'All Sections ▾'}
          </span>
        </button>

        {!mobileNavOpen && (
          <div className="grid grid-cols-4 gap-1.5">
            {['overview', 'secondary', 'accounts', 'sessions'].map((qid) => {
              const qt = tabs.find((t) => t.id === qid);
              if (!qt) return null;
              const QIcon = qt.icon;
              const isAct = subTab === qid;
              return (
                <button
                  key={qid}
                  type="button"
                  onClick={() => setSubTab(qid)}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border text-[10px] font-semibold transition-all ${
                    isAct ? 'nx-accent-bg border-transparent shadow-sm' : 'nx-card-interactive nx-text-muted'
                  }`}
                >
                  <QIcon className="h-3.5 w-3.5" />
                  <span className="truncate max-w-full">{qid === 'secondary' ? 'Secondary' : qid === 'sessions' ? 'Sessions' : qt.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {mobileNavOpen && (
          <div className="rounded-2xl border nx-card p-3.5 space-y-4">
            {tabGroups.map((group) => (
              <div key={group.title} className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider nx-text-muted px-1">
                  {group.title}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {group.items.map((tab) => {
                    const Icon = tab.icon;
                    const active = subTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setSubTab(tab.id);
                          setMobileNavOpen(false);
                        }}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-medium border transition-all min-h-[42px] ${
                          active
                            ? 'nx-accent-bg border-transparent shadow-sm'
                            : 'nx-card-interactive nx-text-muted'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{tab.label}</span>
                        </span>
                        {tab.badge != null && (
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                            active ? 'bg-white/20 text-white' : 'bg-black/25 nx-text-muted'
                          }`}>
                            {tab.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Desktop Split Layout: Left Section Sidebar + Main Content */}
      <div className="md:flex md:items-start md:gap-6">
        <aside className="hidden md:block w-60 shrink-0 sticky top-4 rounded-2xl border nx-card p-3 space-y-4">
          {tabGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider nx-text-muted px-2.5 pb-1">
                {group.title}
              </div>
              {group.items.map((tab) => {
                const Icon = tab.icon;
                const active = subTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSubTab(tab.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                      active
                        ? 'nx-accent-bg shadow-sm'
                        : 'nx-text-muted hover:bg-white/5 hover:text-[var(--nx-text)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </span>
                    {tab.badge != null && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                        active ? 'bg-white/20 text-white' : 'bg-black/25 nx-text-muted'
                      }`}>
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        <div className="flex-1 min-w-0 space-y-5">

      {feedback.text && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${
            feedback.type === 'error'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-400'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* ==================== SECONDARY SERVER TAB ==================== */}
      {subTab === 'secondary' && (
        <div className="space-y-5">
          {/* Secondary Server & 400 MB Auto-Sync Bar */}
          <div className="rounded-3xl border nx-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Server className="h-4 w-4 text-sky-400" />
                  <span>Secondary Server &amp; 400 MB Auto-Sync</span>
                </h2>
                <p className="text-xs nx-text-muted mt-0.5">
                  Keeps Render awake with 10-min pings, syncs everything to Fedora, and trims Secondary to the latest {secMaxMbInput || 400} MB.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                <span className={`col-span-2 sm:col-span-1 justify-self-start inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  !secondaryState?.probe?.configured
                    ? 'border-zinc-500/30 bg-zinc-500/10 text-zinc-400'
                    : secondaryState?.probe?.online
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-400'
                }`}>
                  {!secondaryState?.probe?.configured
                    ? 'Not Configured'
                    : secondaryState?.probe?.online
                    ? 'Secondary Online'
                    : 'Secondary Offline'}
                </span>
                <button
                  type="button"
                  disabled={shuttingDownSec || !secUrlInput.trim()}
                  onClick={async () => {
                    setShuttingDownSec(true);
                    try {
                      const r = await apiFetchPrimary('/api/admin/secondary/shutdown', { method: 'POST' });
                      setFeedback({ type: 'success', text: r.message || 'Secondary server shut down.' });
                      loadAll();
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message });
                    } finally {
                      setShuttingDownSec(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-[11px] font-semibold disabled:opacity-40"
                >
                  <Power className="h-3 w-3" />
                  <span>{shuttingDownSec ? 'Stopping...' : 'Shutdown Secondary'}</span>
                </button>
                <button
                  type="button"
                  disabled={restartingSec || !secUrlInput.trim()}
                  onClick={async () => {
                    setRestartingSec(true);
                    try {
                      const r = await apiFetchPrimary('/api/admin/secondary/restart', { method: 'POST' });
                      setFeedback({ type: 'success', text: r.message || 'Secondary server restarting...' });
                      setTimeout(() => loadAll(), 3500);
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message });
                    } finally {
                      setRestartingSec(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 text-[11px] font-semibold disabled:opacity-40"
                >
                  <RefreshCw className={`h-3 w-3 ${restartingSec ? 'animate-spin' : ''}`} />
                  <span>{restartingSec ? 'Restarting...' : 'Restart Secondary'}</span>
                </button>
              </div>
            </div>

            {(() => {
              const secMb = Number(secondaryState?.config?.lastSecondaryDbMb ?? 0);
              const capMb = Number(secMaxMbInput || 400);
              const pct = Math.min(100, Math.round((secMb / Math.max(1, capMb)) * 100));
              const barColor = pct >= 90 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-400' : 'bg-emerald-500';
              return (
                <div className="rounded-2xl border border-[var(--nx-border)] bg-black/20 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Secondary DB Usage ({secMb.toFixed(1)} MB / {capMb} MB cap)</span>
                    <span className="nx-text-muted">Fedora Primary: {Number(secondaryState?.primaryDbMb ?? 0).toFixed(1)} MB (Full History)</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${pct}%` }} />
                  </div>
                  {secondaryState?.config?.lastSyncStatus && (
                    <div className="text-[11px] nx-text-muted">
                      Last Sync: {secondaryState.config.lastSyncStatus}
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    <div className="rounded-xl border border-[var(--nx-border)] bg-black/25 px-2.5 py-2">
                      <div className="text-[10px] uppercase tracking-wider nx-text-muted">Health</div>
                      <div className={`text-xs font-semibold mt-0.5 ${
                        !secondaryState?.probe?.configured
                          ? 'text-zinc-400'
                          : secondaryState?.probe?.online
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                      }`}>
                        {!secondaryState?.probe?.configured
                          ? 'Not Configured'
                          : secondaryState?.probe?.online
                            ? 'Online'
                            : 'Offline / Sleeping'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--nx-border)] bg-black/25 px-2.5 py-2">
                      <div className="text-[10px] uppercase tracking-wider nx-text-muted">10-Min Ping</div>
                      <div className={`text-xs font-semibold mt-0.5 ${
                        secondaryState?.config?.lastPingOk === true
                          ? 'text-emerald-400'
                          : secondaryState?.config?.lastPingOk === false
                            ? 'text-rose-400'
                            : 'text-zinc-400'
                      }`}>
                        {secondaryState?.config?.lastPingOk === true
                          ? 'OK'
                          : secondaryState?.config?.lastPingOk === false
                            ? 'Failed'
                            : 'Pending'}
                        {secondaryState?.config?.lastPingAt
                          ? ` · ${new Date(secondaryState.config.lastPingAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                          : ''}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--nx-border)] bg-black/25 px-2.5 py-2">
                      <div className="text-[10px] uppercase tracking-wider nx-text-muted">Keep-Alive</div>
                      <div className="text-xs font-semibold mt-0.5">
                        {secKeepAliveInput ? 'Active (10m)' : 'Paused'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--nx-border)] bg-black/25 px-2.5 py-2">
                      <div className="text-[10px] uppercase tracking-wider nx-text-muted">Routing</div>
                      <div className="text-xs font-semibold mt-0.5 capitalize">
                        {secModeInput === 'secondary' ? 'Secondary Only' : secModeInput === 'primary' ? 'Primary Only' : 'Auto Failover'}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                type="url"
                value={secUrlInput}
                onChange={(e) => setSecUrlInput(e.target.value)}
                placeholder="Secondary URL (e.g. https://nexus-sec.onrender.com)"
                className="rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              />
              <input
                type="password"
                value={secSecretInput}
                onChange={(e) => setSecSecretInput(e.target.value)}
                placeholder={secondaryState?.config?.hasSecret ? 'Sync Secret (saved — leave blank to keep)' : 'Sync Secret'}
                className="rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              />
              <select
                value={secModeInput}
                onChange={(e) => setSecModeInput(e.target.value)}
                className="rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              >
                <option value="auto">Routing: Auto (Prefer Fedora)</option>
                <option value="primary">Routing: Primary Only (Fedora)</option>
                <option value="secondary">Routing: Secondary Only (Save PC Load)</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={secKeepAliveInput}
                  onChange={(e) => setSecKeepAliveInput(e.target.checked)}
                  className="rounded"
                />
                <span>Send 10-min keep-alive ping &amp; auto-trim at {secMaxMbInput} MB</span>
              </label>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={savingSec}
                  onClick={async () => {
                    setSavingSec(true);
                    try {
                      await apiFetchPrimary('/api/admin/secondary/config', {
                        method: 'PUT',
                        body: JSON.stringify({
                          secondaryUrl: secUrlInput,
                          syncSecret: secSecretInput || undefined,
                          routingMode: secModeInput,
                          keepAliveEnabled: secKeepAliveInput,
                          maxDbMb: secMaxMbInput
                        })
                      });
                      setSecSecretInput('');
                      applyRoutingModeNow({
                        secondaryUrl: secUrlInput,
                        routingMode: secModeInput
                      });
                      setFeedback({ type: 'success', text: 'Secondary server settings saved.' });
                      loadAll();
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message });
                    } finally {
                      setSavingSec(false);
                    }
                  }}
                  className="inline-flex items-center justify-center px-3 py-2.5 sm:py-2 rounded-xl border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] text-xs font-semibold"
                >
                  {savingSec ? 'Saving...' : 'Save Settings'}
                </button>
                <button
                  type="button"
                  disabled={testingSecPing || !secUrlInput.trim()}
                  onClick={async () => {
                    setTestingSecPing(true);
                    setSecPingResult(null);
                    try {
                      const r = await apiFetchPrimary('/api/admin/secondary/test-ping', { method: 'POST', timeoutMs: 30000 });
                      setSecPingResult(r);
                      loadAll();
                    } catch (err) {
                      setSecPingResult({ ok: false, error: err.message });
                    } finally {
                      setTestingSecPing(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl border border-sky-500/35 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 text-xs font-semibold disabled:opacity-50"
                >
                  <Activity className={`h-3.5 w-3.5 ${testingSecPing ? 'animate-pulse' : ''}`} />
                  <span>{testingSecPing ? 'Pinging...' : 'Test 10-Min Ping'}</span>
                </button>
                <button
                  type="button"
                  disabled={testingSecFull || !secUrlInput.trim()}
                  onClick={async () => {
                    setTestingSecFull(true);
                    setSecFullResult(null);
                    try {
                      const r = await apiFetchPrimary('/api/admin/secondary/test-full', { method: 'POST', timeoutMs: 30000 });
                      setSecFullResult(r);
                    } catch (err) {
                      setSecFullResult({ ok: false, error: err.message });
                    } finally {
                      setTestingSecFull(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20 text-xs font-semibold disabled:opacity-50"
                >
                  <ShieldCheck className={`h-3.5 w-3.5 ${testingSecFull ? 'animate-pulse' : ''}`} />
                  <span>{testingSecFull ? 'Testing...' : 'Test Secondary'}</span>
                </button>
                <button
                  type="button"
                  disabled={testingFailover}
                  onClick={async () => {
                    setTestingFailover(true);
                    setFailoverCheck(null);
                    try {
                      const t0 = performance.now();
                      const primaryOk = await checkServerHealthNow({ bypassCooldown: true });
                      const primaryMs = Math.round(performance.now() - t0);
                      let secOk = false;
                      let secMs = null;
                      let secDbMb = null;
                      if (secUrlInput.trim()) {
                        const s0 = performance.now();
                        const pr = await apiFetchPrimary('/api/admin/secondary/ping', { method: 'POST', timeoutMs: 15000 }).catch(() => null);
                        secMs = Math.round(performance.now() - s0);
                        secOk = Boolean(pr?.ok);
                        secDbMb = pr?.dbMb ?? null;
                      }
                      setFailoverCheck({ primaryOk, primaryMs, secOk, secMs, secDbMb, at: new Date().toLocaleTimeString() });
                    } catch (err) {
                      setFailoverCheck({ primaryOk: false, secOk: false, error: err.message, at: new Date().toLocaleTimeString() });
                    } finally {
                      setTestingFailover(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-xs font-semibold disabled:opacity-50"
                >
                  <Activity className={`h-3.5 w-3.5 ${testingFailover ? 'animate-pulse' : ''}`} />
                  <span>{testingFailover ? 'Checking...' : 'Test Failover'}</span>
                </button>
                <button
                  type="button"
                  disabled={syncingSec || !secUrlInput.trim()}
                  onClick={async () => {
                    setSyncingSec(true);
                    try {
                      const r = await apiFetchPrimary('/api/admin/secondary/sync-now', {
                        method: 'POST',
                        timeoutMs: 180000,
                        body: JSON.stringify({ forcePrune: true })
                      });
                      setFeedback({ type: 'success', text: r.statusText || 'Synced to Fedora and trimmed Secondary.' });
                      loadAll();
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message });
                    } finally {
                      setSyncingSec(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingSec ? 'animate-spin' : ''}`} />
                  <span>{syncingSec ? 'Syncing...' : 'Sync & Trim Now'}</span>
                </button>
              </div>
            </div>

            {failoverCheck && (
              <div className={`rounded-xl border px-3 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                failoverCheck.primaryOk && (!secUrlInput.trim() || failoverCheck.secOk)
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
              }`}>
                <div className="flex flex-wrap items-center gap-2">
                  {failoverCheck.primaryOk && (!secUrlInput.trim() || failoverCheck.secOk)
                    ? <CheckCircle2 className="h-4 w-4 shrink-0" />
                    : <XCircle className="h-4 w-4 shrink-0" />}
                  <span className="font-semibold">Failover Check ({failoverCheck.at}):</span>
                  <span>Primary {failoverCheck.primaryOk ? `OK (${failoverCheck.primaryMs} ms)` : 'FAIL'}</span>
                  {secUrlInput.trim() && (
                    <span>· Secondary {failoverCheck.secOk ? `OK (${failoverCheck.secMs} ms${failoverCheck.secDbMb != null ? `, DB ${Number(failoverCheck.secDbMb).toFixed(1)} MB` : ''})` : 'FAIL'}</span>
                  )}
                </div>
                {failoverCheck.error && <span className="opacity-85">{failoverCheck.error}</span>}
              </div>
            )}

            {(secPingResult || secFullResult) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                {secPingResult && (
                  <div className={`rounded-xl border px-3 py-2.5 text-xs flex items-start gap-2 ${
                    secPingResult.ok
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}>
                    {secPingResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> : <XCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {secPingResult.ok ? `10-Min Keep-Alive Ping OK (${secPingResult.latencyMs} ms)` : '10-Min Ping Failed'}
                      </div>
                      <div className="text-[11px] opacity-90">
                        {secPingResult.ok
                          ? `Neon DB: ${Number(secPingResult.dbMb ?? 0).toFixed(1)} MB · Users: ${secPingResult.usersCount ?? '?'} · Msgs: ${secPingResult.messagesCount ?? '?'}`
                          : (secPingResult.error || 'Could not reach secondary server')}
                      </div>
                    </div>
                  </div>
                )}
                {secFullResult && (
                  <div className={`rounded-xl border px-3 py-2.5 text-xs flex items-start gap-2 ${
                    secFullResult.ok
                      ? 'border-violet-500/30 bg-violet-500/10 text-violet-200'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}>
                    {secFullResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-violet-400" /> : <XCircle className="h-4 w-4 shrink-0 mt-0.5" />}
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        {secFullResult.ok ? 'Secondary Full Diagnostic Passed' : 'Secondary Diagnostic Issue'}
                      </div>
                      <div className="text-[11px] opacity-90">
                        Health: {secFullResult.healthOk ? `OK (${secFullResult.latencyMs} ms)` : 'Failed'} · Sync Secret: {secFullResult.authOk ? 'Verified' : 'Failed'} · DB: {secFullResult.dbMb != null ? `${Number(secFullResult.dbMb).toFixed(1)} MB` : '?'}
                      </div>
                      {secFullResult.error && (
                        <div className="text-[11px] text-rose-300">{secFullResult.error}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

        </div>
      )}

      {/* ==================== OVERVIEW TAB ==================== */}
      {subTab === 'overview' && system && (
        <div className="space-y-5">
          {/* Broadcast App Update & Direct APK Download */}
          <div className="rounded-3xl border nx-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  <span>Broadcast App Update &amp; APK Download</span>
                </h2>
                <p className="text-xs nx-text-muted mt-0.5">
                  Send an instant reload/update prompt to all connected Web, PWA, and Android APK clients.
                </p>
              </div>
              <a
                href={broadcastApkUrl || 'https://github.com/aditya3747484-creator/Nexus/releases/latest/download/Nexus-debug.apk'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5 text-sky-400" />
                <span>Open APK Download Page</span>
              </a>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                placeholder="Update message for users..."
                className="rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              />
              <input
                type="url"
                value={broadcastApkUrl}
                onChange={(e) => setBroadcastApkUrl(e.target.value)}
                placeholder="Direct APK download URL..."
                className="rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={sendingBroadcast || !broadcastMessage.trim()}
                onClick={async () => {
                  setSendingBroadcast(true);
                  try {
                    await apiFetch('/api/admin/broadcast-update', {
                      method: 'POST',
                      body: JSON.stringify({
                        message: broadcastMessage.trim(),
                        apkUrl: broadcastApkUrl.trim()
                      })
                    });
                    setFeedback({ type: 'success', text: 'Update alert sent to all connected Web, PWA, and APK clients!' });
                  } catch (err) {
                    setFeedback({ type: 'error', text: err.message || 'Failed to broadcast update.' });
                  } finally {
                    setSendingBroadcast(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sendingBroadcast ? 'Sending...' : 'Send Update Alert to All Clients'}</span>
              </button>
            </div>
          </div>

          {/* Quick KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border nx-card p-4 space-y-1">
              <div className="text-[11px] nx-text-muted">Active Devices</div>
              <div className="text-xl font-bold">{system.database.counts?.active_sessions ?? 0}</div>
              <div className="text-[11px] nx-accent-text">Across all accounts</div>
            </div>
            <div className="rounded-2xl border nx-card p-4 space-y-1">
              <div className="text-[11px] nx-text-muted">24h Logins</div>
              <div className="text-xl font-bold">{system.database.counts?.logins_24h ?? 0}</div>
              <div className="text-[11px] text-rose-400">
                {system.database.counts?.failed_logins_24h ?? 0} failed
              </div>
            </div>
            <div className="rounded-2xl border nx-card p-4 space-y-1">
              <div className="text-[11px] nx-text-muted">Total Messages</div>
              <div className="text-xl font-bold">{system.database.counts?.total_messages ?? 0}</div>
              <div className="text-[11px] nx-text-muted">Stored in PostgreSQL</div>
            </div>
            <div className="rounded-2xl border nx-card p-4 space-y-1">
              <div className="text-[11px] nx-text-muted">Database Size</div>
              <div className="text-xl font-bold">{system.database.sizeMb} MB</div>
              <div className="text-[11px] nx-text-muted">Latency: {system.database.latencyMs} ms</div>
            </div>
          </div>

          {/* System Health Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl border nx-card p-4 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs nx-text-muted">
                <Activity className="h-3.5 w-3.5 text-emerald-500" />
                Application
              </div>
              <div className="text-sm font-semibold">
                {system.application.status.toUpperCase()} ({system.application.nodeVersion})
              </div>
              <div className="text-xs nx-text-muted">
                Uptime: {formatUptime(system.application.uptimeSeconds)} · RSS: {system.application.processMemoryMb} MB
              </div>
            </div>

            <div className="rounded-2xl border nx-card p-4 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs nx-text-muted">
                <Database className="h-3.5 w-3.5 text-sky-500" />
                PostgreSQL
              </div>
              <div className="text-sm font-semibold">
                {system.database.connected ? `Connected (${system.database.latencyMs} ms)` : 'Disconnected'}
              </div>
              <div className="text-xs nx-text-muted">
                Size: {system.database.sizeMb} MB · Users: {system.database.counts?.messaging_users ?? 0}/2
              </div>
            </div>

            <div className="rounded-2xl border nx-card p-4 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs nx-text-muted">
                <Cpu className="h-3.5 w-3.5 text-amber-500" />
                Container Host
              </div>
              <div className="text-sm font-semibold">
                RAM: {system.server.memoryUsedPercent}% of {system.server.totalMemoryGb} GB
              </div>
              <div className="text-xs nx-text-muted">
                Load avg: {system.server.loadAvg.join(', ')}
              </div>
            </div>
          </div>

          {/* Active Devices Per Account */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MonitorSmartphone className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">Active Devices per Account</h2>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('sessions')}
                className="text-xs nx-accent-text hover:underline"
              >
                Inspect all sessions →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(system.activeDevicesByUser || []).map((entry) => (
                <div
                  key={entry.user_id}
                  className="rounded-xl border nx-subtle p-3.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{entry.display_name}</div>
                    <div className="text-xs nx-text-muted truncate">
                      @{entry.username} · {entry.role}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold nx-accent-pill shrink-0">
                    {entry.active_devices} {entry.active_devices === 1 ? 'device' : 'devices'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Recent Audit Logs */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 nx-accent-text" />
              <h2 className="text-sm font-semibold">Recent Admin &amp; System Audit Logs</h2>
            </div>
            {(system.auditLogs || []).length === 0 ? (
              <p className="text-xs nx-text-muted">No audit events recorded yet.</p>
            ) : (
              <div className="divide-y divide-[var(--nx-border)]">
                {system.auditLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded-md nx-subtle font-mono text-[10px]">
                        {log.actor_type}
                      </span>
                      <span className="font-medium truncate">{log.action}</span>
                      {log.target_type && (
                        <span className="nx-text-muted">({log.target_type})</span>
                      )}
                    </div>
                    <div className="nx-text-muted text-[11px] flex items-center gap-2">
                      {log.ip_approx && <span>{log.ip_approx}</span>}
                      <span>· {formatDateTime(log.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== SESSIONS & LOGINS TAB ==================== */}
      {subTab === 'sessions' && (
        <div className="space-y-5">
          {/* Active Devices Summary Bar */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MonitorSmartphone className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">
                  Active Devices ({activeSessions.length} total online/valid)
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sessionsData.activeDevicesByUser.map((u) => (
                  <span
                    key={u.user_id}
                    className="text-[11px] px-2.5 py-1 rounded-full nx-accent-pill font-medium"
                  >
                    @{u.username}: {u.active_count} active
                  </span>
                ))}
              </div>
            </div>

            {activeSessions.length === 0 ? (
              <p className="text-xs nx-text-muted">No active sessions found.</p>
            ) : (
              <div className="divide-y divide-[var(--nx-border)]">
                {activeSessions.map((s) => (
                  <div key={s.id} className="py-3.5 flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="p-2.5 rounded-xl nx-subtle shrink-0">
                        <DeviceIcon type={s.deviceType} />
                      </div>
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                          <span>
                            {s.displayName} <span className="text-xs nx-text-muted">(@{s.username})</span>
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full nx-subtle nx-text-muted uppercase">
                            {s.role}
                          </span>
                          {s.isCurrent && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-medium">
                              Current session
                            </span>
                          )}
                        </div>
                        <div className="text-xs nx-text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            <strong className="text-[var(--nx-text)]">{s.deviceType}</strong> · {s.browserName}
                          </span>
                          <span>OS: <strong className="text-[var(--nx-text)]">{s.osName}</strong></span>
                          <span className="inline-flex items-center gap-1">
                            <Globe className="h-3 w-3" /> {s.ipApprox}
                          </span>
                        </div>
                        <div className="text-[11px] nx-text-muted">
                          Signed in {formatDateTime(s.createdAt)} · Last active {formatDateTime(s.lastActiveAt)} · Expires {formatDateTime(s.expiresAt)}
                        </div>
                        {s.userAgent && (
                          <div className="text-[10px] font-mono nx-text-muted break-all opacity-80 pt-0.5">
                            UA: {s.userAgent}
                          </div>
                        )}
                      </div>
                    </div>

                    {!s.isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.id, s.username)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 text-xs text-rose-400 hover:bg-rose-500/10 shrink-0 transition-colors"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {revokedSessions.length > 0 && (
              <details className="pt-2">
                <summary className="text-xs nx-text-muted cursor-pointer hover:underline">
                  Show {revokedSessions.length} recently revoked session(s)
                </summary>
                <div className="mt-2 divide-y divide-[var(--nx-border)] opacity-75">
                  {revokedSessions.map((s) => (
                    <div key={s.id} className="py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-medium">@{s.username}</span> · {s.deviceType} · {s.osName} · {s.browserName} · {s.ipApprox}
                      </div>
                      <span className="text-[11px] nx-text-muted">
                        Last active {formatDateTime(s.lastActiveAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </section>

          {/* All Login Attempts (Success & Failed) */}
          <section className="rounded-2xl border nx-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <LogIn className="h-4 w-4 nx-accent-text" />
                  <h2 className="text-sm font-semibold">All Login Attempts (Success &amp; Failed)</h2>
                </div>
                <p className="text-[11px] nx-text-muted mt-0.5">
                  Last 24h: {loginData.summary.total_24h} total ·{' '}
                  <span className="text-emerald-400">{loginData.summary.success_24h} succeeded</span> ·{' '}
                  <span className="text-rose-400">{loginData.summary.failed_24h} failed</span>
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'success', label: 'Success' },
                  { id: 'failed', label: 'Failed' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLoginFilter(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      loginFilter === opt.id
                        ? 'nx-accent-bg border-transparent'
                        : 'nx-card-interactive nx-text-muted'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {loginData.loginEvents.length === 0 ? (
              <p className="text-xs nx-text-muted">No login attempts match this filter.</p>
            ) : (
              <div className="divide-y divide-[var(--nx-border)]">
                {loginData.loginEvents.map((ev) => (
                  <div key={ev.id} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {ev.success ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-medium">
                          <span>@{ev.username_attempted}</span>
                          {ev.matched_display_name ? (
                            <span className="nx-text-muted font-normal">
                              ({ev.matched_display_name} · {ev.matched_role})
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400">
                              Unknown username
                            </span>
                          )}
                          {ev.success ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
                              Signed in
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400">
                              Failed: {ev.failure_reason || 'Denied'}
                            </span>
                          )}
                        </div>
                        <div className="nx-text-muted flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span>{ev.device_type || 'Unknown device'}</span>
                          <span>OS: {ev.os_name || 'Unknown OS'}</span>
                          <span>Browser: {ev.browser_name || 'Unknown browser'}</span>
                          <span>IP: {ev.ip_approx || 'Unknown'}</span>
                        </div>
                        {ev.user_agent && (
                          <div className="text-[10px] font-mono nx-text-muted break-all opacity-75">
                            UA: {ev.user_agent}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] nx-text-muted shrink-0">
                      {formatDateTime(ev.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== ACCOUNTS TAB ==================== */}
      {subTab === 'accounts' && (() => {
        const messagingUsers = users.filter((u) => u.role === 'user');
        const adminUsers = users.filter((u) => u.role === 'admin');
        const userById = new Map(messagingUsers.map((u) => [u.id, u]));
        const seenPairKeys = new Set();
        const pairs = [];
        const unpaired = [];

        for (const u of messagingUsers) {
          if (u.partner_id && userById.has(u.partner_id)) {
            const key = [u.id, u.partner_id].sort().join(':');
            if (!seenPairKeys.has(key)) {
              seenPairKeys.add(key);
              pairs.push([u, userById.get(u.partner_id)]);
            }
          } else {
            unpaired.push(u);
          }
        }

        const renderUserRow = (u) => (
          <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-medium flex flex-wrap items-center gap-2">
                <span>{u.display_name}</span>
                <span className="text-xs nx-text-muted">(@{u.username})</span>
                <span className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium ${u.is_online ? 'bg-emerald-500/15 text-emerald-500' : 'bg-zinc-500/15 nx-text-muted'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${u.is_online ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-400'}`} />
                  {u.is_online ? 'Online' : 'Offline'}
                </span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${u.is_active ? 'bg-sky-500/15 text-sky-500' : 'bg-rose-500/15 text-rose-500'}`}>
                  {u.is_active ? 'Active' : 'Disabled'}
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full nx-accent-pill font-medium">
                  {u.active_device_count ?? 0} {(u.active_device_count ?? 0) === 1 ? 'device' : 'devices'}
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full nx-subtle font-medium">
                  {u.message_count ?? 0} msgs
                </span>
              </div>
              <div className="text-xs nx-text-muted">
                {u.email ? `${u.email} · ` : ''}Last seen: {formatDateTime(u.last_seen_at)}
              </div>
            </div>

            {u.role === 'user' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const nextAllowed = !u.activityAllowed;
                    try {
                      await apiFetch(`/api/admin/users/${u.id}/activity-access`, {
                        method: 'PATCH',
                        body: JSON.stringify({ allowed: nextAllowed })
                      });
                      setFeedback({
                        type: 'success',
                        text: `Activity Tab ${nextAllowed ? 'enabled' : 'disabled'} for @${u.username}.`
                      });
                      await loadAll();
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message });
                    }
                  }}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium ${
                    u.activityAllowed
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-400'
                      : 'nx-card-interactive nx-text-muted'
                  }`}
                  title="Allow this user to see the partner Activity tab"
                >
                  {u.activityAllowed ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  <span>{u.activityAllowed ? 'Activity: On' : 'Activity: Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const nextAllowed = !u.nexecoAllowed;
                    try {
                      await apiFetch(`/api/admin/users/${u.id}/nexeco-access`, {
                        method: 'PATCH',
                        body: JSON.stringify({ allowed: nextAllowed })
                      });
                      setFeedback({
                        type: 'success',
                        text: `NexEco ${nextAllowed ? 'enabled' : 'disabled'} for @${u.username}.`
                      });
                      await loadAll();
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message });
                    }
                  }}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium ${
                    u.nexecoAllowed
                      ? 'border-violet-500/40 bg-violet-500/15 text-violet-400'
                      : 'nx-card-interactive nx-text-muted'
                  }`}
                  title="Allow or block this user from opening NexEco"
                >
                  <Layers className="h-3 w-3" />
                  <span>{u.nexecoAllowed ? 'NexEco: On' : 'NexEco: Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingUser({
                      id: u.id,
                      username: u.username,
                      displayName: u.display_name,
                      email: u.email || '',
                      password: ''
                    })
                  }
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border nx-card-interactive text-xs font-medium"
                >
                  <Pencil className="h-3 w-3" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateRecoveryCode(u)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border nx-card-interactive text-xs font-medium"
                >
                  <KeyRound className="h-3 w-3" />
                  Recovery
                </button>
                <button
                  type="button"
                  onClick={() => handleRevokeUserSessions(u)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border nx-card-interactive text-xs font-medium"
                >
                  <LogOut className="h-3 w-3" />
                  Revoke Sessions
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoteWipeUser(u)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 text-xs font-semibold"
                  title="Remotely clear all local cache, IndexedDB & log out all devices"
                >
                  Clear Cache
                </button>
                {u.is_active && (
                  <button
                    type="button"
                    onClick={() => handleKillUserApp(u)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 text-xs font-semibold"
                    title="1-Click Kill Switch: wipe cache, revoke all sessions & disable account"
                  >
                    Stop App
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleStatus(u)}
                  className="px-2.5 py-1.5 rounded-xl border nx-card-interactive text-xs font-medium"
                >
                  {u.is_active ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteUser(u)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-xs font-medium"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </div>
            )}
          </div>
        );

        return (
          <div className="space-y-5">
            {/* Nextcloud Server Configuration */}
            <section className="rounded-2xl border nx-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <Cloud className="h-4 w-4 text-sky-400" />
                    <span>Nextcloud Integration</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ncConfigured ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'}`}>
                      {ncConfigured ? 'Connected' : 'Not Configured'}
                    </span>
                  </h2>
                  <p className="text-xs nx-text-muted mt-0.5">
                    Connect your Nextcloud WebDAV server below and choose which pairs are allowed to access it.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium nx-text-muted">Server URL</label>
                  <input
                    type="url"
                    name="nc_server_url"
                    autoComplete="off"
                    value={ncConfig.serverUrl}
                    onChange={(e) => setNcConfig((c) => ({ ...c, serverUrl: e.target.value }))}
                    placeholder="http://host.containers.internal:8080"
                    className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium nx-text-muted">Nextcloud Username</label>
                  <input
                    type="text"
                    name="nc_username"
                    autoComplete="off"
                    value={ncConfig.username}
                    onChange={(e) => setNcConfig((c) => ({ ...c, username: e.target.value }))}
                    placeholder="e.g. aditya"
                    className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium nx-text-muted">App Password</label>
                  <div className="relative">
                    <input
                      type={showNcPassword ? 'text' : 'password'}
                      name="nc_app_password"
                      autoComplete="new-password"
                      value={ncConfig.appPassword}
                      onChange={(e) => setNcConfig((c) => ({ ...c, appPassword: e.target.value }))}
                      placeholder={ncConfigured ? 'Saved (enter to replace)' : 'Nextcloud app password'}
                      className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 pr-8 text-xs outline-none focus:border-[var(--nx-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNcPassword((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 nx-text-muted hover:text-[var(--nx-text)]"
                      aria-label={showNcPassword ? 'Hide password' : 'Show password'}
                    >
                      {showNcPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium nx-text-muted">Base Folder</label>
                  <input
                    type="text"
                    name="nc_base_folder"
                    autoComplete="off"
                    value={ncConfig.baseFolder}
                    onChange={(e) => setNcConfig((c) => ({ ...c, baseFolder: e.target.value }))}
                    placeholder="Base folder (e.g. /)"
                    className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={testingNcConfig || savingNcConfig || !ncConfig.serverUrl.trim() || !ncConfig.username.trim()}
                  onClick={async () => {
                    setTestingNcConfig(true);
                    setFeedback({ type: '', text: '' });
                    try {
                      const res = await apiFetch('/api/admin/nextcloud/test', {
                        method: 'POST',
                        body: JSON.stringify(ncConfig)
                      });
                      setFeedback({ type: 'success', text: res.message || 'Nextcloud connection succeeded!' });
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message || 'Nextcloud test failed.' });
                    } finally {
                      setTestingNcConfig(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border nx-card-interactive text-xs font-semibold disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testingNcConfig ? 'animate-spin' : ''}`} />
                  <span>{testingNcConfig ? 'Testing...' : 'Test Connection'}</span>
                </button>
                <button
                  type="button"
                  disabled={savingNcConfig || testingNcConfig || !ncConfig.serverUrl.trim() || !ncConfig.username.trim()}
                  onClick={async () => {
                    setSavingNcConfig(true);
                    setFeedback({ type: '', text: '' });
                    try {
                      await apiFetch('/api/admin/nextcloud/config', {
                        method: 'PUT',
                        body: JSON.stringify(ncConfig)
                      });
                      setNcConfigured(true);
                      setNcConfig((c) => ({ ...c, appPassword: '' }));
                      setFeedback({ type: 'success', text: 'Nextcloud connected and saved!' });
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message || 'Failed to connect Nextcloud.' });
                    } finally {
                      setSavingNcConfig(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50"
                >
                  <Cloud className="h-3.5 w-3.5" />
                  <span>{savingNcConfig ? 'Saving...' : 'Save & Connect Nextcloud'}</span>
                </button>
              </div>

              {/* Quick Pair Access Permissions */}
              <div className="pt-3 border-t border-[var(--nx-border)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Pair Nextcloud Access</span>
                  <span className="text-[11px] nx-text-muted">Grant or revoke Nextcloud for each pair</span>
                </div>
                {pairs.length === 0 ? (
                  <p className="text-xs nx-text-muted">No connected pairs yet. Pair two accounts below to grant Nextcloud access.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pairs.map(([a, b], idx) => {
                      const bothAllowed = Boolean(a.nextcloudAllowed && b.nextcloudAllowed);
                      return (
                        <div
                          key={`nc-pair-${a.id}-${b.id}`}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--nx-border)] bg-black/15 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">
                              Pair #{idx + 1}: @{a.username} ↔ @{b.username}
                            </div>
                            <div className="text-[10px] nx-text-muted">
                              {bothAllowed ? 'Allowed to browse & upload' : 'Blocked by Admin'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              const nextAllowed = !bothAllowed;
                              try {
                                await apiFetch(`/api/admin/users/${a.id}/nextcloud-access`, {
                                  method: 'POST',
                                  body: JSON.stringify({ allowed: nextAllowed, applyToPartner: true })
                                });
                                setFeedback({
                                  type: 'success',
                                  text: `Nextcloud ${nextAllowed ? 'enabled' : 'blocked'} for @${a.username} ↔ @${b.username}.`
                                });
                                await loadAll();
                              } catch (err) {
                                setFeedback({ type: 'error', text: err.message });
                              }
                            }}
                            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                              bothAllowed
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                                : 'border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
                            }`}
                          >
                            {bothAllowed ? <Cloud className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                            <span>{bothAllowed ? 'Allowed' : 'Blocked'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Connected Pairs */}
            <section className="rounded-2xl border nx-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 nx-accent-text" />
                  <h2 className="text-sm font-semibold">
                    Connected Pairs ({pairs.length} {pairs.length === 1 ? 'Pair' : 'Pairs'} · {messagingUsers.length} Messaging Accounts)
                  </h2>
                </div>
                <span className="text-[11px] nx-text-muted">Each pair is 100% isolated (chat, space, games, soundboard, sync)</span>
              </div>

              {pairs.length === 0 ? (
                <p className="text-xs nx-text-muted py-2">No connected pairs yet. Create a pair below.</p>
              ) : (
                <div className="space-y-3">
                  {pairs.map(([a, b], idx) => (
                    <div key={`${a.id}-${b.id}`} className="rounded-xl border border-[var(--nx-border)] p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--nx-border)]">
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <span className="px-2 py-0.5 rounded-full nx-accent-pill">Pair #{idx + 1}</span>
                          <span>@{a.username} ↔ @{b.username}</span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={async () => {
                              const nextAllowed = !(a.nextcloudAllowed && b.nextcloudAllowed);
                              try {
                                await apiFetch(`/api/admin/users/${a.id}/nextcloud-access`, {
                                  method: 'POST',
                                  body: JSON.stringify({ allowed: nextAllowed, applyToPartner: true })
                                });
                                setFeedback({
                                  type: 'success',
                                  text: `Nextcloud ${nextAllowed ? 'enabled' : 'blocked'} for @${a.username} ↔ @${b.username}.`
                                });
                                await loadAll();
                              } catch (err) {
                                setFeedback({ type: 'error', text: err.message });
                              }
                            }}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium ${
                              a.nextcloudAllowed && b.nextcloudAllowed
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                                : 'border-zinc-500/30 nx-text-muted hover:border-[var(--nx-accent)]'
                            }`}
                          >
                            {a.nextcloudAllowed && b.nextcloudAllowed ? (
                              <Cloud className="h-3 w-3" />
                            ) : (
                              <Lock className="h-3 w-3" />
                            )}
                            <span>{a.nextcloudAllowed && b.nextcloudAllowed ? 'Nextcloud: Allowed' : 'Nextcloud: Blocked'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnlinkPair(a.id)}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg border nx-card-interactive text-xs font-medium"
                          >
                            <Unlink className="h-3 w-3" />
                            Unpair
                          </button>
                        </div>
                      </div>
                      <div className="divide-y divide-[var(--nx-border)]">
                        {renderUserRow(a)}
                        {renderUserRow(b)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Unpaired Users */}
              {unpaired.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2">
                  <h3 className="text-xs font-semibold text-amber-500">Unpaired Messaging Accounts ({unpaired.length})</h3>
                  <div className="divide-y divide-[var(--nx-border)]">
                    {unpaired.map((u) => {
                      const candidates = unpaired.filter((c) => c.id !== u.id);
                      return (
                        <div key={u.id} className="space-y-2">
                          {renderUserRow(u)}
                          {candidates.length > 0 && (
                            <div className="pb-2 flex flex-wrap items-center gap-2">
                              <select
                                value={pairSelect[u.id] || ''}
                                onChange={(e) => setPairSelect((prev) => ({ ...prev, [u.id]: e.target.value }))}
                                className="rounded-xl border nx-subtle px-3 py-1.5 text-xs"
                              >
                                <option value="">Select partner to connect...</option>
                                {candidates.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.display_name} (@{c.username})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!pairSelect[u.id]}
                                onClick={() => handleLinkPair(u.id, pairSelect[u.id])}
                                className="flex items-center gap-1 px-3 py-1.5 rounded-xl nx-accent-bg text-xs font-medium disabled:opacity-40"
                              >
                                <Link2 className="h-3.5 w-3.5" />
                                Connect Pair
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Admin Account */}
              {adminUsers.length > 0 && (
                <div className="pt-2 border-t border-[var(--nx-border)]">
                  <p className="text-[11px] font-semibold uppercase tracking-wider nx-text-muted mb-1">Administrator</p>
                  <div className="divide-y divide-[var(--nx-border)]">
                    {adminUsers.map(renderUserRow)}
                  </div>
                </div>
              )}

              {recoveryOutput && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1">
                  <p className="font-medium">One-time recovery code for @{recoveryOutput.username}:</p>
                  <p className="font-mono text-sm font-semibold tracking-wider">{recoveryOutput.recoveryCode}</p>
                  <p className="nx-text-muted">{recoveryOutput.note}</p>
                </div>
              )}
            </section>

            {/* Edit Account Modal / Inline Card */}
            {editingUser && (
              <section className="rounded-2xl border border-[var(--nx-accent)] nx-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Pencil className="h-4 w-4 nx-accent-text" />
                    <h2 className="text-sm font-semibold">Edit Account (@{editingUser.username})</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="text-xs nx-text-muted hover:underline"
                  >
                    Cancel
                  </button>
                </div>
                <form onSubmit={handleSaveEditUser} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Username"
                    value={editingUser.username}
                    onChange={(e) => setEditingUser({ ...editingUser, username: e.target.value })}
                    className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Display name"
                    value={editingUser.displayName}
                    onChange={(e) => setEditingUser({ ...editingUser, displayName: e.target.value })}
                    className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    placeholder="Email (optional)"
                    value={editingUser.email}
                    onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                    className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    minLength={10}
                    placeholder="New password (leave blank to keep)"
                    value={editingUser.password}
                    onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                    className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 rounded-xl nx-accent-bg py-2.5 text-sm font-medium hover:opacity-95 transition-opacity"
                  >
                    Save Changes
                  </button>
                </form>
              </section>
            )}

            {/* Create Connected Pair (2 Accounts) */}
            <section className="rounded-2xl border nx-card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">Create New Connected Pair (2 Accounts)</h2>
              </div>
              <p className="text-xs nx-text-muted">
                Creates two new accounts connected exclusively to each other with their own separate chat, Together space, games, soundboard, and sync.
              </p>
              <form onSubmit={handleCreatePair} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-[var(--nx-border)] p-3.5 space-y-2.5">
                    <p className="text-xs font-semibold nx-accent-text">Account 1</p>
                    <input
                      type="text"
                      required
                      placeholder="Username"
                      value={newPairForm.user1.username}
                      onChange={(e) =>
                        setNewPairForm({ ...newPairForm, user1: { ...newPairForm.user1, username: e.target.value } })
                      }
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Display name"
                      value={newPairForm.user1.displayName}
                      onChange={(e) =>
                        setNewPairForm({ ...newPairForm, user1: { ...newPairForm.user1, displayName: e.target.value } })
                      }
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm"
                    />
                    <input
                      type="email"
                      placeholder="Email (optional)"
                      value={newPairForm.user1.email}
                      onChange={(e) =>
                        setNewPairForm({ ...newPairForm, user1: { ...newPairForm.user1, email: e.target.value } })
                      }
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm"
                    />
                    <input
                      type="password"
                      required
                      minLength={10}
                      placeholder="Password (min 10 chars)"
                      value={newPairForm.user1.password}
                      onChange={(e) =>
                        setNewPairForm({ ...newPairForm, user1: { ...newPairForm.user1, password: e.target.value } })
                      }
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm"
                    />
                  </div>

                  <div className="rounded-xl border border-[var(--nx-border)] p-3.5 space-y-2.5">
                    <p className="text-xs font-semibold nx-accent-text">Account 2</p>
                    <input
                      type="text"
                      required
                      placeholder="Username"
                      value={newPairForm.user2.username}
                      onChange={(e) =>
                        setNewPairForm({ ...newPairForm, user2: { ...newPairForm.user2, username: e.target.value } })
                      }
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Display name"
                      value={newPairForm.user2.displayName}
                      onChange={(e) =>
                        setNewPairForm({ ...newPairForm, user2: { ...newPairForm.user2, displayName: e.target.value } })
                      }
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm"
                    />
                    <input
                      type="email"
                      placeholder="Email (optional)"
                      value={newPairForm.user2.email}
                      onChange={(e) =>
                        setNewPairForm({ ...newPairForm, user2: { ...newPairForm.user2, email: e.target.value } })
                      }
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm"
                    />
                    <input
                      type="password"
                      required
                      minLength={10}
                      placeholder="Password (min 10 chars)"
                      value={newPairForm.user2.password}
                      onChange={(e) =>
                        setNewPairForm({ ...newPairForm, user2: { ...newPairForm.user2, password: e.target.value } })
                      }
                      className="w-full rounded-xl border nx-subtle px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl nx-accent-bg py-2.5 text-sm font-medium hover:opacity-95 transition-opacity"
                >
                  Create &amp; Connect Both Accounts
                </button>
              </form>
            </section>

            {/* Create Single Account */}
            <section className="rounded-2xl border nx-card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">Create Single Account</h2>
              </div>
              <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Username"
                  value={newUserForm.username}
                  onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })}
                  className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Display name"
                  value={newUserForm.displayName}
                  onChange={(e) => setNewUserForm({ ...newUserForm, displayName: e.target.value })}
                  className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={newUserForm.email}
                  onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                  className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={10}
                  placeholder="Password (min 10 chars)"
                  value={newUserForm.password}
                  onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                  className="rounded-xl border nx-subtle px-3 py-2 text-sm"
                />
                {unpaired.length > 0 && (
                  <select
                    value={newUserForm.partnerId}
                    onChange={(e) => setNewUserForm({ ...newUserForm, partnerId: e.target.value })}
                    className="sm:col-span-2 rounded-xl border nx-subtle px-3 py-2 text-sm"
                  >
                    <option value="">Leave unpaired for now</option>
                    {unpaired.map((u) => (
                      <option key={u.id} value={u.id}>
                        Pair immediately with {u.display_name} (@{u.username})
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="submit"
                  className="sm:col-span-2 rounded-xl nx-accent-bg py-2.5 text-sm font-medium hover:opacity-95 transition-opacity"
                >
                  Create Single Account
                </button>
              </form>
            </section>
          </div>
        );
      })()}

      {/* ==================== DATABASE & CLEANUP TAB ==================== */}
      {subTab === 'database' && dbData && (
        <div className="space-y-5">
          {/* One-Click Pendrive Backup */}
          <div className="rounded-2xl border border-[var(--nx-accent)] bg-[var(--nx-accent-soft)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <HardDrive className="h-4 w-4 nx-accent-text" />
                <span>One-Click Pendrive Backup (clickmeuqt)</span>
              </div>
              <p className="text-xs nx-text-muted">
                Saves the entire Nexus project, .env secrets &amp; PostgreSQL database to <span className="font-mono">clickmeuqt/dont touch this/</span>.
              </p>
            </div>
            <button
              type="button"
              disabled={backingUp}
              onClick={handlePendriveBackup}
              className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold disabled:opacity-50"
            >
              {backingUp ? 'Backing up to pendrive...' : 'Back Up to Pendrive Now'}
            </button>
          </div>
          {/* Safety Guarantee */}
          <div className="rounded-2xl border nx-card p-4 flex items-start gap-3 text-xs">
            <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
            <p className="nx-text-muted leading-relaxed">
              <strong className="text-[var(--nx-text)]">System-Safe Cleanup:</strong> These actions never delete user accounts, settings, active sessions, memories, journal entries, music tracks, games, or Jellyfin config. Database size:{' '}
              <strong className="text-[var(--nx-text)]">{dbData.databaseSizeMb} MB</strong>.
            </p>
          </div>

          {/* One-Click Safe Cache Cleanup + VACUUM */}
          <section className="rounded-2xl border nx-card p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 nx-accent-text" />
                <h2 className="text-sm font-semibold">One-Click Safe Cache Cleanup</h2>
              </div>
              <p className="text-xs nx-text-muted">
                Clears {safeCacheCount} unnecessary item(s): expired/revoked sessions, expired 24h statuses, used recovery tokens, sent scheduled entries, read alerts (14d+), and old login events (30d+).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(cleaningAction)}
                onClick={() => handleDbCleanup('safe_cache')}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-medium disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {cleaningAction === 'safe_cache' ? 'Cleaning...' : `Clear Cache (${safeCacheCount})`}
              </button>
              <button
                type="button"
                disabled={Boolean(cleaningAction)}
                onClick={() => handleDbCleanup('vacuum')}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border nx-card-interactive text-xs font-medium disabled:opacity-60"
              >
                <HardDrive className="h-3.5 w-3.5" />
                {cleaningAction === 'vacuum' ? 'Optimizing...' : 'Reclaim Space (VACUUM)'}
              </button>
            </div>
          </section>

          {/* Targeted Cleanup Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              {
                action: 'expired_sessions',
                title: 'Expired & Revoked Sessions',
                desc: 'Removes stale session rows while keeping every active device signed in.',
                count: dbData.cleanable?.expired_or_revoked_sessions ?? 0,
                warn: false
              },
              {
                action: 'expired_statuses',
                title: 'Expired 24h Statuses',
                desc: 'Removes 24-hour stories that have already expired.',
                count: dbData.cleanable?.expired_statuses ?? 0,
                warn: false
              },
              {
                action: 'old_logs',
                title: 'Old Logs & Read Alerts',
                desc: 'Clears login logs (30d+), read alerts (14d+), and audit logs (60d+).',
                count:
                  (dbData.cleanable?.old_login_events || 0) +
                  (dbData.cleanable?.old_read_notifications || 0) +
                  (dbData.cleanable?.old_audit_logs || 0),
                warn: false
              },
              {
                action: 'deleted_messages',
                title: 'Soft-Deleted Chat Messages',
                desc: 'Permanently purges messages already deleted in chat (and their attachments).',
                count: dbData.cleanable?.soft_deleted_messages ?? 0,
                warn: false
              },
              {
                action: 'old_messages_90d',
                title: 'Old Messages (90+ days)',
                desc: 'Clears chat messages older than 90 days to free database space.',
                count: dbData.cleanable?.old_messages_90d ?? 0,
                warn: true
              },
              {
                action: 'old_messages_30d',
                title: 'Old Messages (30+ days)',
                desc: 'Clears chat messages older than 30 days (keeps the last 30 days intact).',
                count: dbData.cleanable?.old_messages_30d ?? 0,
                warn: true
              }
            ].map((item) => {
              const isConfirming = confirmAction === item.action;
              return (
                <div key={item.action} className="rounded-2xl border nx-card p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">{item.title}</h3>
                      <span className="text-[11px] px-2 py-0.5 rounded-full nx-accent-pill font-medium">
                        {item.count} rows
                      </span>
                    </div>
                    <p className="text-xs nx-text-muted">{item.desc}</p>
                  </div>

                  {item.warn && !isConfirming ? (
                    <button
                      type="button"
                      disabled={item.count === 0 || Boolean(cleaningAction)}
                      onClick={() => setConfirmAction(item.action)}
                      className="self-start px-3 py-1.5 rounded-xl border border-rose-500/30 text-xs text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
                    >
                      Clear {item.count} message(s)...
                    </button>
                  ) : isConfirming ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(cleaningAction)}
                        onClick={() => handleDbCleanup(item.action)}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-medium hover:bg-rose-500"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction('')}
                        className="px-3 py-1.5 rounded-xl border nx-card-interactive text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={item.count === 0 || Boolean(cleaningAction)}
                      onClick={() => handleDbCleanup(item.action)}
                      className="self-start px-3 py-1.5 rounded-xl border nx-card-interactive text-xs font-medium disabled:opacity-40"
                    >
                      {cleaningAction === item.action ? 'Cleaning...' : `Clean (${item.count})`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Storage Breakdown */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 nx-accent-text" />
              <h2 className="text-sm font-semibold">Table Storage Breakdown</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[var(--nx-border)] nx-text-muted">
                    <th className="py-2 pr-4 font-medium">Table</th>
                    <th className="py-2 pr-4 font-medium">Rows (est.)</th>
                    <th className="py-2 font-medium text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-border)]">
                  {(dbData.tables || []).map((t) => (
                    <tr key={t.name}>
                      <td className="py-2 pr-4 font-mono">{t.name}</td>
                      <td className="py-2 pr-4">{t.rows}</td>
                      <td className="py-2 text-right">
                        {t.sizeKb >= 1024 ? `${(t.sizeKb / 1024).toFixed(2)} MB` : `${t.sizeKb} KB`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ==================== ANNOUNCEMENTS TAB ==================== */}
      {subTab === 'announcements' && (
        <div className="space-y-5">
          <section className="rounded-3xl border nx-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Megaphone className="h-4 w-4 nx-accent-text" />
                  <span>Publish Hub Announcement</span>
                </h2>
                <p className="text-xs nx-text-muted mt-0.5">
                  Visible immediately in the Announcements tab of the Hub for every pair account in Nexus.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                maxLength={160}
                placeholder="Announcement title (e.g. Server Maintenance Tonight)"
                className="md:col-span-2 rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              />
              <select
                value={annPriority}
                onChange={(e) => setAnnPriority(e.target.value)}
                className="rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              >
                <option value="normal">Normal Notice</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <textarea
              rows={4}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              maxLength={4000}
              placeholder="Write your announcement message for all Nexus pair accounts..."
              className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2.5 text-xs outline-none focus:border-[var(--nx-accent)] resize-y"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={annPinned}
                  onChange={(e) => setAnnPinned(e.target.checked)}
                  className="rounded border-[var(--nx-border)]"
                />
                <Pin className="h-3.5 w-3.5 text-amber-400" />
                <span>Pin to top of Hub Announcements</span>
              </label>

              <button
                type="button"
                disabled={savingAnnouncement || !annTitle.trim() || !annBody.trim()}
                onClick={async () => {
                  setSavingAnnouncement(true);
                  setFeedback({ type: '', text: '' });
                  try {
                    const res = await apiFetch('/api/admin/announcements', {
                      method: 'POST',
                      body: JSON.stringify({
                        title: annTitle.trim(),
                        body: annBody.trim(),
                        priority: annPriority,
                        isPinned: annPinned
                      })
                    });
                    if (res.announcement) {
                      setAnnouncements((prev) => [res.announcement, ...prev]);
                    }
                    setAnnTitle('');
                    setAnnBody('');
                    setAnnPriority('normal');
                    setAnnPinned(false);
                    setFeedback({ type: 'success', text: 'Announcement published to all Nexus Hub accounts!' });
                  } catch (err) {
                    setFeedback({ type: 'error', text: err.message || 'Failed to publish announcement.' });
                  } finally {
                    setSavingAnnouncement(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{savingAnnouncement ? 'Publishing...' : 'Publish Announcement'}</span>
              </button>
            </div>
          </section>

          <section className="rounded-3xl border nx-card p-5 space-y-3">
            <h3 className="text-sm font-semibold">Published Announcements ({announcements.length})</h3>
            {announcements.length === 0 ? (
              <p className="text-xs nx-text-muted py-4 text-center">
                No announcements published yet. Write one above to notify every pair account.
              </p>
            ) : (
              <div className="space-y-3">
                {announcements.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-4 space-y-2 min-w-0 overflow-hidden"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {a.isPinned && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                              <Pin className="h-2.5 w-2.5" />
                              PINNED
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              a.priority === 'urgent'
                                ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                                : a.priority === 'important'
                                ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                                : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            }`}
                          >
                            {a.priority || 'normal'}
                          </span>
                          <span className="text-sm font-bold break-words [overflow-wrap:anywhere]">{a.title}</span>
                        </div>
                        <div className="text-[11px] nx-text-muted">
                          By {a.authorName || a.authorUsername || 'Admin'} · {formatDateTime(a.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await apiFetch(`/api/admin/announcements/${a.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ isPinned: !a.isPinned })
                              });
                              if (res.announcement) {
                                setAnnouncements((prev) =>
                                  prev.map((item) => (item.id === a.id ? res.announcement : item))
                                );
                              }
                            } catch (err) {
                              setFeedback({ type: 'error', text: err.message });
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--nx-border)] text-[11px] font-medium hover:border-[var(--nx-accent)]"
                        >
                          <Pin className="h-3 w-3" />
                          {a.isPinned ? 'Unpin' : 'Pin'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/admin/announcements/${a.id}`, { method: 'DELETE' });
                              setAnnouncements((prev) => prev.filter((item) => item.id !== a.id));
                              setFeedback({ type: 'success', text: 'Announcement deleted.' });
                            } catch (err) {
                              setFeedback({ type: 'error', text: err.message });
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-400 text-[11px] font-medium hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </div>
                    </div>
                    <p className="text-xs whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">{a.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      {subTab === 'admin-chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Threads Sidebar */}
          <section className="lg:col-span-4 rounded-2xl border nx-card p-3 space-y-2 max-h-[540px] overflow-y-auto">
            <div className="flex items-center justify-between px-2 py-1">
              <h2 className="text-xs font-bold uppercase tracking-wider nx-text-muted">User Chats &amp; Requests</h2>
              <span className="text-[11px] nx-text-muted">{chatThreads.length}</span>
            </div>
            {chatThreads.length === 0 ? (
              <p className="text-xs nx-text-muted p-3">No messaging users yet.</p>
            ) : (
              chatThreads.map((t) => {
                const selected = t.id === selectedThreadUserId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedThreadUserId(t.id)}
                    className={`w-full text-left rounded-xl border p-3 transition-all ${
                      selected
                        ? 'border-[var(--nx-accent)] bg-[var(--nx-accent)]/10'
                        : 'border-[var(--nx-border)] hover:bg-black/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">@{t.username}</span>
                      {t.openEnquiries > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-[10px] font-bold">
                          {t.openEnquiries} req
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] nx-text-muted truncate mt-0.5">
                      {t.lastMessageBody || 'No messages yet'}
                    </div>
                  </button>
                );
              })
            )}
          </section>

          {/* Active Chat Pane */}
          <section className="lg:col-span-8 rounded-2xl border nx-card flex flex-col h-[540px] overflow-hidden">
            <div className="shrink-0 border-b border-[var(--nx-border)] px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="h-4 w-4 nx-accent-text shrink-0" />
                <span className="text-sm font-bold truncate">
                  {selectedThreadUserId
                    ? `@${chatThreads.find((t) => t.id === selectedThreadUserId)?.username || 'User'}`
                    : 'Select a user'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('notes')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border nx-card-interactive text-[11px] font-semibold"
              >
                <StickyNote className="h-3.5 w-3.5" />
                <span>Open Notes ({adminNotes.length})</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingThreadMsgs ? (
                <div className="text-center py-8 text-xs nx-text-muted">Loading conversation...</div>
              ) : threadMessages.length === 0 ? (
                <div className="text-center py-10 text-xs nx-text-muted">
                  No messages in this Admin Chat yet. Send a message or enquiry below.
                </div>
              ) : (
                threadMessages.map((m) => {
                  const isAdminMsg = m.senderRole === 'admin';
                  return (
                    <div key={m.id} className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5 ${
                          isAdminMsg ? 'nx-accent-bg rounded-br-md' : 'border border-[var(--nx-border)] bg-black/20 rounded-bl-md'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold opacity-80">
                            {isAdminMsg ? 'Administrator' : `@${m.senderUsername || 'user'}`}
                          </span>
                          {m.messageType === 'enquiry' && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-[9px] font-bold uppercase">
                              {m.enquiryCategory || 'enquiry'}
                            </span>
                          )}
                        </div>
                        <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{m.body}</p>
                        <div className="flex items-center justify-between gap-3 pt-1">
                          <span className="text-[10px] opacity-70">{formatDateTime(m.createdAt)}</span>
                          <button
                            type="button"
                            disabled={Boolean(m.savedToNoteId)}
                            onClick={async () => {
                              try {
                                const res = await apiFetch(`/api/admin-chat/messages/${m.id}/add-to-notes`, {
                                  method: 'POST',
                                  body: JSON.stringify({})
                                });
                                setThreadMessages((prev) =>
                                  prev.map((item) =>
                                    item.id === m.id ? { ...item, savedToNoteId: res.note.id, enquiryStatus: 'noted' } : item
                                  )
                                );
                                setAdminNotes((prev) => [res.note, ...prev.filter((n) => n.id !== res.note.id)]);
                                setFeedback({ type: 'success', text: 'Saved enquiry to Admin Notes tab!' });
                              } catch (err) {
                                setFeedback({ type: 'error', text: err.message });
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              m.savedToNoteId
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                                : 'border-white/20 hover:bg-white/10'
                            }`}
                          >
                            {m.savedToNoteId ? <BookmarkCheck className="h-3 w-3" /> : <BookmarkPlus className="h-3 w-3" />}
                            <span>{m.savedToNoteId ? 'Added to Notes' : 'Add to Notes'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {selectedThreadUserId && (
              <div className="shrink-0 border-t border-[var(--nx-border)] p-3 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setAdminChatEnquiryMode((v) => !v)}
                    className={`px-2.5 py-1 rounded-full border text-[10px] font-semibold ${
                      adminChatEnquiryMode
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                        : 'border-[var(--nx-border)] nx-text-muted'
                    }`}
                  >
                    {adminChatEnquiryMode ? 'Enquiry Tag: ON' : 'Tag as Enquiry'}
                  </button>
                  {adminChatEnquiryMode && (
                    <select
                      value={adminChatCategory}
                      onChange={(e) => setAdminChatCategory(e.target.value)}
                      className="rounded-lg border border-[var(--nx-border)] bg-black/30 px-2 py-1 text-[10px] outline-none"
                    >
                      <option value="feature">Feature</option>
                      <option value="bug">Bug</option>
                      <option value="access">Access</option>
                      <option value="general">General</option>
                    </select>
                  )}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const clean = adminChatInput.trim();
                    if (!clean || sendingAdminChat) return;
                    setSendingAdminChat(true);
                    try {
                      const res = await apiFetch(`/api/admin-chat/threads/${selectedThreadUserId}/messages`, {
                        method: 'POST',
                        body: JSON.stringify({
                          body: clean,
                          messageType: adminChatEnquiryMode ? 'enquiry' : 'chat',
                          enquiryCategory: adminChatEnquiryMode ? adminChatCategory : null
                        })
                      });
                      if (res.message) {
                        setThreadMessages((prev) =>
                          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
                        );
                      }
                      setAdminChatInput('');
                    } catch (err) {
                      setFeedback({ type: 'error', text: err.message });
                    } finally {
                      setSendingAdminChat(false);
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={adminChatInput}
                    onChange={(e) => setAdminChatInput(e.target.value)}
                    placeholder="Reply to user..."
                    className="flex-1 rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                  />
                  <button
                    type="submit"
                    disabled={sendingAdminChat || !adminChatInput.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </button>
                </form>
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'notes' && (
        <div className="space-y-5">
          {/* New Admin Note */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <StickyNote className="h-4 w-4 nx-accent-text" />
              <span>Admin Notes &amp; Saved Enquiries</span>
            </h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newNoteForm.content.trim() || savingNote) return;
                setSavingNote(true);
                try {
                  const res = await apiFetch('/api/admin-chat/notes', {
                    method: 'POST',
                    body: JSON.stringify(newNoteForm)
                  });
                  setAdminNotes((prev) => [res.note, ...prev]);
                  setNewNoteForm({ title: '', category: 'general', content: '' });
                  setFeedback({ type: 'success', text: 'Note saved!' });
                } catch (err) {
                  setFeedback({ type: 'error', text: err.message });
                } finally {
                  setSavingNote(false);
                }
              }}
              className="space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={newNoteForm.title}
                  onChange={(e) => setNewNoteForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Note title..."
                  className="sm:col-span-2 rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
                />
                <select
                  value={newNoteForm.category}
                  onChange={(e) => setNewNoteForm((f) => ({ ...f, category: e.target.value }))}
                  className="rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none"
                >
                  <option value="general">General</option>
                  <option value="feature">Feature Request</option>
                  <option value="bug">Bug Report</option>
                  <option value="access">Access / Nextcloud</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={newNoteForm.content}
                onChange={(e) => setNewNoteForm((f) => ({ ...f, content: e.target.value }))}
                placeholder="Write an admin note or app todo..."
                className="w-full rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--nx-accent)]"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingNote || !newNoteForm.content.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 sm:py-2 rounded-xl nx-accent-bg text-xs font-bold disabled:opacity-50"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  <span>{savingNote ? 'Saving...' : 'Add Note'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Notes List */}
          <section className="rounded-2xl border nx-card p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted">
              Saved Notes ({adminNotes.length})
            </h3>
            {adminNotes.length === 0 ? (
              <p className="text-xs nx-text-muted py-4">
                No notes yet. Click &quot;Add to Notes&quot; on any user message in Admin Chat or add a note above.
              </p>
            ) : (
              <div className="space-y-3">
                {adminNotes.map((note) => (
                  <div key={note.id} className="rounded-xl border border-[var(--nx-border)] p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold">{note.title}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-sky-500/15 text-sky-400">
                            {note.category}
                          </span>
                          {note.sourceUsername && (
                            <span className="text-[11px] nx-text-muted">from @{note.sourceUsername}</span>
                          )}
                        </div>
                        <div className="text-[10px] nx-text-muted mt-0.5">{formatDateTime(note.updatedAt)}</div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <select
                          value={note.status}
                          onChange={async (e) => {
                            const nextStatus = e.target.value;
                            try {
                              const res = await apiFetch(`/api/admin-chat/notes/${note.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: nextStatus })
                              });
                              setAdminNotes((prev) => prev.map((n) => (n.id === note.id ? res.note : n)));
                            } catch (err) {
                              setFeedback({ type: 'error', text: err.message });
                            }
                          }}
                          className="rounded-lg border border-[var(--nx-border)] bg-black/25 px-2 py-1 text-[11px] font-semibold outline-none"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="done">Done</option>
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await apiFetch(`/api/admin-chat/notes/${note.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ isPinned: !note.isPinned })
                              });
                              setAdminNotes((prev) => prev.map((n) => (n.id === note.id ? res.note : n)));
                            } catch (err) {
                              setFeedback({ type: 'error', text: err.message });
                            }
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-medium ${
                            note.isPinned ? 'border-amber-500/40 bg-amber-500/10 text-amber-400' : 'border-[var(--nx-border)] nx-text-muted'
                          }`}
                        >
                          <Pin className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/admin-chat/notes/${note.id}`, { method: 'DELETE' });
                              setAdminNotes((prev) => prev.filter((n) => n.id !== note.id));
                            } catch (err) {
                              setFeedback({ type: 'error', text: err.message });
                            }
                          }}
                          className="px-2 py-1 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 text-[11px]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{note.content}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      {subTab === 'activity' && (
        <div className="space-y-4">
          <section className="rounded-2xl border nx-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <Eye className="h-4 w-4 text-cyan-400" />
                  Live User Activity Monitor
                </h2>
                <p className="text-xs nx-text-muted">Real-time app location &amp; Disguised mode status across all paired users</p>
              </div>
              <button
                type="button"
                disabled={refreshingActivity}
                onClick={() => refreshAdminActivity({ silent: false })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--nx-border)] nx-subtle text-xs font-semibold hover:border-[var(--nx-accent)] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingActivity ? 'animate-spin' : ''}`} />
                <span>{refreshingActivity ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            </div>

            {/* Individual Hub Access Selector */}
            <div className="rounded-2xl border border-[var(--nx-border)] bg-black/15 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold">Hub Live Monitor Access</div>
                  <div className="text-[11px] nx-text-muted">Select which individual users can see and open Live User Monitor in their Hub</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {users.filter((u) => u.role === 'user').map((u) => {
                  const enabled = Boolean(u.activityAllowed);
                  const busy = togglingActivityId === u.id;
                  return (
                    <button
                      key={`hub-access-${u.id}`}
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setTogglingActivityId(u.id);
                        try {
                          await apiFetch(`/api/admin/users/${u.id}/activity-access`, {
                            method: 'PATCH',
                            body: JSON.stringify({ allowed: !enabled })
                          });
                          setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, activityAllowed: !enabled } : x)));
                          setAdminActivity((prev) => ({
                            ...prev,
                            users: (prev.users || []).map((x) => (x.id === u.id ? { ...x, activityAllowed: !enabled } : x))
                          }));
                          setFeedback({ type: 'success', text: `${u.displayName || u.username} Live Monitor Hub access ${!enabled ? 'enabled' : 'disabled'}.` });
                        } catch (err) {
                          setFeedback({ type: 'error', text: err.message || 'Failed to update Hub access.' });
                        } finally {
                          setTogglingActivityId('');
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all disabled:opacity-50 ${
                        enabled
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/45 shadow-xs'
                          : 'border-[var(--nx-border)] nx-subtle nx-text-muted hover:text-[var(--nx-text)]'
                      }`}
                    >
                      {enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      <span>{u.displayName || u.username}</span>
                      <span className="text-[10px] opacity-80">{enabled ? '• Hub ON' : '• Off'}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(adminActivity.users || []).map((u) => (
                <div key={u.id} className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{u.display_name} <span className="text-xs font-normal nx-text-muted">(@{u.username})</span></div>
                      <div className="text-[11px] nx-text-muted">
                        Activity Tab Access: <strong className={u.activityAllowed ? 'text-cyan-400' : ''}>{u.activityAllowed ? 'Allowed' : 'Off'}</strong>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${u.isOnline ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-500/15 nx-text-muted'}`}>
                      {u.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <div className={`rounded-xl px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
                    u.live?.disguised ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30' : 'bg-black/20'
                  }`}>
                    <span>{u.live?.disguised ? 'In Disguised Mode' : (u.live?.tab ? `In ${u.live.tab}` : 'No live session yet')}</span>
                    {u.live?.updatedAt && (
                      <span className="text-[10px] opacity-75">{new Date(u.live.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    )}
                  </div>
                  {u.live?.detail && !u.live?.disguised && (
                    <div className="text-[11px] nx-text-muted truncate">{u.live.detail}</div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border nx-card p-4 sm:p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider nx-text-muted">Recent Activity Log</h3>
            <div className="divide-y divide-[var(--nx-border)] max-h-80 overflow-y-auto text-xs">
              {(adminActivity.logs || []).map((l) => (
                <div key={l.id} className="py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-semibold">{l.display_name || l.username}</span>{' '}
                    <span className={l.disguised ? 'text-amber-400 font-semibold' : 'nx-text-muted'}>
                      {l.disguised ? 'entered Disguised Mode' : `opened ${l.tab}`}
                    </span>
                    {l.detail && !l.disguised && <span className="text-[11px] nx-text-muted"> · {l.detail}</span>}
                  </div>
                  <span className="text-[10px] nx-text-muted shrink-0">{new Date(l.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
      {subTab === 'guardian' && <NexusGuardianPanel />}
      {subTab === 'diagnosis' && <AdminDiagnosisPanel />}
      {subTab === 'b2' && <AdminB2Manager />}
        </div>
      </div>
    </main>
  );
}
