import { getServerStatus } from '../utils/serverHealth.js';
import { useEffect, useState } from 'react';
import {
  UserCog,
  ShieldCheck,
  Laptop,
  Bell,
  Palette,
  ArrowLeft,
  ChevronRight,
  Monitor,
  Check,
  ImagePlus,
  Trash2,
  EyeOff,
  Lock,
  RefreshCw,
  Server,
  Smartphone,
  Wifi,
  WifiOff,
  Download,
  Keyboard
} from 'lucide-react';
import { loadDisguiseSettings, saveDisguiseSettings } from '../utils/disguise.js';
import { loadCustomWallpaper, saveCustomWallpaper, compressWallpaperFile } from '../utils/wallpaper.js';
import { apiFetch } from '../api/client.js';
import { APP_VERSION } from '../utils/appVersion.js';
import { getApiBase, setCustomServerUrl, isNativeApp } from '../utils/serverConfig.js';
import { getSyncStatusSummary, runSyncCycle } from '../utils/syncEngine.js';
import { subscribeToWebPush, sendTestWebPush } from '../utils/pushClient.js';
import { NEXUS_THEMES } from '../utils/themes.js';
import { NEXUS_LAYOUTS } from '../utils/layouts.js';
import SelectYourUiPanel from './SelectYourUiPanel.jsx';
import ShortcutsSettingsPanel from './ShortcutsSettingsPanel.jsx';
import { AMBIENT_EFFECTS } from './ChatEffects.jsx';
import HubMascotAvatar, { HUB_SKINS, loadHubSkin, saveHubSkin, triggerHubSkinUltimate } from './HubMascotSkins.jsx';
import AccountSettings from './AccountSettings.jsx';
import SecurityDashboard from './SecurityDashboard.jsx';

export default function SettingsPrivacyView({
  user,
  onUserUpdated,
  themeMode,
  effectiveTheme,
  onThemeChange,
  appEffect = 'none',
  onEffectChange,
  appLayout = 'classic',
  onLayoutChange,
  activeMusicPlayer = 'nextune',
  onSwitchMusicPlayer,
  videoPlayerMode = 'nextube',
  onVideoPlayerModeChange,
  onLogout,
  onEnterDisguise
}) {
  const [activeSection, setActiveSection] = useState(null); // null | 'account' | 'privacy' | 'sessions' | 'notifications' | 'appearance'
  const [soundChime, setSoundChime] = useState(() => localStorage.getItem('nexus_sound_chime') !== 'false');
  const [wallpaper, setWallpaper] = useState(() => loadCustomWallpaper());
  const [wallpaperError, setWallpaperError] = useState('');
  const [disguise, setDisguise] = useState(() => loadDisguiseSettings(user?.id));
  const [hubSkin, setHubSkin] = useState(() => loadHubSkin(user?.id));
  const [secretPinInput, setSecretPinInput] = useState(() => loadDisguiseSettings(user?.id).secretChatPin || '');
  const [secretPinMsg, setSecretPinMsg] = useState('');
  const [notifPerm, setNotifPerm] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [notifTestStatus, setNotifTestStatus] = useState('');
  const [syncSummary, setSyncSummary] = useState(null);
  const [fedoraOnline, setFedoraOnline] = useState(null);
  const [devices, setDevices] = useState([]);
  const [syncingNow, setSyncingNow] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBase() || 'https://fedora.tailb01a30.ts.net:8443');
  const [serverSaveMsg, setServerSaveMsg] = useState('');

  const refreshSyncPanel = async () => {
    const summary = await getSyncStatusSummary(user?.id).catch(() => null);
    setSyncSummary(summary);
    try {
      await apiFetch('/api/sync/ping', { timeoutMs: 3500 });
      setFedoraOnline(true);
      const devRes = await apiFetch('/api/sync/devices').catch(() => ({ devices: [] }));
      setDevices(devRes?.devices || []);
    } catch {
      setFedoraOnline(false);
    }
  };

  useEffect(() => {
    if (activeSection === 'sync') {
      refreshSyncPanel();
    }
  }, [activeSection]);

  const requestPhoneNotifications = async () => {
    setNotifTestStatus('Registering Web Push...');
    try {
      const res = await subscribeToWebPush({
        disguised: Boolean(disguise.disguisedNotifications),
        notifText: disguise.notifText || 'A new song was added',
        promptPermission: true
      });
      setNotifPerm(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
      if (res.ok) {
        setNotifTestStatus('Web Push enabled! Tap Test Alert to verify.');
      } else {
        setNotifTestStatus(res.reason || 'Could not enable notifications.');
      }
    } catch (err) {
      setNotifTestStatus(err?.message || 'Could not enable Web Push.');
    }
  };

  const sendTestNotification = async () => {
    setNotifTestStatus('Sending push alert...');
    try {
      const subRes = await subscribeToWebPush({
        disguised: Boolean(disguise.disguisedNotifications),
        notifText: disguise.notifText || 'A new song was added',
        promptPermission: true
      });
      setNotifPerm(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
      if (!subRes.ok) {
        setNotifTestStatus(subRes.reason || 'Blocked by phone/browser.');
        return;
      }
      const pushRes = await sendTestWebPush();
      if (pushRes?.sent > 0) {
        setNotifTestStatus(`Web Push sent to ${pushRes.sent} device(s)! Check your phone notification shade.`);
        return;
      }
      if (pushRes?.errors?.length) {
        setNotifTestStatus(`Push error: ${pushRes.errors[0]}`);
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const title = disguise.disguisedNotifications ? 'Nexus Music' : 'New Message • Nexus';
      const body = disguise.disguisedNotifications ? (disguise.notifText || 'A new song was added') : 'Test notification from Nexus';
      await reg.showNotification(title, { body, icon: '/icon-192-v2.png', badge: '/icon-192-v2.png', tag: 'nexus-test-alert', renotify: true });
      setNotifTestStatus(`Sent local alert: "${title} — ${body}"`);
    } catch (err) {
      setNotifTestStatus(err?.message || 'Phone blocked notification.');
    }
  };

  const cards = [
    {
      id: 'account',
      title: 'Account',
      desc: 'Profile name, avatar, password & sign out',
      icon: UserCog
    },
    {
      id: 'privacy',
      title: 'Privacy',
      desc: 'Read receipts, online status & security',
      icon: ShieldCheck
    },
    {
      id: 'sessions',
      title: 'Active Sessions',
      desc: 'Manage logged-in devices & sessions',
      icon: Laptop
    },
    {
      id: 'notifications',
      title: 'Notifications',
      desc: 'Message chimes and alert preferences',
      icon: Bell
    },
    {
      id: 'appearance',
      title: 'Appearance',
      desc: 'Midnight, Paper, AMOLED, Warm & System',
      icon: Palette
    },
    {
      id: 'shortcuts',
      title: 'Shortcuts',
      desc: 'Customize keyboard shortcuts & Ctrl+K palette',
      icon: Keyboard
    },
    {
      id: 'sync',
      title: 'Distributed Sync & Server',
      desc: 'Fedora server URL, offline queue & devices',
      icon: RefreshCw
    },
    ...(user?.role === 'user'
      ? [
          {
            id: 'disguise',
            title: 'App Disguise',
            desc: 'Hide Nexus inside Nexus Music with a 1–20 code',
            icon: EyeOff
          }
        ]
      : [])
  ];

  const activeMeta = cards.find((c) => c.id === activeSection);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      {!activeSection ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="space-y-1 px-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
              <p className="text-xs sm:text-sm nx-text-muted">
                Personalise Nexus, privacy, and your account
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {cards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setActiveSection(card.id)}
                    className="group text-left rounded-2xl border nx-card-interactive p-4 sm:p-5 transition-all flex flex-col justify-between gap-3.5 min-h-[120px]"
                  >
                    <div className="h-11 w-11 rounded-xl nx-accent-pill border border-[var(--nx-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Icon className="h-7 w-7" />
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="space-y-1">
                        <h2 className="text-base sm:text-lg font-semibold">{card.title}</h2>
                        <p className="text-xs nx-text-muted leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                      <span className="h-8 w-8 rounded-full nx-accent-pill flex items-center justify-center shrink-0 transition-colors">
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="shrink-0 border-b nx-surface px-4 py-3">
            <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveSection(null)}
                className="inline-flex items-center gap-2 text-sm font-semibold hover:opacity-80 transition-opacity"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>{activeMeta?.title}</span>
              </button>
              <span className="text-xs nx-text-muted hidden sm:inline">{activeMeta?.desc}</span>
            </div>
          </div>

          {activeSection === 'account' && (
            <AccountSettings
              user={user}
              onUserUpdated={onUserUpdated}
              themeMode={themeMode}
              onThemeChange={onThemeChange}
              onOpenSecurity={() => setActiveSection('privacy')}
              onLogout={onLogout}
            />
          )}

          {(activeSection === 'privacy' || activeSection === 'sessions') && <SecurityDashboard />}

          {activeSection === 'notifications' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-4">
                <h2 className="text-base font-semibold">Notification Preferences</h2>
                <div className="flex items-center justify-between gap-4 py-2">
                  <div>
                    <p className="text-sm font-medium">Message Sound Chime</p>
                    <p className="text-xs nx-text-muted">
                      Play a soft chime when your partner sends a message
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundChime;
                      setSoundChime(next);
                      localStorage.setItem('nexus_sound_chime', String(next));
                    }}
                    className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      soundChime ? 'nx-accent-bg' : 'nx-subtle nx-text-muted'
                    }`}
                  >
                    {soundChime ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="border-t border-[var(--nx-border)] pt-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium">Phone / PWA Notifications</p>
                    <p className="text-xs nx-text-muted">
                      Status: <span className="font-semibold capitalize">{notifPerm}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={requestPhoneNotifications}
                        className="px-4 py-1.5 rounded-full nx-accent-bg text-xs font-semibold"
                      >
                        Enable Alerts
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={sendTestNotification}
                      className="px-3.5 py-1.5 rounded-full border border-[var(--nx-border-strong)] nx-card text-xs font-semibold hover:border-[var(--nx-accent)]"
                    >
                      Test Alert
                    </button>
                  </div>
                </div>
                {notifTestStatus && (
                  <p className="text-xs nx-accent-text">{notifTestStatus}</p>
                )}

                {user?.role === 'user' && (
                  <div className="border-t border-[var(--nx-border)] pt-4 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium">Disguised Notifications</p>
                        <p className="text-xs nx-text-muted">
                          Show secret alerts as &ldquo;Nexus Music — {disguise.notifText || 'A new song was added'}&rdquo; instead of message previews
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = saveDisguiseSettings(user.id, {
                            ...disguise,
                            disguisedNotifications: !disguise.disguisedNotifications
                          });
                          setDisguise(next);
                          subscribeToWebPush({
                            disguised: next.disguisedNotifications,
                            notifText: next.notifText,
                            promptPermission: false
                          }).catch(() => {});
                        }}
                        className={`shrink-0 px-4 py-1.5 rounded-full text-xs font-medium transition-colors ${
                          disguise.disguisedNotifications ? 'nx-accent-bg' : 'nx-subtle nx-text-muted'
                        }`}
                      >
                        {disguise.disguisedNotifications ? 'On' : 'Off'}
                      </button>
                    </div>
                    {disguise.disguisedNotifications && (
                      <div>
                        <label className="block text-xs nx-text-muted mb-1">Disguised Alert Text</label>
                        <input
                          type="text"
                          value={disguise.notifText || ''}
                          onChange={(e) => {
                            const next = saveDisguiseSettings(user.id, {
                              ...disguise,
                              notifText: e.target.value
                            });
                            setDisguise(next);
                            subscribeToWebPush({
                              disguised: next.disguisedNotifications,
                              notifText: next.notifText,
                              promptPermission: false
                            }).catch(() => {});
                          }}
                          placeholder="A new song was added"
                          className="w-full rounded-xl border nx-subtle px-3 py-2 text-xs outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

            </div>
          )}

          {activeSection === 'disguise' && user?.role === 'user' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold">Disguise on Launch / Refresh</h2>
                    <p className="text-xs nx-text-muted mt-0.5 leading-relaxed">
                      When enabled, refreshing or reopening Nexus launches directly as Nexus Music with no Chat, sidebar, or Cat Hub. Tap the blank footer at the bottom of Music 5 times and pick your secret number to unlock.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = saveDisguiseSettings(user.id, {
                        ...disguise,
                        enabled: !disguise.enabled
                      });
                      setDisguise(next);
                    }}
                    className={`shrink-0 px-4 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      disguise.enabled ? 'nx-accent-bg' : 'nx-subtle nx-text-muted'
                    }`}
                  >
                    {disguise.enabled ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider nx-text-muted">
                    Disguise App
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = saveDisguiseSettings(user.id, { ...disguise, app: 'music' });
                        setDisguise(next);
                      }}
                      className="px-4 py-2 rounded-2xl border border-[var(--nx-accent)] bg-[var(--nx-accent-soft)] text-xs font-semibold flex items-center gap-2"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Nexus Music
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider nx-text-muted">
                      Secret Unlock Number (1–20)
                    </p>
                    <span className="text-xs font-semibold nx-accent-text">
                      Selected: #{disguise.code}
                    </span>
                  </div>
                  <p className="text-xs nx-text-muted">
                    Attached to <span className="font-medium">@{user.username}</span> on this device.
                  </p>
                  <div className="grid grid-cols-5 gap-2 pt-1">
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((num) => {
                      const selected = disguise.code === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => {
                            const next = saveDisguiseSettings(user.id, { ...disguise, code: num });
                            setDisguise(next);
                          }}
                          className={`py-2.5 rounded-xl text-sm font-semibold border transition-all ${
                            selected
                              ? 'nx-accent-bg border-transparent shadow-sm'
                              : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-[var(--nx-border)]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider nx-text-muted">
                      Disguised Search-Bar Messaging Code (6 Digits)
                    </p>
                    <span className="text-xs font-semibold nx-accent-text">
                      {disguise.secretChatPin ? 'Configured' : 'Not set'}
                    </span>
                  </div>
                  <p className="text-xs nx-text-muted">
                    While in Disguised Mode, typing normally in the search bar searches music. Starting with this 6-digit code turns the search bar into a hidden message box with a Send button.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={secretPinInput}
                      onChange={(e) => setSecretPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const clean = secretPinInput.replace(/\D/g, '');
                          if (clean && clean.length !== 6) {
                            setSecretPinMsg('Enter exactly 6 digits (or leave empty to clear).');
                            return;
                          }
                          const next = saveDisguiseSettings(user.id, { ...disguise, secretChatPin: clean });
                          setDisguise(next);
                          setSecretPinMsg(clean ? '6-digit hidden messaging code saved!' : 'Hidden messaging code cleared.');
                          setTimeout(() => setSecretPinMsg(''), 3000);
                        }
                      }}
                      placeholder="Enter 6-digit code (e.g. 482910)"
                      className="flex-1 rounded-xl border border-[var(--nx-border)] bg-black/20 px-3 py-2 text-xs sm:text-sm tracking-widest font-mono outline-none focus:border-[var(--nx-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = secretPinInput.replace(/\D/g, '');
                        if (clean && clean.length !== 6) {
                          setSecretPinMsg('Enter exactly 6 digits (or leave empty to clear).');
                          return;
                        }
                        const next = saveDisguiseSettings(user.id, { ...disguise, secretChatPin: clean });
                        setDisguise(next);
                        setSecretPinMsg(clean ? '6-digit hidden messaging code saved!' : 'Hidden messaging code cleared.');
                        setTimeout(() => setSecretPinMsg(''), 3000);
                      }}
                      className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-bold shrink-0"
                    >
                      Save Code
                    </button>
                  </div>
                  {secretPinMsg && <p className="text-xs nx-accent-text">{secretPinMsg}</p>}
                </div>

                {onEnterDisguise && (
                  <div className="pt-2 border-t border-[var(--nx-border)] flex items-center justify-between gap-3">
                    <span className="text-xs nx-text-muted">
                      Want to switch into Nexus Music disguise right now?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!disguise.enabled) {
                          const next = saveDisguiseSettings(user.id, { ...disguise, enabled: true });
                          setDisguise(next);
                        }
                        onEnterDisguise();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold shrink-0"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Enter Disguise Now
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSection === 'shortcuts' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <ShortcutsSettingsPanel />
            </div>
          )}

          {activeSection === 'appearance' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <SelectYourUiPanel />
              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-3 mb-5">
                <div>
                  <h2 className="text-base font-semibold">Default Music Player</h2>
                  <p className="text-xs nx-text-muted mt-0.5">
                    Choose whether Nexus opens NexTune or Manual Player by default.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { id: 'nextune', name: 'NexTune', desc: 'Free YouTube Music search, artists, albums & personal playlists' },
                    { id: 'original', name: 'Manual Player', desc: 'Your uploaded songs, shared queue & Listen Together' }
                  ].map((opt) => {
                    const selected = activeMusicPlayer === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSwitchMusicPlayer?.(opt.id)}
                        className={`text-left p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-2 ${
                          selected
                            ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                            : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold">{opt.name}</div>
                          <div className="text-xs nx-text-muted mt-0.5">{opt.desc}</div>
                        </div>
                        {selected && (
                          <span className="h-5 w-5 rounded-full nx-accent-bg flex items-center justify-center shrink-0 mt-0.5">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-3 mb-5">
                <div>
                  <h2 className="text-base font-semibold">Default Video Player</h2>
                  <p className="text-xs nx-text-muted mt-0.5">
                    Separate from music settings—choose how shared YouTube &amp; Shorts links open in Nexus.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { id: 'nextube', name: 'Nextube', desc: 'Open shared videos inside Nextube with Up Next & recommendations' },
                    { id: 'inline', name: 'Inline Video Modal', desc: 'Open shared videos in a quick popup right inside Chat' }
                  ].map((opt) => {
                    const selected = videoPlayerMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onVideoPlayerModeChange?.(opt.id)}
                        className={`text-left p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-2 ${
                          selected
                            ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                            : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold">{opt.name}</div>
                          <div className="text-xs nx-text-muted mt-0.5">{opt.desc}</div>
                        </div>
                        {selected && (
                          <span className="h-5 w-5 rounded-full nx-accent-bg flex items-center justify-center shrink-0 mt-0.5">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-4 mb-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">Hub Companion Skin ({HUB_SKINS.length} Skins)</h2>
                    <p className="text-xs nx-text-muted mt-0.5">
                      Pick your floating buddy — each skin dances to music and reacts to notifications &amp; activity.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full nx-accent-pill shrink-0">
                    {HUB_SKINS.find((s) => s.id === hubSkin)?.name || 'miss Nat'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {HUB_SKINS.map((skin) => {
                    const selected = hubSkin === skin.id;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        onClick={() => {
                          const saved = saveHubSkin(user?.id, skin.id);
                          setHubSkin(saved);
                        }}
                        className={`text-left p-3 rounded-2xl border transition-all flex items-center gap-3 ${
                          selected
                            ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)] shadow-xs'
                            : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                        }`}
                      >
                        <div className="h-14 w-14 rounded-2xl nx-subtle border border-[var(--nx-border)] flex items-center justify-center shrink-0 overflow-visible">
                          <HubMascotAvatar skinId={skin.id} musicPlaying={selected} burstActive={selected} preview />
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold">{skin.name}</span>
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${skin.badgeClass}`}>
                              {skin.category}
                            </span>
                          </div>
                          <div className="text-[11px] nx-text-muted leading-snug">♪ {skin.musicDesc}</div>
                          <div className="text-[11px] nx-text-muted leading-snug">⚡ {skin.alertDesc}</div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const saved = saveHubSkin(user?.id, skin.id);
                              setHubSkin(saved);
                              triggerHubSkinUltimate(skin.id, 'preview');
                            }}
                            className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/15 dark:bg-white/10 hover:bg-[var(--nx-accent)] hover:text-white transition-colors"
                          >
                            ⚡ Test {skin.ultimateLabel}
                          </button>
                        </div>
                        {selected && (
                          <span className="h-5 w-5 rounded-full nx-accent-bg flex items-center justify-center shrink-0">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-4 mb-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">Nexus Layouts (10 Styles)</h2>
                    <p className="text-xs nx-text-muted mt-0.5">
                      Rearrange navigation, docks, and home cards across desktop &amp; mobile.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full nx-accent-pill shrink-0">
                    {NEXUS_LAYOUTS.find((l) => l.id === appLayout)?.name || 'Classic Dock'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {NEXUS_LAYOUTS.map((lay) => {
                    const selected = appLayout === lay.id;
                    return (
                      <button
                        key={lay.id}
                        type="button"
                        onClick={() => onLayoutChange?.(lay.id)}
                        className={`text-left p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-3 ${
                          selected
                            ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)] shadow-xs'
                            : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">{lay.name}</span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md nx-subtle nx-text-muted">
                              {lay.badge}
                            </span>
                          </div>
                          <div className="text-xs nx-text-muted mt-0.5 leading-snug">{lay.desc}</div>
                        </div>
                        {selected && (
                          <span className="h-5 w-5 rounded-full nx-accent-bg flex items-center justify-center shrink-0 mt-0.5">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-5">
                <div>
                  <h2 className="text-base font-semibold">Nexus Theme</h2>
                  <p className="text-xs nx-text-muted mt-0.5">
                    Switches instantly across every app and saves automatically.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {NEXUS_THEMES.map((theme) => {
                    const selected = themeMode === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => onThemeChange(theme.id)}
                        className={`text-left p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                          selected
                            ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                            : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {theme.swatches.map((hex) => (
                              <span
                                key={hex}
                                className="h-4 w-4 rounded-full border border-white/20 shadow-xs"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {selected && (
                            <span className="h-5 w-5 rounded-full nx-accent-bg flex items-center justify-center">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-semibold">{theme.name}</div>
                          <div className="text-xs nx-text-muted mt-0.5 leading-snug">
                            {theme.desc}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => onThemeChange('system')}
                  className={`w-full text-left p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    themeMode === 'system'
                      ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)]'
                      : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl nx-subtle flex items-center justify-center">
                      <Monitor className="h-4 w-4 nx-accent-text" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold">Auto (Match System)</div>
                      <div className="text-xs nx-text-muted">
                        Uses Nexus Paper during the day and Nexus Midnight in dark mode
                        {themeMode === 'system' ? ` (currently ${effectiveTheme})` : ''}
                      </div>
                    </div>
                  </div>
                  {themeMode === 'system' && (
                    <span className="h-5 w-5 rounded-full nx-accent-bg flex items-center justify-center shrink-0">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </button>
              </div>
              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-4 mt-5">
                <div>
                  <h2 className="text-base font-semibold">Ambient Effects &amp; Icon Accents</h2>
                  <p className="text-xs nx-text-muted mt-0.5">
                    Add gentle motion, falling particles, and gathered snow or shimmer across cards &amp; icons.
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {AMBIENT_EFFECTS.map((ef) => {
                    const selected = appEffect === ef.id;
                    return (
                      <button
                        key={ef.id}
                        type="button"
                        onClick={() => onEffectChange?.(ef.id)}
                        className={`p-3 rounded-2xl border text-left transition-all ${
                          selected
                            ? 'border-[var(--nx-accent)] bg-[var(--nx-accent-soft)] shadow-xs'
                            : 'border-[var(--nx-border)] hover:border-[var(--nx-border-strong)]'
                        }`}
                      >
                        <div className="text-lg">{ef.icon}</div>
                        <div className="text-xs font-semibold mt-1">{ef.label}</div>
                        <div className="text-[10px] nx-text-muted leading-tight mt-0.5">{ef.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-6 space-y-4 mt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold">Custom Photo Wallpaper</h2>
                    <p className="text-xs nx-text-muted mt-0.5">
                      Pick any photo from your device to use as your personal Nexus background.
                    </p>
                  </div>
                  {wallpaper?.dataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        saveCustomWallpaper(null);
                        setWallpaper(null);
                        apiFetch('/api/account/preferences', { method: 'PUT', body: JSON.stringify({ customWallpaper: null }) }).catch(() => {});
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-500/30 text-xs text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                {wallpaperError && (
                  <p className="text-xs text-rose-500">{wallpaperError}</p>
                )}

                <div className="flex flex-wrap items-center gap-4">
                  <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl nx-accent-bg text-xs font-semibold hover:opacity-90">
                    <ImagePlus className="h-4 w-4" />
                    <span>{wallpaper?.dataUrl ? 'Change Photo' : 'Choose Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setWallpaperError('');
                        try {
                          const dataUrl = await compressWallpaperFile(file);
                          const next = { dataUrl, dim: wallpaper?.dim ?? 0.55 };
                          saveCustomWallpaper(next);
                          setWallpaper(next);
                          apiFetch('/api/account/preferences', { method: 'PUT', body: JSON.stringify({ customWallpaper: next }) }).catch(() => {});
                        } catch (err) {
                          setWallpaperError(err.message || 'Could not set wallpaper.');
                        }
                      }}
                    />
                  </label>

                  {wallpaper?.dataUrl && (
                    <div className="h-16 w-28 rounded-xl overflow-hidden border border-[var(--nx-border)] shrink-0">
                      <img src={wallpaper.dataUrl} alt="Wallpaper preview" className="h-full w-full object-cover" />
                    </div>
                  )}
                </div>

                {wallpaper?.dataUrl && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs nx-text-muted">
                      <span>Background Dim / Readability</span>
                      <span>{Math.round((wallpaper.dim ?? 0.55) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={0.85}
                      step={0.05}
                      value={wallpaper.dim ?? 0.55}
                      onChange={(e) => {
                        const next = { ...wallpaper, dim: Number(e.target.value) };
                        saveCustomWallpaper(next);
                        setWallpaper(next);
                      }}
                      className="w-full accent-[var(--nx-accent)] cursor-pointer"
                    />
                  </div>
                )}
              </div>

            </div>
          )}

          {activeSection === 'sync' && (
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-3xl mx-auto space-y-5">
                {/* Fedora Reachability & Sync Status */}
                <div className="rounded-3xl border nx-card p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className={`h-11 w-11 rounded-2xl flex items-center justify-center ${
                        fedoraOnline ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
                      }`}>
                        {fedoraOnline ? <Wifi className="h-5 w-5" /> : <WifiOff className="h-5 w-5" />}
                      </div>
                      <div>
                        <h2 className="text-base font-bold">
                          {fedoraOnline === null ? 'Checking Fedora Server...' : fedoraOnline ? (getServerStatus().isSecondary ? 'Fedora Secondary Online' : 'Fedora Server Online') : 'Offline — Local Intelligence Active'}
                        </h2>
                        <p className="text-xs nx-text-muted">
                          Nexus v{APP_VERSION} • {isNativeApp() ? 'Android APK' : 'Web Client'} • Model v{syncSummary?.authoritativeVersion || 0}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={syncingNow}
                      onClick={async () => {
                        setSyncingNow(true);
                        await runSyncCycle(user?.id).catch(() => {});
                        await refreshSyncPanel();
                        setSyncingNow(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl nx-accent-bg text-xs font-bold shadow-sm disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                      <span>{syncingNow ? 'Syncing...' : 'Sync Now'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                    <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3">
                      <div className="text-[11px] nx-text-muted">Sync State</div>
                      <div className="text-sm font-bold capitalize mt-0.5">{String(syncSummary?.syncState || 'current').replace(/_/g, ' ')}</div>
                    </div>
                    <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3">
                      <div className="text-[11px] nx-text-muted">Pending Queue</div>
                      <div className="text-sm font-bold mt-0.5">{syncSummary?.pendingCount ?? 0} events</div>
                    </div>
                    <div className="rounded-2xl border border-[var(--nx-border)] nx-subtle p-3 col-span-2 sm:col-span-1">
                      <div className="text-[11px] nx-text-muted">Last Synced</div>
                      <div className="text-xs font-semibold mt-1 truncate">
                        {syncSummary?.lastSyncAt ? new Date(syncSummary.lastSyncAt).toLocaleString() : 'Not yet synced'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Fedora Server URL (for Android APK / custom Tailscale endpoint) */}
                <div className="rounded-3xl border nx-card p-5 sm:p-6 space-y-3">
                  <div className="flex items-center gap-2">
                    <Server className="h-4 w-4 text-sky-400" />
                    <h2 className="text-base font-bold">Fedora Server URL</h2>
                  </div>
                  <p className="text-xs nx-text-muted">
                    Set the Tailscale or LAN HTTPS URL your Android APK connects to when Fedora is reachable.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={serverUrlInput}
                      onChange={(e) => setServerUrlInput(e.target.value)}
                      placeholder="https://fedora.tailb01a30.ts.net:8443"
                      className="flex-1 rounded-2xl border border-[var(--nx-border)] bg-black/20 px-3.5 py-2 text-xs sm:text-sm outline-none focus:border-[var(--nx-accent)]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        setCustomServerUrl(serverUrlInput);
                        setServerSaveMsg('Saved! Testing connection...');
                        await refreshSyncPanel();
                        setServerSaveMsg('Server URL updated.');
                        setTimeout(() => setServerSaveMsg(''), 3000);
                      }}
                      className="px-4 py-2 rounded-2xl nx-accent-bg text-xs font-bold shrink-0"
                    >
                      Save &amp; Test
                    </button>
                  </div>
                  {serverSaveMsg && <div className="text-xs text-emerald-400">{serverSaveMsg}</div>}
                  <div className="pt-2 border-t border-[var(--nx-border)] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs nx-text-muted">Need the latest Android APK?</span>
                    <a
                      href="https://github.com/aditya3747484-creator/Nexus/releases/latest/download/Nexus-debug.apk"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--nx-border)] nx-subtle hover:border-[var(--nx-accent)] text-xs font-semibold"
                    >
                      <Download className="h-3.5 w-3.5 text-sky-400" />
                      <span>Download Latest Android APK</span>
                    </a>
                  </div>
                </div>


                {/* Learned Recommendation Profile */}
                {(syncSummary?.topTopics?.length > 0 || syncSummary?.topArtists?.length > 0 || syncSummary?.topChannels?.length > 0) && (
                  <div className="rounded-3xl border nx-card p-5 sm:p-6 space-y-3">
                    <h2 className="text-base font-bold">Learned Recommendation Profile</h2>
                    <p className="text-xs nx-text-muted">
                      Top interests learned across your synchronized devices (shared between Fedora and Android).
                    </p>
                    <div className="space-y-2.5">
                      {syncSummary?.topTopics?.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold nx-text-muted mb-1">Top Topics</div>
                          <div className="flex flex-wrap gap-1.5">
                            {syncSummary.topTopics.map((t) => (
                              <span key={t.name} className="px-2.5 py-1 rounded-full text-xs font-medium nx-subtle border border-[var(--nx-border)]">
                                {t.name} ({t.score})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {syncSummary?.topArtists?.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold nx-text-muted mb-1">Top Artists (NexTune)</div>
                          <div className="flex flex-wrap gap-1.5">
                            {syncSummary.topArtists.map((a) => (
                              <span key={a.name} className="px-2.5 py-1 rounded-full text-xs font-medium nx-subtle border border-[var(--nx-border)]">
                                {a.name} ({a.score})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {syncSummary?.topChannels?.length > 0 && (
                        <div>
                          <div className="text-[11px] font-semibold nx-text-muted mb-1">Top Channels (Nextube)</div>
                          <div className="flex flex-wrap gap-1.5">
                            {syncSummary.topChannels.map((c) => (
                              <span key={c.name} className="px-2.5 py-1 rounded-full text-xs font-medium nx-subtle border border-[var(--nx-border)]">
                                {c.name} ({c.score})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Registered Devices */}
                <div className="rounded-3xl border nx-card p-5 sm:p-6 space-y-3">
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-rose-400" />
                    <h2 className="text-base font-bold">Registered Devices ({devices.length})</h2>
                  </div>
                  {devices.length === 0 ? (
                    <div className="text-xs nx-text-muted py-2">
                      {fedoraOnline ? 'No registered devices yet.' : 'Connect to Fedora to view registered devices.'}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {devices.map((d) => {
                        const isThisDevice = d.deviceId === syncSummary?.deviceId;
                        return (
                          <div key={d.deviceId} className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--nx-border)] nx-subtle px-3.5 py-2.5">
                            <div className="min-w-0">
                              <div className="text-xs font-bold flex items-center gap-1.5">
                                <span className="truncate">{d.deviceName}</span>
                                {isThisDevice && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/15 text-emerald-400">This device</span>
                                )}
                              </div>
                              <div className="text-[11px] nx-text-muted mt-0.5">
                                {d.platform} • Model v{d.lastAckedModelVersion || 0} • Seen {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : 'recently'}
                              </div>
                            </div>
                            {!isThisDevice && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/sync/devices/${encodeURIComponent(d.deviceId)}`, { method: 'DELETE' }).catch(() => {});
                                  refreshSyncPanel();
                                }}
                                className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/10 shrink-0"
                                title="Remove device"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        </>
      )}
    </div>
  );
}
