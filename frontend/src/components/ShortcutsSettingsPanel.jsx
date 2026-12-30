import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw } from 'lucide-react';
import {
  SHORTCUT_ACTIONS,
  loadShortcuts,
  saveShortcuts,
  resetShortcuts,
  eventToCombo,
  isReservedCombo
} from '../utils/shortcuts.js';

export default function ShortcutsSettingsPanel() {
  const [bindings, setBindings] = useState(() => loadShortcuts());
  const [recordingId, setRecordingId] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!recordingId) return undefined;
    const onKeyDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingId(null);
        setNotice('');
        return;
      }
      const combo = eventToCombo(e);
      if (!combo) return;
      if (isReservedCombo(combo)) {
        setNotice(`"${combo}" is reserved by the browser. Try Alt+key instead.`);
        return;
      }
      const next = { ...bindings, [recordingId]: combo };
      setBindings(next);
      saveShortcuts(next);
      setRecordingId(null);
      setNotice(`Saved "${combo}"!`);
      setTimeout(() => setNotice(''), 2000);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingId, bindings]);

  return (
    <div className="max-w-2xl mx-auto rounded-3xl border nx-card p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Keyboard className="h-4 w-4" />
            Keyboard Shortcuts
          </h2>
          <p className="text-xs nx-text-muted mt-0.5">
            Click any shortcut to press a new key combo. Works great from bed without a mouse!
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const defaults = resetShortcuts();
            setBindings(defaults);
            setRecordingId(null);
            setNotice('Reset to defaults.');
            setTimeout(() => setNotice(''), 2000);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border nx-border text-xs font-medium hover:bg-white/10 shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      {notice && (
        <div className="text-xs px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
          {notice}
        </div>
      )}

      <div className="divide-y divide-white/10">
        {SHORTCUT_ACTIONS.map((action) => {
          const isRecording = recordingId === action.id;
          return (
            <div key={action.id} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">{action.label}</div>
                <div className="text-[11px] nx-text-muted">{action.description}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNotice('');
                  setRecordingId(isRecording ? null : action.id);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono border shrink-0 transition-colors ${
                  isRecording
                    ? 'bg-violet-600 text-white border-violet-400 animate-pulse'
                    : 'nx-border hover:bg-white/10'
                }`}
              >
                {isRecording ? 'Press keys...' : bindings[action.id] || action.defaultKey}
              </button>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] nx-text-muted pt-1">
        Tip: Normal letter keys never trigger while you&apos;re typing in Chat. Use <span className="font-mono">Alt + key</span> or <span className="font-mono">Ctrl + K</span> anytime.
      </p>
    </div>
  );
}
