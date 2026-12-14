import { useState } from 'react';
import { Lock, Unlock, ShieldCheck, X } from 'lucide-react';

export async function hashChatPin(pin, userId) {
  const data = new TextEncoder().encode(`nexus-lock:${userId}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getChatLockStorageKey(userId) {
  return `nexus_chat_lock_${userId}`;
}

export function ChatLockScreen({ userId, onUnlock }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleUnlock = async (e) => {
    e.preventDefault();
    if (!pin.trim() || checking) return;
    setChecking(true);
    setError('');
    try {
      const savedHash = localStorage.getItem(getChatLockStorageKey(userId));
      const enteredHash = await hashChatPin(pin.trim(), userId);
      if (savedHash && enteredHash === savedHash) {
        setPin('');
        onUnlock();
      } else {
        setError('Incorrect chat passcode. Please try again.');
      }
    } catch {
      setError('Could not verify passcode.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="absolute inset-0 z-40 backdrop-blur-xl bg-zinc-950/80 flex items-center justify-center p-4 animate-fade-in">
      <form
        onSubmit={handleUnlock}
        className="w-full max-w-xs rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-2xl text-center space-y-4 animate-modal-in"
      >
        <div className="mx-auto h-12 w-12 rounded-2xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
          <Lock className="h-6 w-6" />
        </div>
        <div>
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Chat Locked</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Enter your in-chat passcode to view messages.
          </p>
        </div>

        <input
          type="password"
          inputMode="numeric"
          autoFocus
          value={pin}
          onChange={(e) => {
            setPin(e.target.value);
            setError('');
          }}
          placeholder="Enter passcode"
          className="w-full text-center tracking-widest rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
        />

        {error && <p className="text-xs text-rose-500">{error}</p>}

        <button
          type="submit"
          disabled={!pin.trim() || checking}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:opacity-95 disabled:opacity-50 transition-opacity"
        >
          <Unlock className="h-4 w-4" />
          Unlock Chat
        </button>
      </form>
    </div>
  );
}

export function ChatLockSettingsModal({ userId, hasLock, onLockSaved, onLockRemoved, onLockNow, onClose }) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');

  const handleEnableOrUpdate = async (e) => {
    e.preventDefault();
    setError('');

    if (hasLock) {
      const savedHash = localStorage.getItem(getChatLockStorageKey(userId));
      const curHash = await hashChatPin(currentPin.trim(), userId);
      if (curHash !== savedHash) {
        setError('Current passcode is incorrect.');
        return;
      }
    }

    if (newPin.trim().length < 4) {
      setError('Passcode must be at least 4 characters.');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setError('Passcodes do not match.');
      return;
    }

    const hash = await hashChatPin(newPin.trim(), userId);
    localStorage.setItem(getChatLockStorageKey(userId), hash);
    onLockSaved();
    onClose();
  };

  const handleDisable = async () => {
    setError('');
    const savedHash = localStorage.getItem(getChatLockStorageKey(userId));
    const curHash = await hashChatPin(currentPin.trim(), userId);
    if (curHash !== savedHash) {
      setError('Enter your current passcode above to disable Chat Lock.');
      return;
    }
    localStorage.removeItem(getChatLockStorageKey(userId));
    onLockRemoved();
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 shadow-2xl space-y-4 animate-modal-in"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-500" />
            <h3 className="text-sm font-semibold">In-Chat Passcode Lock</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          When enabled, your chat automatically locks if your connection goes offline or when you reopen the app.
        </p>

        <form onSubmit={handleEnableOrUpdate} className="space-y-3">
          {hasLock && (
            <input
              type="password"
              inputMode="numeric"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
              placeholder="Current passcode"
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          )}

          <input
            type="password"
            inputMode="numeric"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value)}
            placeholder={hasLock ? 'New passcode (min 4 chars)' : 'Set passcode (min 4 chars)'}
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
          />

          <input
            type="password"
            inputMode="numeric"
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value)}
            placeholder="Confirm passcode"
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
          />

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <button
            type="submit"
            className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-sm font-medium text-white hover:opacity-95"
          >
            {hasLock ? 'Update Passcode' : 'Enable Chat Lock'}
          </button>
        </form>

        {hasLock && (
          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onLockNow();
                onClose();
              }}
              className="flex-1 rounded-xl border border-zinc-200 dark:border-zinc-700 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Lock Now
            </button>
            <button
              type="button"
              onClick={handleDisable}
              className="flex-1 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 py-2 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              Disable Lock
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
