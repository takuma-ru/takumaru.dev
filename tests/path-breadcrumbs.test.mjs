import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function createDb() {
  const db = new DatabaseSync(':memory:');
  for (const name of [
    '0001_create_content_tables.sql',
    '0002_seed_initial_content.sql',
    '0003_add_work_thumbnails.sql',
    '0004_add_takumaru_dev_work.sql',
    '0005_seo_enrichment_and_ja_localization.sql',
    '0006_fix_work_note_links.sql',
    '0007_add_android_view_transition_note.sql',
    '0008_note_topics.sql',
  ]) {
    db.exec(readFileSync(resolve(rootDir, 'migrations', name), 'utf8'));
  }
  return db;
}

function wrapSqliteAsD1(sqliteDb) {
  function stmt(sql, args = []) {
    return {
      bind(...b) {
        return stmt(sql, b);
      },
      async all() {
        return { results: sqliteDb.prepare(sql).all(...args) };
      },
      async first() {
        return sqliteDb.prepare(sql).get(...args) ?? null;
      },
    };
  }
  return {
    prepare(sql) {
      return stmt(sql);
    },
    async batch(stmts) {
      return Promise.all(stmts.map((s) => s.all()));
    },
  };
}

const ASSET_CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function startWorkerTestServer(workerApp, sqliteDb) {
  const assetsDir = resolve(rootDir, 'dist/assets');
  const env = { DB: wrapSqliteAsD1(sqliteDb) };

  return new Promise((resolveServer) => {
    const server = http.createServer(async (req, res) => {
      try {
        const host = req.headers.host || '127.0.0.1';
        const reqUrl = new URL(`http://${host}${req.url || '/'}`);
        const cleanPath = decodeURIComponent(reqUrl.pathname);

        if (cleanPath !== '/' && !cleanPath.includes('..')) {
          const candidateAsset = resolve(assetsDir, `.${cleanPath}`);
          if (
            candidateAsset.startsWith(assetsDir) &&
            existsSync(candidateAsset) &&
            statSync(candidateAsset).isFile()
          ) {
            const ext = extname(candidateAsset).toLowerCase();
            res.statusCode = 200;
            res.setHeader('Content-Type', ASSET_CONTENT_TYPES[ext] || 'application/octet-stream');
            res.end(readFileSync(candidateAsset));
            return;
          }
        }

        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (Array.isArray(v)) {
            for (const item of v) headers.append(k, item);
          } else if (v !== undefined) {
            headers.set(k, v);
          }
        }
        const webReq = new Request(reqUrl.toString(), { method: req.method, headers });
        const webRes = await workerApp.fetch(webReq, env);
        res.statusCode = webRes.status;
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });
        res.end(Buffer.from(await webRes.arrayBuffer()));
      } catch (error) {
        res.statusCode = 500;
        res.end(String(error));
      }
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolveServer({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

function extractBreadcrumbRows(html) {
  const navMatch = html.match(/<nav class="breadcrumb" aria-label="([^"]+)"><ol>([\s\S]*?)<\/ol><\/nav>/);
  assert.ok(navMatch, 'Expected <nav class="breadcrumb"> in HTML');
  const ariaLabel = navMatch[1];
  const listHtml = navMatch[2];
  const rows = [...listHtml.matchAll(/<li style="margin-inline-start:(\d+rem)">([\s\S]*?)<\/li>/g)].map((m) => {
    const indent = m[1];
    const inner = m[2];
    const anchor = inner.match(/^<a class="work-link" href="([^"]+)"(?: lang="([^"]+)")?>([\s\S]*?)<\/a>$/);
    if (anchor) {
      return {
        indent,
        href: anchor[1],
        lang: anchor[2] ?? null,
        text: anchor[3],
        isCurrent: false,
        isLink: true,
      };
    }
    const currentSpan = inner.match(/^<span aria-current="page">([\s\S]*?)<\/span>$/);
    if (currentSpan) {
      return {
        indent,
        href: null,
        lang: null,
        text: currentSpan[1],
        isCurrent: true,
        isLink: false,
      };
    }
    const plainSpan = inner.match(/^<span(?: lang="([^"]+)")?>([\s\S]*?)<\/span>$/);
    if (plainSpan) {
      return {
        indent,
        href: null,
        lang: plainSpan[1] ?? null,
        text: plainSpan[2],
        isCurrent: false,
        isLink: false,
      };
    }
    assert.fail(`Unexpected breadcrumb row markup: ${inner}`);
  });
  return { ariaLabel, rows };
}

function extractBreadcrumbListSchema(html) {
  const jsonMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(jsonMatch, 'Expected JSON-LD script in HTML');
  const parsed = JSON.parse(jsonMatch[1]);
  const graph = Array.isArray(parsed['@graph']) ? parsed['@graph'] : [];
  return graph.find((node) => node['@type'] === 'BreadcrumbList') ?? null;
}

let tempDir;
let workerApp;
let breadcrumbsMod;

before(async () => {
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-path-breadcrumbs-test-'));

  await Promise.all([
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/index.tsx')],
      outfile: join(tempDir, 'worker.cjs'),
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      jsx: 'automatic',
      jsxImportSource: 'hono/jsx',
    }),
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/lib/breadcrumbs.ts')],
      outfile: join(tempDir, 'breadcrumbs.cjs'),
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
    }),
  ]);

  workerApp = require(join(tempDir, 'worker.cjs')).default;
  breadcrumbsMod = require(join(tempDir, 'breadcrumbs.cjs'));
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('buildPathBreadcrumbs derives aligned items from canonical paths and rejects unsupported shapes', () => {
  const { buildPathBreadcrumbs } = breadcrumbsMod;

  assert.deepEqual(buildPathBreadcrumbs('/works/', 'Works'), [
    { name: 'Home', path: '/' },
    { name: 'Works', path: '/works' },
  ]);

  assert.deepEqual(buildPathBreadcrumbs('/ja/works', '制作実績'), [
    { name: 'Home', path: '/', lang: 'en' },
    { name: '日本語', path: '/ja' },
    { name: '制作実績', path: '/ja/works' },
  ]);

  assert.deepEqual(buildPathBreadcrumbs('/works/takumaru-dev/', 'takumaru.dev'), [
    { name: 'Home', path: '/' },
    { name: 'Works', path: '/works' },
    { name: 'takumaru.dev', path: '/works/takumaru-dev' },
  ]);

  assert.deepEqual(buildPathBreadcrumbs('/notes/', 'Notes'), [
    { name: 'Home', path: '/' },
    { name: 'Notes', path: '/notes' },
  ]);

  assert.deepEqual(buildPathBreadcrumbs('/ja/notes', 'ノート'), [
    { name: 'Home', path: '/', lang: 'en' },
    { name: '日本語', path: '/ja' },
    { name: 'ノート', path: '/ja/notes' },
  ]);

  assert.deepEqual(buildPathBreadcrumbs('/ja/notes/topics/developer-tools?ref=1', '開発ツール'), [
    { name: 'Home', path: '/', lang: 'en' },
    { name: '日本語', path: '/ja' },
    { name: 'ノート', path: '/ja/notes' },
    { name: 'トピック', path: null },
    { name: '開発ツール', path: '/ja/notes/topics/developer-tools' },
  ]);

  assert.throws(() => buildPathBreadcrumbs('/notes/topics/sub/extra', 'Extra'));
  assert.throws(() => buildPathBreadcrumbs('/unknown/slug', 'Unknown'));
});

test('All EN and JA work, note, and topic pages render path-matched breadcrumbs and valid continuous JSON-LD', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const cases = [
    {
      path: '/works',
      ariaLabel: 'Breadcrumb',
      expectedRows: [
        { indent: '0rem', href: '/', lang: null, text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: null, lang: null, text: 'Works', isCurrent: true, isLink: false },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: 'Works', item: 'https://takumaru.dev/works' },
      ],
    },
    {
      path: '/ja/works',
      ariaLabel: 'パンくずリスト',
      expectedRows: [
        { indent: '0rem', href: '/', lang: 'en', text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: '/ja', lang: null, text: '日本語', isCurrent: false, isLink: true },
        { indent: '2rem', href: null, lang: null, text: '制作実績', isCurrent: true, isLink: false },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: '日本語', item: 'https://takumaru.dev/ja' },
        { position: 3, name: '制作実績', item: 'https://takumaru.dev/ja/works' },
      ],
    },
    {
      path: '/works/vue-swipe-modal',
      ariaLabel: 'Breadcrumb',
      expectedRows: [
        { indent: '0rem', href: '/', lang: null, text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: '/works', lang: null, text: 'Works', isCurrent: false, isLink: true },
        { indent: '2rem', href: null, lang: null, text: 'vue-swipe-modal', isCurrent: true, isLink: false },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: 'Works', item: 'https://takumaru.dev/works' },
        { position: 3, name: 'vue-swipe-modal', item: 'https://takumaru.dev/works/vue-swipe-modal' },
      ],
    },
    {
      path: '/ja/works/vue-swipe-modal',
      ariaLabel: 'パンくずリスト',
      expectedRows: [
        { indent: '0rem', href: '/', lang: 'en', text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: '/ja', lang: null, text: '日本語', isCurrent: false, isLink: true },
        { indent: '2rem', href: '/ja/works', lang: null, text: '制作実績', isCurrent: false, isLink: true },
        { indent: '3rem', href: null, lang: null, text: 'vue-swipe-modal', isCurrent: true, isLink: false },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: '日本語', item: 'https://takumaru.dev/ja' },
        { position: 3, name: '制作実績', item: 'https://takumaru.dev/ja/works' },
        { position: 4, name: 'vue-swipe-modal', item: 'https://takumaru.dev/ja/works/vue-swipe-modal' },
      ],
    },
    {
      path: '/notes',
      ariaLabel: 'Breadcrumb',
      expectedRows: [
        { indent: '0rem', href: '/', lang: null, text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: null, lang: null, text: 'Notes', isCurrent: true, isLink: false },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: 'Notes', item: 'https://takumaru.dev/notes' },
      ],
    },
    {
      path: '/ja/notes',
      ariaLabel: 'パンくずリスト',
      expectedRows: [
        { indent: '0rem', href: '/', lang: 'en', text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: '/ja', lang: null, text: '日本語', isCurrent: false, isLink: true },
        { indent: '2rem', href: null, lang: null, text: 'ノート', isCurrent: true, isLink: false },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: '日本語', item: 'https://takumaru.dev/ja' },
        { position: 3, name: 'ノート', item: 'https://takumaru.dev/ja/notes' },
      ],
    },
    {
      path: '/notes/android-chrome-thumbnail-view-transitions',
      ariaLabel: 'Breadcrumb',
      expectedRows: [
        { indent: '0rem', href: '/', lang: null, text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: '/notes', lang: null, text: 'Notes', isCurrent: false, isLink: true },
        {
          indent: '2rem',
          href: null,
          lang: null,
          text: 'Android Chrome thumbnail View Transitions',
          isCurrent: true,
          isLink: false,
        },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: 'Notes', item: 'https://takumaru.dev/notes' },
        {
          position: 3,
          name: 'Android Chrome thumbnail View Transitions',
          item: 'https://takumaru.dev/notes/android-chrome-thumbnail-view-transitions',
        },
      ],
    },
    {
      path: '/ja/notes/android-chrome-thumbnail-view-transitions',
      ariaLabel: 'パンくずリスト',
      expectedRows: [
        { indent: '0rem', href: '/', lang: 'en', text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: '/ja', lang: null, text: '日本語', isCurrent: false, isLink: true },
        { indent: '2rem', href: '/ja/notes', lang: null, text: 'ノート', isCurrent: false, isLink: true },
        {
          indent: '3rem',
          href: null,
          lang: null,
          text: 'Android Chrome のページ遷移でサムネイルが切れる原因と修正',
          isCurrent: true,
          isLink: false,
        },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: '日本語', item: 'https://takumaru.dev/ja' },
        { position: 3, name: 'ノート', item: 'https://takumaru.dev/ja/notes' },
        {
          position: 4,
          name: 'Android Chrome のページ遷移でサムネイルが切れる原因と修正',
          item: 'https://takumaru.dev/ja/notes/android-chrome-thumbnail-view-transitions',
        },
      ],
    },
    {
      path: '/notes/topics/developer-tools',
      ariaLabel: 'Breadcrumb',
      expectedRows: [
        { indent: '0rem', href: '/', lang: null, text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: '/notes', lang: null, text: 'Notes', isCurrent: false, isLink: true },
        { indent: '2rem', href: null, lang: null, text: 'Topics', isCurrent: false, isLink: false },
        { indent: '3rem', href: null, lang: null, text: 'Developer tools', isCurrent: true, isLink: false },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: 'Notes', item: 'https://takumaru.dev/notes' },
        { position: 3, name: 'Developer tools', item: 'https://takumaru.dev/notes/topics/developer-tools' },
      ],
    },
    {
      path: '/ja/notes/topics/developer-tools',
      ariaLabel: 'パンくずリスト',
      expectedRows: [
        { indent: '0rem', href: '/', lang: 'en', text: 'Home', isCurrent: false, isLink: true },
        { indent: '1rem', href: '/ja', lang: null, text: '日本語', isCurrent: false, isLink: true },
        { indent: '2rem', href: '/ja/notes', lang: null, text: 'ノート', isCurrent: false, isLink: true },
        { indent: '3rem', href: null, lang: null, text: 'トピック', isCurrent: false, isLink: false },
        { indent: '4rem', href: null, lang: null, text: '開発ツール', isCurrent: true, isLink: false },
      ],
      expectedSchema: [
        { position: 1, name: 'Home', item: 'https://takumaru.dev/' },
        { position: 2, name: '日本語', item: 'https://takumaru.dev/ja' },
        { position: 3, name: 'ノート', item: 'https://takumaru.dev/ja/notes' },
        { position: 4, name: '開発ツール', item: 'https://takumaru.dev/ja/notes/topics/developer-tools' },
      ],
    },
  ];

  for (const testCase of cases) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${testCase.path}`), env);
    assert.equal(res.status, 200, testCase.path);
    const html = await res.text();

    const { ariaLabel, rows } = extractBreadcrumbRows(html);
    assert.equal(ariaLabel, testCase.ariaLabel, testCase.path);
    assert.deepEqual(rows, testCase.expectedRows, testCase.path);

    const ariaCurrentMatches = [...html.matchAll(/aria-current="([^"]*)"/g)];
    assert.equal(ariaCurrentMatches.length, 1, `${testCase.path} should have exactly one aria-current`);
    assert.equal(ariaCurrentMatches[0][1], 'page');

    const schema = extractBreadcrumbListSchema(html);
    assert.ok(schema, `${testCase.path} should emit BreadcrumbList JSON-LD`);
    assert.deepEqual(
      schema.itemListElement,
      testCase.expectedSchema.map((entry) => ({ '@type': 'ListItem', ...entry })),
      testCase.path
    );
    assert.doesNotMatch(
      JSON.stringify(schema),
      /\/notes\/topics(?:\/?"|,)/,
      `${testCase.path} must not invent a /notes/topics URL in JSON-LD`
    );
  }
});

test('Homepages omit footer breadcrumbs and BreadcrumbList schema, and /notes/topics index routes remain 404', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const homePath of ['/', '/ja']) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${homePath}`), env);
    assert.equal(res.status, 200, homePath);
    const html = await res.text();
    assert.doesNotMatch(html, /<nav class="breadcrumb"/, `${homePath} must not render footer breadcrumbs`);
    assert.equal(extractBreadcrumbListSchema(html), null, `${homePath} must not emit BreadcrumbList schema`);
  }

  for (const missingPath of ['/notes/topics', '/ja/notes/topics']) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${missingPath}`), env);
    assert.equal(res.status, 404, `${missingPath} should remain 404`);
  }
});

test('check-seo.mjs passes with updated path-matched breadcrumbs across EN and JA routes', async () => {
  const db = createDb();
  const { server, baseUrl } = await startWorkerTestServer(workerApp, db);
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        resolve(rootDir, 'scripts/check-seo.mjs'),
        '--base-url',
        baseUrl,
        '--canonical-origin',
        'https://takumaru.dev',
        '--require-ja',
        '--require-notes',
        '--json',
      ],
      { cwd: rootDir }
    );
    const report = JSON.parse(stdout);
    assert.equal(report.ok, true);
    assert.deepEqual(report.failures, []);
    assert.ok(report.info.checkedPages.includes('/works'));
    assert.ok(report.info.checkedPages.includes('/ja/works'));
    assert.ok(report.info.checkedPages.includes('/notes'));
    assert.ok(report.info.checkedPages.includes('/ja/notes'));
    assert.ok(report.info.checkedPages.includes('/notes/topics/developer-tools'));
    assert.ok(report.info.checkedPages.includes('/ja/notes/topics/developer-tools'));
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});
