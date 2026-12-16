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
let lifecycleMod;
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
    '0008_note_topics.sql',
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

  await esbuild.build({
    entryPoints: [resolve(rootDir, 'src/demos/vue-swipe-modal/lifecycle.ts')],
    outfile: join(tempDir, 'lifecycle.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
  });

  const mod = require(join(tempDir, 'worker.cjs'));
  workerApp = mod.default;
  lifecycleMod = require(join(tempDir, 'lifecycle.cjs'));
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
  assert.match(enHtml, /class="shiki[^"]*"[^>]*data-lang="vue"/);
  assert.match(enHtml, /<nav class="detail-outline"[\s\S]*?href="#section-live-demo">Live demo<\/a>/);
  assert.match(enHtml, /id="section-live-demo" tabindex="-1"/);
  assert.match(enHtml, /id="section-minimal-vue-example" tabindex="-1"/);
  const enExamplePre = enHtml.match(/<div class="work-demo-example">[\s\S]*?(<pre\b[\s\S]*?<\/pre>)/)?.[1] ?? '';
  const enExampleText = enExamplePre
    .replace(/<[^>]+>/g, '')
    .replace(/&#x3C;|&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/gi, '&');
  assert.ok(enExampleText.includes('<SwipeModal v-model="isOpen" snap-point="auto">'));

  const jaRes = await workerApp.fetch(new Request('https://takumaru.dev/ja/works/vue-swipe-modal'), env);
  assert.equal(jaRes.status, 200);
  const jaHtml = await jaRes.text();
  assert.match(jaHtml, /href="\/demos\/vue-swipe-modal\.css"/);
  assert.match(jaHtml, /type="module" src="\/demos\/vue-swipe-modal\.js"/);
  assert.match(jaHtml, /id="vue-swipe-modal-demo"[^>]*data-locale="ja"/);
  assert.match(jaHtml, /ボトムシートを開く/);
  assert.match(jaHtml, /ライブデモ/);
  assert.match(jaHtml, /最小限の Vue 実装例/);
  assert.match(jaHtml, /<nav class="detail-outline"[\s\S]*?href="#section-ライブデモ">ライブデモ<\/a>/);
  assert.match(jaHtml, /id="section-ライブデモ" tabindex="-1"/);
  assert.match(jaHtml, /id="section-最小限の-vue-実装例" tabindex="-1"/);
});

test('existing work examples contribute their rendered headings to the shared outline in both locales', async () => {
  const env = { DB: createSqliteD1Adapter(sqliteDb) };
  const pages = [
    ['/works/rlse-ts', ['A release configuration', 'rlse.config.ts']],
    ['/ja/works/rlse-ts', ['リリース設定の実例', 'rlse.config.ts']],
    ['/works/auto-story-generator', ['From React component to Storybook story', 'Source · TestA.tsx', 'Generated story · TestA.stories.tsx']],
    ['/ja/works/auto-story-generator', ['React コンポーネントからストーリーを生成する', '入力 · TestA.tsx', '生成結果 · TestA.stories.tsx']],
  ];

  for (const [path, expectedLabels] of pages) {
    const response = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    assert.equal(response.status, 200, path);
    const html = await response.text();
    const outline = html.match(/<nav class="detail-outline"[\s\S]*?<\/nav>/)?.[0] ?? '';
    const entries = [...outline.matchAll(/<a href="#([^"]+)">([\s\S]*?)<\/a>/g)];
    const labels = entries.map(([, , label]) => label.replace(/<[^>]+>/g, '').trim());

    for (const expected of expectedLabels) {
      assert.ok(labels.includes(expected), `${path} outline includes ${expected}`);
    }
    for (const [, id] of entries) {
      assert.ok(html.includes(`id="${id}" tabindex="-1"`), `${path} outline target ${id} is focusable`);
    }
  }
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

function createFakeAnimation(target, eventsLog) {
  const listeners = { finish: new Set(), cancel: new Set() };
  const anim = {
    playState: 'running',
    effect: { target },
    onfinish: null,
    finish() {
      if (anim.playState === 'finished' || anim.playState === 'idle') return;
      // Mirror Web Animations API: playState becomes 'finished' synchronously,
      // while onfinish and 'finish' listeners execute asynchronously in a queued task.
      anim.playState = 'finished';
      setTimeout(() => {
        anim.onfinish?.();
        for (const fn of [...listeners.finish]) {
          listeners.finish.delete(fn);
          fn();
        }
        eventsLog.push('finish-task-completed');
      }, 15);
    },
    cancel() {
      if (anim.playState === 'idle') return;
      anim.playState = 'idle';
      for (const fn of [...listeners.cancel]) {
        listeners.cancel.delete(fn);
        fn();
      }
      eventsLog.push('cancelled');
    },
    addEventListener(type, fn) {
      listeners[type]?.add(fn);
    },
    removeEventListener(type, fn) {
      listeners[type]?.delete(fn);
    },
  };
  return anim;
}

test('fast reopen waits for queued close onfinish under normal and reduced motion', async () => {
  const { createDialogLifecycleCoordinator } = lifecycleMod;
  const dialog = { id: 'dialog' };

  for (const reducedMotion of [false, true]) {
    const eventsLog = [];
    const active = [];
    const coordinator = createDialogLifecycleCoordinator(() => active);

    const closeAnim = createFakeAnimation(dialog, eventsLog);
    closeAnim.onfinish = () => {
      eventsLog.push('swipe-modal-close-cleanup');
    };
    active.push(closeAnim);

    coordinator.onStateFlushed(dialog, false, reducedMotion);
    if (reducedMotion) {
      assert.equal(closeAnim.playState, 'finished');
      assert.ok(!eventsLog.includes('swipe-modal-close-cleanup'));
    }

    await coordinator.awaitReadyToOpen(dialog);
    eventsLog.push('reopen-started');

    assert.deepEqual(eventsLog.slice(0, 3), [
      'swipe-modal-close-cleanup',
      'finish-task-completed',
      'reopen-started',
    ]);
  }
});

test('fast close cancels in-flight open animation before SwipeModal close starts', () => {
  const { createDialogLifecycleCoordinator } = lifecycleMod;
  const dialog = { id: 'dialog' };
  const eventsLog = [];
  const openAnim = createFakeAnimation(dialog, eventsLog);
  openAnim.onfinish = () => {
    eventsLog.push('open-onfinish-should-not-run');
  };

  const coordinator = createDialogLifecycleCoordinator(() => [openAnim]);
  coordinator.onBeforeCloseSync(dialog);

  assert.equal(openAnim.playState, 'idle');
  assert.deepEqual(eventsLog, ['cancelled']);
});
