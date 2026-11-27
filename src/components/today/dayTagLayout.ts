import type { DaySpan } from './dayLoadModel';

export const TAG_MAX_WIDTH = 124;
export const TAG_LANES = 3;
export const NARROWEST = 300; // px: assumed until the chart has been measured

export interface Tag {
  span: DaySpan;
  detail: string;
  at: number; // 0–1 across the chart: the middle of the hours the stretch touches
  width: number; // px
  lane: number; // 0 sits just above the bars
}

/**
 * Where each tag goes: over its hours, in the lowest row where it doesn't collide with the one before.
 * A tag that fits in no row is left out (its bar still says what it is on hover, focus or tap).
 */
export function layoutTags(
  spans: DaySpan[],
  from: number,
  hours: number,
  detailOf: (span: DaySpan) => string,
  chart: number = NARROWEST, // px across
): Tag[] {
  const ends: number[] = [];
  const tags: Tag[] = [];
  for (const span of spans) {
    const first = Math.floor((Date.parse(span.start) - from) / 3_600_000);
    const last = Math.ceil((Date.parse(span.end) - from) / 3_600_000);
    const at = (first + last) / 2 / hours;
    const detail = detailOf(span);
    const width = Math.min(TAG_MAX_WIDTH, Math.round(Math.max(span.name.length * 7.2, detail.length * 6) + 18));
    const left = Math.min(chart - width, Math.max(0, at * chart - width / 2));
    let lane = 0;
    while (lane < ends.length && ends[lane] > left - 3) lane++;
    if (lane >= TAG_LANES) continue;
    ends[lane] = left + width;
    tags.push({ span, detail, at, width, lane });
  }
  return tags;
}
