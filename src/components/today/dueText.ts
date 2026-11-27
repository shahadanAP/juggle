/** How long until a deadline, in calm words: "in 40 min", "in 7 h", "in 8 h 59 min", or that its time has passed. */
export function timeLeft(due: string, now: string): string {
  const minutes = Math.floor((Date.parse(due) - Date.parse(now)) / 60_000);
  if (minutes < 0) return 'Time has passed';
  if (minutes < 60) return `in ${minutes} min`;
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return m === 0 ? `in ${h} h` : `in ${h} h ${m} min`;
}
