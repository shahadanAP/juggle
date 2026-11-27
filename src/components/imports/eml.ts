/**
 * Reads a saved email (.eml) on the device: the Subject, From and Date headers, and the message
 * text. Multipart mail prefers the text/plain part, else turns the HTML part into text.
 * Quoted-printable and base64 parts are decoded. No packages; nothing leaves the device. Pure.
 */
import { DateTime } from 'luxon';

export interface ParsedEmail {
  subject: string;
  /** The sender's display name (the address is left out). */
  from: string;
  /** The Date header as a UTC ISO string, or null when it is missing or unreadable. */
  sentAt: string | null;
  body: string;
}

type Headers = Map<string, string>;

/** Header lines with folded continuation lines joined. Names are lower case; the first copy wins. */
function readHeaders(block: string): Headers {
  const headers: Headers = new Map();
  const unfolded = block.replace(/\n[ \t]+/g, ' ');
  for (const line of unfolded.split('\n')) {
    const m = /^([!-9;-~]+):[ \t]*(.*)$/.exec(line);
    if (m && !headers.has(m[1].toLowerCase())) headers.set(m[1].toLowerCase(), m[2].trim());
  }
  return headers;
}

/** Splits a message or part at the first blank line. */
function splitPart(text: string): { headers: Headers; body: string } {
  const at = text.indexOf('\n\n');
  if (at === -1) return { headers: readHeaders(text), body: '' };
  return { headers: readHeaders(text.slice(0, at)), body: text.slice(at + 2) };
}

const KNOWN_HEADERS = ['from', 'subject', 'date', 'mime-version', 'content-type', 'received', 'message-id'];

/** True when the text starts with a block of header lines (a saved email), not with a message. */
export function looksLikeEml(text: string): boolean {
  const lines = (text.replace(/\r\n?/g, '\n').split('\n\n')[0] ?? '').split('\n');
  const allHeaders = lines.every((line, i) => /^[!-9;-~]+:/.test(line) || (i > 0 && /^[ \t]/.test(line)));
  return allHeaders && lines.some((line) => KNOWN_HEADERS.includes(line.split(':')[0].toLowerCase()));
}

/** 'text/plain; charset="utf-8"' → { type: 'text/plain', params: { charset: 'utf-8' } }. */
function contentType(value: string | undefined): { type: string; params: Record<string, string> } {
  const [type = 'text/plain', ...rest] = (value ?? 'text/plain').split(';');
  const params: Record<string, string> = {};
  for (const m of rest.join(';').matchAll(/([\w*-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s]+))/g)) {
    params[m[1].toLowerCase()] = (m[2] ?? m[3] ?? '').replace(/\\(.)/g, '$1');
  }
  return { type: type.trim().toLowerCase() || 'text/plain', params };
}

function decodeBytes(bytes: Uint8Array, charset: string | undefined): string {
  try {
    return new TextDecoder(charset || 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

/** Characters already decoded by the file reader become their UTF-8 bytes; '=XX' becomes one byte. */
export function decodeQuotedPrintable(text: string, charset?: string): string {
  const soft = text.replace(/=[ \t]*\r?\n/g, '');
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < soft.length; i++) {
    const hex = soft[i] === '=' ? soft.slice(i + 1, i + 3) : '';
    if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      bytes.push(...encoder.encode(soft[i]));
    }
  }
  return decodeBytes(Uint8Array.from(bytes), charset);
}

/** Base64 → text in `charset`. Text that isn't base64 comes back unchanged. */
export function decodeBase64(text: string, charset?: string): string {
  const data = text.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data) || data.length % 4 === 1) return text;
  try {
    const binary = atob(data);
    return decodeBytes(Uint8Array.from(binary, (c) => c.charCodeAt(0)), charset);
  } catch {
    return text;
  }
}

/** RFC 2047 words in headers, e.g. '=?UTF-8?Q?Caf=C3=A9_shift?=' → 'Café shift'. */
export function decodeWords(value: string): string {
  return value
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, '$1')
    .replace(/=\?([^?*]+)(?:\*[^?]*)?\?([BbQq])\?([^?]*)\?=/g, (_, charset: string, enc: string, data: string) =>
      enc.toUpperCase() === 'B' ? decodeBase64(data, charset) : decodeQuotedPrintable(data.replace(/_/g, ' '), charset),
    );
}

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/** HTML mail → readable text: line breaks for blocks, no styles, scripts or tags. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|style|script|title)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(p|h[1-6]|table|blockquote|ul|ol)\s*>/gi, '\n\n')
    .replace(/<\/(div|tr)\s*>/gi, '\n')
    .replace(/<(td|th)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(text)
    .split('\n')
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodePart(headers: Headers, body: string, charset: string | undefined): string {
  const encoding = (headers.get('content-transfer-encoding') ?? '').toLowerCase();
  if (encoding === 'base64') return decodeBase64(body, charset);
  if (encoding === 'quoted-printable') return decodeQuotedPrintable(body, charset);
  return body;
}

interface Leaf {
  type: 'text/plain' | 'text/html';
  text: string;
}

/** The text parts of a (possibly nested) multipart body, in order. Attachments are skipped. */
function textLeaves(headers: Headers, body: string, depth = 0): Leaf[] {
  const { type, params } = contentType(headers.get('content-type'));
  if (type.startsWith('multipart/') && params.boundary && depth < 8) {
    const marker = `--${params.boundary}`;
    const chunks = body.split('\n');
    const parts: string[] = [];
    let current: string[] | null = null;
    for (const line of chunks) {
      const trimmed = line.trimEnd();
      if (trimmed === marker || trimmed === `${marker}--`) {
        if (current) parts.push(current.join('\n'));
        current = trimmed === marker ? [] : null;
        if (trimmed !== marker) break;
      } else if (current) {
        current.push(line);
      }
    }
    return parts.flatMap((p) => {
      const part = splitPart(p);
      return textLeaves(part.headers, part.body, depth + 1);
    });
  }
  if (/^attachment\b/i.test(headers.get('content-disposition') ?? '')) return [];
  if (type !== 'text/plain' && type !== 'text/html') return [];
  return [{ type, text: decodePart(headers, body, params.charset) }];
}

/** The Date header as UTC ISO, or null. */
export function readDate(value: string | undefined): string | null {
  if (!value) return null;
  let dt = DateTime.fromRFC2822(value.trim());
  if (!dt.isValid) {
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) return null;
    dt = DateTime.fromMillis(ms);
  }
  return dt.toUTC().toISO({ suppressMilliseconds: true });
}

/** 'Marco Rossi <marco@cafe.example>' → 'Marco Rossi'; a bare address gives ''. */
function displayName(value: string): string {
  const name = value
    .replace(/<[^>]*>/g, '')
    .trim()
    .replace(/^"(.*)"$/, '$1')
    .trim();
  return name.includes('@') ? '' : name;
}

/** Reads a saved email. Text that doesn't start with headers is taken as the message itself. */
export function parseEml(raw: string): ParsedEmail {
  // A mailbox export may start with a "From sender date" line before the headers.
  const text = raw
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^From [^\n]*\n(?=[!-9;-~]+:)/, '');
  if (!looksLikeEml(text)) return { subject: '', from: '', sentAt: null, body: text.trim() };
  const { headers, body } = splitPart(text);
  const leaves = textLeaves(headers, body);
  const plain = leaves.find((l) => l.type === 'text/plain' && l.text.trim() !== '');
  const html = leaves.find((l) => l.type === 'text/html');
  return {
    subject: decodeWords(headers.get('subject') ?? '').trim(),
    from: displayName(decodeWords(headers.get('from') ?? '')),
    sentAt: readDate(headers.get('date')),
    body: (plain ? plain.text : html ? htmlToText(html.text) : '').replace(/\n{3,}/g, '\n\n').trim(),
  };
}

/** What goes in the text box (and to Juggle's reader): the subject, the sender's name and the message. */
export function emailText(email: ParsedEmail): string {
  const head = [email.subject ? `Subject: ${email.subject}` : '', email.from ? `From: ${email.from}` : ''].filter(Boolean);
  return head.length > 0 ? `${head.join('\n')}\n\n${email.body}`.trim() : email.body;
}
