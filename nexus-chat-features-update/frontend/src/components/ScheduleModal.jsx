import { useState } from 'react';
import { CalendarClock, Trash2, X, Send } from 'lucide-react';

function toLocalDateTimeValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function ScheduleModal({
  initialBody = '',
  scheduledMessages = [],
  onSchedule,
  onCancelScheduled,
  onClose
}) {
  const defaultDate = new Date(Date.now() + 15 * 60 * 1000);
  const [body, setBody] = useState(initialBody);
  const [dateTime, setDateTime] = useState(toLocalDateTimeValue(defaultDate));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const applyPreset = (minutesFromNow, targetHour = null) => {
    const d = new Date();
    if (targetHour !== null) {
      d.setHours(targetHour, 0, 0, 0);
      if (d.getTime() <= Date.now() + 60_000) {
        d.setDate(d.getDate() + 1);
      }
    } else {
      d.setMinutes(d.getMinutes() + minutesFromNow);
    }
    setDateTime(toLocalDateTimeValue(d));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!body.trim() || submitting) return;
    const chosen = new Date(dateTime);
    if (Number.isNaN(chosen.getTime()) || chosen.getTime() <= Date.now() + 15_000) {
      setError('Pick a time at least 15 seconds in the future.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSchedule(body.trim(), chosen.toISOString());
      setBody('');
      onClose();
    } catch (err) {
      setError(err.message || 'Could not schedule message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 shadow-2xl space-y-4 animate-modal-in max-h-[85vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-indigo-500" />
            <h3 className="text-sm font-semibold">Schedule Message</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write the message you want to schedule..."
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/40 resize-none"
          />

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset(15)}
              className="px-2.5 py-1 rounded-full text-xs bg-zinc-100 dark:bg-zinc-800 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-zinc-700 dark:text-zinc-300 transition-colors"
            >
              In 15 min
            </button>
            <button
              type="button"
              onClick={() => applyPreset(60)}
              className="px-2.5 py-1 rounded-full text-xs bg-zinc-100 dark:bg-zinc-800 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-zinc-700 dark:text-zinc-300 transition-colors"
            >
              In 1 hour
            </button>
            <button
              type="button"
              onClick={() => applyPreset(0, 21)}
              className="px-2.5 py-1 rounded-full text-xs bg-zinc-100 dark:bg-zinc-800 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-zinc-700 dark:text-zinc-300 transition-colors"
            >
              9:00 PM
            </button>
            <button
              type="button"
              onClick={() => applyPreset(0, 9)}
              className="px-2.5 py-1 rounded-full text-xs bg-zinc-100 dark:bg-zinc-800 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-zinc-700 dark:text-zinc-300 transition-colors"
            >
              Tomorrow 9 AM
            </button>
          </div>

          <input
            type="datetime-local"
            value={dateTime}
            min={toLocalDateTimeValue(new Date())}
            onChange={(e) => {
              setDateTime(e.target.value);
              setError('');
            }}
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/40"
          />

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <button
            type="submit"
            disabled={!body.trim() || submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-sm font-medium text-white hover:opacity-95 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Scheduling...' : 'Schedule Message'}
          </button>
        </form>

        {scheduledMessages.length > 0 && (
          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
            <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Upcoming Scheduled ({scheduledMessages.length})
            </p>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {scheduledMessages.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-zinc-800 dark:text-zinc-100 truncate">{item.body}</p>
                    <p className="text-[11px] text-indigo-500 mt-0.5">
                      {new Date(item.scheduledFor).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCancelScheduled(item.id)}
                    className="p-1 text-zinc-400 hover:text-rose-500 shrink-0"
                    title="Cancel scheduled message"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
