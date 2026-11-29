// Builds the extension into extension/dist (load that folder unpacked in chrome://extensions).
// Chrome runs content scripts as classic scripts, so each part is its own self-contained bundle.
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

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
console.log(`Built the extension in ${out}`);
