// Every student-facing string the api/ai endpoints return, in one place so wording stays calm
// and consistent (and can be translated later without touching endpoint code).

export const MESSAGES = {
  methodNotAllowed: 'Method not allowed.',
  serverError: 'Something went wrong on our side. Try again in a minute.',
  missingConfig: 'Server is missing configuration.',

  // The import screen appends "You can also add the course by hand." to 4xx messages.
  syllabusBadRequest: 'Send a syllabus PDF or paste its text (one of the two).',
  syllabusNotPdf: "That file doesn't look like a PDF. Try pasting the text instead.",
  syllabusPdfTooLarge: 'That PDF is over 3 MB. Try pasting the text instead.',
  syllabusPdfTooLong: 'That PDF has more than 60 pages, which is longer than a course outline. Paste just the grading and schedule sections instead.',
  syllabusTextTooLong: 'That text is too long to read in one go. Paste just the grading and schedule sections.',
  syllabusUnreadable: 'The AI reader got confused by this one. Try pasting the text instead.',
  syllabusTimeout: 'Reading that syllabus took too long. Try again, or paste the text instead.',

  explainBadRequest: "Juggle couldn't use that change. Try again.",

  signInAgain: 'Please sign in again.',
  aiNeedsPlan: 'AI comes with a paid plan. You can add this by hand, or see Pricing.',
  aiNeedsVoicePlan: 'Voice calls come with Plus and Max. You can still type to Jot.',
  aiNoCredits: "You've used this month's AI credits. See Pricing for when they start again.",
  aiDown: "Juggle couldn't check your AI credits just now. Nothing was used. Try again in a minute.",
  // Far above real use; only a script calling one account over and over sees it.
  userLimit: "Juggle's AI reader has had a lot of requests from your account this hour. Try again later.",

  // Images (roster photos). The import screens append their own manual-path sentence.
  imageTooLarge: 'That image is over 3 MB. Try a tighter crop.',
  imageNotSupported: "That file couldn't be opened. Use a PDF, or a PNG or JPEG photo or screenshot.",

  rosterBadRequest: 'Send a roster photo, your name as it appears on it, and the Monday of that week.',
  rosterUnreadable: "Juggle couldn't read that roster photo. Try a clearer or tighter crop.",
  rosterTimeout: 'Reading that roster took too long. Try again with a tighter crop.',
  rosterPdfTooLong: 'That PDF has more than 10 pages. Upload just the page with your shifts, or a screenshot of it.',

  postingBadRequest: 'Paste the posting text or give a link (one of the two).',
  postingTextTooLong: 'That posting is too long to read in one go. Paste just the job details.',
  postingLinkFailed: "Juggle couldn't open that link.",
  postingUnreadable: "Juggle couldn't read that posting.",
  postingTimeout: 'Reading that posting took too long.',

  draftBadRequest: "Juggle couldn't use that request for a draft.",
  lessonsBadRequest: "Juggle couldn't use that request for lesson notes.",

  emailBadRequest: 'Paste the email text, with your time zone and courses.',
  emailTextTooLong: 'That email is too long to read in one go. Paste just the message, without the earlier replies.',
  emailUnreadable: "Juggle couldn't read that email.",
  emailTimeout: 'Reading that email took too long.',
} as const;

/** Notes shown above the email confirm table. */
export const EMAIL_WARNINGS = {
  droppedItems: (n: number) =>
    n === 1
      ? "One date in the email couldn't be read, so it isn't listed. Add it by hand if you need it."
      : `${n} dates in the email couldn't be read, so they aren't listed. Add them by hand if you need them.`,
  tooManyItems: (n: number) => `Juggle lists the first ${n} dates in the email. Add any others by hand.`,
} as const;

/** Warnings shown on the roster confirm table. */
export const ROSTER_WARNINGS = {
  nameNotFound: (name: string) => `Juggle couldn't find "${name}" on this roster. Check the spelling, or add your shifts by hand.`,
  nameNotExact: "The name on the roster wasn't an exact match. Check these are your shifts.",
  lowConfidence: (day: string, start: string, end: string) => `Check ${day} ${start}–${end}: Juggle wasn't sure it read this one right.`,
  badShift: (day: string) => `A ${day} shift couldn't be read. Add it by hand.`,
} as const;

/** Warnings shown on the posting confirm form. */
export const POSTING_WARNINGS = {
  rolling: "Rolling deadline? We'll plan it 21 days out.",
  pastDeadline: 'That deadline looks like it has passed. Check the date.',
  unreadableDeadline: "Juggle couldn't read the deadline. Check the date.",
  checkCompany: "Juggle couldn't find the company name. Add it.",
  checkRole: "Juggle couldn't find the role. Add it.",
} as const;

/** Warnings shown on the syllabus confirm table. Parameterised so the wording lives here. */
export const SYLLABUS_WARNINGS = {
  tba: (title: string) => `${title}: date TBA. Update it when it's announced.`,
  lowConfidence: (title: string) => `Check ${title}: Juggle wasn't sure it read this one right.`,
  unreadableDate: (title: string) => `Check ${title}: Juggle couldn't read its due date.`,
  weightsSum: (sum: number) => `Weights add up to ${sum}%, not 100%. Check the syllabus.`,
  foundInSchedule: (title: string) => `Check ${title}: its date comes from the course schedule.`,
  noDeliverables: "Juggle didn't find any graded items. Add them by hand.",
  badMeeting: (day: string) => `A ${day} class time couldn't be read. Add it by hand.`,
} as const;
