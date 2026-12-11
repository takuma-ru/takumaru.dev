import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const clientDir = resolve(rootDir, 'src/client');
const demoDir = resolve(rootDir, 'src/demos/vue-swipe-modal');
const outDir = resolve(rootDir, 'dist/assets');
const demoOutDir = resolve(outDir, 'demos');

const sharedRootAssets = ['background.webp', 'Allo-OFL.txt', 'Sono-OFL.txt', 'MPLUSRounded1c-OFL.txt'];

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
mkdirSync(demoOutDir, { recursive: true });

cpSync(clientDir, outDir, { recursive: true });

for (const file of sharedRootAssets) {
  cpSync(resolve(rootDir, file), resolve(outDir, file));
}

await Promise.all([
  esbuild.build({
    entryPoints: [resolve(demoDir, 'main.ts')],
    outfile: resolve(demoOutDir, 'vue-swipe-modal.js'),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    define: {
      __VUE_OPTIONS_API__: 'false',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
  }),
  esbuild.build({
    entryPoints: [resolve(demoDir, 'demo.css')],
    outfile: resolve(demoOutDir, 'vue-swipe-modal.css'),
    bundle: true,
    minify: true,
  }),
]);

console.log(`Built static assets in ${outDir}`);
