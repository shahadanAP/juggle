import { describe, expect, it } from 'vitest';
import type { FreeShare } from '../../../logic/meetup';
import { sharePdf } from '../sharePdf';

const share: FreeShare = { v: 1, name: 'Zoë (CPSC)', tz: 'America/Edmonton', weekStart: '2026-10-19', days: [[[540, 660]], [], [[600, 720], [780, 900]], [], [], [], []] };
const asText = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

describe('sharePdf', () => {
  it('writes a well-formed one-page PDF with the free times and nothing else', () => {
    const text = asText(sharePdf(share));
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 1');
    expect(text).toContain('9am - 11am');
    expect(text).toContain('Zo? \\(CPSC\\) is free');
    const xrefAt = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe('xref');
    // each object offset points at its "n 0 obj"
    const offsets = [...text.slice(xrefAt).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(text.slice(o, o + 7)).toBe(`${i + 1} 0 obj`));
  });
});
