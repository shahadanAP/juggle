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
  syllabusTextTooLong: 'That text is too long to read in one go. Paste just the grading and schedule sections.',
  syllabusUnreadable: 'The AI reader got confused by this one. Try pasting the text instead.',
  syllabusTimeout: 'Reading that syllabus took too long. Try again, or paste the text instead.',

  explainBadRequest: "Juggle couldn't use that change. Try again.",
} as const;

/** Warnings shown on the syllabus confirm table. Parameterised so the wording lives here. */
export const SYLLABUS_WARNINGS = {
  tba: (title: string) => `${title}: date TBA. Update it when it's announced.`,
  lowConfidence: (title: string) => `Check ${title}: Juggle wasn't sure it read this one right.`,
  unreadableDate: (title: string) => `Check ${title}: Juggle couldn't read its due date.`,
  weightsSum: (sum: number) => `Weights add up to ${sum}%, not 100%. Check the syllabus.`,
  noDeliverables: "Juggle didn't find any graded items. Add them by hand.",
  badMeeting: (day: string) => `A ${day} class time couldn't be read. Add it by hand.`,
} as const;
