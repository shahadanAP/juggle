// Roster photo eval (Task 5). Reads every image in seed/rosters/ with the real Gemini API and
// compares it with seed/rosters/labels.json. PRD target: ≥ 85% on printed and screenshot rosters.
//
// Run from the repo root (made-up seed rosters only; uses your GEMINI_API_KEY from .env):
//   npx tsx --env-file=.env api/ai/_eval/roster-eval.ts
//
// Scoring: a labelled shift is correct only when an extracted shift has the same date, start and
// end. Extra shifts (e.g. read from a look-alike name's row) are reported per roster.
import { readFile } from 'node:fs/promises';
import type { ExtractedRoster } from '../../../src/types/index.js';
import { withTimeout } from '../_lib/gemini.js';
import { readRoster } from '../_lib/roster.js';
import { scoreRoster } from './score.js';

type Kind = 'printed' | 'screenshot' | 'photo';
interface Label {
  file: string;
  kind: Kind;
  rosterName: string;
  weekStart: string;
  shifts: { date: string; start: string; end: string }[];
}

const SEED_DIR = new URL('../../../seed/rosters/', import.meta.url);
const PAUSE_MS = 5_000; // stay well inside the free tier's per-minute limit
const TARGET = 0.85;

const pct = (n: number, d: number) => (d === 0 ? '—' : `${((100 * n) / d).toFixed(0)}%`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error('Set GEMINI_API_KEY in .env, then run: npx tsx --env-file=.env api/ai/_eval/roster-eval.ts');
    process.exit(1);
  }
  const labels = JSON.parse(await readFile(new URL('labels.json', SEED_DIR), 'utf8')) as Label[];
  const totals: Record<Kind, { ok: number; all: number }> = {
    printed: { ok: 0, all: 0 },
    screenshot: { ok: 0, all: 0 },
    photo: { ok: 0, all: 0 },
  };
  console.log(`Model: ${process.env.GEMINI_MODEL || '(default)'}\n`);
  const times: number[] = [];
  console.log('file'.padEnd(30), 'kind'.padEnd(11), 'shifts'.padEnd(8), 'time'.padEnd(8), 'extra', ' notes');

  for (const [i, label] of labels.entries()) {
    if (i > 0) await sleep(PAUSE_MS);
    totals[label.kind].all += label.shifts.length;
    let result: ExtractedRoster;
    const started = performance.now();
    try {
      const imageBase64 = (await readFile(new URL(label.file, SEED_DIR))).toString('base64');
      const mimeType = label.file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      result = await withTimeout(
        (signal) => readRoster({ imageBase64, mimeType, rosterName: label.rosterName, weekStart: label.weekStart }, signal),
        60_000,
      );
    } catch (err) {
      console.log(label.file.padEnd(30), label.kind.padEnd(11), `FAILED (${err instanceof Error ? `${err.name}: ${err.message}` : 'error'})`);
      continue;
    }
    const took = performance.now() - started;
    times.push(took);
    const { ok, missed, extra } = scoreRoster(label.shifts, result);
    totals[label.kind].ok += ok;
    const notes = [
      ...missed.map((k) => `missed ${k}`),
      ...extra.map((k) => `extra ${k}`),
      ...result.warnings,
    ];
    console.log(
      label.file.padEnd(30),
      label.kind.padEnd(11),
      `${ok}/${label.shifts.length}`.padEnd(8),
      secs(took).padEnd(8),
      String(extra.length).padEnd(5),
      notes.join('; '),
    );
  }

  console.log('');
  for (const kind of ['printed', 'screenshot', 'photo'] as const) {
    console.log(`${kind.padEnd(11)} ${totals[kind].ok}/${totals[kind].all} = ${pct(totals[kind].ok, totals[kind].all)}`);
  }
  const passed = totals.printed.ok + totals.screenshot.ok;
  const all = totals.printed.all + totals.screenshot.all;
  const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
  console.log(`\nTime per roster: average ${secs(avg)}, slowest ${secs(times.length ? Math.max(...times) : 0)} (the screen waits up to 60 s)`);
  console.log(`Printed + screenshot: ${passed}/${all} = ${pct(passed, all)} (target ≥ ${TARGET * 100}%) ${all > 0 && passed / all >= TARGET ? 'PASS' : 'BELOW TARGET'}`);
  const photos = totals.photo;
  console.log(
    `\nSummary for Bryan: roster reading on ${labels.length} made-up rosters, model ${process.env.GEMINI_MODEL || 'default'}, ${new Date().toISOString().slice(0, 10)}: ` +
      `printed + screenshot ${pct(passed, all)} (${passed}/${all}, target ≥ ${TARGET * 100}%), photos ${pct(photos.ok, photos.all)}, average ${secs(avg)} per roster.`,
  );
}

void main();
