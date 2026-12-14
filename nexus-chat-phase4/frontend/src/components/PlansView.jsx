import { useState } from 'react';
import {
  CalendarDays,
  BellRing,
  ListChecks,
  ArrowLeft,
  ChevronRight,
  Plus,
  Trash2,
  CheckCircle2,
  Circle
} from 'lucide-react';

function useStoredList(key) {
  const [items, setItems] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const save = (next) => {
    setItems(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [items, save];
}

export default function PlansView() {
  const [activeSection, setActiveSection] = useState(null); // null | 'calendar' | 'reminders' | 'bucket'
  const [events, setEvents] = useStoredList('nexus_plans_calendar');
  const [reminders, setReminders] = useStoredList('nexus_plans_reminders');
  const [bucket, setBucket] = useStoredList('nexus_plans_bucket');

  // Form states
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evTime, setEvTime] = useState('');
  const [remText, setRemText] = useState('');
  const [remDate, setRemDate] = useState('');
  const [bucketText, setBucketText] = useState('');

  const cards = [
    {
      id: 'calendar',
      title: 'Calendar',
      desc: 'Plan dates, hangouts & upcoming events',
      icon: CalendarDays,
      badge: events.length > 0 ? `${events.length}` : null
    },
    {
      id: 'reminders',
      title: 'Reminders',
      desc: 'Keep track of things not to forget',
      icon: BellRing,
      badge: reminders.filter((r) => !r.done).length > 0 ? `${reminders.filter((r) => !r.done).length} active` : null
    },
    {
      id: 'bucket',
      title: 'Bucket List',
      desc: 'Places to go & things to do together',
      icon: ListChecks,
      badge: bucket.length > 0 ? `${bucket.filter((b) => b.done).length}/${bucket.length}` : null
    }
  ];

  const activeMeta = cards.find((c) => c.id === activeSection);

  const handleAddEvent = (e) => {
    e.preventDefault();
    if (!evTitle.trim() || !evDate) return;
    setEvents([...events, { id: `ev-${Date.now()}`, title: evTitle.trim(), date: evDate, time: evTime }]);
    setEvTitle('');
    setEvDate('');
    setEvTime('');
  };

  const handleAddReminder = (e) => {
    e.preventDefault();
    if (!remText.trim()) return;
    setReminders([{ id: `rem-${Date.now()}`, text: remText.trim(), date: remDate, done: false }, ...reminders]);
    setRemText('');
    setRemDate('');
  };

  const handleAddBucket = (e) => {
    e.preventDefault();
    if (!bucketText.trim()) return;
    setBucket([{ id: `b-${Date.now()}`, text: bucketText.trim(), done: false }, ...bucket]);
    setBucketText('');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-zinc-50 dark:bg-[#090910]">
      {!activeSection ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="space-y-1 px-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Plans</h1>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                Organise your schedule, reminders, and shared dreams ♡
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
                    className="group text-left rounded-3xl border border-zinc-200/90 dark:border-violet-900/40 bg-white dark:bg-[#12101e] hover:border-violet-500/60 hover:bg-violet-50/40 dark:hover:bg-[#18142b] p-5 sm:p-6 shadow-xs hover:shadow-lg hover:shadow-violet-950/20 transition-all flex flex-col justify-between gap-5 min-h-[168px]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-violet-500/20 to-indigo-500/15 border border-violet-500/25 text-violet-600 dark:text-violet-400 flex items-center justify-center group-hover:scale-105 transition-transform">
                        <Icon className="h-7 w-7" />
                      </div>
                      {card.badge && (
                        <span className="px-2.5 py-1 rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300 text-xs font-medium">
                          {card.badge}
                        </span>
                      )}
                    </div>

                    <div className="flex items-end justify-between gap-3">
                      <div className="space-y-1">
                        <h2 className="text-base sm:text-lg font-semibold">{card.title}</h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                      <span className="h-8 w-8 rounded-full bg-violet-500/10 text-violet-500 flex items-center justify-center shrink-0 group-hover:bg-violet-600 group-hover:text-white transition-colors">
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
          <div className="shrink-0 border-b border-zinc-200 dark:border-violet-950/60 bg-white dark:bg-[#100e1a] px-4 py-3">
            <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveSection(null)}
                className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:text-violet-500 transition-colors"
              >
                <ArrowLeft className="h-5 w-5" />
                <span>{activeMeta?.title}</span>
              </button>
              <span className="text-xs text-zinc-400 hidden sm:inline">{activeMeta?.desc}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            <div className="max-w-3xl mx-auto space-y-5">
              {activeSection === 'calendar' && (
                <>
                  <form
                    onSubmit={handleAddEvent}
                    className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 space-y-3"
                  >
                    <h2 className="text-sm font-semibold">Add Event</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={evTitle}
                        onChange={(e) => setEvTitle(e.target.value)}
                        placeholder="Event title..."
                        className="sm:col-span-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2.5 text-sm outline-none focus:border-violet-500"
                      />
                      <input
                        type="date"
                        value={evDate}
                        onChange={(e) => setEvDate(e.target.value)}
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2 text-sm outline-none focus:border-violet-500"
                      />
                      <input
                        type="time"
                        value={evTime}
                        onChange={(e) => setEvTime(e.target.value)}
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2 text-sm outline-none focus:border-violet-500"
                      />
                      <button
                        type="submit"
                        disabled={!evTitle.trim() || !evDate}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-medium hover:opacity-95 disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        Add
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2.5">
                    {events.length === 0 ? (
                      <p className="text-center py-10 text-xs text-zinc-500">No events planned yet.</p>
                    ) : (
                      [...events]
                        .sort((a, b) => a.date.localeCompare(b.date))
                        .map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-2xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-4 flex items-center justify-between gap-3"
                          >
                            <div>
                              <p className="text-sm font-semibold">{ev.title}</p>
                              <p className="text-xs text-violet-500">
                                {ev.date} {ev.time ? `· ${ev.time}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEvents(events.filter((x) => x.id !== ev.id))}
                              className="p-2 rounded-full text-zinc-400 hover:text-rose-500"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))
                    )}
                  </div>
                </>
              )}

              {activeSection === 'reminders' && (
                <>
                  <form
                    onSubmit={handleAddReminder}
                    className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 space-y-3"
                  >
                    <h2 className="text-sm font-semibold">New Reminder</h2>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={remText}
                        onChange={(e) => setRemText(e.target.value)}
                        placeholder="Remind me to..."
                        className="flex-1 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2.5 text-sm outline-none focus:border-violet-500"
                      />
                      <input
                        type="date"
                        value={remDate}
                        onChange={(e) => setRemDate(e.target.value)}
                        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2 text-sm outline-none focus:border-violet-500"
                      />
                      <button
                        type="submit"
                        disabled={!remText.trim()}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-medium hover:opacity-95 disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" />
                        Add
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {reminders.length === 0 ? (
                      <p className="text-center py-10 text-xs text-zinc-500">No reminders yet.</p>
                    ) : (
                      reminders.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-2xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-3.5 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setReminders(reminders.map((x) => (x.id === r.id ? { ...x, done: !x.done } : x)))
                            }
                            className="flex items-center gap-3 text-left flex-1 min-w-0"
                          >
                            {r.done ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                            ) : (
                              <Circle className="h-5 w-5 text-zinc-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <p className={`text-sm ${r.done ? 'line-through text-zinc-400' : 'font-medium'}`}>
                                {r.text}
                              </p>
                              {r.date && <p className="text-[11px] text-violet-500">{r.date}</p>}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReminders(reminders.filter((x) => x.id !== r.id))}
                            className="p-2 rounded-full text-zinc-400 hover:text-rose-500 shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {activeSection === 'bucket' && (
                <>
                  <form
                    onSubmit={handleAddBucket}
                    className="rounded-3xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-5 flex gap-2.5"
                  >
                    <input
                      type="text"
                      value={bucketText}
                      onChange={(e) => setBucketText(e.target.value)}
                      placeholder="Add something to do together..."
                      className="flex-1 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0b0a12] px-3.5 py-2.5 text-sm outline-none focus:border-violet-500"
                    />
                    <button
                      type="submit"
                      disabled={!bucketText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-medium hover:opacity-95 disabled:opacity-50"
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </button>
                  </form>

                  <div className="space-y-2">
                    {bucket.length === 0 ? (
                      <p className="text-center py-10 text-xs text-zinc-500">Your bucket list is empty — add your first dream!</p>
                    ) : (
                      bucket.map((b) => (
                        <div
                          key={b.id}
                          className="rounded-2xl border border-zinc-200/80 dark:border-violet-900/40 bg-white dark:bg-[#12111c] p-3.5 flex items-center justify-between gap-3"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setBucket(bucket.map((x) => (x.id === b.id ? { ...x, done: !x.done } : x)))
                            }
                            className="flex items-center gap-3 text-left flex-1 min-w-0"
                          >
                            {b.done ? (
                              <CheckCircle2 className="h-5 w-5 text-violet-500 shrink-0" />
                            ) : (
                              <Circle className="h-5 w-5 text-zinc-400 shrink-0" />
                            )}
                            <span className={`text-sm ${b.done ? 'line-through text-zinc-400' : 'font-medium'}`}>
                              {b.text}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setBucket(bucket.filter((x) => x.id !== b.id))}
                            className="p-2 rounded-full text-zinc-400 hover:text-rose-500 shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
