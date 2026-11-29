// "Connect Juggle to D2L", about 55 s: download, unzip in File Explorer, Chrome's ⋮ menu →
// Extensions → Manage Extensions, Developer mode, Load unpacked, pin, open D2L, back in Juggle.
// Chrome and Windows are drawn to look like the real thing, so a first-timer knows where to look.
import type { ReactNode } from 'react';
import { AbsoluteFill, Img, Series, staticFile, useCurrentFrame } from 'remotion';
import { BAR, Chrome, ChromeMenu, DownloadBubble, EXPLORER, EXT, ExplorerWindow, ExtensionsPage, FolderPicker, MENU, PICKER, PUZZLE, PuzzleMenu, TOP, WIN } from './chrome';
import { JUGGLE_DOWNLOAD, JUGGLE_NEXT, JuggleConnect, JuggleDone } from './juggle';
import { D2lHome } from './pages';
import { Backdrop, C, Caption, Cursor, Ring, TitleCard, ease, fontFamily } from './ui';

const JUGGLE = 'juggle-delta.vercel.app/start';
const REST = { x: 700, y: 420 };

/** A yellow label pointing at something, e.g. "Top right". */
function Tag({ x, y, text, at, below = true }: { x: number; y: number; text: string; at: number; below?: boolean }) {
  const frame = useCurrentFrame();
  const show = ease(frame, at, at + 10);
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: below ? y + 26 : y - 64,
        transform: `translateX(-50%) scale(${0.8 + 0.2 * show})`,
        opacity: show,
        background: C.sun,
        color: C.brandDeep,
        fontFamily,
        fontWeight: 800,
        fontSize: 20,
        padding: '8px 14px',
        borderRadius: 10,
        whiteSpace: 'nowrap',
        boxShadow: '0 6px 16px rgba(0,0,0,.25)',
      }}
    >
      {below ? '▲ ' : ''}
      {text}
      {below ? '' : ' ▼'}
    </div>
  );
}

/** A box (window pixels) around a point, for Ring. */
const around = (p: { x: number; y: number }, w: number, h: number) => ({ x: p.x - w / 2, y: p.y - h / 2, width: w, height: h });

/** Cursor moves in a list of legs, each from where the last one ended. */
function Path({ legs }: { legs: { to: { x: number; y: number }; at: number; click?: number; dur?: number }[] }) {
  const frame = useCurrentFrame();
  let from = REST;
  let current: ReactNode = null;
  for (const leg of legs) {
    if (frame >= leg.at - 1 || current === null) current = <Cursor from={from} to={leg.to} moveAt={leg.at} moveFor={leg.dur ?? 20} clickAt={leg.click} />;
    from = leg.to;
  }
  return <>{current}</>;
}

function Download() {
  const frame = useCurrentFrame();
  const bubble = ease(frame, 62, 76);
  return (
    <Backdrop>
      <Caption step={1} text="In Juggle, click Download Juggle for D2L" hint="It's the first screen after you sign in. The file lands in Downloads." />
      <Chrome
        tab="Juggle · Build your plan"
        url={JUGGLE}
        download={ease(frame, 58, 66)}
        active={frame > 60 ? 'download' : undefined}
        overlay={
          <>
            <Ring b={around(JUGGLE_DOWNLOAD, 346, 44)} at={18} />
            <DownloadBubble show={bubble} />
            <Path legs={[{ to: JUGGLE_DOWNLOAD, at: 8, click: 50 }]} />
          </>
        }
      >
        <JuggleConnect pressed={frame >= 50 && frame < 58 ? 1 : 0} />
      </Chrome>
    </Backdrop>
  );
}

function Unzip() {
  const frame = useCurrentFrame();
  return (
    <Backdrop>
      <Caption step={2} text="Unzip it: right-click the zip, then Extract All…" hint="Open File Explorer › Downloads. Then press Extract." />
      <ExplorerWindow selected={frame >= 28} menu={frame >= 34 && frame < 80 ? ease(frame, 34, 42) : 0} dialog={frame >= 84 && frame < 150 ? ease(frame, 84, 94) : 0} extracted={ease(frame, 150, 164)} />
      <div style={{ position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h }}>
        {frame < 34 ? <Tag x={EXPLORER.zip.x} y={EXPLORER.zip.y} text="Right-click" at={14} /> : null}
        <Path
          legs={[
            { to: EXPLORER.zip, at: 4, click: 28 },
            { to: EXPLORER.extractItem, at: 46, dur: 16, click: 72 },
            { to: EXPLORER.extractButton, at: 100, dur: 18, click: 136 },
          ]}
        />
      </div>
    </Backdrop>
  );
}

function OpenExtensions() {
  const frame = useCurrentFrame();
  const menuOpen = frame >= 40 && frame < 150;
  const sub = frame >= 78 ? ease(frame, 78, 86) : 0;
  const page = frame >= 150;
  // Then the other way: typing it in the address bar.
  const typedText = 'chrome://extensions';
  const typing = frame >= 168 && frame < 214;
  const typed = typing ? typedText.slice(0, Math.max(0, Math.round((frame - 168) / 1.6))) : undefined;
  return (
    <Backdrop>
      <Caption step={3} text="In Chrome, click ⋮ (top right) › Extensions › Manage Extensions" hint="Or type chrome://extensions in the address bar and press Enter." />
      <Chrome
        tab={page ? 'Extensions' : 'New Tab'}
        url={page ? 'chrome://extensions' : ''}
        typed={typed}
        active={menuOpen ? 'menu' : undefined}
        zoom={1 + 0.25 * ease(frame, 4, 34) * (1 - ease(frame, 150, 166))}
        focus={{ x: WIN.w, y: TOP }}
        overlay={
          <>
            {menuOpen ? <ChromeMenu show={ease(frame, 40, 46)} hover={frame >= 66 ? 'Extensions' : null} sub={sub} subHover={frame >= 104 ? 'Manage Extensions' : null} /> : null}
            {frame < 40 ? <Ring b={around(BAR.menu, 40, 40)} at={10} pad={4} /> : null}
            {frame < 40 ? <Tag x={BAR.menu.x - 60} y={BAR.menu.y} text="⋮ menu" at={12} /> : null}
            {frame < 150 ? (
              <Path
                legs={[
                  { to: BAR.menu, at: 6, click: 38 },
                  { to: MENU.extensions, at: 50, dur: 16 },
                  { to: { x: MENU.manage.x + 60, y: MENU.extensions.y }, at: 88, dur: 10 },
                  { to: MENU.manage, at: 98, dur: 10, click: 130 },
                ]}
              />
            ) : null}
            {typing ? <Ring b={around(BAR.omnibox, 950, 40)} at={168} pad={2} /> : null}
            {typing ? <Tag x={300} y={BAR.omnibox.y} text="Or type it here" at={170} /> : null}
          </>
        }
      >
        {page ? <ExtensionsPage dev={0} loaded={0} /> : <div style={{ position: 'absolute', inset: 0, background: 'white' }} />}
      </Chrome>
    </Backdrop>
  );
}

function DevMode() {
  const frame = useCurrentFrame();
  return (
    <Backdrop>
      <Caption step={4} text="Turn on Developer mode" hint="The switch is at the top right of the Extensions page." />
      <Chrome
        tab="Extensions"
        url="chrome://extensions"
        zoom={1 + 0.6 * ease(frame, 6, 36) * (1 - ease(frame, 96, 116))}
        focus={EXT.devToggle}
        overlay={
          <>
            <Ring b={around({ x: EXT.devToggle.x - 60, y: EXT.devToggle.y }, 170, 34)} at={30} pad={4} />
            <Tag x={EXT.devToggle.x - 130} y={EXT.devToggle.y} text="Developer mode" at={34} />
            <Path legs={[{ to: EXT.devToggle, at: 10, dur: 26, click: 62 }]} />
          </>
        }
      >
        <ExtensionsPage dev={ease(frame, 66, 74)} loaded={0} />
      </Chrome>
    </Backdrop>
  );
}

function LoadUnpacked() {
  const frame = useCurrentFrame();
  const picker = frame >= 46 && frame < 160;
  return (
    <Backdrop>
      <Caption step={5} text="Click Load unpacked, then pick the juggle-for-d2l folder" hint="It's in Downloads. Choose the folder, not the zip, and press Select Folder." />
      <Chrome
        tab="Extensions"
        url="chrome://extensions"
        zoom={1 + 0.35 * ease(frame, 4, 30) * (1 - ease(frame, 40, 54))}
        focus={{ x: 0, y: EXT.loadUnpacked.y }}
        overlay={
          <>
            {frame < 46 ? <Ring b={around(EXT.loadUnpacked, 150, 38)} at={14} pad={4} /> : null}
            {frame < 46 ? <Tag x={EXT.loadUnpacked.x + 70} y={EXT.loadUnpacked.y} text="Load unpacked" at={16} /> : null}
            {picker ? <FolderPicker show={ease(frame, 46, 54)} picked={frame >= 96} /> : null}
            <Path
              legs={[
                { to: EXT.loadUnpacked, at: 6, click: 40 },
                { to: PICKER.folder, at: 62, dur: 20, click: 94 },
                { to: PICKER.select, at: 110, dur: 20, click: 148 },
              ]}
            />
          </>
        }
      >
        <ExtensionsPage dev={1} loaded={ease(frame, 164, 178)} />
      </Chrome>
    </Backdrop>
  );
}

function Pin() {
  const frame = useCurrentFrame();
  const open = frame >= 40 && frame < 120;
  const pinned = frame >= 86;
  return (
    <Backdrop>
      <Caption step={6} text="Click the puzzle piece, then the pin next to Juggle for D2L" hint="Now Juggle's J sits in your toolbar." />
      <Chrome
        tab="Extensions"
        url="chrome://extensions"
        pinned={ease(frame, 96, 108)}
        active={open ? 'puzzle' : undefined}
        zoom={1 + 0.3 * ease(frame, 4, 30) * (1 - ease(frame, 120, 140))}
        focus={{ x: WIN.w, y: TOP }}
        overlay={
          <>
            {frame < 40 ? <Ring b={around(BAR.puzzle, 40, 40)} at={10} pad={4} /> : null}
            {frame < 40 ? <Tag x={BAR.puzzle.x - 60} y={BAR.puzzle.y} text="Puzzle piece" at={12} /> : null}
            {open ? <PuzzleMenu show={ease(frame, 40, 46)} pinned={pinned} /> : null}
            {frame >= 100 ? <Ring b={around(BAR.pinned, 40, 40)} at={104} pad={4} /> : null}
            <Path
              legs={[
                { to: BAR.puzzle, at: 6, click: 36 },
                { to: PUZZLE.pin, at: 52, dur: 18, click: 82 },
              ]}
            />
          </>
        }
      >
        <ExtensionsPage dev={1} loaded={1} />
      </Chrome>
    </Backdrop>
  );
}

function OpenD2l() {
  const frame = useCurrentFrame();
  const pop = ease(frame, 60, 74);
  return (
    <Backdrop>
      <Caption step={7} text="Open D2L and sign in, like you always do" hint="Juggle reads your courses and due dates on its own. Click the J to see what it found." />
      <Chrome
        tab="Homepage - D2L"
        url="d2l.ucalgary.ca/d2l/home"
        pinned={1}
        overlay={
          <>
            <Img src={staticFile('shots/popup.png')} style={{ position: 'absolute', right: 110, top: TOP - 4, width: 400, borderRadius: 12, boxShadow: '0 16px 40px rgba(0,0,0,.35)', opacity: pop, transform: `translateY(${(1 - pop) * -12}px)` }} />
            <Path legs={[{ to: BAR.pinned, at: 20, click: 54 }]} />
          </>
        }
      >
        <div style={{ position: 'absolute', inset: 0, transform: 'scale(0.94)', transformOrigin: '0 0' }}>
          <D2lHome />
        </div>
      </Chrome>
    </Backdrop>
  );
}

function BackInJuggle() {
  const frame = useCurrentFrame();
  return (
    <Backdrop>
      <Caption step={8} text="Back in Juggle: setup carries on by itself" hint="Your term, courses and due dates are already in. No typing." />
      <Chrome tab="Juggle · Build your plan" url={JUGGLE} pinned={1} overlay={<Path legs={[{ to: JUGGLE_NEXT, at: 70, dur: 24, click: 112 }]} />}>
        <JuggleDone show={ease(frame, 8, 60)} />
      </Chrome>
    </Backdrop>
  );
}

export function ConnectD2L() {
  return (
    <AbsoluteFill style={{ background: C.brandDeep }}>
      <Series>
        <Series.Sequence durationInFrames={90} premountFor={30}>
          <TitleCard kicker="Juggle tutorial · 1 minute" title="Connect Juggle to D2L" line="Do this once, in Chrome on a computer. After that, Juggle reads your courses, due dates and lectures whenever you open D2L." />
        </Series.Sequence>
        <Series.Sequence durationInFrames={130} premountFor={30}>
          <Download />
        </Series.Sequence>
        <Series.Sequence durationInFrames={190} premountFor={30}>
          <Unzip />
        </Series.Sequence>
        <Series.Sequence durationInFrames={230} premountFor={30}>
          <OpenExtensions />
        </Series.Sequence>
        <Series.Sequence durationInFrames={130} premountFor={30}>
          <DevMode />
        </Series.Sequence>
        <Series.Sequence durationInFrames={210} premountFor={30}>
          <LoadUnpacked />
        </Series.Sequence>
        <Series.Sequence durationInFrames={150} premountFor={30}>
          <Pin />
        </Series.Sequence>
        <Series.Sequence durationInFrames={150} premountFor={30}>
          <OpenD2l />
        </Series.Sequence>
        <Series.Sequence durationInFrames={140} premountFor={30}>
          <BackInJuggle />
        </Series.Sequence>
        <Series.Sequence durationInFrames={100} premountFor={30}>
          <TitleCard kicker="That's it" title="D2L is connected." line="Each time you open D2L, Juggle reads new due dates, lectures and hand-ins. You check everything before it's saved." />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
}

export const CONNECT_FRAMES = 90 + 130 + 190 + 230 + 130 + 210 + 150 + 150 + 140 + 100;
