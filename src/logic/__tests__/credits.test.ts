import { describe, expect, it } from 'vitest';
import { AI_USES, hasVoice, monthlyProfit, PAID_PLANS, PLANS, TARGET_MARGIN, USD_PER_CREDIT } from '../credits';

describe('plans and credits', () => {
  it('cost CA$5, 10 and 15, and a bigger plan never gets fewer credits per dollar', () => {
    expect(PAID_PLANS.map((p) => PLANS[p].price)).toEqual([5, 10, 15]);
    const per = PAID_PLANS.map((p) => PLANS[p].credits / PLANS[p].price);
    expect([...per].sort((a, b) => a - b)).toEqual(per);
  });

  it('keep 40% of the price as profit, and hardly more, when every credit is used', () => {
    for (const p of PAID_PLANS) {
      expect(monthlyProfit(p).margin).toBeGreaterThanOrEqual(TARGET_MARGIN);
      expect(monthlyProfit(p).margin).toBeLessThan(TARGET_MARGIN + 0.01);
    }
    expect(monthlyProfit('starter', 0.5).profit).toBeGreaterThan(monthlyProfit('starter').profit);
  });

  it('have voice from Plus up', () => {
    expect((['free', 'starter', 'plus', 'max', 'dev'] as const).map(hasVoice)).toEqual([false, false, true, true, true]);
  });

  it('charge every use what it is estimated to cost, or more', () => {
    for (const u of Object.values(AI_USES)) expect(u.credits * USD_PER_CREDIT).toBeGreaterThanOrEqual(u.usd);
  });
});
