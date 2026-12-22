import { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Sun,
  Moon,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Server,
  Wifi,
  WifiOff,
  Sparkles
} from 'lucide-react';
import { apiFetch, setCsrfToken, setSessionToken } from '../api/client.js';
import { loginViaRelay } from '../utils/relayClient.js';
import { getApiBase, setCustomServerUrl } from '../utils/serverConfig.js';
import { checkServerHealthNow, subscribeServerStatus, markServerOnline } from '../utils/serverHealth.js';
import { getSecondaryConfig, isUsingSecondary, setActiveServerTarget } from '../utils/serverConfig.js';
import { resetSocketForServerSwitch } from '../utils/socket.js';
import { APP_VERSION } from '../utils/appVersion.js';
import NexusLogoAnimated from './NexusLogoAnimated.jsx';

export default function LoginPage({ darkMode, onToggleTheme, onLoginSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'recovery'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [needs2FA, setNeeds2FA] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [serverStatus, setServerStatus] = useState({ online: true, mode: 'online' });
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBase() || 'https://fedora.tailb01a30.ts.net:8443');

  useEffect(() => {
    const unsub = subscribeServerStatus((st) => setServerStatus(st));
    checkServerHealthNow({ timeoutMs: 4500 }).catch(() => {});
    return unsub;
  }, []);

  const handleSaveServerUrl = async () => {
    const updated = setCustomServerUrl(serverUrlInput);
    setServerUrlInput(updated || 'https://fedora.tailb01a30.ts.net:8443');
    setNotice('Server URL updated. Checking connection...');
    const st = await checkServerHealthNow({ timeoutMs: 5000 }).catch(() => ({ online: false }));
    setNotice(st?.online ? 'Connected to Fedora server!' : 'Saved URL, but Fedora is not responding yet.');
    setTimeout(() => setNotice(''), 3200);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        timeoutMs: 15000,
        body: JSON.stringify({ username, password, ...(totpCode.trim() ? { totpCode: totpCode.trim() } : {}) })
      });
      setCsrfToken(data.csrfToken);
      if (data.sessionToken) setSessionToken(data.sessionToken);
      onLoginSuccess(data.user);
    } catch (err) {
      const fedoraUnreachable =
        !err.status ||
        err.status >= 500 ||
        err.status === 404 ||
        err.status === 405 ||
        err.isNonJsonApi;

      if (fedoraUnreachable) {
        const secCfg = getSecondaryConfig();
        if (secCfg?.secondaryUrl && secCfg.routingMode !== 'primary' && !isUsingSecondary()) {
          try {
            const secResp = await fetch(`${secCfg.secondaryUrl}/api/auth/login`, {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ username, password, ...(totpCode.trim() ? { totpCode: totpCode.trim() } : {}) }),
              signal: AbortSignal.timeout(25000)
            });
            const secData = await secResp.json().catch(() => ({}));
            if (secResp.ok && secData?.user) {
              setActiveServerTarget('secondary');
              resetSocketForServerSwitch();
              markServerOnline();
              setCsrfToken(secData.csrfToken);
              if (secData.sessionToken) setSessionToken(secData.sessionToken);
              onLoginSuccess(secData.user);
              return;
            }
            if (secData?.requires2FA) {
              setNeeds2FA(true);
              setError(secData.error || 'Enter your 6-digit authenticator code.');
              return;
            }
            if (secResp.status >= 400 && secResp.status < 500 && secData?.error) {
              setError(secData.error);
              return;
            }
          } catch {
            // Secondary unreachable too — fall through to Cloud Relay
          }
        }
        try {
          const relayData = await loginViaRelay(username, password);
          onLoginSuccess(relayData.user);
          return;
        } catch (relayErr) {
          const target = getApiBase() || window.location.origin;
          const isAdminGuess = username.trim().toLowerCase() === 'admin';
          if (isAdminGuess) {
            setError(
              `Cannot reach Fedora server (${target}) to sign in as Admin. Check that Fedora is online or tap Server below to set your Tailscale/LAN URL.`
            );
          } else {
            setError(
              `${relayErr.message || 'Relay sign-in failed.'} (Fedora unreachable at ${target})`
            );
          }
          return;
        }
      }
      if (err?.requires2FA || err?.data?.requires2FA) {
        setNeeds2FA(true);
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRecovery = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await apiFetch('/api/auth/recovery/reset', {
        method: 'POST',
        timeoutMs: 15000,
        body: JSON.stringify({ username, recoveryCode, newPassword })
      });
      setNotice(data.message || 'Password updated. You can now log in.');
      setRecoveryCode('');
      setNewPassword('');
      setPassword('');
      setMode('login');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const activeServerLabel = getApiBase()
    ? getApiBase().replace(/^https?:\/\//, '')
    : typeof window !== 'undefined'
    ? window.location.host
    : 'Fedora';

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center px-4 py-8 overflow-hidden bg-zinc-50 dark:bg-[#07080f] transition-colors duration-300">
      {/* Ambient Gemini-inspired floating aurora orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="nx-aurora-drift absolute -top-24 -left-20 h-80 w-80 rounded-full bg-emerald-500/18 dark:bg-emerald-500/15 blur-3xl" />
        <div
          className="nx-aurora-drift absolute top-1/3 -right-24 h-96 w-96 rounded-full bg-sky-500/18 dark:bg-sky-500/15 blur-3xl"
          style={{ animationDelay: '-3s' }}
        />
        <div
          className="nx-aurora-drift absolute -bottom-24 left-1/3 h-80 w-80 rounded-full bg-violet-500/18 dark:bg-violet-500/15 blur-3xl"
          style={{ animationDelay: '-6s' }}
        />
      </div>

      {/* Main Glassmorphic Login Card */}
      <div className="relative z-10 w-full max-w-md rounded-3xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-zinc-950/75 backdrop-blur-2xl p-6 sm:p-8 shadow-2xl shadow-black/10 dark:shadow-black/50">
        {/* Top Row: Server Status Pill + Theme Toggle */}
        <div className="flex items-center justify-between gap-2 mb-6">
          <button
            type="button"
            onClick={() => setShowServerConfig((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
              serverStatus.online
                ? (serverStatus.isSecondary ? 'border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300')
                : 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300'
            }`}
            title="Click to view or change Fedora server URL"
          >
            {serverStatus.online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            <span>{serverStatus.online ? (serverStatus.isSecondary ? 'Fedora Secondary' : 'Fedora Online') : 'Relay / Offline'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-xl border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {/* Animated Logo Hero Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <NexusLogoAnimated size="md" className="mb-3.5" />
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-emerald-500 via-sky-500 to-violet-500 bg-clip-text text-transparent">
              Nexus
            </h1>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-zinc-400">
              v{APP_VERSION}
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 flex items-center gap-1">
            <Sparkles className="h-3 w-3 text-sky-400" />
            <span>{mode === 'login' ? 'Private encrypted space — sign in to continue' : 'Recover your account'}</span>
          </p>
        </div>

        {/* Optional Server URL Drawer */}
        {showServerConfig && (
          <div className="mb-5 rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-100/70 dark:bg-white/[0.04] p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
              <span className="flex items-center gap-1.5">
                <Server className="h-3.5 w-3.5 text-sky-400" />
                Fedora Server URL
              </span>
              <span className="text-[10px] text-zinc-400 truncate max-w-[160px]">{activeServerLabel}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="https://fedora.tailb01a30.ts.net:8443"
                className="flex-1 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-black/40 px-3 py-1.5 text-xs outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={handleSaveServerUrl}
                className="px-3 py-1.5 rounded-xl bg-sky-500 text-white text-xs font-semibold hover:bg-sky-400 transition-colors shrink-0"
              >
                Save
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mb-4 flex items-start gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5"
              >
                Username
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your username"
                className="w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50/90 dark:bg-white/[0.04] px-4 py-3 text-sm outline-none focus:border-sky-400 dark:focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 transition-all"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50/90 dark:bg-white/[0.04] px-4 py-3 pr-11 text-sm outline-none focus:border-sky-400 dark:focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {needs2FA && (
              <div className="space-y-1.5">
                <label htmlFor="login-totp" className="block text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  2FA Code (Authenticator or Recovery Code)
                </label>
                <input
                  id="login-totp"
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456 or XXXXX-XXXXX"
                  className="w-full rounded-2xl border border-emerald-400/50 bg-emerald-500/5 px-4 py-3 text-sm tracking-widest font-mono text-center outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 transition-all"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 via-sky-500 to-violet-500 text-white py-3 text-sm font-bold shadow-lg shadow-sky-500/20 hover:opacity-95 active:scale-[0.99] disabled:opacity-50 transition-all"
            >
              {loading ? 'Signing in...' : needs2FA ? 'Verify & Sign in' : 'Sign in to Nexus'}
            </button>

            <div className="pt-1 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
              >
                {showServerConfig ? 'Hide server' : 'Server settings'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setNotice('');
                  setMode('recovery');
                }}
                className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
              >
                Forgot password?
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRecovery} className="space-y-4">
            <div>
              <label
                htmlFor="rec-username"
                className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5"
              >
                Username
              </label>
              <input
                id="rec-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Your username"
                className="w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50/90 dark:bg-white/[0.04] px-4 py-3 text-sm outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <label
                htmlFor="rec-code"
                className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5"
              >
                One-Time Recovery Code
              </label>
              <div className="relative">
                <input
                  id="rec-code"
                  type="text"
                  required
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX-XXXX"
                  className="w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50/90 dark:bg-white/[0.04] px-4 py-3 pl-10 text-sm font-mono uppercase outline-none focus:border-sky-400"
                />
                <KeyRound className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div>
              <label
                htmlFor="rec-new-pass"
                className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5"
              >
                New Password (min 10 chars)
              </label>
              <div className="relative">
                <input
                  id="rec-new-pass"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={10}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Choose a strong password"
                  className="w-full rounded-2xl border border-zinc-200 dark:border-white/10 bg-zinc-50/90 dark:bg-white/[0.04] px-4 py-3 pr-11 text-sm outline-none focus:border-sky-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 via-sky-500 to-violet-500 text-white py-3 text-sm font-bold shadow-lg shadow-sky-500/20 hover:opacity-95 disabled:opacity-50 transition-all"
            >
              {loading ? 'Resetting...' : 'Reset password'}
            </button>

            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('login');
              }}
              className="w-full flex items-center justify-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 pt-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to sign in
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
