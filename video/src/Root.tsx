import { Composition } from 'remotion';
import { CONNECT_FRAMES, ConnectD2L } from './ConnectD2L';
import { WEEKLY_FRAMES, Weekly } from './Weekly';

export function Root() {
  return (
    <>
      <Composition id="ConnectD2L" component={ConnectD2L} durationInFrames={CONNECT_FRAMES} fps={30} width={1280} height={720} />
      <Composition id="Weekly" component={Weekly} durationInFrames={WEEKLY_FRAMES} fps={30} width={1280} height={720} />
    </>
  );
}
