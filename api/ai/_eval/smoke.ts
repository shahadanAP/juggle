// Quick live check of the AI readers that need sign-in on production (posting, draft), using the
// same code paths and made-up data only. Run from the repo root:
//   npx tsx --env-file=.env.local api/ai/_eval/smoke.ts
import { generateStructured, modelId, withTimeout } from '../_lib/gemini.js';
import { GUARDRAILS, asData } from '../_lib/guardrails.js';
import { readPosting } from '../_lib/posting.js';
import { contextLines, draftInstructions, toDraft } from '../_lib/draft.js';
import { modelDraftJsonSchema, modelDraftSchema } from '../_lib/schemas.js';

const POSTING = `Maple Leaf Capital — Summer 2027 Investment Banking Analyst (Calgary, AB).
Apply by January 15, 2027 at 11:59 PM MT. Open to 3rd-year Finance students.`;

async function timed<T>(label: string, run: (signal: AbortSignal) => Promise<T>, ms: number) {
  const started = Date.now();
  try {
    const out = await withTimeout(run, ms);
    console.log(`${label}: ok in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    console.log(JSON.stringify(out, null, 2).slice(0, 600), '\n');
  } catch (err) {
    console.log(`${label}: FAILED after ${((Date.now() - started) / 1000).toFixed(1)} s`, err);
  }
}

async function main() {
  console.log(`Model: ${modelId()}\n`);
  await timed('posting', (signal) => readPosting(POSTING, signal), 25_000);
  const ctx = { company: 'Maple Leaf Capital', role: 'Investment Banking Analyst', appliedOn: '2026-11-10' };
  await timed(
    'draft',
    async (signal) => {
      const raw = await generateStructured({
        scope: 'smoke/draft',
        system: `${GUARDRAILS}\n\n${draftInstructions('application_follow_up')}`,
        parts: [{ text: asData('data', contextLines(ctx)) }],
        schema: modelDraftSchema,
        jsonSchema: modelDraftJsonSchema,
        signal,
      });
      return raw ? toDraft(raw, 'application_follow_up', ctx) : 'null (template would be used)';
    },
    7_000,
  );
}

void main();
