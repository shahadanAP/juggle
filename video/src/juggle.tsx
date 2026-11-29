// Juggle's setup as the video shows it, drawn to match the app (src/pages/Start.tsx and
// src/components/onboarding): "First, connect D2L", then setup carrying on with D2L's courses in.
// Laid out in window pixels (the page area is WIN.w × PAGE_H).
import { Img, staticFile } from 'remotion';
import { PAGE_H, WIN } from './chrome';
import { C, fontFamily } from './ui';

const page = { position: 'absolute' as const, inset: 0, background: 'white', fontFamily, color: C.ink };
const PAD = 120;

function TopBar() {
  return (
    <div style={{ height: 52, background: C.brand, display: 'flex', alignItems: 'center', padding: `0 ${PAD - 20}px`, color: 'white' }}>
      <Img src={staticFile('juggle-mark-white.svg')} style={{ width: 24, height: 24 }} />
      <div style={{ fontWeight: 800, fontSize: 19, marginLeft: 8 }}>Juggle</div>
      <div style={{ flex: 1 }} />
      <div style={{ fontSize: 14, color: '#c3c8fe', marginRight: 22 }}>Pricing</div>
      <div style={{ fontSize: 14, color: '#c3c8fe', marginRight: 22 }}>Home</div>
      <div style={{ background: C.sun, color: C.ink, fontWeight: 700, fontSize: 14, padding: '8px 16px', borderRadius: 10 }}>Sign out</div>
    </div>
  );
}

/** Setup's banner: indigo, the yellow corner, a big title, then a line or the progress. */
function Hero({ title, line, steps }: { title: string; line?: string; steps?: { names: string[]; current: number } }) {
  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 26, background: C.brand, color: 'white', padding: '22px 28px', boxShadow: '0 22px 40px -26px #4744c9' }}>
      <div style={{ position: 'absolute', top: -70, right: -52, width: 130, height: 130, borderRadius: 65, background: C.sun }} />
      <div style={{ position: 'relative', fontWeight: 800, fontSize: 32, letterSpacing: -0.8, lineHeight: 1.1 }}>{title}</div>
      {line ? <div style={{ position: 'relative', marginTop: 6, fontSize: 15, color: '#c3c8fe' }}>{line}</div> : null}
      {steps ? (
        <div style={{ position: 'relative', marginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1, display: 'flex', gap: 6 }}>
              {steps.names.map((n, i) => (
                <div key={n} style={{ flex: 1, height: 6, borderRadius: 3, background: i <= steps.current ? C.sun : 'rgba(255,255,255,.2)' }} />
              ))}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>
              Step {steps.current + 1} of {steps.names.length}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 10, fontSize: 13 }}>
            {steps.names.map((n, i) => (
              <div key={n} style={{ flex: 1, fontWeight: i === steps.current ? 800 : 400, color: i === steps.current ? 'white' : 'rgba(255,255,255,.55)' }}>
                {n}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Num({ n }: { n: number }) {
  return <div style={{ width: 26, height: 26, borderRadius: 13, background: C.sun, display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 800, flexShrink: 0 }}>{n}</div>;
}

/** "First, connect D2L": the video, and Download / Add to Chrome / Open D2L. */
export function JuggleConnect({ pressed = 0 }: { pressed?: number }) {
  return (
    <div style={{ ...page, height: PAGE_H }}>
      <TopBar />
      <div style={{ padding: `18px ${PAD}px 0` }}>
        <Hero title="First, connect D2L" line="Your term, courses and due dates come in by themselves. No typing." />
        <div style={{ display: 'flex', gap: 22, marginTop: 20 }}>
          <div style={{ width: 520, height: 292, borderRadius: 14, background: C.brandDeep, display: 'grid', placeItems: 'center' }}>
            <div style={{ width: 54, height: 54, borderRadius: 27, background: 'rgba(255,255,255,.2)', display: 'grid', placeItems: 'center', color: 'white', fontSize: 22 }}>▶</div>
          </div>
          <div style={{ flex: 1, background: '#f3f6f4', borderRadius: 16, padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 12 }}>
              <Num n={1} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 3 }}>Download it</div>
                <div
                  style={{
                    marginTop: 8,
                    height: 42,
                    borderRadius: 10,
                    background: pressed > 0.5 ? C.brandDark : C.brand,
                    color: 'white',
                    fontWeight: 700,
                    fontSize: 15,
                    display: 'grid',
                    placeItems: 'center',
                    transform: `scale(${1 - 0.04 * pressed})`,
                  }}
                >
                  ⤓ Download Juggle for D2L
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <Num n={2} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 3 }}>Add it to Chrome</div>
                <div style={{ fontSize: 13, color: C.soft, marginTop: 4 }}>The video shows each click. About a minute.</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <Num n={3} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 3 }}>Open D2L and sign in</div>
                <div style={{ marginTop: 8, border: `1px solid ${C.line}`, background: 'white', borderRadius: 10, padding: '10px 12px', fontSize: 13, color: C.soft }}>Not added yet.</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
/** The Download button's centre (window pixels); checked against a rendered still. */
export const JUGGLE_DOWNLOAD = { x: 890, y: 349 };

/** Setup carrying on by itself: Courses is done, the term and courses came from D2L. */
export function JuggleDone({ show }: { show: number }) {
  return (
    <div style={{ ...page, height: PAGE_H }}>
      <TopBar />
      <div style={{ padding: `18px ${PAD}px 0` }}>
        <Hero title="Your term and goals" steps={{ names: ['Goals', 'Work', 'Life', 'Recruiting'], current: 0 }} />
        <div
          style={{
            marginTop: 18,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: C.brandSoft,
            borderRadius: 14,
            padding: '12px 16px',
            fontSize: 15,
            opacity: show,
            transform: `translateY(${(1 - show) * 10}px)`,
          }}
        >
          <span style={{ color: C.brand, fontWeight: 800 }}>✓</span>
          <span style={{ flex: 1 }}>
            <b>5 courses and 21 due dates</b> <span style={{ color: C.soft }}>from D2L, with class times and weights.</span>
          </span>
          <span style={{ border: `1px solid ${C.line}`, background: 'white', borderRadius: 10, padding: '6px 12px', fontSize: 13, fontWeight: 700 }}>Check courses</span>
        </div>
        <div style={{ fontWeight: 800, fontSize: 22, letterSpacing: -0.4, marginTop: 20 }}>Is this your term?</div>
        <div style={{ marginTop: 10, border: `2px solid ${C.brand}`, background: C.brandSoft, borderRadius: 16, padding: '14px 18px', display: 'flex', gap: 14, alignItems: 'center' }}>
          <div style={{ width: 36, height: 36, borderRadius: 18, background: C.brand, color: 'white', display: 'grid', placeItems: 'center', fontWeight: 800 }}>✓</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>
              Jan 11 to Apr 27{' '}
              <span style={{ marginLeft: 6, background: '#e0e3ff', color: C.brandDark, fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 10 }}>Winter 2027</span>
            </div>
            <div style={{ fontSize: 13, color: C.soft, marginTop: 4 }}>Break week of Feb 15 · Exams Apr 16 to Apr 27</div>
          </div>
        </div>
        <div style={{ position: 'absolute', right: PAD, bottom: 22, background: C.brand, color: 'white', fontWeight: 700, padding: '11px 20px', borderRadius: 10, fontSize: 15 }}>Next →</div>
      </div>
    </div>
  );
}
export const JUGGLE_NEXT = { x: WIN.w - PAD - 46, y: 86 + PAGE_H - 22 - 21 };
