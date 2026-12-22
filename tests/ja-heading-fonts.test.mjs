import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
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

const FONT_FILES = [
  'mplus-rounded-1c-bold-kana.woff2',
  'mplus-rounded-1c-bold-kanji-core.woff2',
  'mplus-rounded-1c-bold-kanji-common.woff2',
  'mplus-rounded-1c-bold-kanji-jis1.woff2',
  'mplus-rounded-1c-bold-kanji-jis2.woff2',
];

const ASSET_CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function parseUnicodeRange(rangeStr) {
  const ranges = [];
  for (const rawPart of rangeStr.split(',')) {
    const part = rawPart.trim();
    if (!part.startsWith('U+')) continue;
    const hex = part.slice(2);
    if (hex.includes('-')) {
      const [start, end] = hex.split('-').map((v) => Number.parseInt(v, 16));
      ranges.push([start, end]);
    } else {
      const val = Number.parseInt(hex, 16);
      ranges.push([val, val]);
    }
  }
  return ranges;
}

function inRanges(cp, ranges) {
  return ranges.some(([start, end]) => cp >= start && cp <= end);
}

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
          if (candidateAsset.startsWith(assetsDir) && existsSync(candidateAsset) && statSync(candidateAsset).isFile()) {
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

let tempDir;
let workerApp;

before(async () => {
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = await mkdtemp(join(tmpdir(), 'takumaru-ja-fonts-test-'));

  await esbuild.build({
    entryPoints: [resolve(rootDir, 'src/index.tsx')],
    outfile: join(tempDir, 'worker.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    jsx: 'automatic',
    jsxImportSource: 'hono/jsx',
  });

  const mod = require(join(tempDir, 'worker.cjs'));
  workerApp = mod.default;
});

after(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('distributed Japanese font subsets, CSS, and OFL license attribution are self-hosted and built', () => {
  const licensePath = resolve(rootDir, 'MPLUSRounded1c-OFL.txt');
  assert.ok(existsSync(licensePath));
  const licenseText = readFileSync(licensePath, 'utf8');
  assert.match(licenseText, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(licenseText, /Rounded M\+ Project Authors/);
  assert.match(licenseText, /https:\/\/github\.com\/google\/fonts\/tree\/main\/ofl\/mplusrounded1c/);
  assert.ok(existsSync(resolve(rootDir, 'dist/assets/MPLUSRounded1c-OFL.txt')));

  const fontCssPath = resolve(rootDir, 'src/client/fonts/mplus-rounded-1c.css');
  assert.ok(existsSync(fontCssPath));
  assert.ok(existsSync(resolve(rootDir, 'dist/assets/fonts/mplus-rounded-1c.css')));

  const fontCss = readFileSync(fontCssPath, 'utf8');
  assert.doesNotMatch(fontCss, /url\(\s*['"]?https?:\/\//i);

  for (const file of FONT_FILES) {
    assert.ok(existsSync(resolve(rootDir, 'src/client/fonts', file)), `Missing src font ${file}`);
    assert.ok(existsSync(resolve(rootDir, 'dist/assets/fonts', file)), `Missing built font ${file}`);
    assert.ok(fontCss.includes(`/fonts/${file}`), `Missing @font-face src for ${file}`);
  }

  // Verify core subsets cover all current JA heading characters in the portfolio
  const coreBlocks = [...fontCss.matchAll(/src:\s*url\('\/fonts\/mplus-rounded-1c-bold-(kana|kanji-core)\.woff2'\)[^;]*;\s*unicode-range:\s*([^;]+);/g)];
  assert.equal(coreBlocks.length, 2);
  const coreRanges = coreBlocks.flatMap((m) => parseUnicodeRange(m[2]));
  const sampleHeadings = [
    '制作実績',
    'ノート',
    '自己紹介',
    '職務要約',
    '職務経歴',
    '個人開発・執筆',
    'スキル',
    '外部リンク',
    'ライブデモ',
    '最小限の Vue 実装例',
    'Vue が好きな Web エンジニア、takumaru（takuma-ru）です。',
    'サーバー描画からクライアント起動への境界設計',
    'アクティベーション前の capability 検証',
    'パッケージ構成と設計',
    '型付きステップと安全機構',
    '設定ファイル駆動のライブラリ情報',
    'Android Chrome のページ遷移でサムネイルが切れる原因と修正',
    'React アコーディオンのアニメーション 4 方式を比較する',
  ];
  for (const heading of sampleHeadings) {
    for (const ch of heading) {
      const cp = ch.codePointAt(0);
      if (cp >= 0x3000) {
        assert.ok(inRanges(cp, coreRanges), `Character ${ch} (${cp.toString(16)}) not in preloaded kana/kanji-core subsets`);
      }
    }
  }
});

test('styles.css preserves Allo Latin/ROND, tightens Allo unicode-range off CJK, and scopes JA headings', () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
  assert.match(styles, /font-variation-settings:\s*"ROND"\s*64/);

  const alloFace = styles.match(/@font-face\s*\{[^}]*\/fonts\/allo\.woff2[^}]*\}/);
  assert.ok(alloFace);
  const alloUr = alloFace[0].match(/unicode-range:\s*([^;]+);/);
  assert.ok(alloUr);
  const alloRanges = parseUnicodeRange(alloUr[1]);
  assert.equal(inRanges('日'.codePointAt(0), alloRanges), false, 'Allo broad font must not claim CJK characters');
  assert.equal(inRanges('あ'.codePointAt(0), alloRanges), false, 'Allo broad font must not claim Kana characters');

  assert.match(
    styles,
    /html:lang\(ja\)\s+h1:not\(\.wordmark\),\s*html:lang\(ja\)\s+h2,\s*html:lang\(ja\)\s+h3,\s*html:lang\(ja\)\s+h4,\s*html:lang\(ja\)\s+#about\s+\.about-lead\s*\{\s*font-family:\s*Allo,\s*'M PLUS Rounded 1c',/
  );
});

test('SSR serves Japanese heading font stylesheet and preloads only on /ja routes, passing check-seo.mjs', async () => {
  const db = createDb();
  const { server, baseUrl } = await startWorkerTestServer(workerApp, db);
  try {
    for (const enPath of ['/', '/works/takumaru-dev', '/notes/android-chrome-thumbnail-view-transitions']) {
      const res = await fetch(`${baseUrl}${enPath}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.doesNotMatch(html, /mplus-rounded-1c/, `EN route ${enPath} must not load or preload JA heading fonts`);
      assert.ok(html.includes('/fonts/allo-latin.woff2'));
    }

    for (const jaPath of ['/ja', '/ja/works/takumaru-dev', '/ja/notes/android-chrome-thumbnail-view-transitions']) {
      const res = await fetch(`${baseUrl}${jaPath}`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.ok(html.includes('href="/fonts/mplus-rounded-1c.css"'), `JA route ${jaPath} should load mplus-rounded-1c.css`);
      assert.ok(html.includes('href="/fonts/mplus-rounded-1c-bold-kana.woff2"'));
      assert.ok(html.includes('href="/fonts/mplus-rounded-1c-bold-kanji-core.woff2"'));
      assert.doesNotMatch(html, /mplus-rounded-1c-bold-kanji-(common|jis1|jis2)\.woff2/);
    }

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
    assert.ok(report.info.checkedAssets.includes('/fonts/mplus-rounded-1c.css'));
    for (const file of FONT_FILES) {
      assert.ok(report.info.checkedAssets.includes(`/fonts/${file}`), `check-seo.mjs should verify /fonts/${file}`);
    }
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});
