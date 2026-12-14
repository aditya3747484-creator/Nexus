import { useState } from 'react';
import { ShieldCheck, KeyRound, X, Trash2 } from 'lucide-react';
import {
  deriveE2eeKey,
  getKeyFingerprint,
  saveE2eeKey,
  setE2eeEnabledFlag,
  clearE2eeKey
} from '../utils/e2ee.js';

export default function E2eeModal({
  userId,
  hasKey,
  enabled,
  fingerprint,
  onStateChanged,
  onClose
}) {
  const [passphrase, setPassphrase] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSavePassphrase = async (e) => {
    e.preventDefault();
    if (passphrase.trim().length < 6) {
      setError('Shared secret phrase must be at least 6 characters.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const key = await deriveE2eeKey(passphrase);
      await saveE2eeKey(userId, key, true);
      const fp = await getKeyFingerprint(key);
      onStateChanged({ key, enabled: true, fingerprint: fp });
      setPassphrase('');
      onClose();
    } catch (err) {
      setError(err.message || 'Could not set up encryption key.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = () => {
    const next = !enabled;
    setE2eeEnabledFlag(userId, next);
    onStateChanged((prev) => ({ ...prev, enabled: next }));
  };

  const handleClear = () => {
    clearE2eeKey(userId);
    onStateChanged({ key: null, enabled: false, fingerprint: '' });
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-white dark:bg-[#12111c] border border-zinc-200 dark:border-zinc-800 p-5 shadow-2xl space-y-4 animate-modal-in"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold">End-to-End Encryption</h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                AES-256-GCM inside your browser
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
          Enter the same shared secret phrase on both of your devices. New messages and journal
          entries will be encrypted before leaving your browser—your server only stores unreadable
          ciphertext.
        </p>

        {hasKey && (
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-3 flex items-center justify-between gap-3">
            <div className="text-xs">
              <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                Key Active · {fingerprint}
              </div>
              <div className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80">
                Compare this code with your partner to verify it matches
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleEnabled}
              className={`px-3 py-1 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                enabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              {enabled ? 'ON' : 'PAUSED'}
            </button>
          </div>
        )}

        <form onSubmit={handleSavePassphrase} className="space-y-3">
          <div className="relative">
            <KeyRound className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              value={passphrase}
              onChange={(e) => {
                setPassphrase(e.target.value);
                setError('');
              }}
              placeholder={hasKey ? 'Enter new shared secret phrase...' : 'Enter shared secret phrase (min 6 chars)'}
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] pl-9 pr-3 py-2 text-xs outline-none focus:border-emerald-500"
            />
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <button
            type="submit"
            disabled={saving || !passphrase.trim()}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {saving ? 'Deriving Key...' : hasKey ? 'Update Shared Key' : 'Enable End-to-End Encryption'}
          </button>
        </form>

        {hasKey && (
          <button
            type="button"
            onClick={handleClear}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/40 py-2 text-xs font-medium text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove Key From This Device
          </button>
        )}
      </div>
    </div>
  );
}
