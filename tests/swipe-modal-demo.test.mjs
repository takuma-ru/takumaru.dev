import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let tempDir;
let workerApp;
let sqliteDb;

function createSqliteD1Adapter(db) {
  function bindStatement(sql, params = []) {
    return {
      bind(...nextParams) {
        return bindStatement(sql, nextParams);
      },
      async first() {
        const stmt = db.prepare(sql);
        const row = stmt.get(...params);
        return row ?? null;
      },
      async all() {
        const stmt = db.prepare(sql);
        return { results: stmt.all(...params) };
      },
    };
  }
  return {
    prepare(sql) {
      return bindStatement(sql);
    },
    async batch(statements) {
      return Promise.all(statements.map((stmt) => stmt.all()));
    },
  };
}

before(async () => {
  sqliteDb = new DatabaseSync(':memory:');
  const migrationFiles = [
    '0001_create_content_tables.sql',
    '0002_seed_initial_content.sql',
    '0003_add_work_thumbnails.sql',
    '0004_add_takumaru_dev_work.sql',
    '0005_seo_enrichment_and_ja_localization.sql',
    '0006_fix_work_note_links.sql',
  ];
  for (const name of migrationFiles) {
    const sql = await readFile(resolve(rootDir, 'migrations', name), 'utf8');
    sqliteDb.exec(sql);
  }

  const esbuildPath = require.resolve('esbuild', { paths: [rootDir] });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = await mkdtemp(join(tmpdir(), 'takumaru-vsm-test-'));

  await esbuild.build({
    entryPoints: [resolve(rootDir, 'src/index.tsx')],
    outfile: join(tempDir, 'worker.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
  });

  const mod = require(join(tempDir, 'worker.cjs'));
  workerApp = mod.default;
});

after(async () => {
  sqliteDb?.close();
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('EN and JA vue-swipe-modal pages render demo assets, instructions, and Vue example', async () => {
  const env = { DB: createSqliteD1Adapter(sqliteDb) };

  const enRes = await workerApp.fetch(new Request('https://takumaru.dev/works/vue-swipe-modal'), env);
  assert.equal(enRes.status, 200);
  const enHtml = await enRes.text();
  assert.match(enHtml, /href="\/demos\/vue-swipe-modal\.css"/);
  assert.match(enHtml, /type="module" src="\/demos\/vue-swipe-modal\.js"/);
  assert.match(enHtml, /id="vue-swipe-modal-demo"[^>]*data-locale="en"/);
  assert.match(enHtml, /Open bottom sheet/);
  assert.match(enHtml, /@takuma-ru\/vue-swipe-modal/);
  assert.match(enHtml, /&lt;SwipeModal v-model=&quot;isOpen&quot; snap-point=&quot;auto&quot;&gt;/);

  const jaRes = await workerApp.fetch(new Request('https://takumaru.dev/ja/works/vue-swipe-modal'), env);
  assert.equal(jaRes.status, 200);
  const jaHtml = await jaRes.text();
  assert.match(jaHtml, /href="\/demos\/vue-swipe-modal\.css"/);
  assert.match(jaHtml, /type="module" src="\/demos\/vue-swipe-modal\.js"/);
  assert.match(jaHtml, /id="vue-swipe-modal-demo"[^>]*data-locale="ja"/);
  assert.match(jaHtml, /ボトムシートを開く/);
  assert.match(jaHtml, /ライブデモ/);
  assert.match(jaHtml, /最小限の Vue 実装例/);
});

test('unrelated pages do not load Vue or swipe-modal demo assets', async () => {
  const env = { DB: createSqliteD1Adapter(sqliteDb) };
  const paths = [
    '/',
    '/ja',
    '/works/dathra',
    '/ja/works/dathra',
    '/notes/keeping-a-vue-modal-in-sync-with-escape',
    '/ja/notes/keeping-a-vue-modal-in-sync-with-escape',
    '/works/does-not-exist',
  ];

  for (const path of paths) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    const html = await res.text();
    assert.doesNotMatch(html, /vue-swipe-modal\.js/, `${path} must not reference demo JS`);
    assert.doesNotMatch(html, /vue-swipe-modal\.css/, `${path} must not reference demo CSS`);
    assert.doesNotMatch(html, /data-vsm-demo/, `${path} must not render demo container`);
  }
});

test('built demo bundle contains no runtime CDN URLs', async () => {
  await execFileAsync(process.execPath, [resolve(rootDir, 'scripts/build-assets.mjs')]);
  const js = await readFile(resolve(rootDir, 'dist/assets/demos/vue-swipe-modal.js'), 'utf8');
  const css = await readFile(resolve(rootDir, 'dist/assets/demos/vue-swipe-modal.css'), 'utf8');

  assert.ok(js.length > 1000, 'bundled JS should include Vue + SwipeModal');
  assert.ok(css.length > 200, 'bundled CSS should not be empty');
  assert.doesNotMatch(js, /https?:\/\/(?:cdn\.|unpkg\.com|cdn\.jsdelivr\.net|esm\.sh)/i);
  assert.doesNotMatch(css, /https?:\/\//i);
});
