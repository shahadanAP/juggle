// Renders both tutorials (MP4 + a poster frame) into ../public/tutorials, where the app plays them.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const out = '../public/tutorials';
mkdirSync(out, { recursive: true });
const run = (...args) => execFileSync('npx', ['remotion', ...args], { stdio: 'inherit', shell: true });
for (const [id, file, poster] of [
  ['ConnectD2L', 'connect-d2l', 30],
  ['Weekly', 'weekly', 30],
]) {
  run('render', 'src/index.ts', id, `${out}/${file}.mp4`, '--codec=h264', '--crf=26', '--log=error');
  run('still', 'src/index.ts', id, `${out}/${file}.jpg`, `--frame=${poster}`, '--image-format=jpeg', '--jpeg-quality=85', '--log=error');
}
