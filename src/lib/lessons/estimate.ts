/**
 * How hard a lecture PDF is to learn, and how long to give it. Plain, tested code: it measures the
 * text (length, formulas, technical words, sentence length) and decides the level, hours and study
 * steps. The AI only names topics afterwards. Pure.
 */
import type { Lesson, LessonSession } from '../../types';

export interface PdfMeasure {
  pages: number;
  words: number;
  wordsPerPage: number;
  kind: Lesson['kind'];
  /** Formula symbols per 100 words. */
  mathPer100: number;
  /** Share of words 11+ letters long (technical vocabulary). */
  longWordShare: number;
  /** Average words per sentence (readings only; slides are bullet points). */
  sentenceWords: number;
}

/** Fewer words a page than this reads as slides; more as a reading. */
const SLIDE_WORDS_PER_PAGE = 180;
/** A page with almost no text is a scan or images. */
const SCANNED_WORDS_PER_PAGE = 4;
const MATH = /[=<>≤≥≈≠∑∏∫√∂∆Δπσμλαβγθφωε±×÷^∞→]/g;
const WORD = /\p{L}[\p{L}'’-]*/gu;

/** Measures the text of each page. `totalPages` counts pages that weren't read too. */
export function measure(pageTexts: string[], totalPages = pageTexts.length): PdfMeasure {
  const text = pageTexts.join('\n');
  const words = text.match(WORD) ?? [];
  const pages = Math.max(totalPages, pageTexts.length, 1);
  const read = Math.max(pageTexts.length, 1);
  // Scale up when only some pages were read.
  const wordCount = Math.round((words.length * pages) / read);
  const wordsPerPage = words.length / read;
  const kind: Lesson['kind'] = wordsPerPage < SCANNED_WORDS_PER_PAGE ? 'scanned' : wordsPerPage < SLIDE_WORDS_PER_PAGE ? 'slides' : 'reading';
  const math = (text.match(MATH) ?? []).length;
  const long = words.filter((w) => w.length >= 11).length;
  const sentences = text.split(/[.!?]+(?:\s|$)/).filter((s) => (s.match(WORD) ?? []).length >= 3).length;
  return {
    pages,
    words: wordCount,
    wordsPerPage: Math.round(wordsPerPage),
    kind,
    mathPer100: words.length ? (math / words.length) * 100 : 0,
    longWordShare: words.length ? long / words.length : 0,
    sentenceWords: sentences ? words.length / sentences : 0,
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ramp = (v: number, from: number, to: number) => clamp((v - from) / (to - from), 0, 1);

export const LEVEL_LABEL: Record<Lesson['level'], string> = { 1: 'Easy', 2: 'Fairly easy', 3: 'Medium', 4: 'Hard', 5: 'Very hard' };

/** 1 (easy) to 5 (very hard), with the reasons in plain words. */
export function levelOf(m: PdfMeasure): { level: Lesson['level']; reasons: string[] } {
  const reasons: string[] = [];
  if (m.kind === 'scanned') {
    return { level: 3, reasons: [`${m.pages} ${m.pages === 1 ? 'page' : 'pages'}`, "Mostly images or a scan, so Juggle couldn't read the words. Check the level yourself."] };
  }
  reasons.push(m.kind === 'slides' ? `${m.pages} slides` : `${m.pages} pages, about ${roundWords(m.words)} words`);

  const math = 2 * ramp(m.mathPer100, 1.5, 8);
  const jargon = 1.25 * ramp(m.longWordShare, 0.05, 0.13);
  const sentences = m.kind === 'reading' ? ramp(m.sentenceWords, 18, 32) : 0;
  const amount = m.kind === 'slides' ? 0.5 * ramp(m.wordsPerPage, 60, 140) + 0.5 * ramp(m.pages, 30, 70) : ramp(m.words, 6000, 16000);

  if (math >= 1.2) reasons.push('Lots of formulas and numbers');
  else if (math >= 0.4) reasons.push('Some formulas');
  if (jargon >= 0.7) reasons.push('Many technical terms');
  if (sentences >= 0.6) reasons.push('Long, dense sentences');
  if (m.kind === 'slides' && m.wordsPerPage >= 110) reasons.push('Text-heavy slides');
  if (m.kind === 'slides' && m.pages >= 50) reasons.push('A long deck');
  if (m.kind === 'reading' && m.words >= 12000) reasons.push('A long reading');

  const level = clamp(Math.round(1 + math + jargon + sentences + amount), 1, 5) as Lesson['level'];
  if (reasons.length === 1 && level <= 2) reasons.push('Mostly plain language');
  return { level, reasons };
}

function roundWords(n: number): string {
  const r = n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n / 10) * 10;
  return r.toLocaleString('en-CA');
}

const MIN_PER_SLIDE: Record<Lesson['level'], number> = { 1: 2, 2: 2.5, 3: 3.5, 4: 4.5, 5: 6 };
/** Study reading speed: slower than skimming, since the student is learning it. */
const WORDS_PER_MIN: Record<Lesson['level'], number> = { 1: 200, 2: 170, 3: 140, 4: 115, 5: 90 };
/** Notes, a summary and self-testing on top of the first read. */
const REVIEW_FACTOR = 2.2;
const MAX_HOURS = 10;

/** Study hours for a lesson (before the student's learned pace), in quarter hours. */
export function lessonHours(m: PdfMeasure, level: Lesson['level']): number {
  const minutes =
    m.kind === 'slides' ? m.pages * MIN_PER_SLIDE[level] : m.kind === 'reading' ? (m.words / WORDS_PER_MIN[level]) * REVIEW_FACTOR : m.pages * 3;
  return clamp(Math.round(minutes / 15) / 4, 0.25, MAX_HOURS);
}

/** Longest single sitting; longer steps are split into parts. */
const MAX_SITTING_MIN = 50;

/**
 * The study plan for one lesson: steps that add up to its hours. Slides: skim, notes, recall,
 * self-test. Readings: preview, read and annotate, summary, practice. Formula-heavy work practises
 * worked examples instead of only rereading.
 */
export function lessonSessions(m: PdfMeasure, hours: number): LessonSession[] {
  const total = Math.round(hours * 60);
  const mathy = m.mathPer100 >= 3;
  const plan: [string, number][] =
    m.kind === 'slides'
      ? [
          ['Skim the slides: headings, figures and anything in bold', 0.15],
          ['Work through each slide and write notes in your own words', 0.45],
          [mathy ? 'Redo the worked examples without looking' : 'Close the slides and explain the main ideas out loud', 0.2],
          ['Quiz yourself: turn 5 slide titles into questions and answer them', 0.2],
        ]
      : m.kind === 'reading'
        ? [
            ['Preview: headings, the intro and the summary', 0.1],
            ['Read and annotate: mark what you would explain to a friend', 0.5],
            ['Write a half-page summary from memory', 0.2],
            [mathy ? 'Do the practice problems' : 'Quiz yourself on the key terms', 0.2],
          ]
        : [
            ['Read it and take notes', 0.7],
            ['Quiz yourself on what you noted', 0.3],
          ];
  const out: LessonSession[] = [];
  let left = total;
  plan.forEach(([label, share], i) => {
    const raw = i === plan.length - 1 ? left : Math.max(5, Math.round((total * share) / 5) * 5);
    const minutes = Math.max(5, Math.min(raw, left));
    left -= minutes;
    if (minutes <= 0) return;
    const parts = Math.ceil(minutes / MAX_SITTING_MIN);
    for (let p = 1; p <= parts; p++) {
      const each = p < parts ? Math.round(minutes / parts / 5) * 5 : minutes - Math.round(minutes / parts / 5) * 5 * (parts - 1);
      out.push({ label: parts > 1 ? `${label} (part ${p} of ${parts})` : label, minutes: each });
    }
  });
  return out.filter((s) => s.minutes > 0);
}

/** The opening of the text for the AI: enough to name the topics, never the whole file. */
export function excerptOf(pageTexts: string[], max = 2500): string {
  const text = pageTexts
    .join('\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`;
}
