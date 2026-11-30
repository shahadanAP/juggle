// The rescue plan's working state, shared by the Rescue page and the chat, so the chat can run on any
// planning screen (the calendar, Today, Deadlines…) and talk about the same plan. Planning takes about
// half a second, so nothing is worked out until the chat is opened or the Rescue page is shown.
import { Suspense, createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { DEFAULT_TIMEZONE, localToUtcIso, nowIso, toLocalDate } from '../../lib/format';
import { NO_CHOICES, applyRescue, buildSchedule, itemsBetween, rescue, rescueTasks, resolveClashes, type Choices, type ClashChoice, type CommitmentDraft, type OverrideKind, type Rescue, type RescueTask } from '../../logic';
import { applicationLabel } from '../../logic/demand';
import { addDays, mondayOf } from '../../logic/time';
import type { ISODate, ISODateTime, ScheduleResult, UserState } from '../../types';
import { ActivitySheet } from './ActivitySheet';
import { ApplySheet } from './ApplySheet';
import { appFacts } from './appFacts';
import { spotlight } from './spotlight';
import { spotKey } from './spotKeys';
import { VoiceWave } from './VoiceWave';
import { preloadable, whenIdle } from '../nav/preloadable';
import type { Context, Effect, StudyCheck, Upcoming } from './chatModel';
import { ACTIVITY, clashText, offerText, toActivity, withDrafts, type ActivityForm } from './rescueText';

// The chat (and its AI and voice code) loads on its own, so the landing page doesn't carry it. It is
// fetched as soon as a plan may exist, well before the plan has loaded, so it shows up with the screen.
const RescueChat = preloadable(() => import('./RescueChat').then((m) => m.RescueChat));

/** What the chat changes: only ever on the Rescue plan screen. */
const CHANGES: Effect['type'][] = ['add', 'remove', 'freeDays', 'unfreeDays', 'progress', 'toggleTime', 'study', 'choose', 'useSuggested'];

/** Screens where the chat is useful. Elsewhere (settings, pricing, recruiting) it stays out of the way. */
const CHAT_PAGES = ['/', '/today', '/rescue', '/week', '/radar', '/deadlines', '/exams', '/what-if', '/study', '/review', '/courses', '/progress'];
const PAGE_NAMES: Record<string, string> = {
  '/': 'Home',
  '/today': 'Today',
  '/rescue': 'Rescue plan',
  '/week': 'the calendar (This week)',
  '/radar': 'Crunch Radar',
  '/deadlines': 'Deadlines',
  '/exams': 'Exams',
  '/what-if': 'What-if',
  '/study': 'Study',
  '/review': 'Weekly review',
  '/courses': 'Courses',
  '/progress': 'Progress',
};

interface Saved {
  state: UserState;
  forms: ActivityForm[];
  choices: Choices;
}

export interface RescueApi {
  state: UserState;
  input: UserState['input'];
  tz: string;
  now: ISODateTime;
  days: number;
  setDays: (d: number) => void;
  progress: Record<string, number>;
  setProgress: (id: string, value: number) => void;
  forms: ActivityForm[];
  choices: Choices;
  schedule: ScheduleResult;
  tasks: RescueTask[];
  result: Rescue;
  /** Put on the calendar a moment ago; Undo is still offered. */
  applied: boolean;
  blank: (date?: ISODate, start?: string) => ActivityForm;
  edit: (form: ActivityForm | null) => void;
  open: (id: string) => void;
  confirm: () => void;
  choose: (id: string, choice: ClashChoice | null) => void;
  confirmAll: () => void;
  toggle: (id: string) => void;
  applySuggested: (only?: OverrideKind[]) => void;
  freeDays: (dates: ISODate[], free: boolean) => void;
  unstudy: (i: number) => void;
  useClass: (id: string) => void;
  undo: () => void;
  planAgain: () => void;
}

/**
 * Where the Planner publishes its API. The Planner sits next to the screens, not around them, so a
 * plan appearing (setup's "Build my plan") never moves the open screen in the tree and remounts it.
 */
interface RescueStore {
  get(): RescueApi | null;
  set(api: RescueApi | null): void;
  subscribe(listener: () => void): () => void;
}

function createRescueStore(): RescueStore {
  let api: RescueApi | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => api,
    set(next) {
      if (next === api) return;
      api = next;
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const RescueContext = createContext<RescueStore | null>(null);
const noStore = { get: () => null, subscribe: () => () => {} };

/** The shared rescue plan. Only inside the Rescue page, or once the chat has been opened. */
export function useRescue(): RescueApi | null {
  const store = useContext(RescueContext) ?? noStore;
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

function Planner({ state, live, wake, publish }: { state: UserState; live: boolean; wake: () => void; publish: (api: RescueApi | null) => void }) {
  const { updateState } = useApp();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { input } = state;
  const tz = input.profile.timezone || DEFAULT_TIMEZONE;
  const [now, setNow] = useState(() => nowIso());
  const [days, setDays] = useState(7);
  const [progress, setProgressMap] = useState<Record<string, number>>({});
  const [forms, setForms] = useState<ActivityForm[]>([]);
  const [editing, setEditing] = useState<ActivityForm | null>(null);
  const [choices, setChoices] = useState<Choices>(NO_CHOICES);
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);

  const schedule = useMemo(() => (live ? (state.schedule ?? buildSchedule(input, { from: now })) : null), [live, state.schedule, input, now]);
  const tasks = useMemo(() => (live ? rescueTasks(input, now, days, progress) : []), [live, input, now, days, progress]);
  // Every deadline left this term, for the chat to answer about (the plan itself only looks a few days ahead).
  const deadlines = useMemo((): Upcoming[] => {
    const nowMs = Date.parse(now);
    const after = (due: string | null) => !due || Date.parse(due) > nowMs;
    // The last four weeks too, so "what was the deadline for…" has an answer.
    const recent = (due: string | null) => !!due && Date.parse(due) <= nowMs && Date.parse(due) > nowMs - 28 * 86_400_000;
    const work = input.courses.flatMap((c) =>
      c.deliverables.filter((d) => (d.status !== 'done' && after(d.due)) || recent(d.due)).map((d) => ({ key: spotKey('deadline', d.id), code: c.code, title: d.title, kind: d.type, due: d.due, weightPct: d.weightPct, past: recent(d.due) || undefined })),
    );
    const apps = input.applications.filter((a) => !a.submittedAt && a.deadline && after(a.deadline)).map((a) => ({ key: spotKey('app', a.id), code: 'Application', title: applicationLabel(a), kind: 'application', due: a.deadline, weightPct: 0 }));
    return [...work, ...apps].sort((a, b) => (a.due ? Date.parse(a.due) : Infinity) - (b.due ? Date.parse(b.due) : Infinity));
  }, [input, now]);
  // The rest of what Juggle knows, for the chat's questions about any screen.
  const facts = useMemo(() => (live ? appFacts(state, now, tz, pathname) : ''), [live, state, now, tz, pathname]);
  const activities = useMemo(() => forms.map((f) => toActivity(f, tz)), [forms, tz]);
  const result = useMemo(() => (schedule ? rescue(input, schedule, tasks, activities, now, choices) : null), [input, schedule, tasks, activities, now, choices]);

  const blank = (date: ISODate = toLocalDate(now, tz), start = '18:00'): ActivityForm => ({
    id: crypto.randomUUID(),
    title: ACTIVITY.social.title,
    category: 'social',
    date,
    start,
    end: `${String(Math.min(23, Number(start.slice(0, 2)) + 2)).padStart(2, '0')}:00`,
    level: 'optional',
    inPerson: true,
  });

  /** A changed or removed activity has to be confirmed again. */
  const forget = (id: string) =>
    setChoices((c) => ({
      ...c,
      clashes: Object.fromEntries(Object.entries(c.clashes).filter(([pair]) => !pair.split('|').includes(`added:${id}`))),
      overrides: c.overrides.filter((o) => o !== `added:${id}`),
    }));

  function save(form: ActivityForm) {
    setForms((list) => (list.some((f) => f.id === form.id) ? list.map((f) => (f.id === form.id ? form : f)) : [...list, form]));
    forget(form.id);
    setEditing(null);
  }

  function addSaid(drafts: CommitmentDraft[], agreed: Record<string, ClashChoice>) {
    const next = withDrafts(forms, drafts, now, days, tz);
    setForms(next.forms);
    next.replaced.forEach((f) => forget(f.id));
    setChoices((c) => ({ ...c, clashes: { ...c.clashes, ...agreed } }));
    // Show where it landed, once the calendar has drawn it.
    later(next.added.map((f) => spotKey('added', f.id)));
  }

  /** Lights things up after the screen has had a moment to draw them. */
  const later = (focus: string[]) => {
    if (focus.length) setTimeout(() => void spotlight(focus), 350);
  };

  /** The Monday of the week a key belongs to, so the calendar opens on it. */
  function weekOf(focus: string[]): ISODate | null {
    for (const key of focus) {
      const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      let date: ISODate | null = null;
      if (kind === 'week' || kind === 'day') date = id;
      else if (kind === 'deadline') {
        const due = input.courses.flatMap((c) => c.deliverables).find((d) => d.id === id)?.due;
        date = due ? toLocalDate(due, tz) : null;
      } else if (kind === 'app') {
        const due = input.applications.find((a) => a.id === id)?.deadline;
        date = due ? toLocalDate(due, tz) : null;
      } else if (kind === 'added') date = forms.find((f) => f.id === id)?.date ?? null;
      if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) return mondayOf(date);
    }
    return null;
  }

  /** What adding these would clash with, before anything is added. */
  function preview(drafts: CommitmentDraft[]) {
    const next = withDrafts(forms, drafts, now, days, tz);
    const until = tasks.map((t) => t.due).sort().at(-1) ?? now;
    const { clashes } = resolveClashes(itemsBetween(input, Date.parse(now), Date.parse(until), next.forms.map((f) => toActivity(f, tz))), choices.clashes);
    const fresh = new Set(next.added.map((f) => `added:${f.id}`));
    return { added: next.added, replaced: next.replaced, clashes: clashes.filter((c) => !c.choice && (fresh.has(c.keep.id) || fresh.has(c.give.id))) };
  }

  // The chat asks about the same thing on every render, so each answer is worked out once.
  const freeCache = useMemo(() => new Map<string, number>(), [input, schedule, tasks, activities, now, choices]);
  const studyCache = useMemo(() => new Map<string, StudyCheck>(), [input, schedule, tasks, activities, now, choices]);
  function checkStudy(session: { taskId: string; start: string; end: string }): StudyCheck {
    const key = JSON.stringify(session);
    let found = studyCache.get(key);
    if (!found) {
      const trial = (force: boolean) => rescue(input, schedule, tasks, activities, now, { ...choices, study: [...(choices.study ?? []), { ...session, force }] }).study.at(-1)!;
      const plain = trial(false);
      // What using it anyway would cut, worked out by trying it.
      const forced = plain.problem && plain.canForce ? trial(true) : null;
      found = {
        problem: plain.problem,
        canForce: plain.canForce,
        usually: plain.usually,
        cuts: forced?.cuts.map((c) => clashText(c, tz).title) ?? [],
        cutIds: forced?.cuts.map((c) => c.id) ?? [],
      };
      studyCache.set(key, found);
    }
    return found;
  }
  const zoneTimes = (date: ISODate, start: string, end: string) => ({ start: localToUtcIso(date, start, tz), end: localToUtcIso(end <= start ? addDays(date, 1) : date, end, tz) });

  function shortIfFree(dates: ISODate[], removeIds: string[]) {
    const key = JSON.stringify([dates, removeIds]);
    let short = freeCache.get(key);
    if (short === undefined) {
      const kept = activities.filter((a) => !removeIds.includes(a.id));
      freeCache.set(key, (short = rescue(input, schedule, tasks, kept, now, { ...choices, daysOff: [...(choices.daysOff ?? []), ...dates] }).plan.shortH));
    }
    return short;
  }

  const choose = (id: string, choice: ClashChoice | null) =>
    setChoices((c) => {
      const clashes = { ...c.clashes };
      if (choice) clashes[id] = choice;
      else delete clashes[id];
      return { ...c, clashes };
    });
  const confirmAll = () => result && setChoices((c) => ({ ...c, clashes: { ...c.clashes, ...Object.fromEntries(result.clashes.filter((x) => !x.choice).map((x) => [x.id, 'accept' as const])) } }));
  const toggle = (id: string) => setChoices((c) => ({ ...c, overrides: c.overrides.includes(id) ? c.overrides.filter((o) => o !== id) : [...c.overrides, id] }));
  const applySuggested = (only?: OverrideKind[]) =>
    result && setChoices((c) => ({ ...c, overrides: [...c.overrides, ...result.offers.filter((o) => o.state === 'suggested' && (!only || only.includes(o.kind))).map((o) => o.id)] }));
  const freeDays = (dates: ISODate[], free: boolean) => setChoices((c) => ({ ...c, daysOff: [...(c.daysOff ?? []).filter((d) => !dates.includes(d)), ...(free ? dates : [])] }));
  const unstudy = (i: number) => setChoices((c) => ({ ...c, study: (c.study ?? []).filter((_, n) => n !== i) }));

  /** Clicking a class on the calendar asks before study is planned over it, and puts it back on a second click. */
  function useClass(id: string) {
    const offer = result?.offers.find((o) => o.id === id);
    if (!offer) return;
    if (offer.state === 'confirmed' || window.confirm(`${offerText(offer, tz).title} and study then?`)) toggle(id);
  }

  function remove(ids: string[]) {
    setForms((list) => list.filter((f) => !ids.includes(f.id)));
    ids.forEach(forget);
  }

  /**
   * Saves the plan to the calendar. What was added is now part of the plan itself, so the working
   * list starts fresh; Undo brings back both the calendar and the list.
   */
  function apply() {
    if (!result || !schedule) return;
    const next = applyRescue(input, schedule, result, activities, nowIso());
    setSaved({ state, forms, choices });
    setConfirming(false);
    setForms([]);
    setChoices(NO_CHOICES);
    setNow(nowIso());
    updateState((s) => ({ ...s, input: next.input, schedule: next.schedule }));
  }

  function undo() {
    if (!saved) return;
    updateState(() => saved.state);
    setForms(saved.forms);
    setChoices(saved.choices);
    setSaved(null);
  }

  const planAgain = () => setSaved(null);

  function showRoom() {
    if (pathname !== '/rescue') navigate('/rescue');
    // Once the Rescue page has drawn.
    setTimeout(() => {
      const room = document.querySelector<HTMLDetailsElement>('details[aria-label="Make room"]');
      if (room) room.open = true;
      room?.scrollIntoView({ block: 'start' });
    }, 150);
  }

  /** What the chat asks for. */
  function onChat(effect: Effect) {
    // Talking about something new after saving moves on from "it's on your calendar".
    if (saved && effect.type !== 'undo' && effect.type !== 'openCalendar') setSaved(null);
    // Changes are only made where the plan is drawn, so the student sees what changed.
    if (CHANGES.includes(effect.type) && pathname !== '/rescue') navigate('/rescue');
    if (effect.type === 'add') addSaid(effect.drafts, effect.choices);
    else if (effect.type === 'remove') remove(effect.ids);
    else if (effect.type === 'freeDays') {
      remove(effect.removeIds);
      freeDays(effect.dates, true);
    } else if (effect.type === 'unfreeDays') freeDays(effect.dates, false);
    else if (effect.type === 'progress') setProgressMap((p) => ({ ...p, [effect.taskId]: effect.done }));
    else if (effect.type === 'toggleTime') toggle(effect.id);
    else if (effect.type === 'study') {
      setChoices((c) => ({ ...c, study: [...(c.study ?? []), { taskId: effect.taskId, start: effect.start, end: effect.end, force: effect.force }] }));
      const task = tasks.find((t) => t.id === effect.taskId);
      if (task) later([spotKey(task.kind === 'application' ? 'app' : 'deadline', task.refId)]);
    }
    else if (effect.type === 'choose') choose(effect.id, effect.choice);
    else if (effect.type === 'useSuggested') applySuggested(effect.only);
    else if (effect.type === 'apply') {
      // Saved from the chat: go to the calendar and show what was put on it.
      const focus = forms.map((f) => (f.category === 'work' ? spotKey('day', f.date) : spotKey('event', `activity:${f.id}`)));
      const week = weekOf(forms.length ? [spotKey('day', forms[0].date)] : []);
      apply();
      navigate(week ? `/week?week=${week}` : '/week');
      setTimeout(() => void spotlight(focus), 500);
    }
    else if (effect.type === 'undo') undo();
    else if (effect.type === 'openCalendar') navigate('/week');
    else if (effect.type === 'openRescue') navigate('/rescue');
    else if (effect.type === 'show') {
      let to = effect.to;
      // The calendar opens on the week of what is being shown.
      const week = to === '/week' ? weekOf(effect.focus) : null;
      if (week) to = `/week?week=${week}`;
      if (to !== pathname + search) navigate(to);
      void spotlight(effect.focus);
    }
    else if (effect.type === 'resume') setSaved(null);
    else showRoom();
  }

  const api: RescueApi | null =
    result && schedule
      ? {
          state,
          input,
          tz,
          now,
          days,
          setDays,
          progress,
          setProgress: (id, value) => setProgressMap((p) => ({ ...p, [id]: value })),
          forms,
          choices,
          schedule,
          tasks,
          result,
          applied: !!saved,
          blank,
          edit: setEditing,
          open: (id) => setEditing(forms.find((f) => f.id === id) ?? null),
          confirm: () => setConfirming(true),
          choose,
          confirmAll,
          toggle,
          applySuggested,
          freeDays,
          unstudy,
          useClass,
          undo,
          planAgain,
        }
      : null;

  const chat: Omit<Context, "result"> = { today: toLocalDate(now, tz), tz, forms, applied: !!saved, page: PAGE_NAMES[pathname] ?? pathname, path: pathname, planDays: days, deadlines, facts, onRescuePage: pathname === '/rescue', preview, shortIfFree, checkStudy, zoneTimes };

  // Hand the API to the screens (before paint, so the Rescue page never shows a stale one).
  useLayoutEffect(() => publish(api));
  useLayoutEffect(() => () => publish(null), [publish]);

  return (
    <>
      {editing ? (
        <ActivitySheet
          key={editing.id}
          input={input}
          initial={editing}
          existing={forms.some((f) => f.id === editing.id)}
          tz={tz}
          now={now}
          onSave={save}
          onRemove={() => {
            remove([editing.id]);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {confirming && result ? <ApplySheet result={result} added={forms.length} tz={tz} onConfirm={apply} onClose={() => setConfirming(false)} /> : null}
      {/* The glow at the foot of the screen during a voice call. */}
      <VoiceWave />
      {/* Kept mounted on every screen so the conversation carries over; hidden where it isn't useful. */}
      <Suspense fallback={null}>
        <RescueChat
          context={result ? { ...chat, result } : null}
          hidden={!CHAT_PAGES.includes(pathname)}
          onWake={wake}
          onEffect={onChat}
          onByHand={() => setEditing(blank())}
          nudge={pathname === '/rescue'}
          lift={pathname === '/week'}
        />
      </Suspense>
    </>
  );
}

/**
 * Wraps the app's screens: holds the rescue plan for the Rescue page and puts the chat on every
 * planning screen. A different account (or the demo) starts fresh, like PlanGate.
 */
export function RescueProvider({ children }: { children: ReactNode }) {
  const { state, hasPlan, mode, user } = useApp();
  const { pathname } = useLocation();
  const [woken, setWoken] = useState(false);
  const live = woken || pathname === '/rescue';
  useEffect(() => {
    if (pathname === '/rescue') setWoken(true);
  }, [pathname]);
  const planKey = mode === 'signedIn' ? (user?.id ?? 'signedIn') : mode;
  useEffect(() => setWoken(false), [planKey]);
  // Signed in or in the demo: fetch the chat now. Otherwise when the browser is idle.
  const soon = hasPlan || mode !== 'anonymous';
  useEffect(() => {
    if (soon) void RescueChat.preload().catch(() => {});
    else return whenIdle(() => void RescueChat.preload().catch(() => {}), 4000);
  }, [soon]);

  const [store] = useState(createRescueStore);
  // The screens always sit at the same place in the tree: creating a plan must not remount them
  // (it used to throw setup away mid-finish, cancel the trip Home and open a blank setup again).
  return (
    <RescueContext.Provider value={store}>
      {children}
      {state && hasPlan ? <Planner key={planKey} state={state} live={live} wake={() => setWoken(true)} publish={store.set} /> : null}
    </RescueContext.Provider>
  );
}
