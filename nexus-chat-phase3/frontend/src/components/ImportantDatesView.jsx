import { useState } from 'react';
import { CalendarHeart, Plus, Trash2, Heart } from 'lucide-react';

function getDaysUntil(dateStr) {
  if (!dateStr) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const next = new Date(today.getFullYear(), target.getMonth(), target.getDate());
  if (next < today) next.setFullYear(today.getFullYear() + 1);
  return Math.round((next - today) / (1000 * 60 * 60 * 24));
}

function formatReadableDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function ImportantDatesView() {
  const [dates, setDates] = useState(() => {
    try {
      const raw = localStorage.getItem('nexus_important_dates');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');

  const persist = (next) => {
    setDates(next);
    localStorage.setItem('nexus_important_dates', JSON.stringify(next));
  };

  const handleAdd = (e) => {
    e.preventDefault();
    if (!title.trim() || !date) return;
    const item = {
      id: `date-${Date.now()}`,
      title: title.trim(),
      date
    };
    persist([...dates, item]);
    setTitle('');
    setDate('');
  };

  const handleDelete = (id) => {
    persist(dates.filter((d) => d.id !== id));
  };

  const sorted = [...dates]
    .map((d) => ({ ...d, daysLeft: getDaysUntil(d.date) }))
    .sort((a, b) => (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <form
          onSubmit={handleAdd}
          className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2">
            <CalendarHeart className="h-5 w-5 text-pink-500" />
            <h2 className="text-sm font-semibold">Add Important Date</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Our Anniversary"
              className="sm:col-span-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2.5 text-sm outline-none focus:border-violet-500"
            />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2.5 text-sm outline-none focus:border-violet-500"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!title.trim() || !date}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-medium hover:opacity-95 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Save Date
            </button>
          </div>
        </form>

        {sorted.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-zinc-300 dark:border-violet-900/50 p-10 text-center space-y-2">
            <Heart className="h-8 w-8 mx-auto text-pink-500/70" />
            <p className="text-sm font-medium">No important dates yet</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Add your anniversary, birthdays, or special milestones to see live countdowns here and on Home.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {sorted.map((item) => (
              <div
                key={item.id}
                className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 flex items-center justify-between gap-3 shadow-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-11 w-11 rounded-2xl bg-pink-500/15 text-pink-500 flex items-center justify-center shrink-0">
                    <Heart className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{item.title}</p>
                    <p className="text-xs text-violet-500 font-medium">
                      {item.daysLeft === 0
                        ? 'Today! ♡'
                        : `in ${item.daysLeft} day${item.daysLeft === 1 ? '' : 's'}`}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {formatReadableDate(item.date)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  title="Remove date"
                  className="p-2 rounded-full text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
