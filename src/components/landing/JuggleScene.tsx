import { motion, useMotionValue, useMotionValueEvent, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { LogoMark } from '../brand/Logo';
import { useReducedMotionSafe } from '../motion';
import { Icon, type IconName } from '../ui';

/** The four things a working student keeps in the air. */
const BALLS: { label: string; icon: IconName; cls: string }[] = [
  { label: 'Classes', icon: 'calendar', cls: 'bg-brand-700 text-white' },
  { label: 'Shifts', icon: 'briefcase', cls: 'bg-highlight text-ink' },
  { label: 'Internships', icon: 'star', cls: 'bg-brand-950 text-white' },
  { label: 'Deadlines', icon: 'bell', cls: 'bg-paper-raised text-brand-800 ring-2 ring-brand-700' },
];

/** Scroll share spent juggling; the rest is the balls settling into one plan. */
const JUGGLE_END = 0.68;
const SETTLE_END = 0.88;
const TURNS = 1.6;

interface Dims {
  w: number;
  h: number;
  ball: number;
}

function smooth(t: number) {
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * (3 - 2 * c);
}

/**
 * One ball's spot at scroll progress `p`: a juggling shower (a high throw over the top, a quick
 * low pass between the hands), then it eases out of the air into its place in a row.
 */
function place(p: number, i: number, d: Dims) {
  const n = BALLS.length;
  const rx = Math.min(d.w * 0.36, 340);
  const ry = Math.min(d.h * 0.5, 300);
  const base = d.h * 0.78; // the hands
  const at = (q: number) => {
    const theta = 2 * Math.PI * ((q / JUGGLE_END) * TURNS + i / n);
    const s = Math.sin(theta);
    const x = d.w / 2 + rx * Math.cos(theta);
    const y = s > 0 ? base - ry * s : base - s * ry * 0.08; // the throw, then the dip through the hands
    return { x, y, spin: Math.cos(theta) * -18 }; // a little sway, so the labels stay readable
  };
  const air = at(Math.min(p, JUGGLE_END));
  const t = smooth((p - JUGGLE_END) / (SETTLE_END - JUGGLE_END));
  const gap = Math.min(d.ball * 1.25, (d.w - d.ball) / (n - 1));
  const row = { x: d.w / 2 + (i - (n - 1) / 2) * gap, y: d.h * 0.42 };
  return {
    x: air.x + (row.x - air.x) * t - d.ball / 2,
    y: air.y + (row.y - air.y) * t - d.ball / 2,
    spin: air.spin * (1 - t),
  };
}

function Ball({ i, x, y, spin, size }: { i: number; x: MotionValue<number>; y: MotionValue<number>; spin: MotionValue<number>; size: number }) {
  const b = BALLS[i];
  return (
    <motion.div
      className={`absolute top-0 left-0 flex flex-col items-center justify-center gap-1 rounded-full font-semibold shadow-[0_18px_30px_-14px_rgb(15_16_19/0.5)] ${b.cls}`}
      style={{ x, y, rotate: spin, width: size, height: size }}
    >
      <Icon name={b.icon} size={size > 100 ? 26 : 20} />
      <span className={size > 100 ? 'text-[15px]' : 'text-[12px]'}>{b.label}</span>
    </motion.div>
  );
}

/**
 * Scroll-driven: classes, shifts, internships and deadlines are juggled while you scroll, then
 * drop out of the air into one neat row, "one plan". The stage stays pinned while it plays.
 * Under reduced motion it shows the settled row and both lines of text.
 */
export function JuggleScene() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotionSafe();
  const dims = useRef<Dims>({ w: 360, h: 420, ball: 84 });
  const [ballSize, setBallSize] = useState(84);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });

  const xs = [useMotionValue(0), useMotionValue(0), useMotionValue(0), useMotionValue(0)];
  const ys = [useMotionValue(0), useMotionValue(0), useMotionValue(0), useMotionValue(0)];
  const spins = [useMotionValue(0), useMotionValue(0), useMotionValue(0), useMotionValue(0)];

  const update = (p: number) => {
    const q = reduce ? 1 : p;
    for (let i = 0; i < BALLS.length; i++) {
      const at = place(q, i, dims.current);
      xs[i].set(at.x);
      ys[i].set(at.y);
      spins[i].set(at.spin);
    }
  };
  useMotionValueEvent(scrollYProgress, 'change', update);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const ball = w < 640 ? 84 : 116;
      dims.current = { w, h, ball };
      setBallSize(ball);
      update(scrollYProgress.get());
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [reduce]); // update() reads the latest values through refs; re-measure only on resize or a motion change

  // The two lines swap as the balls land.
  const juggling = useTransform(scrollYProgress, [0, JUGGLE_END - 0.04, JUGGLE_END + 0.04], [1, 1, 0]);
  const settled = useTransform(scrollYProgress, [JUGGLE_END + 0.04, SETTLE_END], [0, 1]);
  const settledY = useTransform(scrollYProgress, [JUGGLE_END + 0.04, SETTLE_END], [24, 0]);
  const planCard = useTransform(scrollYProgress, [SETTLE_END - 0.06, SETTLE_END + 0.04], [0, 1]);
  const hint = useTransform(scrollYProgress, [0, 0.08], [1, 0]);

  return (
    <section ref={section} aria-labelledby="juggle-title" className={reduce ? 'relative' : 'relative h-[320vh]'}>
      <div className={`${reduce ? '' : 'sticky top-14 sm:top-16'} flex h-[calc(100svh-3.5rem)] min-h-[560px] flex-col sm:h-[calc(100svh-4rem)]`}>
        <div className="relative pt-10 text-center sm:pt-14">
          <motion.div style={reduce ? undefined : { opacity: juggling }} className={reduce ? 'hidden' : ''}>
            <p className="meta text-brand-700">Every week, all at once</p>
            <h2 id={reduce ? undefined : 'juggle-title'} className="mx-auto mt-3 max-w-[16ch] font-display text-[38px] leading-[1] font-black tracking-[-0.04em] text-ink sm:text-[64px]">
              You’re juggling <span className="text-brand-700">all of it</span>
            </h2>
          </motion.div>
          <motion.div
            style={reduce ? undefined : { opacity: settled, y: settledY }}
            className={reduce ? '' : 'absolute inset-x-0 top-10 sm:top-14'}
          >
            <p className="meta text-brand-700">With Juggle</p>
            <h2
              id={reduce ? 'juggle-title' : undefined}
              aria-hidden={reduce ? undefined : true}
              className="mx-auto mt-3 max-w-[18ch] font-display text-[38px] leading-[1] font-black tracking-[-0.04em] text-ink sm:text-[64px]"
            >
              Catch it all in <span className="rounded-md bg-highlight px-2 [box-decoration-break:clone]">one plan</span>
            </h2>
          </motion.div>
          <p className="sr-only">Classes, shifts, internships and deadlines all land in one plan that Juggle checks every week.</p>
        </div>

        <div ref={stage} aria-hidden="true" className="relative min-h-0 flex-1">
          {/* The "one plan" tray the balls land on. */}
          <motion.div
            style={reduce ? undefined : { opacity: planCard }}
            className="absolute inset-x-0 top-[42%] mx-auto h-0 max-w-[40rem]"
          >
            <div className="absolute inset-x-2 -top-[76px] h-[152px] rounded-[28px] border-2 border-dashed border-brand-300 bg-brand-50/70 sm:-top-[92px] sm:h-[184px]" />
          </motion.div>
          {/* The juggler's hands. */}
          {reduce ? null : (
            <motion.div style={{ opacity: juggling }} className="absolute inset-x-0 top-[78%] flex justify-center">
              <LogoMark size={72} className="translate-y-8" />
            </motion.div>
          )}
          {BALLS.map((_, i) => (
            <Ball key={i} i={i} x={xs[i]} y={ys[i]} spin={spins[i]} size={ballSize} />
          ))}
          {reduce ? null : (
            <motion.p style={{ opacity: hint }} className="meta absolute inset-x-0 bottom-4 flex items-center justify-center gap-2 text-ink-muted">
              <Icon name="chevron-down" size={14} />
              Keep scrolling
            </motion.p>
          )}
        </div>
      </div>
    </section>
  );
}
