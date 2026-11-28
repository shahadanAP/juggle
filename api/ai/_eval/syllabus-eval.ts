// Syllabus extraction eval (Task 5). Reads every PDF in seed/syllabi/ with the real Gemini API and
// compares it with seed/syllabi/labels.json. PRD target: date accuracy ≥ 90%.
//
// Run from the repo root (seed data only; uses your GEMINI_API_KEY from .env):
//   npx tsx --env-file=.env api/ai/_eval/syllabus-eval.ts
//
// Scoring (seed/syllabi/README.md conventions):
// - Dated items: correct when the extracted due date has the same Calgary local date as the label,
//   and the same time when the label's time isn't 23:59 (i.e. the outline states a time).
// - Undated items (TBA, ongoing): correct when the extracted row also has no date.
// - Missing rows count as wrong. Extra extracted rows are reported, not scored.
import { readFile } from 'node:fs/promises';
import type { ExtractedSyllabus } from '../../../src/types/index.js';
import { withTimeout } from '../_lib/gemini.js';
import { readSyllabus } from '../_lib/syllabus.js';
import { scoreSyllabus, type SyllabusLabelItem } from './score.js';

interface Label {
  file: string;
  deliverables: SyllabusLabelItem[];
}

const SEED_DIR = new URL('../../../seed/syllabi/', import.meta.url);
const PAUSE_MS = 5_000; // stay well inside the free tier's per-minute limit
const TARGET = 0.9;

const pct = (n: number, d: number) => (d === 0 ? '—' : `${((100 * n) / d).toFixed(0)}%`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** 'CPSC217_F24.pdf' → a term hint like the onboarding screen sends; undefined when unknown. */
function termHint(file: string): string | undefined {
  const fall = /_F(\d{2})\b/.exec(file);
  if (fall) return `Fall 20${fall[1]}, September to December 20${fall[1]}`;
  const year = /_(\d{4})\b/.exec(file);
  return year ? `${year[1]} academic year` : undefined;
}

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error('Set GEMINI_API_KEY in .env, then run: npx tsx --env-file=.env api/ai/_eval/syllabus-eval.ts');
    process.exit(1);
  }
  const labels = JSON.parse(await readFile(new URL('labels.json', SEED_DIR), 'utf8')) as Label[];
  let dated = 0, datedOk = 0, undated = 0, undatedOk = 0, failedFiles = 0;
  const times: number[] = [];
  console.log(`Model: ${process.env.GEMINI_MODEL || '(default)'}\n`);
  console.log('file'.padEnd(20), 'dates'.padEnd(12), 'no-date'.padEnd(10), 'time'.padEnd(8), 'extra', ' misses');

  for (const [i, label] of labels.entries()) {
    if (i > 0) await sleep(PAUSE_MS);
    let result: ExtractedSyllabus;
    const started = performance.now();
    try {
      const fileBase64 = (await readFile(new URL(label.file, SEED_DIR))).toString('base64');
      result = await withTimeout((signal) => readSyllabus({ fileBase64, termHint: termHint(label.file) }, signal), 60_000);
    } catch (err) {
      failedFiles++;
      dated += label.deliverables.filter((d) => d.due !== null).length;
      undated += label.deliverables.filter((d) => d.due === null).length;
      console.log(label.file.padEnd(20), `FAILED (${err instanceof Error ? `${err.name}: ${err.message}` : 'error'})`);
      continue;
    }
    const took = performance.now() - started;
    times.push(took);
    const score = scoreSyllabus(label.deliverables, result);
    dated += score.dated;
    datedOk += score.datedOk;
    undated += score.undated;
    undatedOk += score.undatedOk;
    console.log(
      label.file.padEnd(20),
      `${score.datedOk}/${score.dated}`.padEnd(12),
      `${score.undatedOk}/${score.undated}`.padEnd(10),
      secs(took).padEnd(8),
      String(score.extra).padEnd(5),
      score.misses.join('; '),
    );
  }

  const accuracy = dated === 0 ? 0 : datedOk / dated;
  console.log(`\nDate accuracy: ${datedOk}/${dated} = ${pct(datedOk, dated)} (target ≥ ${TARGET * 100}%) ${accuracy >= TARGET ? 'PASS' : 'BELOW TARGET'}`);
  console.log(`Undated items left without a date: ${undatedOk}/${undated} = ${pct(undatedOk, undated)}`);
  if (failedFiles) console.log(`Files that failed to read: ${failedFiles} (counted as wrong)`);
  const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
  const slowest = times.length ? Math.max(...times) : 0;
  console.log(`Time per syllabus: average ${secs(avg)}, slowest ${secs(slowest)} (the screen waits up to 60 s)`);
  console.log(
    `\nSummary for Bryan: syllabus extraction on ${labels.length} real UCalgary outlines, model ${process.env.GEMINI_MODEL || 'default'}, ${new Date().toISOString().slice(0, 10)}: ` +
      `date accuracy ${pct(datedOk, dated)} (${datedOk}/${dated}, target ≥ ${TARGET * 100}%), average ${secs(avg)} per syllabus.`,
  );
}

void main();
