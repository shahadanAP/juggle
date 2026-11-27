// Scoring shared by the eval scripts (pure, so it can be unit-tested without the API).
import { DateTime } from 'luxon';
import type { ExtractedRoster, ExtractedSyllabus } from '../../../src/types/index.js';
import { CALGARY_ZONE } from '../_lib/time.js';

export interface SyllabusLabelItem {
  title: string;
  type: string;
  due: string | null;
  weight_pct: number;
}
type Row = ExtractedSyllabus['deliverables'][number];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export const calgary = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' }).setZone(CALGARY_ZONE);

/** Pairs each label with an extracted row: same title first, then same type + same local date. */
function matchRows(labels: SyllabusLabelItem[], rows: Row[]): Map<SyllabusLabelItem, Row | undefined> {
  const unused = new Set(rows);
  const out = new Map<SyllabusLabelItem, Row | undefined>();
  for (const l of labels) {
    const found =
      [...unused].find((r) => norm(r.title) === norm(l.title)) ??
      [...unused].find(
        (r) =>
          r.type === l.type &&
          ((l.due === null && r.due === null) || (!!l.due && !!r.due && calgary(l.due).hasSame(calgary(r.due), 'day'))),
      );
    if (found) unused.delete(found);
    out.set(l, found);
  }
  return out;
}

/** Same Calgary date; same time too unless the label is 23:59 (the outline gave no time). */
function dateCorrect(label: SyllabusLabelItem, row: Row | undefined): boolean {
  if (!row?.due || !label.due) return false;
  const want = calgary(label.due);
  const got = calgary(row.due);
  if (!want.hasSame(got, 'day')) return false;
  return want.toFormat('HH:mm') === '23:59' || want.toFormat('HH:mm') === got.toFormat('HH:mm');
}

export interface SyllabusScore {
  dated: number;
  datedOk: number;
  undated: number;
  undatedOk: number;
  extra: number;
  misses: string[];
}

export function scoreSyllabus(labels: SyllabusLabelItem[], result: ExtractedSyllabus): SyllabusScore {
  const pairs = matchRows(labels, result.deliverables);
  const withDate = labels.filter((l) => l.due !== null);
  const withoutDate = labels.filter((l) => l.due === null);
  const okDated = withDate.filter((l) => dateCorrect(l, pairs.get(l)));
  const fmt = (iso: string | null | undefined) => (iso ? calgary(iso).toFormat('LLL d HH:mm') : 'none');
  return {
    dated: withDate.length,
    datedOk: okDated.length,
    undated: withoutDate.length,
    undatedOk: withoutDate.filter((l) => pairs.get(l) !== undefined && pairs.get(l)?.due === null).length,
    extra: result.deliverables.length - [...pairs.values()].filter(Boolean).length,
    misses: withDate
      .filter((l) => !okDated.includes(l))
      .map((l) => `${l.title} (want ${fmt(l.due)}, got ${fmt(pairs.get(l)?.due)})`),
  };
}

export interface RosterLabelShift {
  date: string;
  start: string;
  end: string;
}

const shiftKey = (s: RosterLabelShift) => `${s.date} ${s.start}-${s.end}`;

/** Exact date + start + end matches; extra = shifts read that aren't in the label. */
export function scoreRoster(labels: RosterLabelShift[], result: ExtractedRoster) {
  const got = new Set(result.shifts.map(shiftKey));
  const want = labels.map(shiftKey);
  return {
    ok: want.filter((k) => got.has(k)).length,
    missed: want.filter((k) => !got.has(k)),
    extra: [...got].filter((k) => !want.includes(k)),
  };
}
