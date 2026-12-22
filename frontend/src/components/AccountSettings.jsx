import { useEffect, useState } from 'react';
import {
  User,
  Camera,
  Trash2,
  Bell,
  Palette,
  KeyRound,
  ShieldCheck,
  LogOut,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Power
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { NEXUS_THEMES } from '../utils/themes.js';

function resizeImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 200;
        const scale = Math.min(maxSide / img.width, maxSide / img.height, 1);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

export default function AccountSettings({
  user,
  onUserUpdated,
  themeMode,
  onThemeChange,
  onOpenSecurity,
  onLogout
}) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState({
    displayName: user.displayName || '',
    email: user.email || '',
    avatarUrl: user.avatarUrl || ''
  });
  const [prefs, setPrefs] = useState({
    theme: themeMode || 'system',
    shareOnlineStatus: true,
    shareReadReceipts: true,
    shareTypingIndicator: true,
    shareSecurityEvents: true,
    notifyNewLogin: true,
    notifyNewMessage: true
  });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwStatus, setPwStatus] = useState({ type: '', text: '' });
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [restartingServer, setRestartingServer] = useState(false);
  const [shuttingDownServer, setShuttingDownServer] = useState(false);

  useEffect(() => {
    apiFetch('/api/account/settings')
      .then((data) => {
        if (data.profile) {
          setProfile({
            displayName: data.profile.displayName || '',
            email: data.profile.email || '',
            avatarUrl: data.profile.avatarUrl || ''
          });
        }
        if (data.preferences) {
          setPrefs((prev) => ({
            ...data.preferences,
            theme: localStorage.getItem('nexus_theme') || themeMode || data.preferences.theme || 'midnight'
          }));
        }
      })
      .catch((err) => setFeedback({ type: 'error', text: err.message }))
      .finally(() => setLoading(false));
  }, []);

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback({ type: '', text: '' });
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setProfile((prev) => ({ ...prev, avatarUrl: dataUrl }));
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const canRestartServer =
    user?.role === 'admin' || String(user?.username || '').toLowerCase() === 'adi';

  const handleRestartServer = async () => {
    if (restartingServer) return;
    setRestartingServer(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/restart-server', { method: 'POST' });
      setFeedback({ type: 'success', text: res.message || 'Server restarting... Reconnecting in ~5 seconds.' });
      setTimeout(() => setRestartingServer(false), 5000);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
      setRestartingServer(false);
    }
  };

  const handleShutdownServer = async () => {
    if (shuttingDownServer) return;
    if (!window.confirm('Shut down Nexus server? Connected users will switch to Relay/Offline until you click Restart Server.')) {
      return;
    }
    setShuttingDownServer(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/shutdown-server', { method: 'POST' });
      setFeedback({ type: 'success', text: res.message || 'Nexus server is now shut down.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setShuttingDownServer(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    try {
      const res = await apiFetch('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify(profile)
      });
      onUserUpdated(res.user);
      setFeedback({ type: 'success', text: 'Profile updated.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleSavePreferences = async (nextPrefs) => {
    setPrefs(nextPrefs);
    onThemeChange(nextPrefs.theme);
    setFeedback({ type: '', text: '' });
    const backendTheme =
      nextPrefs.theme === 'paper' || nextPrefs.theme === 'warm'
        ? 'light'
        : nextPrefs.theme === 'midnight' || nextPrefs.theme === 'amoled'
        ? 'dark'
        : 'system';
    try {
      await apiFetch('/api/account/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ ...nextPrefs, theme: backendTheme })
      });
      setFeedback({ type: 'success', text: 'Preferences saved.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    setPwStatus({ type: '', text: '' });
    if (!pwForm.currentPassword || !pwForm.newPassword) {
      setPwStatus({ type: 'error', text: 'Please enter both current and new password.' });
      return;
    }
    if (pwForm.newPassword.length < 10) {
      setPwStatus({ type: 'error', text: 'New password must be at least 10 characters long.' });
      return;
    }
    setPwBusy(true);
    try {
      const data = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm)
      });
      setPwForm({ currentPassword: '', newPassword: '' });
      const msg = data?.message || 'Password updated and other sessions revoked.';
      setPwStatus({ type: 'success', text: msg });
      setFeedback({ type: 'success', text: msg });
    } catch (err) {
      const msg = err?.message || 'Could not update password.';
      setPwStatus({ type: 'error', text: msg });
      setFeedback({ type: 'error', text: msg });
    } finally {
      setPwBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-zinc-500">
        Loading account settings...
      </div>
    );
  }

  return (
    <main className="flex-1 overflow-y-auto max-w-3xl w-full mx-auto p-4 sm:p-6 space-y-6">
      {feedback.text && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${
            feedback.type === 'error'
              ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
              : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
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

      {/* Profile & Avatar */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-zinc-500" />
          <h2 className="text-sm font-semibold">Profile</h2>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="flex items-center gap-4">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt="Avatar preview"
                className="h-14 w-14 rounded-full object-cover border border-zinc-200 dark:border-zinc-700"
              />
            ) : (
              <div className="h-14 w-14 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center text-sm font-semibold">
                {(profile.displayName || user.username || '?').slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <Camera className="h-3.5 w-3.5" />
                Change photo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
              {profile.avatarUrl && (
                <button
                  type="button"
                  onClick={() => setProfile((prev) => ({ ...prev, avatarUrl: '' }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-500 mb-1">Display Name</label>
              <input
                type="text"
                required
                maxLength={100}
                value={profile.displayName}
                onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-500 mb-1">Email (optional)</label>
              <input
                type="email"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                placeholder="name@example.com"
                className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-4 py-2 text-xs font-medium hover:opacity-90"
          >
            Save Profile
          </button>
        </form>
      </section>

      {/* Theme Preferences */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-zinc-500" />
          <h2 className="text-sm font-semibold">Theme Preference</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {[...NEXUS_THEMES.map((t) => ({ id: t.id, label: t.shortName })), { id: 'system', label: 'System' }].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSavePreferences({ ...prefs, theme: t.id })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                (themeMode || prefs.theme) === t.id
                  ? 'nx-accent-bg border-transparent'
                  : 'border-[var(--nx-border)] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {/* Privacy & Notification Preferences */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-zinc-500" />
          <h2 className="text-sm font-semibold">Privacy &amp; Notification Preferences</h2>
        </div>

        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {[
            { key: 'shareOnlineStatus', label: 'Share online status & last seen' },
            { key: 'shareReadReceipts', label: 'Share read receipts' },
            { key: 'shareTypingIndicator', label: 'Share typing indicator' },
            { key: 'shareSecurityEvents', label: 'Share new login alerts with partner' },
            { key: 'notifyNewLogin', label: 'Record new login notifications for my account' },
            { key: 'notifyNewMessage', label: 'Show new message notifications' }
          ].map((item) => (
            <label
              key={item.key}
              className="py-2.5 flex items-center justify-between gap-3 cursor-pointer text-xs sm:text-sm"
            >
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={Boolean(prefs[item.key])}
                onChange={(e) =>
                  handleSavePreferences({ ...prefs, [item.key]: e.target.checked })
                }
                className="h-4 w-4 rounded accent-zinc-900 dark:accent-zinc-100"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Change Password */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-zinc-500" />
          <h2 className="text-sm font-semibold">Change Password</h2>
        </div>
        <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="password"
            required
            placeholder="Current password"
            value={pwForm.currentPassword}
            onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
          />
          <input
            type="password"
            required
            minLength={10}
            placeholder="New password (min 10 chars)"
            value={pwForm.newPassword}
            onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={pwBusy}
            className="rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 py-2 text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            {pwBusy ? 'Updating…' : 'Update Password'}
          </button>
        </form>
        {pwStatus.text && (
          <div className={`rounded-xl border px-3 py-2 text-xs font-medium ${
            pwStatus.type === 'error'
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-500'
              : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-500'
          }`}>
            {pwStatus.text}
          </div>
        )}
      </section>

      {/* Sessions & Logout */}
      <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onOpenSecurity}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          View Active Sessions &amp; Security
        </button>

        {canRestartServer && (
          <>
            <button
              type="button"
              disabled={shuttingDownServer}
              onClick={handleShutdownServer}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 text-xs font-medium disabled:opacity-50"
            >
              <Power className="h-4 w-4" />
              {shuttingDownServer ? 'Shutting Down...' : 'Shutdown Server'}
            </button>
            <button
              type="button"
              disabled={restartingServer}
              onClick={handleRestartServer}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 text-xs font-medium disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${restartingServer ? 'animate-spin' : ''}`} />
              {restartingServer ? 'Restarting Server...' : 'Restart Server'}
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
        >
          <LogOut className="h-4 w-4" />
          Log out of this device
        </button>
      </section>
    </main>
  );
}
