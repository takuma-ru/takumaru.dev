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
import { createFixtureDatabase } from './helpers/d1-fixtures.mjs';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function createDb() {
  return createFixtureDatabase(DatabaseSync);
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
  '.png': 'image/png',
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

function extractJsonLdGraph(html) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match, 'Expected JSON-LD script');
  const parsed = JSON.parse(match[1]);
  assert.equal(parsed['@context'], 'https://schema.org');
  assert.ok(Array.isArray(parsed['@graph']));
  return parsed['@graph'];
}

function extractMetaContent(html, attrName, attrValue) {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<meta\\b[^>]*${attrName}="${escaped}"[^>]*content="([^"]*)"`, 'i');
  return html.match(re)?.[1] ?? null;
}

function extractTitle(html) {
  return html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? null;
}

let tempDir;
let workerApp;
let seoMod;
let honoMod;

before(async () => {
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-seo-identity-test-'));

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
  honoMod = await import(pathToFileURL(require.resolve('hono', { paths: [rootDir] })).href);
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('EN and JA homepages preserve takuma-ru primary ID, expose readings and Zenn in Elsewhere, and emit aligned ProfilePage/Person JSON-LD', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const expectedByLocale = [
    {
      locale: 'en',
      path: '/',
      expectedTitle: 'takuma-ru (takumaru) — Vue &amp; TypeScript Frontend Engineer',
      expectedPlainTitle: 'takuma-ru (takumaru) — Vue & TypeScript Frontend Engineer',
      expectedUrl: 'https://takumaru.dev/',
      expectedIntroPlain: 'I’m takuma-ru (takumaru / たくまる), a frontend specialist at teamLab since 2023. I lead frontend work on client projects from requirements through release.',
    },
    {
      locale: 'ja',
      path: '/ja',
      expectedTitle: 'takuma-ru（takumaru・たくまる）— Vue・TypeScript フロントエンドエンジニア',
      expectedPlainTitle: 'takuma-ru（takumaru・たくまる）— Vue・TypeScript フロントエンドエンジニア',
      expectedUrl: 'https://takumaru.dev/ja',
      expectedIntroPlain: 'takuma-ru（takumaru・たくまる）は、Vue.js と TypeScript を中心に開発するフロントエンドエンジニアです。2023 年からチームラボのフロントエンドスペシャリストとして、クライアント案件の要件定義やフロントエンドリードを担当しています。',
    },
  ];

  for (const item of expectedByLocale) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${item.path}`), env);
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.equal(extractTitle(html), item.expectedTitle);
    assert.equal(extractMetaContent(html, 'property', 'og:title'), item.expectedTitle);
    assert.equal(extractMetaContent(html, 'name', 'twitter:title'), item.expectedTitle);

    const leadRaw = html.match(/<p class="about-lead">([\s\S]*?)<\/p>/)?.[1] ?? '';
    assert.ok(leadRaw.includes('<span class="nowrap">takuma-ru</span>'));
    assert.equal(leadRaw.replace(/<[^>]+>/g, ''), item.expectedIntroPlain);

    const footer = html.match(/<footer class="site-footer">([\s\S]*?)<\/footer>/)?.[1] ?? '';
    assert.match(
      footer,
      /<a class="work-link" href="https:\/\/bsky\.app\/profile\/did:plc:2ytfpmwfmxrkryssvrbpvhzx"[^>]*\brel="me noopener noreferrer"[^>]*>Bluesky<\/a>/
    );
    assert.doesNotMatch(footer, /takuma-ru\.bsky\.social/);
    assert.match(
      footer,
      /<a class="work-link" href="https:\/\/zenn\.dev\/takumaru"[^>]*\brel="me noopener noreferrer"[^>]*>Zenn \(@takumaru\)<\/a>/
    );

    const graph = extractJsonLdGraph(html);
    const website = graph.find((node) => node['@type'] === 'WebSite');
    assert.ok(website);
    assert.equal(website['@id'], 'https://takumaru.dev/#website');
    assert.equal(website.name, 'takuma-ru');
    assert.deepEqual(website.alternateName, ['takumaru', 'takumaru.dev']);
    assert.equal(website.inLanguage, item.locale);

    const profilePage = graph.find((node) => node['@type'] === 'ProfilePage');
    assert.ok(profilePage);
    assert.equal(profilePage.name, item.expectedPlainTitle);
    assert.equal(profilePage.url, item.expectedUrl);
    assert.equal(profilePage.inLanguage, item.locale);

    const person = profilePage.mainEntity;
    assert.ok(person);
    assert.equal(person['@type'], 'Person');
    assert.equal(person['@id'], 'https://takumaru.dev/#person');
    assert.equal(person.name, 'takuma-ru');
    assert.deepEqual(person.alternateName, ['takumaru', 'たくまる']);
    assert.equal(person.url, item.expectedUrl);
    assert.deepEqual(person.sameAs, [
      'https://github.com/takuma-ru',
      'https://bsky.app/profile/did:plc:2ytfpmwfmxrkryssvrbpvhzx',
      'https://twitter.com/takumaru_2222',
      'https://zenn.dev/takumaru',
    ]);
  }
});

test('localized About and Activity pages emit profile/crawl metadata and only show public D1 summaries', async () => {
  const db = createDb();
  db.exec(`
    UPDATE notes SET published = 0 WHERE slug = 'fixture-note-beta';
    UPDATE notes SET publish_at = '2099-01-01T00:00:00Z', publish_at_ja = '2099-01-01T00:00:00Z' WHERE slug = 'fixture-note-gamma';
    UPDATE notes SET deleted_at = '2026-01-05 00:00:00' WHERE slug = 'fixture-note-delta';
  `);
  const env = { DB: wrapSqliteAsD1(db) };

  for (const [locale, aboutPath, activityPath, aboutUrl, activityUrl] of [
    ['en', '/about', '/activity', 'https://takumaru.dev/about', 'https://takumaru.dev/activity'],
    ['ja', '/ja/about', '/ja/activity', 'https://takumaru.dev/ja/about', 'https://takumaru.dev/ja/activity'],
  ]) {
    const aboutResponse = await workerApp.fetch(new Request(`https://takumaru.dev${aboutPath}`), env);
    assert.equal(aboutResponse.status, 200);
    const aboutHtml = await aboutResponse.text();
    assert.equal(extractMetaContent(aboutHtml, 'property', 'og:url'), aboutUrl);
    assert.match(aboutHtml, new RegExp(`rel="canonical" href="${aboutUrl.replaceAll('/', '\\/')}"`));
    assert.match(aboutHtml, /hreflang="en"/);
    assert.match(aboutHtml, /hreflang="ja"/);
    assert.match(aboutHtml, /speakerdeck\.com|github\.com\/takuma-ru\/auto-story-generator/);
    const profileGraph = extractJsonLdGraph(aboutHtml);
    const profile = profileGraph.find((node) => node['@type'] === 'ProfilePage');
    assert.ok(profile);
    assert.equal(profile.url, aboutUrl);
    assert.equal(profile.inLanguage, locale);
    assert.equal(profile.mainEntity['@id'], 'https://takumaru.dev/#person');
    assert.equal(profile.mainEntity.url, aboutUrl);

    const activityResponse = await workerApp.fetch(new Request(`https://takumaru.dev${activityPath}`), env);
    assert.equal(activityResponse.status, 200);
    const activityHtml = await activityResponse.text();
    assert.equal(extractMetaContent(activityHtml, 'property', 'og:url'), activityUrl);
    assert.match(activityHtml, /rel="canonical"/);
    assert.match(activityHtml, /hreflang="en"/);
    assert.match(activityHtml, /hreflang="ja"/);
    assert.match(activityHtml, locale === 'ja' ? /テスト用の制作実績/ : /Fixture portfolio work/);
    assert.match(activityHtml, locale === 'ja' ? /テスト用ノート A/ : /Fixture note alpha/);
    assert.match(activityHtml, locale === 'ja' ? /ローカル環境で一覧と詳細の表示を確認するための合成テスト用要約です。/ : /Synthetic note summary for local tests/);
    assert.doesNotMatch(activityHtml, /fixture-note-(?:beta|gamma|delta)/);
    assert.match(activityHtml, /enum よ、さようなら/);
    assert.match(activityHtml, /https:\/\/speakerdeck\.com\/teamlab\/tskaigi-goodbye-enum/);
    assert.ok(extractJsonLdGraph(activityHtml).some((node) => node['@type'] === 'CollectionPage'));
  }

  const sitemap = await (await workerApp.fetch(new Request('https://takumaru.dev/sitemap.xml'), env)).text();
  for (const path of ['/about', '/ja/about', '/activity', '/ja/activity']) {
    assert.match(sitemap, new RegExp(`https://takumaru\\.dev${path.replaceAll('/', '\\/')}`));
  }
});

test('About pages use canonical takuma-ru in Japanese heading, breadcrumb, metadata, and JSON-LD without repeating handle in JA title', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const cases = [
    {
      path: '/about',
      expectedHeading: 'About takuma-ru',
      expectedTitle: 'About takuma-ru — takuma-ru',
      expectedBreadcrumbs: [
        { name: 'Home', item: 'https://takumaru.dev/' },
        { name: 'About takuma-ru', item: 'https://takumaru.dev/about' },
      ],
    },
    {
      path: '/ja/about',
      expectedHeading: 'takuma-ru について',
      expectedTitle: 'takuma-ru について',
      expectedBreadcrumbs: [
        { name: 'Home', item: 'https://takumaru.dev/' },
        { name: '日本語', item: 'https://takumaru.dev/ja' },
        { name: 'takuma-ru について', item: 'https://takumaru.dev/ja/about' },
      ],
    },
  ];

  for (const item of cases) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${item.path}`), env);
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.match(html, new RegExp(`<h1[^>]*>${item.expectedHeading}<\\/h1>`));
    assert.match(html, new RegExp(`<nav class="breadcrumb"[\\s\\S]*?<span aria-current="page">${item.expectedHeading}<\\/span>`));

    assert.equal(extractTitle(html), item.expectedTitle);
    assert.equal(extractMetaContent(html, 'property', 'og:title'), item.expectedTitle);
    assert.equal(extractMetaContent(html, 'name', 'twitter:title'), item.expectedTitle);

    if (item.path === '/ja/about') {
      assert.doesNotMatch(html, /たくまるについて/);
      assert.equal(extractTitle(html).match(/takuma-ru/g)?.length ?? 0, 1);
    }

    const graph = extractJsonLdGraph(html);
    const profilePage = graph.find((node) => node['@type'] === 'ProfilePage');
    assert.ok(profilePage);
    assert.equal(profilePage.name, item.expectedTitle);
    assert.equal(profilePage.mainEntity.name, 'takuma-ru');
    assert.deepEqual(profilePage.mainEntity.alternateName, ['takumaru', 'たくまる']);

    const breadcrumbList = graph.find((node) => node['@type'] === 'BreadcrumbList');
    assert.ok(breadcrumbList);
    assert.deepEqual(
      breadcrumbList.itemListElement.map((entry) => ({ name: entry.name, item: entry.item })),
      item.expectedBreadcrumbs
    );
  }
});

test('EN and JA homepages restore the full About profile and hide unavailable project links', async () => {
  const db = createDb();
  db.exec(`
    UPDATE works SET deleted_at = '2026-12-01 00:00:00' WHERE slug = 'vue-swipe-modal';
    UPDATE works SET publish_at = '2099-01-01T00:00:00Z', publish_at_ja = '2099-01-01T00:00:00Z' WHERE slug = 'auto-story-generator';
    UPDATE works SET published_en = 0, published_ja = 0 WHERE slug = 'rlse-ts';
  `);
  const env = { DB: wrapSqliteAsD1(db) };

  for (const [path, locale, profilePath, activityPath, expectedSummary, expectedExperience, expectedIndependent] of [
    ['/', 'en', '/about', '/activity', 'Professional summary', 'Work experience', 'Independent work'],
    ['/ja', 'ja', '/ja/about', '/ja/activity', 'Professional summary', 'Work experience', 'Independent work'],
  ]) {
    const response = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    assert.equal(response.status, 200);
    const html = await response.text();
    const aboutStart = html.indexOf('<section id="about"');
    const skillsStart = html.indexOf('<section class="editorial" id="skills"', aboutStart);
    assert.ok(aboutStart >= 0 && skillsStart > aboutStart, `${path} should render About before Skills`);
    const aboutHtml = html.slice(aboutStart, skillsStart);

    assert.match(aboutHtml, /<p class="about-lead">/);
    assert.match(aboutHtml, new RegExp(`<a href="${profilePath}" class="button button-accent">${locale === 'ja' ? 'プロフィールを見る' : 'Read the full profile'}<\\/a>`));
    assert.match(aboutHtml, new RegExp(`<a class="work-link" href="${activityPath}">${locale === 'ja' ? '公開した制作物と記事を見る' : 'Browse published work and writing'}<\\/a>`));
    assert.ok(aboutHtml.indexOf(`href="${profilePath}"`) < aboutHtml.indexOf(`href="${activityPath}"`));
    assert.match(aboutHtml, new RegExp(`<h3 id="professional-summary-heading"[^>]*>${expectedSummary}<\\/h3>`));
    assert.match(aboutHtml, new RegExp(`<h3 id="work-experience-heading"[^>]*>${expectedExperience}<\\/h3>`));
    assert.match(aboutHtml, /<div class="experience-timeline">[\s\S]*?<time datetime="2023-04">/);
    assert.match(aboutHtml, new RegExp(`<h3 id="independent-work-heading"[^>]*>${expectedIndependent}<\\/h3>`));
    assert.doesNotMatch(aboutHtml, /href="(?:\/ja)?\/works\/(?:vue-swipe-modal|auto-story-generator|rlse-ts)"/);
    assert.match(aboutHtml, /reading W3C APG accordion accessibility requirements for React|W3C APG を踏まえた React アクセシビリティ準拠アコーディオンの実装解説/);
  }

  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
  assert.match(styles, /#about \.about-lead\s*\{[^}]*font-size:\s*16px;[^}]*line-height:\s*24px;/);
  assert.match(styles, /\.experience-timeline\s*\{[^}]*position:\s*relative;/);
});

test('All routes emit natural titles and BlogPosting reuses truthful author, dates, keywords, articleSection, language, image, and mainEntityOfPage', async () => {
  const db = createDb();
  db.exec(
    "UPDATE notes SET updated_at = '2026-01-03 10:20:30' WHERE slug = 'fixture-note-alpha';"
  );
  const env = { DB: wrapSqliteAsD1(db) };

  const titleCases = [
    ['/works', 'Works — takuma-ru'],
    ['/ja/works', '制作実績 — takuma-ru'],
    ['/notes', 'Notes — takuma-ru'],
    ['/ja/notes', 'ノート — takuma-ru'],
    ['/notes/topics/fixture-topic', 'Fixture topic — Notes — takuma-ru'],
    ['/ja/notes/topics/fixture-topic', 'テスト用トピック — ノート — takuma-ru'],
    ['/works/fixture-work-portfolio', 'Fixture portfolio work — Fixture discipline — takuma-ru'],
    ['/ja/works/fixture-work-portfolio', 'テスト用の制作実績 — テスト用分野 — takuma-ru'],
    ['/notes/fixture-note-alpha', 'Fixture note alpha — takuma-ru'],
    ['/ja/notes/fixture-note-alpha', 'テスト用ノート A — takuma-ru'],
    ['/missing-route', 'Not found — takuma-ru'],
    ['/ja/missing-route', 'ページが見つかりません — takuma-ru'],
  ];

  for (const [path, expectedTitle] of titleCases) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    const html = await res.text();
    assert.equal(extractTitle(html), expectedTitle, `Title mismatch on ${path}`);
  }

  for (const noteCase of [
    {
      locale: 'en',
      path: '/notes/fixture-note-alpha',
      expectedUrl: 'https://takumaru.dev/notes/fixture-note-alpha',
      expectedAuthorUrl: 'https://takumaru.dev/about',
      expectedHeadline: 'Fixture note alpha',
      expectedSection: 'Fixture topic',
      expectedKeywords: ['Fixture topic'],
      expectedImage: 'https://takumaru.dev/og/en/notes/fixture-note-alpha.png',
    },
    {
      locale: 'ja',
      path: '/ja/notes/fixture-note-alpha',
      expectedUrl: 'https://takumaru.dev/ja/notes/fixture-note-alpha',
      expectedAuthorUrl: 'https://takumaru.dev/ja/about',
      expectedHeadline: 'テスト用ノート A',
      expectedSection: 'テスト用トピック',
      expectedKeywords: ['テスト用トピック'],
      expectedImage: 'https://takumaru.dev/og/ja/notes/fixture-note-alpha.png',
    },
  ]) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${noteCase.path}`), env);
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.equal(extractMetaContent(html, 'property', 'article:author'), noteCase.expectedAuthorUrl);
    assert.equal(extractMetaContent(html, 'property', 'article:published_time'), '2026-01-02');
    assert.equal(extractMetaContent(html, 'property', 'article:modified_time'), '2026-01-03T10:20:30Z');

    const graph = extractJsonLdGraph(html);
    const blogPosting = graph.find((node) => node['@type'] === 'BlogPosting');
    assert.ok(blogPosting, `${noteCase.path} should emit BlogPosting`);
    assert.equal(blogPosting['@id'], `${noteCase.expectedUrl}#article`);
    assert.equal(blogPosting.url, noteCase.expectedUrl);
    assert.deepEqual(blogPosting.mainEntityOfPage, {
      '@type': 'WebPage',
      '@id': noteCase.expectedUrl,
    });
    assert.equal(blogPosting.headline, noteCase.expectedHeadline);
    assert.equal(blogPosting.inLanguage, noteCase.locale);
    assert.equal(blogPosting.datePublished, '2026-01-02');
    assert.equal(blogPosting.dateModified, '2026-01-03T10:20:30Z');
    assert.equal(blogPosting.articleSection, noteCase.expectedSection);
    assert.deepEqual(blogPosting.keywords, noteCase.expectedKeywords);
    assert.deepEqual(blogPosting.image, [noteCase.expectedImage]);

    assert.equal(blogPosting.author['@type'], 'Person');
    assert.equal(blogPosting.author['@id'], 'https://takumaru.dev/#person');
    assert.equal(blogPosting.author.name, 'takuma-ru');
    assert.deepEqual(blogPosting.author.alternateName, ['takumaru', 'たくまる']);
    assert.equal(blogPosting.author.url, noteCase.expectedAuthorUrl);
    assert.deepEqual(blogPosting.author.sameAs, [
      'https://github.com/takuma-ru',
      'https://bsky.app/profile/did:plc:2ytfpmwfmxrkryssvrbpvhzx',
      'https://twitter.com/takumaru_2222',
      'https://zenn.dev/takumaru',
    ]);
    assert.equal(blogPosting.publisher['@id'], 'https://takumaru.dev/#person');
    assert.equal(blogPosting.publisher.url, noteCase.expectedAuthorUrl);
  }

  // Verify draft, future-scheduled, and soft-deleted notes stay excluded from routes and sitemap.
  db.exec(`
    UPDATE notes SET published = 0 WHERE slug = 'fixture-note-beta';
    UPDATE notes SET publish_at = '2099-01-01T00:00:00Z', publish_at_ja = '2099-01-01T00:00:00Z' WHERE slug = 'fixture-note-gamma';
    UPDATE notes SET deleted_at = '2026-01-05 00:00:00' WHERE slug = 'fixture-note-delta';
  `);
  for (const hidden of [
    '/notes/fixture-note-beta',
    '/ja/notes/fixture-note-beta',
    '/notes/fixture-note-gamma',
    '/ja/notes/fixture-note-gamma',
    '/notes/fixture-note-delta',
    '/ja/notes/fixture-note-delta',
  ]) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${hidden}`), env);
    assert.equal(res.status, 404, `${hidden} should stay excluded`);
  }
  const sitemapXml = await (await workerApp.fetch(new Request('https://takumaru.dev/sitemap.xml'), env)).text();
  assert.doesNotMatch(sitemapXml, /fixture-note-(?:beta|gamma|delta)/);
});

test('Works with identical EN/JA titles stay distinct via localized discipline or category fallback', async () => {
  const db = createDb();
  db.exec(`
    UPDATE works
    SET title = 'vue-swipe-modal', title_ja = 'vue-swipe-modal',
        discipline = 'Vue library', discipline_ja = 'Vue ライブラリ'
    WHERE slug = 'vue-swipe-modal';
    UPDATE works
    SET title = 'rlse-ts', title_ja = 'rlse-ts',
        discipline = NULL, discipline_ja = NULL
    WHERE slug = 'rlse-ts';
  `);
  const env = { DB: wrapSqliteAsD1(db) };

  const enLibraryHtml = await (
    await workerApp.fetch(new Request('https://takumaru.dev/works/vue-swipe-modal'), env)
  ).text();
  const jaLibraryHtml = await (
    await workerApp.fetch(new Request('https://takumaru.dev/ja/works/vue-swipe-modal'), env)
  ).text();
  assert.equal(extractTitle(enLibraryHtml), 'vue-swipe-modal — Vue library — takuma-ru');
  assert.equal(extractTitle(jaLibraryHtml), 'vue-swipe-modal — Vue ライブラリ — takuma-ru');

  const enFallbackHtml = await (
    await workerApp.fetch(new Request('https://takumaru.dev/works/rlse-ts'), env)
  ).text();
  const jaFallbackHtml = await (
    await workerApp.fetch(new Request('https://takumaru.dev/ja/works/rlse-ts'), env)
  ).text();
  assert.equal(extractTitle(enFallbackHtml), 'rlse-ts — Works — takuma-ru');
  assert.equal(extractTitle(jaFallbackHtml), 'rlse-ts — 制作実績 — takuma-ru');
});

test('resolveSeoMetadata preserves brand suffixes on long titles and rejects invalid dates truthfully', () => {
  const longNoteTitle = 'A'.repeat(65);
  const resolvedTitle = seoMod.resolveSeoMetadata({
    lang: 'en',
    pageType: 'note',
    canonicalPath: '/notes/long-title',
    title: `${longNoteTitle} — takuma-ru`,
    headline: longNoteTitle,
    publishedTime: '2026-02-31',
    modifiedTime: '2026-02-28T12:00:00Z',
    keywords: ['TypeScript', 'typescript', '  Vue  ', ''],
  });

  assert.ok(resolvedTitle.title.length <= seoMod.MAX_TITLE_LENGTH);
  assert.ok(resolvedTitle.title.endsWith(' — takuma-ru'));
  assert.equal(resolvedTitle.publishedTime, null);
  assert.equal(resolvedTitle.modifiedTime, '2026-02-28T12:00:00Z');

  const graph = JSON.parse(resolvedTitle.jsonLdScript)['@graph'];
  const post = graph.find((node) => node['@type'] === 'BlogPosting');
  assert.equal(post.datePublished, undefined);
  assert.equal(post.dateModified, '2026-02-28T12:00:00Z');
  assert.deepEqual(post.keywords, ['TypeScript', 'Vue']);
  assert.equal(post.articleSection, 'TypeScript');
  assert.equal(post.image, undefined);
});

test('scripts/check-seo.mjs --require-structured-data passes on real SSR worker and catches missing identity/BlogPosting fields', async () => {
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
        '--require-structured-data',
        '--json',
      ],
      { cwd: rootDir }
    );
    const report = JSON.parse(stdout);
    assert.equal(report.ok, true);
    assert.deepEqual(report.failures, []);
    assert.deepEqual(report.warnings, []);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }

  const badApp = new honoMod.Hono();
  badApp.get('/robots.txt', (c) =>
    c.text('User-agent: *\nAllow: /\nSitemap: https://takumaru.dev/sitemap.xml\n', 200)
  );
  badApp.get('/sitemap.xml', (c) =>
    c.body(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://takumaru.dev/</loc></url></urlset>',
      200,
      { 'Content-Type': 'application/xml; charset=utf-8' }
    )
  );
  badApp.get('/', (c) =>
    c.html(
      '<!DOCTYPE html><html lang="en"><head><title>Home</title><meta name="description" content="Desc"><link rel="canonical" href="https://takumaru.dev/"></head><body></body></html>'
    )
  );
  badApp.get('/vt-gate.css', (c) => c.body('', 200, { 'Content-Type': 'text/css' }));
  badApp.notFound((c) => c.html('<h1>404</h1>', 404));

  const badServer = await new Promise((resolveServer) => {
    const s = http.createServer(async (req, res) => {
      const webRes = await badApp.fetch(new Request(`http://127.0.0.1${req.url || '/'}`));
      res.statusCode = webRes.status;
      webRes.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await webRes.arrayBuffer()));
    });
    s.listen(0, '127.0.0.1', () => {
      resolveServer({ server: s, baseUrl: `http://127.0.0.1:${s.address().port}` });
    });
  });

  try {
    await assert.rejects(
      execFileAsync(process.execPath, [
        resolve(rootDir, 'scripts/check-seo.mjs'),
        '--base-url',
        badServer.baseUrl,
        '--canonical-origin',
        'https://takumaru.dev',
        '--require-structured-data',
        '--json',
      ]),
      (err) => {
        const report = JSON.parse(err.stdout);
        assert.equal(report.ok, false);
        assert.ok(report.failures.some((f) => f.includes('application/ld+json')));
        return true;
      }
    );
  } finally {
    await new Promise((resolveClose) => badServer.server.close(resolveClose));
  }
});

test('GET /.well-known/atproto-did returns exact plain-text DID with sensible cache and no unintended redirects', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };
  const expectedDid = 'did:plc:2ytfpmwfmxrkryssvrbpvhzx';

  const res = await workerApp.fetch(new Request('https://takumaru.dev/.well-known/atproto-did'), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('location'), null);
  assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await res.text(), expectedDid);

  const headRes = await workerApp.fetch(
    new Request('https://takumaru.dev/.well-known/atproto-did', { method: 'HEAD' }),
    env
  );
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get('location'), null);
  assert.equal(headRes.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(headRes.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(await headRes.text(), '');

  const proxiedRes = await workerApp.fetch(
    new Request('http://takumaru.dev/.well-known/atproto-did', {
      headers: { 'cf-visitor': '{"scheme":"https"}' },
    }),
    env
  );
  assert.equal(proxiedRes.status, 200);
  assert.equal(proxiedRes.headers.get('location'), null);
  assert.equal(await proxiedRes.text(), expectedDid);

  const trailingSlashRes = await workerApp.fetch(
    new Request('https://takumaru.dev/.well-known/atproto-did/'),
    env
  );
  assert.equal(trailingSlashRes.status, 404);
  assert.equal(trailingSlashRes.headers.get('location'), null);
  assert.equal(trailingSlashRes.headers.get('cache-control'), 'no-store');

  const postRes = await workerApp.fetch(
    new Request('https://takumaru.dev/.well-known/atproto-did', { method: 'POST' }),
    env
  );
  assert.equal(postRes.status, 404);
  assert.equal(postRes.headers.get('location'), null);

  const { server, baseUrl } = await startWorkerTestServer(workerApp, db);
  try {
    const httpRes = await fetch(`${baseUrl}/.well-known/atproto-did`, { redirect: 'manual' });
    assert.equal(httpRes.status, 200);
    assert.equal(httpRes.headers.get('location'), null);
    assert.equal(httpRes.headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(httpRes.headers.get('cache-control'), 'public, max-age=300');
    assert.equal(httpRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await httpRes.text(), expectedDid);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});
