import { DateTime } from 'luxon';
import { readShareCode, shareCode, type FreeShare, type Meeting } from '../../logic/meetup';

// A one-page PDF of when someone is free, drawn by hand (no PDF library). It shows free windows only.

const W = 792;
const H = 612;
const LEFT = 84;
const RIGHT = 752;
const TOP = 508;
const BOTTOM = 84;
const FROM = 8;
const TO = 22;

/** Text safe for the PDF's basic Latin-1 fonts. */
const safe = (text: string) => text.replace(/[^\x20-\x7e]/g, '?').replace(/([\\()])/g, '\\$1');

function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`;
}

/** Drawing calls that collect PDF page operators. */
function canvas() {
  const ops: string[] = [];
  const text = (x: number, y: number, size: number, value: string, bold = false, rgb = '0.1 0.1 0.15') =>
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${safe(value)}) Tj ET`);
  const rect = (x: number, y: number, w: number, h: number, rgb: string) => ops.push(`${rgb} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  const line = (x1: number, y1: number, x2: number, y2: number, rgb: string) => ops.push(`${rgb} RG 0.5 w ${x1} ${y1} m ${x2} ${y2} l S`);
  return { ops, text, rect, line };
}

/** One page of operators as a PDF file. `comment` rides along as a PDF comment so a Juggle PDF can be read back. */
function assemble(ops: string[], comment?: string): Uint8Array {
  const content = ops.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 6 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let out = '%PDF-1.4\n' + (comment ? `%JGLDATA ${comment}\n` : '');
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0) & 0xff);
}

export function sharePdf(share: FreeShare): Uint8Array {
  const { ops, text, rect, line } = canvas();

  const first = DateTime.fromISO(share.weekStart);
  const range = `${first.toFormat('LLL d', { locale: 'en-US' })} to ${first.plus({ days: 6 }).toFormat('LLL d', { locale: 'en-US' })}`;
  text(LEFT, 566, 22, `${share.name} is free at these times`, true);
  text(LEFT, 546, 11, `Week of ${range}. Times are in ${share.tz.replace(/_/g, ' ')}.`, false, '0.35 0.37 0.42');

  const colW = (RIGHT - LEFT) / 7;
  const hourH = (TOP - BOTTOM) / (TO - FROM);
  const yOf = (minutes: number) => TOP - ((minutes / 60 - FROM) * hourH);

  for (let i = 0; i < 7; i++) {
    const x = LEFT + i * colW;
    rect(x + 2, BOTTOM, colW - 4, TOP - BOTTOM, '0.96 0.96 0.97');
    const d = first.plus({ days: i });
    text(x + 8, TOP + 12, 12, d.toFormat('ccc d', { locale: 'en-US' }), true);
  }
  for (let h = FROM; h <= TO; h++) {
    const y = TOP - (h - FROM) * hourH;
    line(LEFT, y, RIGHT, y, '0.86 0.87 0.9');
    if (h < TO) text(LEFT - 40, y - 10, 9, clock(h * 60), false, '0.4 0.42 0.47');
  }
  share.days.forEach((windows, i) => {
    const x = LEFT + i * colW;
    for (const [s, e] of windows) {
      const top = yOf(Math.max(s, FROM * 60));
      const bottom = yOf(Math.min(e, TO * 60));
      rect(x + 4, bottom + 1, colW - 8, top - bottom - 2, '0.18 0.49 0.33');
      if (top - bottom >= 26) text(x + 8, top - 15, 9, `${clock(s)} - ${clock(e)}`, true, '1 1 1');
    }
  });
  text(LEFT, 52, 10, 'Green means free. Anything else could be classes, work or time off, and is not shown.', false, '0.35 0.37 0.42');
  text(LEFT, 38, 9, 'Made with Juggle', false, '0.55 0.57 0.62');

  return assemble(ops, shareCode(share));
}

/** A one-page PDF of the times a whole group is free, to send round or print. */
export function meetingPdf(people: FreeShare[], meetings: Meeting[], tz: string, minutes: number): Uint8Array {
  const { ops, text, rect } = canvas();
  text(LEFT, 566, 22, 'Times we can all meet', true);
  text(LEFT, 546, 11, `${people.map((p) => p.name).join(', ')}. For a meeting of ${minutes >= 60 ? `${minutes / 60} hour${minutes === 60 ? '' : 's'}` : `${minutes} minutes`}. Times are in ${tz.replace(/_/g, ' ')}.`, false, '0.35 0.37 0.42');
  if (meetings.length === 0) {
    text(LEFT, 500, 14, 'No time works for everyone this week. Try a shorter meeting or another week.', false);
  }
  meetings.slice(0, 12).forEach((m, i) => {
    const y = 490 - i * 36;
    rect(LEFT, y - 8, RIGHT - LEFT, 30, i % 2 === 0 ? '0.93 0.97 0.94' : '0.96 0.96 0.97');
    const start = DateTime.fromMillis(m.startMs, { zone: tz });
    const end = DateTime.fromMillis(m.endMs, { zone: tz });
    text(LEFT + 10, y + 3, 13, start.toFormat('cccc, LLL d', { locale: 'en-US' }), true);
    text(LEFT + 220, y + 3, 13, `${start.toFormat('h:mm a', { locale: 'en-US' })} to ${end.toFormat('h:mm a', { locale: 'en-US' })}`);
    text(RIGHT - 90, y + 3, 13, `${Math.round(m.hours * 10) / 10} h free`, true, '0.18 0.49 0.33');
  });
  text(LEFT, 38, 9, 'Made with Juggle', false, '0.55 0.57 0.62');
  return assemble(ops);
}

/** The free times inside a Juggle PDF (see `sharePdf`), or null for any other file. */
export function readSharePdf(bytes: Uint8Array): FreeShare | null {
  const head = Array.from(bytes.subarray(0, Math.min(bytes.length, 4096)), (c) => String.fromCharCode(c)).join('');
  const found = /%JGLDATA (JGL1\.[A-Za-z0-9_-]+)/.exec(head);
  return found ? readShareCode(found[1]) : null;
}

/** Saves the PDF through the browser's download. */
export function downloadPdf(bytes: Uint8Array, filename: string): void {
  const url = URL.createObjectURL(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
