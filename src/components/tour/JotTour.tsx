import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../../lib/appState';
import { useEntitlement } from '../../lib/entitlement';
import { isActivePath } from '../../lib/nav';
import { Jot, type JotMood } from '../mascot/Jot';
import { Button, Icon } from '../ui';
import { TOUR_STOPS, type TourStop } from './tourStops';
import { beginTour, endTour, goToStep, subscribeTour, tourStep } from './tourStore';
import './tour.css';

interface Hole {
  x: number;
  y: number;
  w: number;
  h: number;
}

const visible = (el: Element): boolean => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const find = (key: string): HTMLElement | null => [...document.querySelectorAll<HTMLElement>(`[data-tour="${key}"]`)].find(visible) ?? null;

/** Desktop has a sidebar; phones have the tab bar and a menu. */
const wide = () => window.innerWidth >= 1024;

/** What to click for a stop: its link, or the phone's Menu button while its link is inside the menu. */
function targetFor(stop: TourStop): { el: HTMLElement; menu: boolean } | null {
  const link = find(stop.to);
  if (link) return { el: link, menu: false };
  const menu = find('menu');
  return menu ? { el: menu, menu: true } : null;
}

/** The screen itself, without the sidebar or the phone's bars. */
function screenHole(): Hole | null {
  const main = document.getElementById('main');
  if (!main) return null;
  const x = main.parentElement?.getBoundingClientRect().left ?? 0;
  const bar = [...document.querySelectorAll('[data-tour-bar]')].find(visible);
  const top = document.querySelector('[data-tour-top]');
  const y = top && visible(top) ? Math.max(0, top.getBoundingClientRect().bottom) : 0;
  const bottom = bar ? bar.getBoundingClientRect().top : window.innerHeight;
  return { x, y, w: document.documentElement.clientWidth - x, h: bottom - y };
}

function holeAround(el: HTMLElement, pad: number): Hole {
  const r = el.getBoundingClientRect();
  return { x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
}

/** Everything but the hole, as a clip path: what's clipped away isn't blurred and can be clicked. */
function clipAround(hole: Hole | null): CSSProperties {
  if (!hole) return {};
  const { x, y, w, h } = hole;
  const r = Math.min(14, w / 2, h / 2);
  const inner = `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
  return { clipPath: `path(evenodd, "M0 0H${window.innerWidth}V${window.innerHeight}H0z ${inner}")` };
}

/** Jot's bubble, next to the thing to click, kept on screen. */
function bubbleBeside(hole: Hole): CSSProperties {
  const vh = window.innerHeight;
  const low = hole.y + hole.h / 2 > vh / 2;
  if (wide()) return { left: hole.x + hole.w + 18, ...(low ? { bottom: Math.max(16, vh - hole.y - hole.h - 8) } : { top: Math.max(16, hole.y - 8) }) };
  return { left: 12, right: 12, marginInline: 'auto', ...(low ? { bottom: vh - hole.y + 14 } : { top: hole.y + hole.h + 14 }) };
}

const bubbleInCorner = (hole: Hole | null): CSSProperties => (wide() ? { right: 24, bottom: 24 } : { left: 12, right: 12, marginInline: 'auto', bottom: hole ? window.innerHeight - hole.y - hole.h + 12 : 12 });

const TALK_MS = 2600;
/** A new account that never had the tour on this device (its plan was built before there was one) gets it on Home. */
const NEW_ACCOUNT_MS = 14 * 86_400_000;

/** Jot moves its mouth for a moment each time it says something new. */
function useTalking(what: string): boolean {
  const [quiet, setQuiet] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuiet(what), TALK_MS);
    return () => clearTimeout(t);
  }, [what]);
  return quiet !== what;
}

/**
 * Jot's tour, once a plan is built: it says hello, then goes through the sections one by one. Everything
 * is blurred but the section to click; once it's open, the screen is shown and Jot says what it's for.
 */
export function JotTour() {
  const { mode, user, hasPlan } = useApp();
  const scope = mode === 'signedIn' ? (user?.id ?? null) : null;
  const step = useSyncExternalStore(subscribeTour, () => tourStep(scope), () => null);
  const { pathname } = useLocation();
  const isNew = !!user?.created_at && Date.now() - Date.parse(user.created_at) < NEW_ACCOUNT_MS;
  useEffect(() => {
    if (scope && hasPlan && isNew && pathname === '/') beginTour(scope);
  }, [scope, hasPlan, isNew, pathname]);
  if (!hasPlan || step === null || pathname === '/start') return null;
  return createPortal(<Tour step={Math.min(step, TOUR_STOPS.length)} go={(s) => goToStep(scope, s)} end={() => endTour(scope)} />, document.body);
}

function Tour({ step, go, end }: { step: number; go: (step: number) => void; end: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { ai } = useEntitlement();
  const titleId = useId();
  const textId = useId();
  const bubble = useRef<HTMLDivElement>(null);
  const stop = step >= 0 ? TOUR_STOPS[step] : undefined;
  const finale = step >= TOUR_STOPS.length;
  const phase: 'hello' | 'click' | 'explain' | 'finale' = step < 0 ? 'hello' : finale || !stop ? 'finale' : isActivePath(stop.to, pathname) ? 'explain' : 'click';

  const [hole, setHole] = useState<Hole | null>(null);
  const [viaMenu, setViaMenu] = useState(false);
  /** The phone's tab bar uses shorter names ("Apps"): Jot says what's written there. */
  const [inTabs, setInTabs] = useState(false);

  // Follow the target: it moves as pages load, the sidebar scrolls and the phone's menu slides in.
  useEffect(() => {
    let frame = 0;
    let last = '';
    let seen: HTMLElement | null = null;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      let next: Hole | null = null;
      let menu = false;
      let tabs = false;
      if (phase === 'click' && stop) {
        const target = targetFor(stop);
        if (target) {
          if (seen !== target.el) {
            seen = target.el;
            if (!target.menu) target.el.scrollIntoView?.({ block: 'nearest' });
          }
          next = holeAround(target.el, 4);
          menu = target.menu;
          tabs = target.el.closest('[data-tour-bar]') !== null;
        }
      } else if (phase === 'explain') next = screenHole();
      else if (phase === 'finale') {
        const corner = find('jot');
        next = corner ? holeAround(corner, 6) : null;
      }
      const key = JSON.stringify([next, menu, tabs]);
      if (key === last) return;
      last = key;
      setHole(next);
      setViaMenu(menu);
      setInTabs(tabs);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [phase, stop]);

  // The last thing Jot shows is itself, which lives on Home.
  useEffect(() => {
    if (phase === 'finale' && pathname !== '/') navigate('/');
  }, [phase, pathname, navigate]);

  // The corner Jot steps aside while the tour's Jot is talking.
  useEffect(() => {
    document.documentElement.dataset.touring = phase;
    return () => {
      delete document.documentElement.dataset.touring;
    };
  }, [phase]);

  // Each new thing Jot says is read out, and the keyboard starts from it.
  useEffect(() => {
    bubble.current?.focus({ preventScroll: true });
  }, [phase, step, viaMenu]);

  const skip = useCallback(() => end(), [end]);

  // Only the bubble and the thing to click can be reached by keyboard; Escape skips.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        return skip();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') return e.preventDefault();
      if (e.key !== 'Tab') return;
      e.preventDefault();
      const target = phase === 'click' && stop ? targetFor(stop)?.el : undefined;
      const stops = [...(target ? [target] : []), ...(bubble.current?.querySelectorAll<HTMLElement>('button') ?? [])];
      if (stops.length === 0) return;
      const at = stops.indexOf(document.activeElement as HTMLElement);
      stops[(at + (e.shiftKey ? (at < 0 ? 0 : -1) : 1) + stops.length) % stops.length].focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [phase, stop, skip]);

  const talking = useTalking(`${phase}${step}`);
  const mood: JotMood = phase === 'hello' ? 'wave' : phase === 'finale' ? 'happy' : talking ? 'talk' : 'idle';
  const place: CSSProperties | undefined = phase === 'hello' ? undefined : phase === 'click' && hole ? bubbleBeside(hole) : phase === 'finale' && hole ? { right: wide() ? 24 : 12, bottom: window.innerHeight - hole.y + 10 } : phase === 'click' ? undefined : bubbleInCorner(hole);
  const last = step === TOUR_STOPS.length - 1;

  return (
    <div className="fixed inset-0 z-[480]" style={{ pointerEvents: 'none' }}>
      <div data-tour-veil aria-hidden="true" className="tour-veil pointer-events-auto absolute inset-0" style={clipAround(hole)} />
      {/* While Jot explains, the screen can be seen (and scrolled) but not used. */}
      {phase === 'explain' || phase === 'finale' ? <div aria-hidden="true" className="pointer-events-auto absolute inset-0" /> : null}
      {hole && (phase === 'click' || phase === 'finale') ? (
        <div aria-hidden="true" className="tour-ring pointer-events-none absolute rounded-[14px]" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />
      ) : null}

      <div className={place ? 'contents' : 'absolute inset-0 grid place-items-center p-4'}>
        <div
          ref={bubble}
          role="dialog"
          aria-labelledby={titleId}
          aria-describedby={textId}
          tabIndex={-1}
          key={`${step}${phase}`}
          className={`tour-bubble pointer-events-auto max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto rounded-[24px] border border-line bg-paper-raised p-4 shadow-float focus:outline-none sm:p-5 ${place ? 'absolute' : 'text-center'}`}
          style={place}
        >
          {phase === 'hello' ? (
            <>
              <Jot size={120} mood={mood} className="mx-auto" />
              <h2 id={titleId} className="mt-2 font-display text-2xl font-extrabold text-ink">
                Hi, I&apos;m Jot!
              </h2>
              <p id={textId} className="mt-2 text-ink-soft">
                Your plan is ready. I&apos;m your AI helper, and I keep your classes, work and life in order. Let me show you around: click each section I light up and I&apos;ll tell you what it&apos;s for.
              </p>
              <div className="mt-5 grid gap-2">
                <Button fullWidth onClick={() => go(0)}>
                  Show me around
                </Button>
                <Button fullWidth variant="ghost" onClick={skip}>
                  Skip the tour
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-3">
                {phase === 'finale' ? null : <Jot size={60} mood={mood} className="shrink-0" />}
                <div className="min-w-0 flex-1">
                  {stop && phase !== 'finale' ? (
                    <p className="nums text-xs font-semibold text-ink-muted">
                      {step + 1} of {TOUR_STOPS.length}
                    </p>
                  ) : null}
                  <h2 id={titleId} className="flex items-center gap-2 font-display text-lg leading-tight font-extrabold text-ink">
                    {phase === 'finale' || !stop ? (
                      "That's everything!"
                    ) : phase === 'click' ? (
                      <>Click {viaMenu ? 'Menu' : inTabs ? (stop.tabLabel ?? stop.label) : stop.label}</>
                    ) : (
                      <>
                        <Icon name={stop.icon} size={18} className="shrink-0 text-brand-700" />
                        {stop.label}
                      </>
                    )}
                  </h2>
                  <div id={textId} className="mt-1 text-[15px] text-ink-soft">
                    {phase === 'finale' || !stop ? (
                      <p>And this is where I live. {ai ? 'Tap me any time and tell me what came up.' : 'Chatting with me comes with a paid plan.'} You can take this tour again from Settings.</p>
                    ) : phase === 'click' ? (
                      <p>{viaMenu ? `${stop.label} is in there.` : hole ? "I'll show you what it's for." : "Let's go to the next section."}</p>
                    ) : (
                      <>
                        <p>{stop.say}</p>
                        <p className="mt-2 font-semibold text-ink">{stop.tip}</p>
                      </>
                    )}
                  </div>
                </div>
              </div>
              {phase === 'finale' ? null : (
                <div aria-hidden="true" className="mt-4 h-1.5 overflow-hidden rounded-full bg-paper-sunk">
                  <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${((step + (phase === 'explain' ? 1 : 0.5)) / TOUR_STOPS.length) * 100}%` }} />
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {phase === 'finale' ? (
                  <Button fullWidth onClick={skip}>
                    Start using Juggle
                  </Button>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" className="-ml-2" onClick={skip}>
                      Skip tour
                    </Button>
                    <span className="flex gap-2">
                      {step > 0 ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            go(step - 1);
                            navigate(TOUR_STOPS[step - 1].to);
                          }}
                        >
                          Back
                        </Button>
                      ) : null}
                      {phase === 'explain' ? (
                        <Button size="sm" onClick={() => go(step + 1)}>
                          {last ? 'Finish' : 'Next'}
                        </Button>
                      ) : hole || !stop ? null : (
                        <Button size="sm" onClick={() => navigate(stop.to)}>
                          Open {stop.label}
                        </Button>
                      )}
                    </span>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
