// "Connect Juggle to D2L": download, unzip, add to Chrome, pin, open D2L, Read from D2L. About 40 s.
import { AbsoluteFill, Img, Series, staticFile, useCurrentFrame } from 'remotion';
import { DownloadChip, EXPLORER, EXT, Explorer, ExtensionsPage, FolderPicker, D2lHome, PICKER, ToolbarIcons } from './pages';
import { Backdrop, C, Caption, Cursor, Ring, Shot, TitleCard, Window, box, center, ease, fontFamily } from './ui';

const START = { x: 1000, y: 640 };
const JUGGLE = 'juggle-delta.vercel.app';

function Download() {
  const frame = useCurrentFrame();
  const b = box('getstarted.download');
  return (
    <Backdrop>
      <Caption step={1} text="In Juggle, download Juggle for D2L" />
      <Window url={`${JUGGLE}/start`}>
        <Shot name="getstarted" />
        <Ring b={b} at={30} />
        <Cursor from={START} to={center(b)} moveAt={10} clickAt={48} />
        <DownloadChip show={ease(frame, 56, 72)} />
      </Window>
    </Backdrop>
  );
}

function Unzip() {
  const frame = useCurrentFrame();
  const moving = frame < 40;
  return (
    <Backdrop>
      <Caption step={2} text="Unzip it: right-click, Extract All" />
      <Window url="Downloads">
        <Explorer menu={frame >= 28 && frame < 66 ? ease(frame, 28, 36) : 0} extracted={ease(frame, 68, 82)} />
        {moving ? <Cursor from={START} to={EXPLORER.zip} moveAt={4} clickAt={26} /> : <Cursor from={EXPLORER.zip} to={EXPLORER.extract} moveAt={40} moveFor={16} clickAt={62} />}
      </Window>
    </Backdrop>
  );
}

function DevMode() {
  const frame = useCurrentFrame();
  return (
    <Backdrop>
      <Caption step={3} text="Open chrome://extensions, turn on Developer mode" />
      <Window url="chrome://extensions" toolbar={<ToolbarIcons pinned={0} />}>
        <ExtensionsPage dev={ease(frame, 46, 54)} loaded={0} />
        <Ring b={{ x: 1120, y: 12, width: 140, height: 40 }} at={20} />
        <Cursor from={START} to={EXT.devToggle} moveAt={8} clickAt={44} />
      </Window>
    </Backdrop>
  );
}

function LoadUnpacked() {
  const frame = useCurrentFrame();
  const picker = frame >= 36 && frame < 124;
  const stage = frame < 52 ? 0 : frame < 88 ? 1 : 2;
  return (
    <Backdrop>
      <Caption step={4} text="Load unpacked, then pick the juggle-for-d2l folder" />
      <Window url="chrome://extensions" toolbar={<ToolbarIcons pinned={0} />}>
        <ExtensionsPage dev={1} loaded={ease(frame, 128, 142)} />
        {picker ? <FolderPicker picked={frame >= 74} /> : null}
        {stage === 0 ? <Cursor from={START} to={EXT.loadUnpacked} moveAt={6} clickAt={30} /> : null}
        {stage === 1 ? <Cursor from={EXT.loadUnpacked} to={PICKER.folder} moveAt={52} moveFor={18} clickAt={72} /> : null}
        {stage === 2 ? <Cursor from={PICKER.folder} to={PICKER.select} moveAt={88} moveFor={18} clickAt={110} /> : null}
      </Window>
    </Backdrop>
  );
}

function Pin() {
  const frame = useCurrentFrame();
  const pinned = ease(frame, 60, 72);
  return (
    <Backdrop>
      <Caption step={5} text="Pin it, so the J sits in your toolbar" />
      <Window url="chrome://extensions" toolbar={<ToolbarIcons pinned={pinned} />}>
        <ExtensionsPage dev={1} loaded={1} />
        <div style={{ position: 'absolute', right: 20, top: 8, width: 360, background: 'white', borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,.25)', padding: 16, fontFamily, opacity: 1 - pinned }}>
          <div style={{ fontSize: 15, color: C.muted, marginBottom: 8 }}>Extensions</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 18 }}>
            <Img src={staticFile('juggle-mark.svg')} style={{ width: 26, height: 26 }} />
            <div style={{ flex: 1 }}>Juggle for D2L</div>
            <svg width={22} height={22} viewBox="0 0 24 24">
              <path d="M14 3l7 7-3 1-4 4 1 5-2 1-4-4-5 5-1-1 5-5-4-4 1-2 5 1 4-4z" fill={frame >= 54 ? '#1a73e8' : '#5f6368'} />
            </svg>
          </div>
        </div>
        <Cursor from={START} to={{ x: 1229, y: 62 }} moveAt={8} clickAt={52} />
      </Window>
    </Backdrop>
  );
}

function OpenD2l() {
  const frame = useCurrentFrame();
  const pop = ease(frame, 46, 60);
  return (
    <Backdrop>
      <Caption step={6} text="Open D2L and sign in. It reads your courses on its own" />
      <Window url="d2l.ucalgary.ca/d2l/home" toolbar={<ToolbarIcons pinned={1} />}>
        <D2lHome />
        <Img
          src={staticFile('shots/popup.png')}
          style={{ position: 'absolute', right: 16, top: 6, width: 400, borderRadius: 12, boxShadow: '0 16px 40px rgba(0,0,0,.35)', opacity: pop, transform: `translateY(${(1 - pop) * -12}px)` }}
        />
      </Window>
    </Backdrop>
  );
}

function ReadFromD2l() {
  const frame = useCurrentFrame();
  const b = box('d2l_panel.read');
  const table = ease(frame, 66, 80);
  return (
    <Backdrop>
      <Caption step={7} text="Back in Juggle: Read from D2L, then check and save" />
      <Window url={`${JUGGLE}/import/d2l`} zoom={1 + 0.08 * ease(frame, 0, 60)} focus={center(b)}>
        <Shot name="d2l_panel" />
        <Ring b={b} at={18} />
        <Cursor from={START} to={center(b)} moveAt={8} clickAt={44} />
        <Shot name="d2l_table" style={{ position: 'absolute', inset: 0, opacity: table }} />
      </Window>
    </Backdrop>
  );
}

export function ConnectD2L() {
  return (
    <AbsoluteFill style={{ background: C.brandDeep }}>
      <Series>
        <Series.Sequence durationInFrames={90} premountFor={30}>
          <TitleCard kicker="Juggle tutorial · 1 minute" title="Connect Juggle to D2L" line="Do this once. After that, Juggle reads your courses, due dates and lectures whenever you open D2L." />
        </Series.Sequence>
        <Series.Sequence durationInFrames={150} premountFor={30}>
          <Download />
        </Series.Sequence>
        <Series.Sequence durationInFrames={110} premountFor={30}>
          <Unzip />
        </Series.Sequence>
        <Series.Sequence durationInFrames={110} premountFor={30}>
          <DevMode />
        </Series.Sequence>
        <Series.Sequence durationInFrames={175} premountFor={30}>
          <LoadUnpacked />
        </Series.Sequence>
        <Series.Sequence durationInFrames={100} premountFor={30}>
          <Pin />
        </Series.Sequence>
        <Series.Sequence durationInFrames={140} premountFor={30}>
          <OpenD2l />
        </Series.Sequence>
        <Series.Sequence durationInFrames={165} premountFor={30}>
          <ReadFromD2l />
        </Series.Sequence>
        <Series.Sequence durationInFrames={105} premountFor={30}>
          <TitleCard kicker="That's it" title="D2L is connected." line="Each time you open D2L, Juggle reads new due dates, lectures and hand-ins. You check everything before it's saved." />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
}

export const CONNECT_FRAMES = 90 + 150 + 110 + 110 + 175 + 100 + 140 + 165 + 105;
