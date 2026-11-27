// Recruiting packs (FR-17): curated deadline lists a student can add to their pipeline in one tap.
// Real packs live in packs.json, each item with the public page its date came from. Until there are
// any, one sample pack is shown and its title says plainly that the dates are not real.
import type { ApplicationTask, PlannerInput, RecruitingPack } from '../types/index.js';
import packsFile from './packs.json' with { type: 'json' };

export const SAMPLE_PACK_ID = 'sample';
export const SAMPLE_PACK_TITLE = 'Sample pack (example dates, not real)';

/** Default prep for one tailored application, matching the rest of the planner. */
const APPLICATION_HOURS = 2.5;

const SAMPLE_PACK: RecruitingPack = {
  id: SAMPLE_PACK_ID,
  title: SAMPLE_PACK_TITLE,
  items: [
    // 23:59 in Edmonton (UTC−6), written in UTC.
    { company: 'Example Bank', role: 'Summer Analyst (example)', deadline: '2026-12-05T05:59:00Z', sourceUrl: 'https://example.com/careers' },
    { company: 'Example Energy', role: 'Finance Intern (example)', deadline: '2026-12-10T05:59:00Z', sourceUrl: 'https://example.com/students' },
    { company: 'Example Audit', role: 'Audit Co-op (example)', deadline: '2026-12-12T05:59:00Z', sourceUrl: 'https://example.com/jobs' },
  ],
};

const isHttpsUrl = (s: unknown): s is string => typeof s === 'string' && /^https:\/\/\S+$/.test(s);
const isIso = (s: unknown): s is string => typeof s === 'string' && !Number.isNaN(Date.parse(s));

/** Packs from packs.json, keeping only items with a company, role, real date and https source. */
function filePacks(): RecruitingPack[] {
  const raw = (packsFile as { packs?: unknown }).packs;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((p: Partial<RecruitingPack> | null): RecruitingPack[] => {
    if (!p || typeof p.id !== 'string' || typeof p.title !== 'string' || !Array.isArray(p.items)) return [];
    const items = p.items.filter(
      (i) => !!i && typeof i.company === 'string' && !!i.company.trim() && typeof i.role === 'string' && !!i.role.trim() && isIso(i.deadline) && isHttpsUrl(i.sourceUrl),
    );
    return items.length ? [{ id: p.id, title: p.title, items }] : [];
  });
}

export function recruitingPacks(): RecruitingPack[] {
  const packs = filePacks();
  return packs.length ? packs : [SAMPLE_PACK];
}

const appKey = (a: { company: string; role: string }) => `${a.company.trim()}|${a.role.trim()}`.toLowerCase();

/**
 * Adds the pack's items as applications (stage researching, source `pack`). An item already in the
 * plan (same company and role) or added before is skipped, so applying twice changes nothing.
 * An unknown pack id returns the input unchanged.
 */
export function applyPack(input: PlannerInput, packId: string): PlannerInput {
  const pack = recruitingPacks().find((p) => p.id === packId);
  if (!pack) return input;
  const have = new Set(input.applications.map(appKey));
  const ids = new Set(input.applications.map((a) => a.id));
  const added: ApplicationTask[] = [];
  pack.items.forEach((item, n) => {
    const key = appKey(item);
    const id = `pack:${pack.id}:${n}`;
    if (have.has(key) || ids.has(id)) return;
    have.add(key);
    added.push({
      id,
      company: item.company.trim(),
      role: item.role.trim(),
      deadline: item.deadline,
      hours: APPLICATION_HOURS,
      stage: 'researching',
      url: item.sourceUrl,
      submittedAt: null,
      source: 'pack',
    });
  });
  return added.length ? { ...input, applications: [...input.applications, ...added] } : input;
}
