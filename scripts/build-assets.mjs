import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const clientDir = resolve(rootDir, 'src/client');
const outDir = resolve(rootDir, 'dist/assets');

const sharedRootAssets = ['background.webp', 'Allo-OFL.txt', 'Sono-OFL.txt'];

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

cpSync(clientDir, outDir, { recursive: true });

for (const file of sharedRootAssets) {
  cpSync(resolve(rootDir, file), resolve(outDir, file));
}

console.log(`Built static assets in ${outDir}`);
