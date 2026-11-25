/** Safe redirects, link building and downloads used by the Settings and Pricing screens. */

/** The URL if it is https on exactly `host` (no credentials, default port), otherwise null. */
export function allowedRedirect(url: unknown, host: string): string | null {
  if (typeof url !== 'string') return null;
  try {
    const u = new URL(url);
    const ok = u.protocol === 'https:' && u.hostname === host && u.port === '' && u.username === '' && u.password === '';
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

/** A link the server gave us to show and copy (https, or localhost in development). Falls back to this site's own path. */
export function shownUrl(url: unknown, fallbackPath: string): string {
  if (typeof url === 'string') {
    try {
      const u = new URL(url);
      const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
      if (u.protocol === 'https:' || u.protocol === 'webcal:' || (u.protocol === 'http:' && local)) return u.href;
    } catch {
      /* use the fallback */
    }
  }
  return `${window.location.origin}${fallbackPath}`;
}

/** Leaves Juggle for another site. Only call it with a URL from `allowedRedirect`. */
export function leaveTo(url: string): void {
  window.location.assign(url);
}

export function downloadText(filename: string, text: string, type: string): void {
  const href = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 0);
}
