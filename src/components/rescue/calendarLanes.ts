/** Side-by-side lanes for blocks that overlap in time, so none hides another. */
export function lanes(spans: { startMs: number; endMs: number }[]): { lane: number; of: number }[] {
  const order = spans.map((_, i) => i).sort((a, b) => spans[a].startMs - spans[b].startMs || spans[b].endMs - spans[a].endMs);
  const out = spans.map(() => ({ lane: 0, of: 1 }));
  let group: number[] = [];
  let ends: number[] = []; // when each lane in this group frees up
  let until = -Infinity;
  const close = () => group.forEach((i) => (out[i].of = ends.length));
  for (const i of order) {
    const { startMs, endMs } = spans[i];
    if (startMs >= until) {
      close();
      group = [];
      ends = [];
    }
    const free = ends.findIndex((e) => e <= startMs);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = endMs;
    out[i].lane = lane;
    group.push(i);
    until = Math.max(until, endMs);
  }
  close();
  return out;
}
