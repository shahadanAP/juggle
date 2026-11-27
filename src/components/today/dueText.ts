/** How long until a deadline, in calm words: "in 40 min", "in 7 h", or that its time has passed. */
export function timeLeft(due: string, now: string): string {
  const minutes = Math.floor((Date.parse(due) - Date.parse(now)) / 60_000);
  if (minutes < 0) return 'Time has passed';
  if (minutes < 60) return `in ${minutes} min`;
  return `in ${Math.floor(minutes / 60)} h`;
}
