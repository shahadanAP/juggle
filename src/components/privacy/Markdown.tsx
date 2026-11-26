import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { clean, safeHref } from './markdownText';

/**
 * A small, safe Markdown renderer for docs/privacy.md: headings, paragraphs, lists, quotes, rules,
 * pipe tables, bold, italic, code and links. It builds React elements only (raw HTML shows as text),
 * and links are limited to https, mailto, in-app paths and #anchors.
 */
export function Markdown({ source }: { source: string }) {
  return <div className="max-w-prose space-y-4 text-ink-soft">{blocks(source)}</div>;
}

// ---------- inline ----------

const INLINE = /(`[^`]+`)|\[([^\]]+)\]\(([^()\s]+)(?:\s+"[^"]*")?\)|\*\*([^*]+(?:\*(?!\*)[^*]+)*)\*\*|__([^_]+)__|\*([^*\s][^*]*)\*|<(https:\/\/[^>\s]+|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/g;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = m.index;
    if (m[1]) {
      out.push(
        <code key={key} className="rounded bg-paper-sunk px-1 text-[0.95em] text-ink">
          {m[1].slice(1, -1)}
        </code>,
      );
    } else if (m[2] && m[3]) {
      out.push(<SafeLink key={key} href={m[3]} text={inline(m[2])} />);
    } else if (m[4] ?? m[5]) {
      out.push(
        <strong key={key} className="font-semibold text-ink">
          {inline(m[4] ?? m[5])}
        </strong>,
      );
    } else if (m[6]) {
      out.push(<em key={key}>{inline(m[6])}</em>);
    } else if (m[7]) {
      const href = m[7].startsWith('https://') ? m[7] : `mailto:${m[7]}`;
      out.push(<SafeLink key={key} href={href} text={m[7]} />);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const LINK = 'font-medium break-words text-brand-800 underline underline-offset-2';

function SafeLink({ href, text }: { href: string; text: ReactNode }) {
  const safe = safeHref(href);
  if (!safe) return <>{text}</>;
  if (safe.startsWith('/')) {
    return (
      <Link to={safe} className={LINK}>
        {text}
      </Link>
    );
  }
  const external = safe.startsWith('http');
  return (
    <a href={safe} className={LINK} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {text}
    </a>
  );
}

// ---------- blocks ----------

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const ITEM = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const QUOTE = /^\s*>\s?/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());

function startsBlock(line: string): boolean {
  return HEADING.test(line) || RULE.test(line) || ITEM.test(line) || QUOTE.test(line);
}

function blocks(source: string): ReactNode[] {
  const lines = clean(source).split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const key = i;
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      out.push(<MdHeading key={key} level={heading[1].length} text={heading[2]} />);
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      out.push(<hr key={key} className="border-line" />);
      i += 1;
      continue;
    }
    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        quoted.push(lines[i].replace(QUOTE, ''));
        i += 1;
      }
      out.push(
        <blockquote key={key} className="border-l-4 border-line-strong pl-4">
          {inline(quoted.join(' '))}
        </blockquote>,
      );
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        rows.push(cells(lines[i]));
        i += 1;
      }
      out.push(<MdTable key={key} head={head} rows={rows} />);
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      const ordered = item[1] !== undefined;
      const items: string[] = [];
      while (i < lines.length) {
        const next = ITEM.exec(lines[i]);
        if (next) {
          if ((next[1] !== undefined) !== ordered) break;
          items.push(next[2]);
        } else if (/^\s+\S/.test(lines[i]) && !startsBlock(lines[i])) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
        } else {
          break;
        }
        i += 1;
      }
      const List = ordered ? 'ol' : 'ul';
      out.push(
        <List key={key} className={`space-y-1.5 pl-5 ${ordered ? 'list-decimal' : 'list-disc'}`}>
          {items.map((t, n) => (
            <li key={n}>{inline(t)}</li>
          ))}
        </List>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && (para.length === 0 || !startsBlock(lines[i]))) {
      para.push(lines[i].trim());
      i += 1;
    }
    out.push(<p key={key}>{inline(para.join(' '))}</p>);
  }
  return out;
}

/** The page owns the h1, so "#" and "##" are both h2. */
function MdHeading({ level, text }: { level: number; text: string }) {
  if (level <= 2) return <h2 className="pt-4 text-xl font-semibold text-ink">{inline(text)}</h2>;
  if (level === 3) return <h3 className="pt-2 font-semibold text-ink">{inline(text)}</h3>;
  return <h4 className="font-medium text-ink">{inline(text)}</h4>;
}

function MdTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto" role="region" aria-label="Table" tabIndex={0}>
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr>
            {head.map((h, n) => (
              <th key={n} scope="col" className="border-b border-line-strong px-2 py-2 font-medium text-ink">
                {inline(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, n) => (
            <tr key={n}>
              {head.map((_, c) => (
                <td key={c} className="border-b border-line px-2 py-2 align-top">
                  {inline(r[c] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
