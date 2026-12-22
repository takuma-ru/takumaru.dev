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

const ASSET_CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngDimensions(filePath) {
  const buf = readFileSync(filePath);
  assert.ok(buf.length >= 24, `PNG file too small: ${filePath}`);
  assert.ok(buf.subarray(0, 8).equals(PNG_MAGIC), `Invalid PNG signature: ${filePath}`);
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', `Missing IHDR chunk: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

function createMigratedDb() {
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
    '0009_add_six_engineering_notes.sql',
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

function getMetaAttr(html, attrName, attrValue) {
  const re = new RegExp(`<meta\\b[^>]*${attrName}=["']${attrValue}["'][^>]*>`, 'i');
  const tag = re.exec(html)?.[0];
  if (!tag) return null;
  const contentMatch = /\bcontent=(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  return contentMatch ? (contentMatch[1] ?? contentMatch[2] ?? '') : null;
}

let tempDir;
let workerApp;
let seoMod;

before(async () => {
  await execFileAsync(process.execPath, [resolve(rootDir, 'scripts/build-assets.mjs')]);

  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = await mkdtemp(join(tmpdir(), 'takumaru-og-cards-test-'));

  await Promise.all([
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/index.tsx')],
      outfile: join(tempDir, 'worker.cjs'),
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
      loader: { '.css': 'text' },
    }),
    esbuild.build({
      entryPoints: [resolve(rootDir, 'src/lib/seo.ts')],
      outfile: join(tempDir, 'seo.cjs'),
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
    }),
  ]);

  workerApp = require(join(tempDir, 'worker.cjs')).default;
  seoMod = require(join(tempDir, 'seo.cjs'));
});

after(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('all 38 published EN/JA Work and Note OG cards are generated as 1200x630 PNGs and unpublished slugs are excluded', async () => {
  const db = createMigratedDb();
  const works = db.prepare('SELECT slug, published, published_ja, body_html, body_html_ja FROM works').all();
  const notes = db.prepare('SELECT slug, published, published_ja, body_html, body_html_ja FROM notes').all();

  let generatedCount = 0;
  for (const w of works) {
    for (const [locale, isPublished] of [
      ['en', w.published === 1 && Boolean(w.body_html)],
      ['ja', w.published === 1 && w.published_ja === 1 && Boolean(w.body_html_ja)],
    ]) {
      const filePath = resolve(rootDir, 'dist/assets/og', locale, 'works', `${w.slug}.png`);
      if (isPublished) {
        assert.ok(existsSync(filePath), `Expected generated OG PNG for ${locale}/works/${w.slug}`);
        const dims = readPngDimensions(filePath);
        assert.equal(dims.width, 1200);
        assert.equal(dims.height, 630);
        generatedCount += 1;
      } else {
        assert.equal(existsSync(filePath), false, `Unpublished work ${locale}/works/${w.slug} must not have an OG PNG`);
      }
    }
  }

  for (const n of notes) {
    for (const [locale, isPublished] of [
      ['en', n.published === 1 && Boolean(n.body_html)],
      ['ja', n.published === 1 && n.published_ja === 1 && Boolean(n.body_html_ja)],
    ]) {
      const filePath = resolve(rootDir, 'dist/assets/og', locale, 'notes', `${n.slug}.png`);
      if (isPublished) {
        assert.ok(existsSync(filePath), `Expected generated OG PNG for ${locale}/notes/${n.slug}`);
        const dims = readPngDimensions(filePath);
        assert.equal(dims.width, 1200);
        assert.equal(dims.height, 630);
        generatedCount += 1;
      } else {
        assert.equal(existsSync(filePath), false, `Unpublished note ${locale}/notes/${n.slug} must not have an OG PNG`);
      }
    }
  }

  assert.equal(generatedCount, 38);
});

test('all 38 Work and Note SSR pages emit localized absolute OG/Twitter social tags, 1200x630 dimensions, and keep visible thumbnails intact', async () => {
  const db = createMigratedDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const publishedWorks = db
    .prepare('SELECT slug, title, title_ja, thumbnail_path FROM works WHERE published = 1 ORDER BY sort_order, id')
    .all();
  const publishedNotes = db
    .prepare('SELECT slug, title, title_ja FROM notes WHERE published = 1 ORDER BY published_date DESC, sort_order, id DESC')
    .all();

  assert.equal(publishedWorks.length, 7);
  assert.equal(publishedNotes.length, 12);

  for (const work of publishedWorks) {
    for (const locale of ['en', 'ja']) {
      const pagePath = locale === 'ja' ? `/ja/works/${work.slug}` : `/works/${work.slug}`;
      const expectedImage = `https://takumaru.dev/og/${locale}/works/${work.slug}.png`;
      const res = await workerApp.fetch(new Request(`https://takumaru.dev${pagePath}`), env);
      assert.equal(res.status, 200);
      const html = await res.text();

      assert.equal(getMetaAttr(html, 'property', 'og:image'), expectedImage);
      assert.equal(getMetaAttr(html, 'property', 'og:image:width'), '1200');
      assert.equal(getMetaAttr(html, 'property', 'og:image:height'), '630');
      assert.equal(getMetaAttr(html, 'name', 'twitter:card'), 'summary_large_image');
      assert.equal(getMetaAttr(html, 'name', 'twitter:image'), expectedImage);

      const ogAlt = getMetaAttr(html, 'property', 'og:image:alt');
      const twAlt = getMetaAttr(html, 'name', 'twitter:image:alt');
      assert.ok(ogAlt && ogAlt.includes(locale === 'ja' ? work.title_ja : work.title));
      assert.equal(twAlt, ogAlt);
      assert.ok(html.includes(`"image":["${expectedImage}"]`));

      if (work.thumbnail_path) {
        assert.ok(html.includes(`href="${work.thumbnail_path}"`), `${pagePath} should keep preload thumbnail intact`);
        assert.ok(html.includes(`src="${work.thumbnail_path}"`), `${pagePath} should keep visible thumbnail <img> intact`);
      }
    }
  }

  for (const note of publishedNotes) {
    for (const locale of ['en', 'ja']) {
      const pagePath = locale === 'ja' ? `/ja/notes/${note.slug}` : `/notes/${note.slug}`;
      const expectedImage = `https://takumaru.dev/og/${locale}/notes/${note.slug}.png`;
      const res = await workerApp.fetch(new Request(`https://takumaru.dev${pagePath}`), env);
      assert.equal(res.status, 200);
      const html = await res.text();

      assert.equal(getMetaAttr(html, 'property', 'og:image'), expectedImage);
      assert.equal(getMetaAttr(html, 'property', 'og:image:width'), '1200');
      assert.equal(getMetaAttr(html, 'property', 'og:image:height'), '630');
      assert.equal(getMetaAttr(html, 'name', 'twitter:card'), 'summary_large_image');
      assert.equal(getMetaAttr(html, 'name', 'twitter:image'), expectedImage);

      const ogAlt = getMetaAttr(html, 'property', 'og:image:alt');
      const twAlt = getMetaAttr(html, 'name', 'twitter:image:alt');
      assert.ok(ogAlt && ogAlt.includes(locale === 'ja' ? note.title_ja : note.title));
      assert.equal(twAlt, ogAlt);
      assert.ok(html.includes(`"image":["${expectedImage}"]`));
    }
  }
});

test('unrelated routes keep existing OG images and thumbnails intact while nonexistent/unpublished slugs return safe 404s', async () => {
  const db = createMigratedDb();
  const env = { DB: wrapSqliteAsD1(db) };

  for (const [homePath, expectedImg] of [
    ['/', 'https://takumaru.dev/background.webp'],
    ['/ja', 'https://takumaru.dev/background.webp'],
    ['/notes/topics/developer-tools', 'https://takumaru.dev/thumbnails/takumaru-dev.webp'],
    ['/ja/notes/topics/developer-tools', 'https://takumaru.dev/thumbnails/takumaru-dev.webp'],
  ]) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${homePath}`), env);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.equal(getMetaAttr(html, 'property', 'og:image'), expectedImg);
    assert.equal(getMetaAttr(html, 'name', 'twitter:image'), expectedImg);
  }

  for (const badPath of [
    '/works/does-not-exist',
    '/ja/works/does-not-exist',
    '/works/project-1',
    '/ja/works/project-1',
    '/notes/one-image-two-windows',
    '/ja/notes/one-image-two-windows',
    '/notes/does-not-exist',
    '/og/en/works/project-1.png',
    '/og/en/notes/does-not-exist.png',
    '/og/en/works/takumaru-dev.png/',
  ]) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${badPath}`), env);
    assert.equal(res.status, 404, `${badPath} should return 404`);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const html = await res.text();
    assert.equal(getMetaAttr(html, 'property', 'og:image'), null);
    assert.equal(getMetaAttr(html, 'name', 'twitter:image'), null);
  }

  const unsafeSeo = seoMod.resolveSeoMetadata({
    lang: 'en',
    pageType: 'work',
    canonicalPath: '/works/test',
    imagePath: 'https://evil.example/card.png',
    imageWidth: 1200,
    imageHeight: 630,
  });
  assert.equal(unsafeSeo.imageUrl, 'https://takumaru.dev/thumbnails/takumaru-dev.webp');
  assert.equal(unsafeSeo.imageWidth, 960);
  assert.equal(unsafeSeo.imageHeight, 480);
});

test('scripts/check-seo.mjs verifies all 38 generated OG images and pages end-to-end', async () => {
  const db = createMigratedDb();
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

    const ogAssets = report.info.checkedAssets.filter((p) => p.startsWith('/og/'));
    assert.equal(ogAssets.length, 38);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});
