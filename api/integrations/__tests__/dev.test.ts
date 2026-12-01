// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeReq, fakeRes } from './_fakes.js';

const c = vi.hoisted(() => ({ planStatus: vi.fn(), setDevView: vi.fn(), resetCredits: vi.fn(), user: 'u' }));
vi.mock('../../ai/_lib/credits.js', () => c);
vi.mock('../_lib/auth.js', () => ({ requireUser: async () => c.user }));
import dev from '../_routes/dev.js';

const CODE = 'a-long-enough-team-code';
const post = async (body: unknown) => {
  const r = fakeRes();
  await dev(fakeReq({ method: 'POST', body }), r.res);
  return r;
};
let n = 0;
beforeEach(() => {
  c.user = `u${n++}`;
  c.setDevView.mockReset();
  c.resetCredits.mockReset();
  c.planStatus.mockReset().mockResolvedValue({ plan: 'free', credits: 0, used: 0, renewsOn: null, dev: false, period: 'x' });
  vi.stubEnv('DEV_ACCESS_CODE', CODE);
});

describe('POST /api/integrations/dev', () => {
  it('unlocks with the code only', async () => {
    expect((await post({ action: 'unlock', code: 'nope' })).statusCode).toBe(403);
    expect(c.setDevView).not.toHaveBeenCalled();
    expect((await post({ action: 'unlock', code: CODE })).statusCode).toBe(200);
    expect(c.setDevView).toHaveBeenCalledWith(c.user, 'dev');
  });

  it('is off without a code, or with one short enough to guess', async () => {
    for (const code of ['', 'short']) {
      vi.stubEnv('DEV_ACCESS_CODE', code);
      expect((await post({ action: 'unlock', code })).statusCode).toBe(403);
    }
  });

  it('stops guessing after five tries', async () => {
    for (let i = 0; i < 5; i++) await post({ action: 'unlock', code: 'nope' });
    expect((await post({ action: 'unlock', code: CODE })).statusCode).toBe(429);
  });

  it('lets only a developer account change views, reset credits or leave', async () => {
    for (const body of [{ action: 'view', as: 'max' }, { action: 'reset' }, { action: 'leave' }]) expect((await post(body)).statusCode).toBe(403);
    expect(c.setDevView).not.toHaveBeenCalled();
    c.planStatus.mockResolvedValue({ plan: 'dev', credits: null, used: 0, renewsOn: null, dev: true, period: 'x' });
    await post({ action: 'view', as: 'max' });
    expect(c.setDevView).toHaveBeenCalledWith(c.user, 'max');
    await post({ action: 'reset' });
    expect(c.resetCredits).toHaveBeenCalledWith(c.user);
  });
});
