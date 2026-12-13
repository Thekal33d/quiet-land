import { Composition } from 'remotion';
import { Trailer } from './Trailer';
import { FPS, TOTAL } from './timeline';

export const RemotionRoot = () => (
  <Composition id="LaunchTrailer" component={Trailer} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
);
