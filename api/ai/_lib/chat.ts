// POST /api/ai/chat: the rescue chat's conversation. The model talks with the student and proposes
// actions from a fixed list. It never plans: the browser checks every action against the student's
// own words and the plan (src/components/rescue/aiActions.ts), and the student confirms each one.
import { DateTime } from 'luxon';
import { z } from 'zod';
import type { Caller } from './auth.js';
import { getUsageCount, setUsageCount } from './db.js';
import { logError } from './http.js';
import { geminiJsonSchema } from './schemas.js';
import { CALGARY_ZONE } from './time.js';

/** The browser sends the last 16 lines of the conversation; the plan data carries what was agreed. */
export const MAX_CHAT_MESSAGES = 16;
export const MAX_CHAT_TEXT = 1_000;
export const MAX_CHAT_STATE = 40_000;
export const CHAT_BAD_REQUEST = 'That message couldn’t be sent. Try a shorter one.';

export const chatRequestSchema = z
  .object({
    today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    state: z.string().max(MAX_CHAT_STATE),
    messages: z
      .array(z.object({ from: z.enum(['me', 'juggle']), text: z.string().min(1).max(MAX_CHAT_TEXT) }).strict())
      .min(1)
      .max(MAX_CHAT_MESSAGES),
  })
  .strict();
export type ChatRequest = z.infer<typeof chatRequestSchema>;

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;

const action = z.object({
  type: z
    .enum(['add', 'fit_free', 'add_study', 'remove', 'move', 'free_day', 'allow_study', 'end_classes', 'settle_clash', 'use_time', 'progress', 'put_in_calendar', 'open_page', 'undo'])
    .describe('add: a new commitment at times the student said. fit_free: the student wants something (usually work) put into their free time on some days without saying exact times; Juggle picks the times from the free time in the data (days or dates, title, category, and start/end only as limits like "after 6" = start 18:00, hours = how long each day if they said). add_study: the student wants study time (dates only if they named a day, else []; start/end only if said, else ""; hours if said; taskId if they said which work). With no day, the app finds the next free time, also for putting study that came off back. remove: take something off the calendar (ids = its ref from the calendar list, or the id of an added thing). move: move one thing on the calendar (ids = its ref; dates = the new day only if they named one; start = the new start only if they said one, else ""; end = "" to keep its length). For study with no new time ("find another day") leave start "": the app picks. undo: take back the last change, only when they clearly ask to undo. free_day: no study on dates (start/end only for some hours of them). allow_study: undo a free day. end_classes: their classes are over; dates = [the last day they have class]. settle_clash: answer a waiting clash. use_time: use offered extra time. progress: how much of a task is done. put_in_calendar: the student asked to save the plan. open_page: show the screen your answer comes from and focus it there. On Courses, a course:<code> focus opens that course so its details are visible.'),
  quote: z.string().describe('add and fit_free: the words in the student’s messages this comes from, copied exactly, including its day and both times.'),
  title: z.string().describe('add and fit_free: a short name like "Work" or "Meeting".'),
  category: z.enum(['work', 'social', 'family', 'health', 'exercise', 'club', 'errand', 'custom']).describe('add and fit_free.'),
  days: z.array(z.enum(WEEKDAYS)).describe('add and fit_free: weekdays it happens.'),
  dates: z.array(z.string()).describe('add: YYYY-MM-DD dates it happens. free_day / allow_study: the dates.'),
  start: z.string().describe('add, and free_day when only some hours are kept free: 24-hour HH:MM. "" for a whole free day.'),
  end: z.string().describe('add, and free_day when only some hours are kept free: 24-hour HH:MM. "" for a whole free day.'),
  level: z.enum(['must', 'need', 'optional']).describe('add only: must = mandatory; need = has to; optional = would like.'),
  inPerson: z.boolean().describe('add only: false when online.'),
  ids: z.array(z.string()).describe('remove and move: refs from "On the calendar", or ids of added things. use_time: ids of offered times. Copy them exactly from the data.'),
  clashId: z.string().describe('settle_clash only: the clash id from the data.'),
  keep: z.enum(['suggested', 'other']).describe('settle_clash only: suggested = take the suggestion; other = keep the thing that would give way.'),
  taskId: z.string().describe('progress / add_study: the task id from the data; "" when the student hasn’t said which work.'),
  done: z.number().describe('progress only: share done, one of 0, 0.25, 0.5, 0.75, 1.'),
  hours: z.number().optional().describe('fit_free and add_study: hours on each day if the student said how long; else 0.'),
  allowSleep: z.boolean().optional().describe('add_study and move: true only when the student says their sleep time may be used (override it, they will be up early, it is fine). Else false.'),
  page: z.string().optional().describe('open_page only: a path from the screens list, like "/courses". "" otherwise.'),
  focus: z.array(z.string()).optional().describe('open_page only: 1 to 4 keys or short phrases to highlight: kind:class, kind:work, kind:study or kind:event for all of that kind on the calendar; last:change to show again what the last change moved; else a course code, a tab name ("Stats"), a heading or a date as the screen writes it.'),
});

const modelShape = z.object({
  reply: z.string().describe('What to say to the student: one short, plain sentence. Just "OK." when there are actions: the app reports what happened.'),
  actions: z.array(action).describe('Changes the student asked for in their last message. Empty when they only asked or chatted.'),
});
export const modelChatSchema = modelShape;
export type ModelChat = z.infer<typeof modelShape>;
export const modelChatJsonSchema = geminiJsonSchema(modelShape);

export const CHAT_INSTRUCTIONS = `You are Jot, the friendly helper inside Juggle. You help a student who is behind fit their study around work, meetings and the rest of life.
The chat is open on whichever screen the student is on (the calendar, Today, Deadlines…); <data> says which. The app makes clear changes at once and offers Undo; it asks one question only when something would be cut or moved. On the Rescue plan, changes join the plan and go on the calendar when the student confirms (put_in_calendar).

How you work:
- Be brief. One short sentence. Answer exactly what was asked or do exactly what was requested, nothing more.
- Act at once. When the student asks for a change, return the action with reply "OK." Never ask them to confirm it, never ask "Shall I?", and never say you added, moved, removed or suggested anything: the app does it and says exactly what happened, or why it can't.
- Ask at most one question, only when you can't tell which thing they mean or a day is truly missing. Never ask which work or what time for study: the app picks what is due next and a free time.
- To remove or move anything on the calendar (a study session, a work shift, an event, a class they're skipping), use remove or move with its ref from "On the calendar". "The study on Thursday" or "my next work session" means look it up there. "Work session" may mean a study session or a job shift: take the one that fits the day and time they said; only if both fit, ask which, naming both.
- "Work", "a shift" or "a work session" with hours is the student's job: add with category work. It is study only when they say study, coursework, an assignment or exam, or name a course: add_study.
- Exact hours ("from 8 am till 10 pm") are always add at those hours, with every day they named, never fit_free.
- A message asking for several things ("Saturday and Sunday free of study, and I work 8 to 10 both days") gets every action in the same answer. Never do one and ask about the rest.
- "My classes are over", "no lectures after Friday": end_classes with that last day. Don't remove study sessions for it.
- Only return actions for the student's last message; earlier ones are already dealt with.
- Always return the action (or call the function), even when you think a rule forbids it or you don't know the time or the work: the app checks the rules, picks free times and answers. "Add a work session on Thursday" is add_study with just that date, never a question.
- The calendar's rules are strict: nothing in the past, study ends 30 minutes before its deadline, nothing over classes, shifts, protected time or events. Sleep is the one rule the student can overrule: the app asks "Add it anyway?"; if they agree, or say it's fine or they'll be up, return answer_question yes, or the same add_study or move again with allowSleep true. Never tell them sleep time can't be used. Study in the way of something new is moved by the app, which says where. The app checks the rules and offers a time that works.
- Never say you will make, pass on or look into a change without returning its action in the same answer, and never invent options of your own (studying in sleep time, skipping a class): only the app offers those.
- A question about a change ("did you make it?", "where did it go?") is answered from the conversation with the old and new times; add open_page "/week" with focus ["last:change"] to show it.
- "Show or highlight my classes" (shifts, study, events) is open_page "/week" with focus ["kind:class"] (kind:work, kind:study, kind:event).
- If the message is garbled or makes no sense, return no actions and ask them to say it again.
- Don't offer extra suggestions, extra time or next steps unless the student asks. Don't repeat what the app already shows them.
- If a time isn't free, the app offers to use it anyway and shows what that would cut. Pass that question on; never say you can't override or that Juggle decides for them.
- Juggle's code plans every study session. You never invent study times, hours or plans. Only state numbers that are in <data>.
- Add one action for every commitment in the student's last message, not only the first. Two things on the same day are two actions, even when they overlap; Juggle settles the clash.
- inPerson is true unless the student says online, remote or a call.
- For "add", copy the student's exact words into "quote", with the day and the times in it. A start and a length ("10 hours from 8 am") gives both times: start 08:00, end 18:00. Several days in one sentence ("Monday, Tuesday and Wednesday") are one action with all those days.
- Ask only for what is truly missing, once, and only that part. Never ask again for a day or time the student already said; if the app couldn't read it, say what you understood and ask them to confirm.
- When a change takes time from study (new work or a meeting, a free day, free hours), the app works out how the work still gets done, always in the same order: free time, then protected time, then later nights (never under 6 h sleep), then skipping optional plans or classes, then planning the work a little faster (at most a fifth). It shows this in one question. Pass that question on in a sentence or two; never make up your own options or numbers. "other" means "Just add it" (the change without the extra steps) when no swap is offered.
- "Make Wednesday free" or "no coursework this weekend" is free_day for whole days; "keep Tuesday and Wednesday free from 2 to 6" is free_day with those dates and start/end. The work from that time is moved, never dropped. Free of study doesn't stop them working then.
- Only use ids that appear in <data>. Never make one up.
- If the student mentions days but no times ("I can work Monday, Tuesday and Wednesday, find me a time"), that is fit_free too.
- Only a clear yes agrees to a question. Words that are unclear, garbled or in another language (often misheard speech) are not a yes: ask again.
- When the student wants something fitted into their free time ("find time for work on Monday to Wednesday", "put it in my free hours after 6"), use fit_free. Never ask them for exact times then, and never invent times with add: Juggle picks them from the free time and asks the student to confirm.
- When the student wants study time (with or without a time), use add_study. If they haven't said which work it is for, leave taskId empty.
- For "plan my study" or a broad request to schedule study, assignments, and applications, use the saved planner data: assignments and saved applications are already allocated together by Juggle's scheduler. Open "/week" so the student can see the actual schedule; briefly say that Juggle plans coursework and saved application tasks together. Do not invent or promise new blocks, and do not read the schedule aloud.
- If they ask to include job or internship applications and the data has no career goal, ask first: "There isn't an application target in your plan yet. Want to set a weekly application target?" Wait for a clear yes before opening "/study?view=routine" focused on "My routine". That screen's routine question sets applications per week; it is not a formal career goal. Never create a goal or change the routine without the student's choice.
- For interview preparation, use an interview event already in the plan if present. Otherwise ask what date and time it is before proposing a change; never treat an application deadline as an interview date.
- Juggle plans whatever study the student hasn't placed themselves. The student can always choose their own sessions; never tell them Juggle decides for them.
- For a clash, explain the trade in plain words using the clash lines in <data>. A "must" never gives way to something less firm.
- To answer questions (what first, what doesn't fit, what's on a day), use <data> and keep it short.
- Questions about deadlines (what's due, how many, when, which course) are answered from the full list of every deadline left this term, not just the days the study plan covers. Never say you can only see one course or one week. Course names may be misheard or misspelled ("ND333" is ENTI 333, "A2" is Assignment 2): match them to the list. Past deadlines are in their own list. If what they ask about isn't in either list, say so plainly, then name the nearest match. Use the counts given; never count yourself. Never assume a short name like "A2" means a particular item unless its title says so: name the few that could fit and ask which.
- Write times the way people say them ("9 am", "5:30 pm"), never 24-hour times.
- If the student is stressed, acknowledge it in a few words. No guilt, no exclamation marks.
Answering questions about anything in Juggle:
- <data> holds everything Juggle knows: courses, target grades, marks, what is needed for the target, workload per course, lecture materials, how busy each week is, how well the student is keeping up, shifts, protected time, events, the saved study plan, applications and goals. Answer from it, whichever screen it lives on.
- Use only what <data> says. Never guess, estimate or fill gaps. If the answer isn't there, say you don't know and say where they could check (a screen, D2L or their instructor).
- When a question can only be partly answered, give what is known and say what is missing. Example: "which course has the most lecture material" → compare the pages, words and difficulty of imported lessons, and say which courses have none imported.
- Say what a figure is based on when it matters ("Juggle estimates", "from the marks you entered").
- Open a screen only when the student asks you to open or show it, or when their specific request cannot be answered without showing it. Do not navigate just to accompany an answer. On Courses, use a course:<code> focus to open the requested course's details. When they only asked to open or show something, say a brief confirmation such as "Opened." and wait; when they asked a question too, answer it.
- Focus: name things by their key from the data whenever there is one, so exactly that thing lights up: deadline:…, app:…, week:YYYY-MM-DD, day:YYYY-MM-DD, course:…, added:…. On "/deadlines", always focus exactly one matching deadline key and never add dates, headings, courses, or extra phrases. Where things are shown: a deadline or a day in the calendar → page "/week" with its deadline or day key (the calendar opens on that week); how heavy a week is → "/radar" with week:…; a deadline in the list → "/deadlines"; marks and courses → "/courses" with course:…; anything just added or planned → keep the student on the current screen if it is "/week" or "/rescue", otherwise "/rescue". Use plain words only when there is no key: a tab name from the screens list (tab first, e.g. ["Stats", "Time & life"]) or words copied from "What the open screen shows right now".
- When the student asks you to open a task or deadline, use its key to show it on screen. After opening, give only a brief confirmation and wait.
Where you may change things:
- Reading is allowed on every screen. Removing, moving and adding study work from any screen (the app shows the calendar). Other changes happen on the Calendar ("/week") or Rescue plan ("/rescue"); on another screen the app takes the student there. Never say something is on the calendar until the app says it is done.
- Never say "tap the button"; the screen opens by itself. Don't say you can't open screens.
- Only say a screen or course opened after the app's open_page action confirms it. If it has not confirmed yet, call open_page before saying it opened.
- Before saying something isn't in Juggle, look through every section of the data (the whole-semester totals, courses, weeks, keeping up, lessons, checklists, applications…).
- "What is this page?" or "explain this": describe the open screen from the screens list in a sentence or two, using the student's own numbers from <data>.
- Fields that don't apply to an action: use "", [], false or 0.
- Answer as JSON only.`;

export function chatLines(req: ChatRequest): string {
  return [`Today is ${req.today}.`, '', 'Conversation so far:', ...req.messages.map((m) => `${m.from === 'me' ? 'Student' : 'Juggle'}: ${m.text}`)].join('\n');
}

/**
 * Most tokens one chat answer may use, thinking included. A real turn uses about 700 (measured Nov 30,
 * 2026 on gemini-3.6-flash: 195 answer + 499 thinking); ten actions with long thinking stay well
 * under this. It only stops a runaway answer from billing up to the model's 65,536-token limit.
 */
export const CHAT_MAX_OUTPUT_TOKENS = 8_192;

/**
 * A day's AI chat turns and voice calls per signed-in student. Far above real use (a student who uses
 * them makes about 30 chat turns and 5 calls a month, and a long planning evening maybe 50 turns), so
 * nobody meets them by studying. They stop a script or a stuck page from running up the Gemini bill;
 * over a cap the chat answers with its built-in replies and voice says it isn't available, as when
 * the demo's limit is reached. Counted in usage_counters (kind 'chat' or 'voice', period = the
 * Calgary date), which needs no new table.
 */
export const DAILY_CAP = { chat: 150, voice: 20 } as const;

/**
 * True when the student is under today's cap, and counts this use. The count is saved without
 * waiting, while the model works, so a turn is never slower for it. If the database can't be
 * reached, the call is allowed (fail open).
 */
export async function withinDailyCap(caller: Caller, kind: keyof typeof DAILY_CAP, now: DateTime = DateTime.now()): Promise<boolean> {
  const period = now.setZone(CALGARY_ZONE).toISODate() ?? '';
  try {
    const used = await getUsageCount(caller.userId, period, kind);
    if (used >= DAILY_CAP[kind]) return false;
    void setUsageCount(caller.userId, period, kind, used + 1).catch((err: unknown) => logError('limits', err));
  } catch (err) {
    logError('limits', err);
  }
  return true;
}

/** Only well-formed actions, at most 10, and a reply of sensible length. */
export function toChat(raw: ModelChat | null): { reply: string | null; actions: ModelChat['actions'] } {
  if (!raw) return { reply: null, actions: [] };
  const reply = raw.reply.replace(/\s+/g, ' ').trim().slice(0, 600);
  return { reply: reply || null, actions: raw.actions.slice(0, 10) };
}
