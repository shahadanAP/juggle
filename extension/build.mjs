// Builds the extension into extension/dist (load that folder unpacked in chrome://extensions).
// Chrome runs content scripts as classic scripts, so each part is its own self-contained bundle.
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { zipFolder } from './zip.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'dist');
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

for (const name of ['content', 'background', 'popup']) {
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: out,
      emptyOutDir: false,
      target: 'chrome110',
      minify: false,
      sourcemap: false,
      lib: { entry: join(here, 'src', `${name}.ts`), formats: ['iife'], name: `juggle_${name}`, fileName: () => `${name}.js` },
    },
  });
}
await copyFile(join(here, 'manifest.json'), join(out, 'manifest.json'));
await copyFile(join(here, 'src', 'popup.html'), join(out, 'popup.html'));
await copyFile(join(here, '..', 'public', 'pwa-192x192.png'), join(out, 'icon.png'));
// A download for students: Juggle serves it at /downloads/juggle-for-d2l.zip.
const downloads = join(here, '..', 'public', 'downloads');
await mkdir(downloads, { recursive: true });
await writeFile(join(downloads, 'juggle-for-d2l.zip'), await zipFolder(out, 'juggle-for-d2l'));
console.log(`Built the extension in ${out} and public/downloads/juggle-for-d2l.zip`);
