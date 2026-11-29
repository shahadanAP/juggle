import { loadFont } from '@remotion/google-fonts/PlusJakartaSans';
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import shots from '../public/shots/shots.json';

export const { fontFamily } = loadFont('normal', { weights: ['400', '600', '700', '800'], subsets: ['latin'] });

/** Juggle's colours (src/index.css). */
export const C = {
  brand: '#4744c9',
  brandDark: '#2e2c80',
  brandDeep: '#1c1a4d',
  brandSoft: '#eef0ff',
  sun: '#ffd23f',
  ink: '#1d2320',
  soft: '#4a524d',
  muted: '#5f6661',
  paper: '#f5f7fa',
  line: '#dde1ea',
};

export const W = 1280;
export const H = 720;
/** The browser window: screenshots are 1280×720, shown at this scale. */
const WIN_W = 1080;
const SCALE = WIN_W / W;
const BAR = 38;
const WIN_LEFT = (W - WIN_W) / 2;
const WIN_TOP = 74;

export type Box = { x: number; y: number; width: number; height: number };
export const box = (key: string): Box => {
  const b = (shots.boxes as Record<string, Box | null>)[key];
  if (!b) throw new Error(`No box for ${key}`);
  return b;
};
export const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Brand background with the yellow corner, like the app's page headers. */
export function Backdrop({ children }: { children: ReactNode }) {
  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${C.brandDeep} 0%, ${C.brandDark} 45%, ${C.brand} 100%)`, fontFamily }}>
      <div style={{ position: 'absolute', right: -160, top: -160, width: 420, height: 420, borderRadius: '50%', background: C.sun, opacity: 0.9 }} />
      {children}
    </AbsoluteFill>
  );
}

/** "Step 2 · Turn on Developer mode", sliding in at the top. */
export function Caption({ step, text, hint }: { step?: number | string; text: string; hint?: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });
  return (
    <div
      style={{
        position: 'absolute',
        left: WIN_LEFT,
        top: hint ? 10 : 18,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [-16, 0])}px)`,
      }}
    >
      {step !== undefined ? (
        <div style={{ minWidth: 40, height: 40, borderRadius: 20, background: C.sun, color: C.brandDeep, fontWeight: 800, fontSize: 20, display: 'grid', placeItems: 'center', padding: '0 10px' }}>
          {step}
        </div>
      ) : null}
      <div>
        <div style={{ color: 'white', fontSize: hint ? 26 : 28, fontWeight: 700, letterSpacing: -0.4 }}>{text}</div>
        {hint ? <div style={{ color: C.sun, fontSize: 18, fontWeight: 600, marginTop: 2 }}>{hint}</div> : null}
      </div>
    </div>
  );
}

/**
 * A browser window holding a 1280×720 page (a screenshot or a drawn page). Children are laid out in
 * screenshot pixels. `zoom` pans and zooms towards `focus`.
 */
export function Window({
  url,
  children,
  toolbar,
  zoom = 1,
  focus,
}: {
  url: string;
  children: ReactNode;
  toolbar?: ReactNode;
  zoom?: number;
  focus?: { x: number; y: number };
}) {
  const f = focus ?? { x: W / 2, y: H / 2 };
  return (
    <div
      style={{
        position: 'absolute',
        left: WIN_LEFT,
        top: WIN_TOP,
        width: WIN_W,
        height: BAR + H * SCALE,
        borderRadius: 14,
        overflow: 'hidden',
        background: 'white',
        boxShadow: '0 30px 80px rgba(10, 8, 40, 0.45)',
      }}
    >
      <div style={{ height: BAR, background: '#e9ecf3', display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px' }}>
        {['#ff5f57', '#febc2e', '#28c840'].map((c) => (
          <div key={c} style={{ width: 12, height: 12, borderRadius: 6, background: c }} />
        ))}
        <div style={{ flex: 1, marginLeft: 10, height: 24, borderRadius: 12, background: 'white', color: C.soft, fontSize: 13, display: 'flex', alignItems: 'center', padding: '0 12px', fontFamily }}>
          {url}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{toolbar}</div>
      </div>
      <div style={{ position: 'relative', width: WIN_W, height: H * SCALE, overflow: 'hidden' }}>
        <div style={{ width: W, height: H, transform: `scale(${SCALE})`, transformOrigin: '0 0', position: 'absolute', left: 0, top: 0 }}>
          <div style={{ width: W, height: H, position: 'relative', transform: `scale(${zoom})`, transformOrigin: `${f.x}px ${f.y}px` }}>{children}</div>
        </div>
      </div>
    </div>
  );
}

export function Shot({ name, style }: { name: string; style?: CSSProperties }) {
  return <Img src={staticFile(`shots/${name}.png`)} style={{ width: W, height: H, display: 'block', ...style }} />;
}

/** Smoothly from 0 to 1 between two frames. */
export const ease = (frame: number, from: number, to: number) =>
  interpolate(frame, [from, to], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: (t) => 1 - Math.pow(1 - t, 3) });

/** A mouse pointer gliding from `from` to `to` (page pixels), clicking at `clickAt`. */
export function Cursor({ from, to, moveAt, moveFor = 24, clickAt }: { from: { x: number; y: number }; to: { x: number; y: number }; moveAt: number; moveFor?: number; clickAt?: number }) {
  const frame = useCurrentFrame();
  const t = ease(frame, moveAt, moveAt + moveFor);
  const x = interpolate(t, [0, 1], [from.x, to.x]);
  const y = interpolate(t, [0, 1], [from.y, to.y]);
  const since = clickAt === undefined ? -1 : frame - clickAt;
  const press = since >= 0 && since < 6 ? 0.85 : 1;
  const ripple = since >= 0 && since < 18 ? since / 18 : null;
  return (
    <>
      {ripple !== null ? (
        <div
          style={{
            position: 'absolute',
            left: to.x - 40,
            top: to.y - 40,
            width: 80,
            height: 80,
            borderRadius: 40,
            border: `4px solid ${C.sun}`,
            opacity: 1 - ripple,
            transform: `scale(${0.3 + ripple})`,
          }}
        />
      ) : null}
      <svg width={34} height={40} viewBox="0 0 24 28" style={{ position: 'absolute', left: x - 4, top: y - 2, transform: `scale(${press})`, transformOrigin: '4px 2px', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.35))' }}>
        <path d="M2 2 L2 22 L8 17 L12 26 L16 24 L12 15.5 L20 15.5 Z" fill="white" stroke="#111" strokeWidth={1.6} strokeLinejoin="round" />
      </svg>
    </>
  );
}

/** A yellow ring that draws attention to a box (page pixels). */
export function Ring({ b, at, pad = 8 }: { b: Box; at: number; pad?: number }) {
  const frame = useCurrentFrame();
  const show = ease(frame, at, at + 10);
  const pulse = 1 + 0.04 * Math.sin((frame - at) / 5);
  return (
    <div
      style={{
        position: 'absolute',
        left: b.x - pad,
        top: b.y - pad,
        width: b.width + pad * 2,
        height: b.height + pad * 2,
        borderRadius: 16,
        border: `5px solid ${C.sun}`,
        boxShadow: '0 0 0 6px rgba(255, 210, 63, 0.25)',
        opacity: show,
        transform: `scale(${show * pulse})`,
      }}
    />
  );
}

/** Opening and closing cards. */
export function TitleCard({ kicker, title, line }: { kicker: string; title: string; line: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = spring({ frame, fps, config: { damping: 200 } });
  const b = spring({ frame: frame - 8, fps, config: { damping: 200 } });
  return (
    <Backdrop>
      <AbsoluteFill style={{ justifyContent: 'center', padding: '0 120px' }}>
        <Img src={staticFile('juggle-mark-white.svg')} style={{ width: 72, height: 72, opacity: a, marginBottom: 28 }} />
        <div style={{ color: C.sun, fontSize: 26, fontWeight: 700, opacity: a, letterSpacing: 0.2 }}>{kicker}</div>
        <div style={{ color: 'white', fontSize: 76, fontWeight: 800, letterSpacing: -2, lineHeight: 1.05, marginTop: 10, opacity: a, transform: `translateY(${(1 - a) * 24}px)` }}>{title}</div>
        <div style={{ color: '#c3c8fe', fontSize: 30, marginTop: 22, opacity: b, transform: `translateY(${(1 - b) * 16}px)`, maxWidth: 900, lineHeight: 1.35 }}>{line}</div>
      </AbsoluteFill>
    </Backdrop>
  );
}
