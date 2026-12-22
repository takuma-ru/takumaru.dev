import { cpSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { generateOgImages } from './generate-og-images.mjs';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const clientDir = resolve(rootDir, 'src/client');
const demoDir = resolve(rootDir, 'src/demos/vue-swipe-modal');
const outDir = resolve(rootDir, 'dist/assets');
const demoOutDir = resolve(outDir, 'demos');
const lockDir = resolve(rootDir, '.cache/build-assets.lock');

const sharedRootAssets = ['background.webp', 'Allo-OFL.txt', 'Sono-OFL.txt', 'MPLUSRounded1c-OFL.txt'];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function withBuildLock(fn) {
  mkdirSync(dirname(lockDir), { recursive: true });
  const deadline = Date.now() + 60000;
  while (true) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      try {
        const st = statSync(lockDir);
        if (Date.now() - st.mtimeMs > 120000) {
          rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {}
      if (Date.now() > deadline) {
        throw new Error('Timed out waiting for build-assets lock');
      }
      await sleep(50);
    }
  }
  try {
    return await fn();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

await withBuildLock(async () => {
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

  const ogSummary = await generateOgImages({ outDir: resolve(outDir, 'og') });
  console.log(
    `Built static assets in ${outDir} (${ogSummary.totalCount} OG cards from ${ogSummary.source}, ${ogSummary.renderedCount} rendered, ${ogSummary.cachedCount} cached)`
  );
});
