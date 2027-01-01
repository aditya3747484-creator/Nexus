import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  BellRing,
  ListTodo,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Tag,
  Heart,
  Sparkles,
  Clock
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { getSocket } from '../utils/socket.js';

const PLANNER_CACHE_KEY = 'nexus_planner_v1_cache';
const IMPORTANT_DATES_KEY = 'nexus_important_dates';

const EVENT_TAGS = [
  { id: 'date', label: 'Date', dot: 'bg-pink-400', chip: 'bg-pink-500/15 text-pink-200 border-pink-400/30' },
  { id: 'study', label: 'Study', dot: 'bg-sky-400', chip: 'bg-sky-500/15 text-sky-200 border-sky-400/30' },
  { id: 'birthday', label: 'Birthday', dot: 'bg-amber-400', chip: 'bg-amber-500/15 text-amber-200 border-amber-400/30' },
  { id: 'anniversary', label: 'Anniversary', dot: 'bg-rose-400', chip: 'bg-rose-500/15 text-rose-200 border-rose-400/30' },
  { id: 'health', label: 'Health', dot: 'bg-emerald-400', chip: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30' },
  { id: 'fun', label: 'Fun', dot: 'bg-violet-400', chip: 'bg-violet-500/15 text-violet-200 border-violet-400/30' },
  { id: 'other', label: 'Other', dot: 'bg-zinc-400', chip: 'bg-zinc-500/15 text-zinc-200 border-zinc-400/30' }
];

const PRIORITY_META = {
  high: { label: 'High', chip: 'bg-rose-500/15 text-rose-200 border-rose-400/30' },
  medium: { label: 'Medium', chip: 'bg-amber-500/15 text-amber-200 border-amber-400/30' },
  low: { label: 'Low', chip: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30' }
};

function getTagMeta(id) {
  return EVENT_TAGS.find((t) => t.id === id) || EVENT_TAGS[EVENT_TAGS.length - 1];
}

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function seedFromLegacyLocal() {
  const cached = readLocalJson(PLANNER_CACHE_KEY, null);
  if (cached && typeof cached === 'object') {
    return {
      events: Array.isArray(cached.events) ? cached.events : [],
      reminders: Array.isArray(cached.reminders) ? cached.reminders : [],
      todos: Array.isArray(cached.todos) ? cached.todos : [],
      notifications: Array.isArray(cached.notifications) ? cached.notifications : []
    };
  }
  const legacyEvents = readLocalJson('nexus_plans_calendar', []);
  const legacyReminders = readLocalJson('nexus_plans_reminders', []);
  const legacyBucket = readLocalJson('nexus_plans_bucket', []);
  return {
    events: Array.isArray(legacyEvents)
      ? legacyEvents.map((e) => ({ ...e, tag: e.tag || 'date' }))
      : [],
    reminders: Array.isArray(legacyReminders) ? legacyReminders : [],
    todos: Array.isArray(legacyBucket)
      ? legacyBucket.map((b) => ({
          id: b.id || Date.now() + Math.random(),
          text: b.text || '',
          date: b.date || '',
          priority: b.priority || 'medium',
          done: Boolean(b.done)
        }))
      : [],
    notifications: []
  };
}

function formatHumanDate(iso) {
  if (!iso) return 'No date';
  const today = toIsoDate(new Date());
  const tom = new Date();
  tom.setDate(tom.getDate() + 1);
  const tomorrow = toIsoDate(tom);
  if (iso === today) return 'Today';
  if (iso === tomorrow) return 'Tomorrow';
  try {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return iso;
  }
}

export default function PlansView({ currentUser }) {
  const [activeSection, setActiveSection] = useState('calendar'); // 'calendar' | 'todos' | 'reminders'
  const [planner, setPlanner] = useState(() => seedFromLegacyLocal());
  const [importantDates, setImportantDates] = useState(() => readLocalJson(IMPORTANT_DATES_KEY, []));
  const [syncing, setSyncing] = useState(false);

  // Calendar view state
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(todayIso);

  // Forms
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(todayIso);
  const [evTime, setEvTime] = useState('');
  const [evTag, setEvTag] = useState('date');
  const [evNote, setEvNote] = useState('');

  const [todoText, setTodoText] = useState('');
  const [todoDate, setTodoDate] = useState(todayIso);
  const [todoPriority, setTodoPriority] = useState('medium');

  const [remText, setRemText] = useState('');
  const [remDate, setRemDate] = useState(todayIso);
  const [remTime, setRemTime] = useState('');

  const myName = currentUser?.displayName || currentUser?.username || 'Partner';

  // Load planner from backend & subscribe to live Socket.IO updates
  const loadPlanner = useCallback(async () => {
    try {
      const res = await apiFetch('/api/space/planner');
      if (res?.planner) {
        setPlanner((prev) => {
          const serverHasData =
            (res.planner.events?.length || 0) +
              (res.planner.reminders?.length || 0) +
              (res.planner.todos?.length || 0) +
              (res.planner.notifications?.length || 0) >
            0;
          const next = serverHasData ? res.planner : prev;
          try { localStorage.setItem(PLANNER_CACHE_KEY, JSON.stringify(next)); } catch {}
          return next;
        });
      }
    } catch {
      // Offline — keep cached planner
    }
  }, []);

  useEffect(() => {
    loadPlanner();
    setImportantDates(readLocalJson(IMPORTANT_DATES_KEY, []));
    const socket = getSocket();
    const onUpdated = (payload) => {
      if (!payload?.planner) return;
      setPlanner(payload.planner);
      try { localStorage.setItem(PLANNER_CACHE_KEY, JSON.stringify(payload.planner)); } catch {}
    };
    socket?.on('planner:updated', onUpdated);
    return () => socket?.off('planner:updated', onUpdated);
  }, [loadPlanner]);

  const persistPlanner = useCallback(
    async (nextPlanner, notifMeta = null) => {
      const notifications = [...(nextPlanner.notifications || [])];
      if (notifMeta) {
        notifications.unshift({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: notifMeta.kind, // 'todo' | 'reminder' | 'event'
          text: notifMeta.text,
          date: notifMeta.date || '',
          byName: myName,
          byId: currentUser?.id || null,
          createdAt: new Date().toISOString()
        });
      }
      const finalPlanner = {
        events: nextPlanner.events || [],
        reminders: nextPlanner.reminders || [],
        todos: nextPlanner.todos || [],
        notifications: notifications.slice(0, 40)
      };

      setPlanner(finalPlanner);
      try { localStorage.setItem(PLANNER_CACHE_KEY, JSON.stringify(finalPlanner)); } catch {}
      try {
        window.dispatchEvent(new CustomEvent('nexus:planner-updated', { detail: { planner: finalPlanner, notif: notifMeta } }));
      } catch {}

      setSyncing(true);
      try {
        await apiFetch('/api/space/planner', {
          method: 'PUT',
          body: JSON.stringify({ planner: finalPlanner })
        });
      } catch {
        // Stays saved locally until back online
      } finally {
        setSyncing(false);
      }
    },
    [currentUser?.id, myName]
  );

  // Merge Important Dates into monthly calendar markers (match month+day every year)
  const importantByIso = useMemo(() => {
    const map = {};
    for (const d of importantDates || []) {
      const raw = d.date || d.day || '';
      if (!raw || typeof raw !== 'string') continue;
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        const [, mm, dd] = raw.split('-');
        const isoThisYear = `${viewYear}-${mm}-${dd}`;
        if (!map[isoThisYear]) map[isoThisYear] = [];
        map[isoThisYear].push({ id: `imp-${d.id || raw}`, title: d.title || d.label || 'Important Date' });
        if (!map[raw]) map[raw] = [];
        if (!map[raw].some((x) => x.title === (d.title || d.label || 'Important Date'))) {
          map[raw].push({ id: `imp-exact-${d.id || raw}`, title: d.title || d.label || 'Important Date' });
        }
      }
    }
    return map;
  }, [importantDates, viewYear]);

  // Calendar grid days
  const calendarDays = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startWeekday; i += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(toIsoDate(new Date(viewYear, viewMonth, day)));
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric'
  });

  const shiftMonth = (delta) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  // Items for selected date
  const selectedDayData = useMemo(() => {
    return {
      important: importantByIso[selectedDate] || [],
      events: (planner.events || []).filter((e) => e.date === selectedDate),
      reminders: (planner.reminders || []).filter((r) => r.date === selectedDate),
      todos: (planner.todos || []).filter((t) => t.date === selectedDate)
    };
  }, [importantByIso, planner, selectedDate]);

  // Handlers
  const handleAddEvent = (e) => {
    e.preventDefault();
    if (!evTitle.trim() || !evDate) return;
    const item = {
      id: `${Date.now()}`,
      title: evTitle.trim(),
      date: evDate,
      time: evTime,
      tag: evTag,
      note: evNote.trim(),
      byName: myName
    };
    const next = { ...planner, events: [item, ...(planner.events || [])] };
    persistPlanner(next, {
      kind: 'event',
      text: `Added "${item.title}" to Calendar (${formatHumanDate(item.date)})`,
      date: item.date
    });
    setEvTitle('');
    setEvTime('');
    setEvNote('');
    setSelectedDate(item.date);
  };

  const handleDeleteEvent = (id) => {
    persistPlanner({ ...planner, events: (planner.events || []).filter((e) => e.id !== id) });
  };

  const handleAddTodo = (e) => {
    e.preventDefault();
    if (!todoText.trim()) return;
    const item = {
      id: `${Date.now()}`,
      text: todoText.trim(),
      date: todoDate || '',
      priority: todoPriority,
      done: false,
      byName: myName
    };
    const next = { ...planner, todos: [item, ...(planner.todos || [])] };
    persistPlanner(next, {
      kind: 'todo',
      text: `New To-Do: "${item.text}"${item.date ? ` (${formatHumanDate(item.date)})` : ''}`,
      date: item.date
    });
    setTodoText('');
  };

  const handleToggleTodo = (item) => {
    const nextDone = !item.done;
    const nextTodos = (planner.todos || []).map((t) =>
      t.id === item.id ? { ...t, done: nextDone } : t
    );
    persistPlanner(
      { ...planner, todos: nextTodos },
      {
        kind: 'todo',
        text: `${nextDone ? 'Completed' : 'Reopened'} To-Do: "${item.text}"`,
        date: item.date || ''
      }
    );
  };

  const handleDeleteTodo = (id) => {
    persistPlanner({ ...planner, todos: (planner.todos || []).filter((t) => t.id !== id) });
  };

  const handleAddReminder = (e) => {
    e.preventDefault();
    if (!remText.trim()) return;
    const item = {
      id: `${Date.now()}`,
      text: remText.trim(),
      date: remDate || '',
      time: remTime || '',
      done: false,
      byName: myName
    };
    const next = { ...planner, reminders: [item, ...(planner.reminders || [])] };
    persistPlanner(next, {
      kind: 'reminder',
      text: `New Reminder: "${item.text}"${item.date ? ` (${formatHumanDate(item.date)})` : ''}`,
      date: item.date
    });
    setRemText('');
    setRemTime('');
  };

  const handleToggleReminder = (item) => {
    const nextDone = !item.done;
    const nextReminders = (planner.reminders || []).map((r) =>
      r.id === item.id ? { ...r, done: nextDone } : r
    );
    persistPlanner(
      { ...planner, reminders: nextReminders },
      {
        kind: 'reminder',
        text: `${nextDone ? 'Done' : 'Active'} Reminder: "${item.text}"`,
        date: item.date || ''
      }
    );
  };

  const handleDeleteReminder = (id) => {
    persistPlanner({
      ...planner,
      reminders: (planner.reminders || []).filter((r) => r.id !== id)
    });
  };

  // Group To-Do list by date
  const groupedTodos = useMemo(() => {
    const sorted = [...(planner.todos || [])].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (!a.date && b.date) return 1;
      if (a.date && !b.date) return -1;
      return (a.date || '').localeCompare(b.date || '');
    });
    const groups = new Map();
    for (const t of sorted) {
      const key = t.date || 'no-date';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    return Array.from(groups.entries());
  }, [planner.todos]);

  const openTodoCount = (planner.todos || []).filter((t) => !t.done).length;
  const openRemCount = (planner.reminders || []).filter((r) => !r.done).length;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden nx-bg">
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="max-w-5xl mx-auto space-y-5">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Plans &amp; To-Do</h1>
              <p className="text-xs sm:text-sm nx-text-muted">
                Shared Calendar, Date-wise To-Do List &amp; Reminders — updates notify your partner in Miss Nat Hub
              </p>
            </div>
            {syncing && (
              <span className="text-[11px] nx-text-muted inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 animate-pulse" /> Syncing live…
              </span>
            )}
          </div>

          {/* Section Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'calendar', label: 'Calendar', icon: CalendarDays, count: (planner.events || []).length + (importantDates || []).length },
              { id: 'todos', label: 'To-Do List', icon: ListTodo, count: openTodoCount },
              { id: 'reminders', label: 'Reminders', icon: BellRing, count: openRemCount }
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSection(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold border transition-all ${
                    active
                      ? 'nx-accent-bg border-transparent shadow-sm'
                      : 'border-white/10 bg-white/[0.04] nx-text-muted hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${active ? 'bg-black/25' : 'bg-white/10'}`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* CALENDAR SECTION */}
          {activeSection === 'calendar' && (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
              <div className="lg:col-span-3 rounded-3xl border border-white/10 nx-card p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold">{monthLabel}</h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date();
                        setViewYear(now.getFullYear());
                        setViewMonth(now.getMonth());
                        setSelectedDate(toIsoDate(now));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-white/10 bg-white/[0.04] text-[11px] font-medium hover:bg-white/10"
                    >
                      Today
                    </button>
                    <button type="button" onClick={() => shiftMonth(-1)} className="p-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10">
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={() => shiftMonth(1)} className="p-1.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/10">
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wider nx-text-muted">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d} className="py-1">{d}</div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {calendarDays.map((iso, i) => {
                    if (!iso) return <div key={`empty-${i}`} className="aspect-square" />;
                    const dayNum = Number(iso.split('-')[2]);
                    const isToday = iso === todayIso;
                    const isSelected = iso === selectedDate;
                    const dayEvents = (planner.events || []).filter((e) => e.date === iso);
                    const dayRems = (planner.reminders || []).filter((r) => r.date === iso && !r.done);
                    const dayTodos = (planner.todos || []).filter((t) => t.date === iso && !t.done);
                    const dayImp = importantByIso[iso] || [];
                    const hasAny = dayEvents.length + dayRems.length + dayTodos.length + dayImp.length > 0;

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => {
                          setSelectedDate(iso);
                          setEvDate(iso);
                          setTodoDate(iso);
                          setRemDate(iso);
                        }}
                        className={`aspect-square rounded-2xl border p-1 flex flex-col items-center justify-center gap-1 transition-all ${
                          isSelected
                            ? 'nx-accent-bg border-transparent shadow-md scale-[1.03]'
                            : isToday
                              ? 'border-sky-400/60 bg-sky-500/10'
                              : hasAny
                                ? 'border-white/15 bg-white/[0.06] hover:bg-white/10'
                                : 'border-white/[0.05] bg-white/[0.02] hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="text-xs font-semibold leading-none">{dayNum}</span>
                        {hasAny && (
                          <div className="flex items-center justify-center gap-0.5 flex-wrap">
                            {dayImp.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />}
                            {dayEvents.slice(0, 2).map((ev) => (
                              <span key={ev.id} className={`h-1.5 w-1.5 rounded-full ${getTagMeta(ev.tag).dot}`} />
                            ))}
                            {dayTodos.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                            {dayRems.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] nx-text-muted">
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-400" /> Important Date</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-pink-400" /> Event</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" /> To-Do</span>
                  <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> Reminder</span>
                </div>
              </div>

              {/* Selected Day Panel */}
              <div className="lg:col-span-2 rounded-3xl border border-white/10 nx-card p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider nx-text-muted">Selected Date</div>
                    <h3 className="text-base font-bold">{formatHumanDate(selectedDate)}</h3>
                  </div>
                  <span className="text-[10px] font-mono nx-text-muted">{selectedDate}</span>
                </div>

                {/* Day items */}
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {selectedDayData.important.map((imp) => (
                    <div key={imp.id} className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs flex items-center gap-2">
                      <Heart className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                      <span className="font-medium text-rose-100">{imp.title}</span>
                    </div>
                  ))}
                  {selectedDayData.events.map((ev) => {
                    const tag = getTagMeta(ev.tag);
                    return (
                      <div key={ev.id} className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold truncate">{ev.title}</span>
                            <span className={`px-1.5 py-0.5 rounded-full text-[9px] border ${tag.chip}`}>{tag.label}</span>
                          </div>
                          {(ev.time || ev.note) && (
                            <div className="text-[10px] nx-text-muted">
                              {ev.time && `${ev.time} • `}{ev.note}
                            </div>
                          )}
                        </div>
                        <button type="button" onClick={() => handleDeleteEvent(ev.id)} className="p-1 nx-text-muted hover:text-rose-400">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                  {selectedDayData.todos.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleToggleTodo(t)}
                      className="w-full text-left rounded-xl border border-emerald-400/20 bg-emerald-500/5 px-3 py-2 text-xs flex items-center gap-2"
                    >
                      {t.done ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> : <Circle className="h-3.5 w-3.5 text-emerald-300 shrink-0" />}
                      <span className={t.done ? 'line-through nx-text-muted' : ''}>{t.text}</span>
                    </button>
                  ))}
                  {selectedDayData.reminders.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => handleToggleReminder(r)}
                      className="w-full text-left rounded-xl border border-amber-400/20 bg-amber-500/5 px-3 py-2 text-xs flex items-center gap-2"
                    >
                      <BellRing className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                      <span className={r.done ? 'line-through nx-text-muted' : ''}>{r.text}</span>
                    </button>
                  ))}
                  {selectedDayData.important.length === 0 &&
                    selectedDayData.events.length === 0 &&
                    selectedDayData.todos.length === 0 &&
                    selectedDayData.reminders.length === 0 && (
                      <div className="py-5 text-center text-xs nx-text-muted">Nothing marked on this date yet.</div>
                    )}
                </div>

                {/* Add Event Form */}
                <form onSubmit={handleAddEvent} className="pt-2 border-t border-white/10 space-y-2.5">
                  <div className="text-[11px] font-semibold inline-flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 nx-accent-text" /> Mark Event on Calendar
                  </div>
                  <input
                    type="text"
                    required
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    placeholder="Event title (e.g. Movie Night)"
                    className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="rounded-xl border border-[var(--nx-border)] nx-subtle px-2.5 py-1.5 text-xs text-[var(--nx-text)] outline-none" />
                    <input type="time" value={evTime} onChange={(e) => setEvTime(e.target.value)} className="rounded-xl border border-[var(--nx-border)] nx-subtle px-2.5 py-1.5 text-xs text-[var(--nx-text)] outline-none" />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {EVENT_TAGS.map((tag) => (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => setEvTag(tag.id)}
                        className={`px-2 py-1 rounded-full text-[10px] border transition-colors ${
                          evTag === tag.id ? tag.chip : 'border-white/10 bg-white/[0.03] nx-text-muted'
                        }`}
                      >
                        {tag.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={evNote}
                    onChange={(e) => setEvNote(e.target.value)}
                    placeholder="Short note (optional)"
                    className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-xs outline-none"
                  />
                  <button type="submit" className="w-full py-2 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5">
                    <Plus className="h-3.5 w-3.5" /> Add to Calendar
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* DATE-WISE TO-DO LIST SECTION */}
          {activeSection === 'todos' && (
            <div className="space-y-4">
              <form onSubmit={handleAddTodo} className="rounded-3xl border border-white/10 nx-card p-4 sm:p-5 space-y-3">
                <div className="text-xs font-semibold">Add a Shared To-Do (notifies your partner in Miss Nat Hub)</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={todoText}
                    onChange={(e) => setTodoText(e.target.value)}
                    placeholder="What needs to be done?"
                    className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
                  />
                  <input
                    type="date"
                    value={todoDate}
                    onChange={(e) => setTodoDate(e.target.value)}
                    className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
                  />
                  <select
                    value={todoPriority}
                    onChange={(e) => setTodoPriority(e.target.value)}
                    className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  <button type="submit" className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0">
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              </form>

              {groupedTodos.length === 0 ? (
                <div className="rounded-3xl border border-white/10 nx-subtle p-10 text-center text-xs nx-text-muted">
                  No to-do items yet. Add one above and it’ll show up on both the Calendar and your partner’s Hub!
                </div>
              ) : (
                <div className="space-y-3">
                  {groupedTodos.map(([dateKey, items]) => (
                    <div key={dateKey} className="rounded-3xl border border-white/10 nx-card p-4 space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold">
                          {dateKey === 'no-date' ? 'Unscheduled' : formatHumanDate(dateKey)}
                        </span>
                        {dateKey !== 'no-date' && <span className="text-[10px] font-mono nx-text-muted">{dateKey}</span>}
                      </div>
                      <div className="space-y-1.5">
                        {items.map((item) => {
                          const p = PRIORITY_META[item.priority] || PRIORITY_META.medium;
                          return (
                            <div key={item.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => handleToggleTodo(item)}
                                className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                              >
                                {item.done ? (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                                ) : (
                                  <Circle className="h-4 w-4 nx-text-muted shrink-0" />
                                )}
                                <span className={`text-xs truncate ${item.done ? 'line-through nx-text-muted' : 'font-medium'}`}>
                                  {item.text}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded-full text-[9px] border shrink-0 ${p.chip}`}>
                                  {p.label}
                                </span>
                              </button>
                              <button type="button" onClick={() => handleDeleteTodo(item.id)} className="p-1.5 nx-text-muted hover:text-rose-400">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* REMINDERS SECTION */}
          {activeSection === 'reminders' && (
            <div className="space-y-4">
              <form onSubmit={handleAddReminder} className="rounded-3xl border border-white/10 nx-card p-4 sm:p-5 space-y-3">
                <div className="text-xs font-semibold">Add a Shared Reminder (notifies your partner live)</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={remText}
                    onChange={(e) => setRemText(e.target.value)}
                    placeholder="Don't forget to..."
                    className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none"
                  />
                  <input type="date" value={remDate} onChange={(e) => setRemDate(e.target.value)} className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none" />
                  <input type="time" value={remTime} onChange={(e) => setRemTime(e.target.value)} className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs outline-none" />
                  <button type="submit" className="px-4 py-2 rounded-xl nx-accent-bg text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0">
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              </form>

              {(planner.reminders || []).length === 0 ? (
                <div className="rounded-3xl border border-white/10 nx-subtle p-10 text-center text-xs nx-text-muted">
                  No reminders yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {(planner.reminders || []).map((r) => (
                    <div key={r.id} className="rounded-2xl border border-white/10 nx-card px-4 py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleReminder(r)}
                        className="flex items-center gap-3 text-left min-w-0 flex-1"
                      >
                        {r.done ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : (
                          <BellRing className="h-4 w-4 text-amber-300 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className={`text-xs font-medium truncate ${r.done ? 'line-through nx-text-muted' : ''}`}>
                            {r.text}
                          </div>
                          {(r.date || r.time) && (
                            <div className="text-[10px] nx-text-muted inline-flex items-center gap-1 mt-0.5">
                              <Clock className="h-3 w-3" />
                              {r.date ? formatHumanDate(r.date) : ''}
                              {r.time ? ` • ${r.time}` : ''}
                            </div>
                          )}
                        </div>
                      </button>
                      <button type="button" onClick={() => handleDeleteReminder(r.id)} className="p-1.5 nx-text-muted hover:text-rose-400">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
