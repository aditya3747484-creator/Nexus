import React, { useEffect, useState } from 'react';
import { X, Clock, Shield, Check, RotateCcw, Loader2 } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import {
  PRESENCE_STATUSES,
  STATUS_DURATIONS,
  CUSTOM_EMOJI_SUGGESTIONS
} from '../utils/presenceStatuses.js';

export default function PresenceStatusPopup({
  open,
  onClose,
  currentStatus,
  currentPrivacy,
  onStatusChanged,
  onPrivacyChanged
}) {
  const [tab, setTab] = useState('status'); // 'status' | 'privacy'
  const [selectedKey, setSelectedKey] = useState('active');
  const [customEmoji, setCustomEmoji] = useState('✨');
  const [customText, setCustomText] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const [privacy, setPrivacy] = useState({
    presenceVisibility: 'everyone',
    shareLastSeen: true,
    shareOnlineStatus: true,
    shareCustomStatus: true,
    invisibleMode: false
  });

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTab('status');
    setSelectedKey(currentStatus?.key || 'active');
    setCustomEmoji(currentStatus?.emoji || '✨');
    setCustomText(currentStatus?.key === 'custom' ? currentStatus?.text || '' : '');
    setDurationMinutes(null);
    if (currentPrivacy) {
      setPrivacy({
        presenceVisibility: currentPrivacy.presenceVisibility || 'everyone',
        shareLastSeen: currentPrivacy.shareLastSeen !== false,
        shareOnlineStatus: currentPrivacy.shareOnlineStatus !== false,
        shareCustomStatus: currentPrivacy.shareCustomStatus !== false,
        invisibleMode: Boolean(currentPrivacy.invisibleMode)
      });
    }
  }, [open, currentStatus, currentPrivacy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSaveStatus = async (overrideKey = null) => {
    const key = overrideKey || selectedKey;
    if (key === 'custom' && !customText.trim()) {
      setError('Enter a short custom status text.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch('/api/status/presence', {
        method: 'PUT',
        body: JSON.stringify({
          statusKey: key,
          customEmoji: key === 'custom' ? (customEmoji.trim() || '✨') : null,
          customText: key === 'custom' ? customText.trim() : null,
          durationMinutes: key === 'active' ? null : durationMinutes
        })
      });
      if (res?.availability) {
        onStatusChanged?.(res.availability);
      }
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Failed to update status.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrivacy = async (nextPrivacy) => {
    setPrivacy(nextPrivacy);
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch('/api/status/privacy', {
        method: 'PUT',
        body: JSON.stringify(nextPrivacy)
      });
      if (res?.privacy) {
        onPrivacyChanged?.(res.privacy);
      }
    } catch (err) {
      setError(err?.message || 'Failed to update privacy.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--nx-border)] bg-[var(--nx-surface,#12121a)] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[var(--nx-border)] flex items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-xl bg-white/5 border border-[var(--nx-border)]">
            <button
              type="button"
              onClick={() => setTab('status')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                tab === 'status' ? 'nx-accent-bg' : 'opacity-70 hover:opacity-100'
              }`}
            >
              Set Status
            </button>
            <button
              type="button"
              onClick={() => setTab('privacy')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
                tab === 'privacy' ? 'nx-accent-bg' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Shield className="w-3 h-3" />
              Privacy
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close status popup"
            className="p-1.5 rounded-xl hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4">
          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          {tab === 'status' ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                {PRESENCE_STATUSES.map((s) => {
                  const active = selectedKey === s.key;
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setSelectedKey(s.key)}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs transition ${
                        active
                          ? `${s.bgClass} font-semibold scale-[1.01]`
                          : 'border-[var(--nx-border)] nx-subtle hover:border-white/25'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="text-sm leading-none shrink-0">{s.emoji}</span>
                        <span className="truncate">{s.label}</span>
                      </span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {selectedKey === 'custom' && (
                <div className="p-3 rounded-2xl border border-[var(--nx-border)] bg-white/[0.03] space-y-2.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      value={customEmoji}
                      onChange={(e) => setCustomEmoji(e.target.value)}
                      className="w-12 text-center text-base rounded-xl border border-[var(--nx-border)] nx-subtle py-1.5 outline-none focus:border-[var(--nx-accent)]"
                      aria-label="Custom status emoji"
                    />
                    <input
                      type="text"
                      maxLength={40}
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value)}
                      placeholder="What are you up to?"
                      className="flex-1 rounded-xl border border-[var(--nx-border)] nx-subtle px-3 py-1.5 text-xs outline-none focus:border-[var(--nx-accent)]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {CUSTOM_EMOJI_SUGGESTIONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setCustomEmoji(em)}
                        className={`w-7 h-7 rounded-lg text-sm flex items-center justify-center border transition ${
                          customEmoji === em
                            ? 'nx-accent-bg border-fuchsia-400/50'
                            : 'border-transparent hover:bg-white/10'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedKey !== 'active' && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold opacity-75">
                    <Clock className="w-3.5 h-3.5" />
                    Clear after
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STATUS_DURATIONS.map((d) => {
                      const active = durationMinutes === d.minutes;
                      return (
                        <button
                          key={String(d.minutes)}
                          type="button"
                          onClick={() => setDurationMinutes(d.minutes)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                            active
                              ? 'nx-accent-bg border-fuchsia-400/40'
                              : 'border-[var(--nx-border)] nx-subtle opacity-80 hover:opacity-100'
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveStatus('active')}
                  className="px-3 py-2.5 rounded-xl border border-[var(--nx-border)] nx-subtle hover:bg-white/10 text-xs font-medium inline-flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveStatus()}
                  className="flex-1 py-2.5 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Status
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold opacity-80">Who can see your presence</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'everyone', label: 'Everyone' },
                    { id: 'contacts', label: 'Contacts' },
                    { id: 'nobody', label: 'Nobody' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={saving}
                      onClick={() => handleSavePrivacy({ ...privacy, presenceVisibility: opt.id })}
                      className={`py-2 rounded-xl border text-xs font-medium transition ${
                        privacy.presenceVisibility === opt.id
                          ? 'nx-accent-bg border-fuchsia-400/40'
                          : 'border-[var(--nx-border)] nx-subtle opacity-80 hover:opacity-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[var(--nx-border)] rounded-2xl border border-[var(--nx-border)] bg-white/[0.02]">
                {[
                  {
                    key: 'invisibleMode',
                    label: 'Invisible mode',
                    desc: 'Stay online while appearing hidden to others',
                    invert: false
                  },
                  {
                    key: 'shareLastSeen',
                    label: 'Hide last seen',
                    desc: 'Never show your last active timestamp',
                    invert: true
                  },
                  {
                    key: 'shareOnlineStatus',
                    label: 'Hide online presence',
                    desc: 'Hide the green online dot from others',
                    invert: true
                  },
                  {
                    key: 'shareCustomStatus',
                    label: 'Hide custom status',
                    desc: 'Keep your activity status private',
                    invert: true
                  }
                ].map((row) => {
                  const checked = row.invert ? !privacy[row.key] : Boolean(privacy[row.key]);
                  return (
                    <div key={row.key} className="px-3.5 py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold">{row.label}</p>
                        <p className="text-[11px] opacity-60">{row.desc}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        disabled={saving}
                        onClick={() =>
                          handleSavePrivacy({
                            ...privacy,
                            [row.key]: row.invert ? checked : !checked
                          })
                        }
                        className={`w-10 h-6 rounded-full p-0.5 transition shrink-0 ${
                          checked ? 'bg-emerald-500' : 'bg-white/15'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            checked ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
