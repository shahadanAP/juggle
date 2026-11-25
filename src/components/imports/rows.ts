/** Small helpers shared by the confirm tables. */

/** Surface for one row; rows to check get a tint and a thick edge (always with an icon and a word too). */
export function rowSurface(check: boolean): string {
  return `rounded-control border p-3 ${check ? 'border-tight-line border-l-4 border-l-tight bg-tight-bg/70' : 'border-line bg-paper'}`;
}

/** Focuses the first control marked invalid inside `root` after the next paint. */
export function focusFirstInvalid(root: HTMLElement | null): void {
  setTimeout(() => root?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}
