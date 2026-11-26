/** Links shown or opened by Juggle must be plain web links. Pure helpers. */

/** The link when it is a valid http(s) URL (without embedded credentials), else null. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    const web = url.protocol === 'https:' || url.protocol === 'http:';
    return web && url.hostname && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** 'careers.example.com/job' → 'https://careers.example.com/job'; null when it isn't a web link. */
export function normaliseWebUrl(value: string): string | null {
  const text = value.trim();
  if (!text || /\s/.test(text)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text);
  const href = safeHttpUrl(hasScheme ? text : `https://${text}`);
  return href && new URL(href).hostname.includes('.') ? href : null;
}

/** A calendar feed link: https only (`webcal://` is the same feed over https). Null when it isn't one. */
export function normaliseFeedUrl(value: string): string | null {
  const href = normaliseWebUrl(value.trim().replace(/^webcals?:\/\//i, 'https://'));
  return href && href.startsWith('https://') ? href : null;
}

/** 'https://www.example.com/a' → 'example.com'. */
export function hostLabel(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return href;
  }
}
