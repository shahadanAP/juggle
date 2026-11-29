// "Your week with Juggle": open D2L, see what's new on Home, mark hand-ins done, add lectures,
// check in with classes. About 35 s.
import { AbsoluteFill, Img, Series, staticFile, useCurrentFrame } from 'remotion';
import { D2lHome, ToolbarIcons } from './pages';
import { Backdrop, C, Caption, Cursor, Ring, Shot, TitleCard, Window, box, center, ease } from './ui';

const START = { x: 1000, y: 640 };
const JUGGLE = 'juggle-delta.vercel.app';

function OpenD2l() {
  const frame = useCurrentFrame();
  const pop = ease(frame, 30, 44);
  return (
    <Backdrop>
      <Caption step={1} text="Open D2L like you always do" />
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

function WhatsNew() {
  const frame = useCurrentFrame();
  const review = box('home_row.review');
  return (
    <Backdrop>
      <Caption step={2} text="Home shows what's new from D2L" />
      <Window url={JUGGLE}>
        <Shot name="home_row" />
        <Ring b={box('home_row.row')} at={16} pad={14} />
        <Cursor from={START} to={center(review)} moveAt={40} clickAt={76} />
        <Shot name="home_open" style={{ position: 'absolute', inset: 0, opacity: ease(frame, 86, 98) }} />
      </Window>
    </Backdrop>
  );
}

function MarkDone() {
  const frame = useCurrentFrame();
  const mark = box('home_open.markall');
  return (
    <Backdrop>
      <Caption step={3} text="Handed it in? Mark it done, and the time comes back" />
      <Window url={JUGGLE}>
        <Shot name="home_open" />
        <Cursor from={START} to={center(mark)} moveAt={8} clickAt={40} />
        <Shot name="home_done" style={{ position: 'absolute', inset: 0, opacity: ease(frame, 50, 62) }} />
        {frame >= 66 ? <Ring b={box('home_done.banner')} at={66} pad={14} /> : null}
      </Window>
    </Backdrop>
  );
}

function Lessons() {
  const frame = useCurrentFrame();
  const read = box('lessons_pick.read');
  return (
    <Backdrop>
      <Caption step={4} text="New lectures: Juggle rates each one and plans the time" />
      <Window url={`${JUGGLE}/import/lessons`}>
        <Shot name="lessons_pick" />
        <Ring b={box('lessons_pick.first')} at={14} />
        <Cursor from={START} to={center(read)} moveAt={36} clickAt={66} />
        <Shot name="lessons_check" style={{ position: 'absolute', inset: 0, opacity: ease(frame, 80, 94) }} />
      </Window>
    </Backdrop>
  );
}

function CheckIn() {
  const frame = useCurrentFrame();
  const start = box('checkin_prompt.start');
  const missed = box('checkin_classes.missed');
  return (
    <Backdrop>
      <Caption step={5} text="Each evening, check in, classes too" />
      <Window url={JUGGLE}>
        <Shot name="checkin_prompt" />
        {frame < 52 ? <Cursor from={START} to={center(start)} moveAt={6} clickAt={34} /> : null}
        <Shot name="checkin_classes" style={{ position: 'absolute', inset: 0, opacity: ease(frame, 44, 56) }} />
        {frame >= 52 && frame < 126 ? <Cursor from={center(start)} to={center(missed)} moveAt={62} moveFor={22} clickAt={100} /> : null}
        <Shot name="checkin_end" style={{ position: 'absolute', inset: 0, opacity: ease(frame, 118, 130) }} />
      </Window>
    </Backdrop>
  );
}

export function Weekly() {
  return (
    <AbsoluteFill style={{ background: C.brandDeep }}>
      <Series>
        <Series.Sequence durationInFrames={90} premountFor={30}>
          <TitleCard kicker="Juggle tutorial · 1 minute" title="Your week with Juggle" line="Open D2L, look at Home, check in at night. Juggle keeps your plan honest." />
        </Series.Sequence>
        <Series.Sequence durationInFrames={100} premountFor={30}>
          <OpenD2l />
        </Series.Sequence>
        <Series.Sequence durationInFrames={140} premountFor={30}>
          <WhatsNew />
        </Series.Sequence>
        <Series.Sequence durationInFrames={130} premountFor={30}>
          <MarkDone />
        </Series.Sequence>
        <Series.Sequence durationInFrames={160} premountFor={30}>
          <Lessons />
        </Series.Sequence>
        <Series.Sequence durationInFrames={190} premountFor={30}>
          <CheckIn />
        </Series.Sequence>
        <Series.Sequence durationInFrames={105} premountFor={30}>
          <TitleCard kicker="Missed a class? Juggle plans catch-up time." title="That's your week." line="Something came up? Tap Something came up and Juggle replans around it." />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
}

export const WEEKLY_FRAMES = 90 + 100 + 140 + 130 + 160 + 190 + 105;
