/** Splits off the first "# Title" so the page can use it as its heading. */
export function splitTitle(source: string): { title: string | null; body: string } {
  const text = clean(source);
  const m = /^\s*#\s+(.+?)\s*#*\s*(?:\n|$)/.exec(text);
  return m ? { title: plain(m[1]), body: text.slice(m[0].length) } : { title: null, body: text };
}

/** Normalises line endings and drops a BOM and HTML comments. */
export function clean(source: string): string {
  return source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
}

function plain(text: string): string {
  return text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '').trim();
}

export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^https:\/\//i.test(h) || /^mailto:/i.test(h)) return h;
  if (/^#[\w-]*$/.test(h)) return h;
  if (/^\/(?![/\\])/.test(h)) return h;
  return null;
}
