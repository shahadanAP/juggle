import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let fire: () => void = () => {};
function fakeWorker(controller: object | null) {
  const sw = { controller, addEventListener: (_t: string, fn: () => void) => { fire = fn; }, getRegistration: vi.fn(async () => undefined) };
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
}
beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
});
afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker');
});
async function start(controller: object | null) {
  fakeWorker(controller);
  const { watchForUpdates } = await import('../appUpdate');
  const reload = vi.fn();
  watchForUpdates(reload);
  return reload;
}

describe('a new version', () => {
  it('reloads a page that has just opened, once', async () => {
    const reload = await start({});
    fire();
    fire();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never reloads a page being used', async () => {
    const reload = await start({});
    window.dispatchEvent(new Event('keydown'));
    fire();
    expect(reload).not.toHaveBeenCalled();
  });

  it('is not the very first install', async () => {
    const reload = await start(null);
    fire();
    expect(reload).not.toHaveBeenCalled();
  });
});
