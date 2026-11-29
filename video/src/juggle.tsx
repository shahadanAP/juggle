// Juggle's setup screen as the video shows it: the Courses step with Connect D2L, and the same step
// after D2L was read. Drawn to match the app (src/components/onboarding), in window pixels.
import { Img, staticFile } from 'remotion';
import { PAGE_H, WIN } from './chrome';
import { C, fontFamily } from './ui';

const page = { position: 'absolute' as const, inset: 0, background: C.paper, fontFamily, color: C.ink };

function Top({ steps }: { steps: 4 | 5 }) {
  const names = steps === 5 ? ['Goals', 'Courses', 'Work', 'Life', 'Recruiting'] : ['Goals', 'Work', 'Life', 'Recruiting'];
  const current = 1;
  return (
    <>
      <div style={{ height: 56, background: C.brand, display: 'flex', alignItems: 'center', padding: '0 28px', color: 'white' }}>
        <Img src={staticFile('juggle-mark-white.svg')} style={{ width: 28, height: 28 }} />
        <div style={{ fontWeight: 800, fontSize: 20, marginLeft: 10 }}>Juggle</div>
        <div style={{ flex: 1 }} />
        <div style={{ fontSize: 14, opacity: 0.85, marginRight: 18 }}>Pricing</div>
        <div style={{ fontSize: 14, opacity: 0.85, marginRight: 18 }}>Home</div>
        <div style={{ background: C.sun, color: C.ink, fontWeight: 700, fontSize: 14, padding: '8px 16px', borderRadius: 8 }}>Sign out</div>
      </div>
      <div style={{ padding: '16px 28px 0' }}>
        <div style={{ background: C.brandDark, color: 'white', borderRadius: 14, padding: '12px 20px' }}>
          <div style={{ fontWeight: 800, fontSize: 20 }}>Build your plan</div>
          <div style={{ fontSize: 13, color: '#c3c8fe' }}>About 10 minutes. Your answers are kept as you go.</div>
        </div>
        <div style={{ marginTop: 12, fontSize: 14 }}>
          <b>
            Step {current + 1} of {steps}
          </b>{' '}
          · {names[current]}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
          {names.map((n, i) => (
            <div key={n} style={{ flex: 1, height: 7, borderRadius: 4, background: i <= current ? C.brand : C.line }} />
          ))}
        </div>
      </div>
    </>
  );
}

/** The Courses step with Connect D2L: video, Download Juggle for D2L, and the live status. */
export function JuggleConnect({ pressed = 0 }: { pressed?: number }) {
  return (
    <div style={{ ...page, height: PAGE_H }}>
      <Top steps={5} />
      <div style={{ padding: '14px 28px' }}>
        <div style={{ fontWeight: 800, fontSize: 20 }}>Your courses and due dates</div>
        <div style={{ marginTop: 10, background: 'white', borderRadius: 16, border: `1px solid ${C.line}`, padding: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>Connect D2L</div>
          <div style={{ fontSize: 13, color: C.soft, marginTop: 4 }}>Add Juggle for D2L to Chrome once. Then open D2L, and your courses and due dates show up here on their own.</div>
          <div style={{ display: 'flex', gap: 22, marginTop: 14 }}>
            <div style={{ width: 560, height: 230, borderRadius: 12, background: C.brandDeep, display: 'grid', placeItems: 'center' }}>
              <div style={{ width: 56, height: 56, borderRadius: 28, background: 'rgba(255,255,255,.2)', display: 'grid', placeItems: 'center', color: 'white', fontSize: 24 }}>▶</div>
            </div>
            <div style={{ flex: 1 }}>
              <div
                style={{
                  height: 46,
                  borderRadius: 10,
                  background: pressed > 0.5 ? C.brandDark : C.brand,
                  color: 'white',
                  fontWeight: 700,
                  fontSize: 16,
                  display: 'grid',
                  placeItems: 'center',
                  transform: `scale(${1 - 0.04 * pressed})`,
                }}
              >
                ⤓ Download Juggle for D2L
              </div>
              <div style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>A small Chrome extension. It only reads your own D2L pages.</div>
              <div style={{ marginTop: 12, border: '2px solid #c3c8fe', background: C.brandSoft, borderRadius: 12, padding: 14, fontSize: 13, color: C.soft }}>
                Not added yet. When it shows in chrome://extensions, press Check again.
              </div>
              <div style={{ marginTop: 14, display: 'inline-block', border: `1px solid ${C.line}`, borderRadius: 10, padding: '8px 14px', fontSize: 14, fontWeight: 600 }}>Add courses another way</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
/** The Download button's centre (window pixels). */
export const JUGGLE_DOWNLOAD = { x: 890, y: 416 };

/** The same step after D2L was read: every course is in, ready for Next. */
export function JuggleDone({ show }: { show: number }) {
  const courses = [
    ['FNCE 341', 'Corporate Finance', 5],
    ['ACCT 323', 'Intermediate Accounting', 4],
    ['MKTG 317', 'Marketing Research', 4],
    ['SGMA 391', 'Strategy', 4],
    ['ENTI 333', 'Entrepreneurial Thinking', 4],
  ] as const;
  return (
    <div style={{ ...page, height: PAGE_H }}>
      <Top steps={5} />
      <div style={{ padding: '14px 28px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: C.brandSoft, borderRadius: 10, padding: '10px 14px', fontSize: 15 }}>
          <span style={{ color: C.brand, fontWeight: 800 }}>✓</span>
          <span>
            <b>D2L is connected.</b> 5 courses and 21 due dates came in. Nothing to type.
          </span>
        </div>
        <div style={{ fontWeight: 800, fontSize: 18, marginTop: 14 }}>Saved courses</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
          {courses.map(([code, name, due], i) => (
            <div key={code} style={{ width: 352, background: 'white', borderRadius: 12, border: `1px solid ${C.line}`, borderLeft: `5px solid ${C.brand}`, padding: '10px 14px', opacity: Math.min(1, Math.max(0, show * 6 - i)) }}>
              <span style={{ background: C.brandSoft, color: C.brandDark, fontWeight: 700, fontSize: 13, padding: '2px 8px', borderRadius: 6 }}>{code}</span>{' '}
              <span style={{ fontSize: 14, color: C.soft }}>{name}</span>
              <div style={{ fontSize: 12, color: C.muted, marginTop: 4 }}>{due} due dates from D2L</div>
            </div>
          ))}
        </div>
        <div style={{ position: 'absolute', right: 28, bottom: 22, background: C.brand, color: 'white', fontWeight: 700, padding: '12px 20px', borderRadius: 10, fontSize: 15 }}>Next: Work →</div>
      </div>
    </div>
  );
}
export const JUGGLE_NEXT = { x: WIN.w - 98, y: 574 };
