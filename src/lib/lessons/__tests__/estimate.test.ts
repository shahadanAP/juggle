import { describe, expect, it } from 'vitest';
import { excerptOf, lessonHours, lessonSessions, levelOf, measure } from '../estimate';

const words = (n: number, word = 'market') => Array.from({ length: n }, () => word).join(' ');
const slide = (title: string, bullets: string) => `${title}\n${bullets}`;

describe('measure', () => {
  it('tells slides, readings and scans apart', () => {
    expect(measure(Array.from({ length: 30 }, (_, i) => slide(`Slide ${i}`, words(40)))).kind).toBe('slides');
    expect(measure([`${words(400)}. ${words(400)}.`]).kind).toBe('reading');
    expect(measure(['', ' ', 'p 3']).kind).toBe('scanned');
  });

  it('scales up when only some pages were read', () => {
    const m = measure([words(50), words(50)], 10);
    expect(m.pages).toBe(10);
    expect(m.words).toBe(500);
  });
});

describe('levelOf', () => {
  it('plain short slides are easy', () => {
    const { level, reasons } = levelOf(measure(Array.from({ length: 12 }, () => slide('Why teams work', 'People share goals and talk often'))));
    expect(level).toBeLessThanOrEqual(2);
    expect(reasons).toEqual(['12 slides', 'Mostly plain language']);
  });

  it('formula-heavy, technical slides are hard, and say why', () => {
    const page = 'Black–Scholes valuation: C = S·N(d₁) − K·e^(−rT)·N(d₂), σ = volatility, d₁ = (ln(S/K) + (r + σ²/2)T) / (σ√T). Heteroskedasticity, autocorrelation, cointegration.';
    const { level, reasons } = levelOf(measure(Array.from({ length: 45 }, () => page)));
    expect(level).toBeGreaterThanOrEqual(4);
    expect(reasons).toContain('Lots of formulas and numbers');
    expect(reasons).toContain('Many technical terms');
  });

  it('a scan gets a middle level and an honest note', () => {
    const { level, reasons } = levelOf(measure(['', '', '']));
    expect(level).toBe(3);
    expect(reasons[1]).toMatch(/couldn't read the words/);
  });
});

describe('hours and study steps', () => {
  it('harder slides take longer per slide; readings go by words', () => {
    const deck = measure(Array.from({ length: 40 }, () => slide('Topic', words(50))));
    expect(lessonHours(deck, 1)).toBeLessThan(lessonHours(deck, 5));
    expect(lessonHours(deck, 3)).toBe(2.25); // 40 slides × 3.5 min
    const reading = measure([`${words(4500)}.`]);
    expect(lessonHours(reading, 3)).toBe(1.25); // 4,500 words at 140 wpm × 2.2 ≈ 71 min
    expect(lessonHours(measure([words(5)]), 1)).toBe(0.25); // never below a quarter hour
  });

  it('steps add up to the hours, and long steps are split into sittings', () => {
    const deck = measure(Array.from({ length: 40 }, () => slide('Topic', words(50))));
    const steps = lessonSessions(deck, 3);
    expect(steps.reduce((m, s) => m + s.minutes, 0)).toBe(180);
    expect(steps.every((s) => s.minutes <= 50)).toBe(true);
    expect(steps.some((s) => /part 1 of/.test(s.label))).toBe(true);
    expect(steps[0].label).toMatch(/^Skim the slides/);
  });

  it('formula-heavy work practises examples', () => {
    const mathy = measure(Array.from({ length: 10 }, () => 'x = y + z, a = b × c, f(x) = x² + 2x + 1 = 0 so x = −1'));
    expect(lessonSessions(mathy, 1).map((s) => s.label)).toContain('Redo the worked examples without looking');
  });
});

describe('excerptOf', () => {
  it('keeps only the opening, cut at a word', () => {
    const e = excerptOf([words(2000)], 100);
    expect(e.length).toBeLessThanOrEqual(101);
    expect(e.endsWith('…')).toBe(true);
    expect(excerptOf(['short text'])).toBe('short text');
  });
});
