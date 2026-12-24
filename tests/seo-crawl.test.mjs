import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let tempDir;
let crawlMod;
let Hono;

function createMockDb({ works = [], notes = [] } = {}) {
  return {
    prepare(sql) {
      return {
        async all() {
          if (sql.includes('FROM works')) {
            return { results: works };
          }
          if (sql.includes('FROM notes')) {
            return { results: notes };
          }
          return { results: [] };
        },
      };
    },
    async batch(statements) {
      return Promise.all(statements.map((stmt) => stmt.all()));
    },
  };
}

function startNodeServer(handler) {
  return new Promise((resolveServer) => {
    const server = http.createServer(async (req, res) => {
      try {
        const host = req.headers.host || '127.0.0.1';
        const url = `http://${host}${req.url || '/'}`;
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (Array.isArray(v)) {
            for (const item of v) headers.append(k, item);
          } else if (v !== undefined) {
            headers.set(k, v);
          }
        }
        const webReq = new Request(url, { method: req.method, headers });
        const webRes = await handler(webReq);
        res.statusCode = webRes.status;
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.end(buf);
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

before(async () => {
  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = await mkdtemp(join(tmpdir(), 'takumaru-seo-crawl-test-'));

  await esbuild.build({
    entryPoints: [resolve(rootDir, 'src/lib/crawl.ts')],
    outfile: join(tempDir, 'crawl.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
  });

  crawlMod = require(join(tempDir, 'crawl.cjs'));
  const honoMod = await import(pathToFileURL(require.resolve('hono', { paths: [rootDir] })).href);
  Hono = honoMod.Hono;
});

after(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('resolveCanonicalRedirectUrl handles production host/scheme, trailing slashes, queries, and exclusions', () => {
  const { resolveCanonicalRedirectUrl } = crawlMod;

  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://takumaru.dev/')),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('http://takumaru.dev/works/fixture-work-portfolio/?ref=top')),
    'https://takumaru.dev/works/fixture-work-portfolio?ref=top'
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://www.takumaru.dev/ja/?utm=1')),
    'https://takumaru.dev/ja?utm=1'
  );
  assert.equal(
    resolveCanonicalRedirectUrl(
      new Request('http://takumaru.dev/ja', {
        headers: { 'cf-visitor': '{"scheme":"https"}' },
      })
    ),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('http://127.0.0.1:8787/')),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('http://127.0.0.1:8787/ja/?q=1')),
    'http://127.0.0.1:8787/ja?q=1'
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://takumaru.dev/works/takumaru.dev/')),
    'https://takumaru.dev/works/takumaru.dev'
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://takumaru.dev/vt-gate.css')),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://takumaru.dev/robots.txt/')),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://takumaru.dev/sitemap.xml/')),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://takumaru.dev/.well-known/atproto-did')),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://takumaru.dev/.well-known/atproto-did/')),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(
      new Request('http://takumaru.dev/.well-known/atproto-did', {
        headers: { 'cf-visitor': '{"scheme":"https"}' },
      })
    ),
    null
  );
  assert.equal(
    resolveCanonicalRedirectUrl(new Request('https://takumaru.dev/works/foo/', { method: 'POST' })),
    null
  );
});

test('buildCanonicalAndAlternateLinks emits self canonical and reciprocal en/ja with English x-default', () => {
  const { buildCanonicalAndAlternateLinks } = crawlMod;

  const bilingualEn = buildCanonicalAndAlternateLinks({
    currentPath: '/',
    locale: 'en',
    equivalentPaths: { en: '/', ja: '/ja' },
  });
  assert.equal(bilingualEn.canonical, 'https://takumaru.dev/');
  assert.deepEqual(bilingualEn.alternates, [
    { hreflang: 'en', href: 'https://takumaru.dev/' },
    { hreflang: 'ja', href: 'https://takumaru.dev/ja' },
    { hreflang: 'x-default', href: 'https://takumaru.dev/' },
  ]);

  const bilingualJa = buildCanonicalAndAlternateLinks({
    currentPath: '/ja/works/fixture-work-portfolio/',
    locale: 'ja',
    equivalentPaths: { en: '/works/fixture-work-portfolio', ja: '/ja/works/fixture-work-portfolio' },
  });
  assert.equal(bilingualJa.canonical, 'https://takumaru.dev/ja/works/fixture-work-portfolio');
  assert.deepEqual(bilingualJa.alternates, [
    { hreflang: 'en', href: 'https://takumaru.dev/works/fixture-work-portfolio' },
    { hreflang: 'ja', href: 'https://takumaru.dev/ja/works/fixture-work-portfolio' },
    { hreflang: 'x-default', href: 'https://takumaru.dev/works/fixture-work-portfolio' },
  ]);

  const englishOnly = buildCanonicalAndAlternateLinks({
    currentPath: '/notes/fixture-note-alpha',
    locale: 'en',
    equivalentPaths: { en: '/notes/fixture-note-alpha' },
  });
  assert.equal(englishOnly.canonical, 'https://takumaru.dev/notes/fixture-note-alpha');
  assert.deepEqual(englishOnly.alternates, []);
});

test('normalizeGenuineLastmod validates real timestamps and refuses fake dates', () => {
  const { normalizeGenuineLastmod } = crawlMod;

  assert.equal(normalizeGenuineLastmod('2026-12-10 09:30:00'), '2026-12-10T09:30:00Z');
  assert.equal(normalizeGenuineLastmod('2026-12-10T09:30:00+09:00'), '2026-12-10T00:30:00Z');
  assert.equal(normalizeGenuineLastmod('2026-12-10'), '2026-12-10');
  assert.equal(normalizeGenuineLastmod('2026-02-31'), undefined);
  assert.equal(normalizeGenuineLastmod('not-a-date'), undefined);
  assert.equal(normalizeGenuineLastmod(''), undefined);
  assert.equal(normalizeGenuineLastmod(null), undefined);
});

test('D1 fallback discovery and sitemap rendering exclude bodyless/unpublished items and never invent lastmod', async () => {
  const { discoverFallbackRouteEntries, renderSitemapXml } = crawlMod;

  const db = createMockDb({
    works: [
      { slug: 'project-1', body_html: null, updated_at: '2026-12-01 00:00:00' },
      { slug: 'unsafe-only', body_html: '<script>alert(1)</script>', updated_at: '2026-12-01 00:00:00' },
      { slug: 'fixture-work-portfolio', body_html: '<p>Synthetic fixture body.</p>', updated_at: '2026-12-10 12:00:00' },
    ],
    notes: [
      { slug: 'fixture-note-alpha', body_html: '<p>Note body</p>', updated_at: '2026-12-08 08:00:00' },
    ],
  });

  const entries = await discoverFallbackRouteEntries(db);
  assert.deepEqual(entries, [
    { path: '/' },
    { path: '/works/fixture-work-portfolio', lastmod: '2026-12-10T12:00:00Z' },
    { path: '/notes/fixture-note-alpha', lastmod: '2026-12-08T08:00:00Z' },
  ]);

  const xml = renderSitemapXml(entries);
  assert.match(xml, /<loc>https:\/\/takumaru\.dev\/<\/loc>/);
  assert.doesNotMatch(xml, /<url>\s*<loc>https:\/\/takumaru\.dev\/<\/loc>\s*<lastmod>/);
  assert.match(xml, /<loc>https:\/\/takumaru\.dev\/works\/fixture-work-portfolio<\/loc>\s*<lastmod>2026-12-10T12:00:00Z<\/lastmod>/);
  assert.match(xml, /<loc>https:\/\/takumaru\.dev\/notes\/fixture-note-alpha<\/loc>/);
  assert.doesNotMatch(xml, /project-1/);
  assert.doesNotMatch(xml, /unsafe-only/);
});

test('registerCrawlRoutes integrates cleanly with Hono and passes scripts/check-seo.mjs end-to-end', async () => {
  const { registerCrawlRoutes } = crawlMod;

  const app = new Hono();
  const routeEntries = [
    { path: '/' },
    { path: '/ja' },
    { path: '/works/fixture-work-portfolio', lastmod: '2026-12-10T12:00:00Z' },
    { path: '/ja/works/fixture-work-portfolio', lastmod: '2026-12-10T12:30:00Z' },
    { path: '/works/en-only-work', lastmod: '2026-12-09T10:00:00Z' },
    { path: '/notes/fixture-note-alpha', lastmod: '2026-12-08T08:00:00Z' },
    { path: '/ja/notes/fixture-note-alpha', lastmod: '2026-12-08T09:00:00Z' },
  ];

  registerCrawlRoutes(app, {
    discoverRoutes: async () => routeEntries,
  });

  function htmlPage({ lang, title, description, canonical, alternates = [], body }) {
    const altTags = alternates
      .map((a) => `<link rel="alternate" hreflang="${a.hreflang}" href="${a.href}">`)
      .join('\n');
    return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${canonical}">
  ${altTags}
  <link rel="icon" href="/favicon.ico">
  <link rel="stylesheet" href="/styles.css">
  <script defer src="/app.js"></script>
</head>
<body>${body}</body>
</html>`;
  }

  app.get('/', (c) =>
    c.html(
      htmlPage({
        lang: 'en',
        title: 'takuma-ru — Portfolio',
        description: 'Portfolio home.',
        canonical: 'https://takumaru.dev/',
        alternates: [
          { hreflang: 'en', href: 'https://takumaru.dev/' },
          { hreflang: 'ja', href: 'https://takumaru.dev/ja' },
          { hreflang: 'x-default', href: 'https://takumaru.dev/' },
        ],
        body: '<a href="/ja">JA</a><a href="/works/fixture-work-portfolio">Work</a><a href="/works/en-only-work">EN Only</a><a href="/notes/fixture-note-alpha">Note</a><img src="/thumbnails/takumaru-dev.webp" alt="">',
      })
    )
  );

  app.get('/ja', (c) =>
    c.html(
      htmlPage({
        lang: 'ja',
        title: 'takuma-ru — ポートフォリオ',
        description: '日本語ポートフォリオ。',
        canonical: 'https://takumaru.dev/ja',
        alternates: [
          { hreflang: 'en', href: 'https://takumaru.dev/' },
          { hreflang: 'ja', href: 'https://takumaru.dev/ja' },
          { hreflang: 'x-default', href: 'https://takumaru.dev/' },
        ],
        body: '<a href="/">EN</a><a href="/ja/works/fixture-work-portfolio">作品</a><a href="/ja/notes/fixture-note-alpha">ノート</a>',
      })
    )
  );

  app.get('/works/:slug', (c) => {
    const slug = c.req.param('slug');
    if (slug === 'fixture-work-portfolio') {
      return c.html(
        htmlPage({
          lang: 'en',
          title: 'takumaru.dev',
          description: 'Work detail.',
          canonical: 'https://takumaru.dev/works/fixture-work-portfolio',
          alternates: [
            { hreflang: 'en', href: 'https://takumaru.dev/works/fixture-work-portfolio' },
            { hreflang: 'ja', href: 'https://takumaru.dev/ja/works/fixture-work-portfolio' },
            { hreflang: 'x-default', href: 'https://takumaru.dev/works/fixture-work-portfolio' },
          ],
          body: '<a href="/">Back</a>',
        })
      );
    }
    if (slug === 'en-only-work') {
      return c.html(
        htmlPage({
          lang: 'en',
          title: 'English only work',
          description: 'English only.',
          canonical: 'https://takumaru.dev/works/en-only-work',
          body: '<a href="/">Back</a>',
        })
      );
    }
    return c.html('<h1>Not found</h1>', 404);
  });

  app.get('/ja/works/:slug', (c) => {
    const slug = c.req.param('slug');
    if (slug !== 'fixture-work-portfolio') {
      return c.html('<h1>Not found</h1>', 404);
    }
    return c.html(
      htmlPage({
        lang: 'ja',
        title: 'takumaru.dev (JA)',
        description: '作品詳細。',
        canonical: 'https://takumaru.dev/ja/works/fixture-work-portfolio',
        alternates: [
          { hreflang: 'en', href: 'https://takumaru.dev/works/fixture-work-portfolio' },
          { hreflang: 'ja', href: 'https://takumaru.dev/ja/works/fixture-work-portfolio' },
          { hreflang: 'x-default', href: 'https://takumaru.dev/works/fixture-work-portfolio' },
        ],
        body: '<a href="/ja">戻る</a>',
      })
    );
  });

  app.get('/notes/:slug', (c) => {
    const slug = c.req.param('slug');
    if (slug !== 'fixture-note-alpha') {
      return c.html('<h1>Not found</h1>', 404);
    }
    return c.html(
      htmlPage({
        lang: 'en',
        title: 'Fixture note alpha',
        description: 'Note detail.',
        canonical: 'https://takumaru.dev/notes/fixture-note-alpha',
        alternates: [
          { hreflang: 'en', href: 'https://takumaru.dev/notes/fixture-note-alpha' },
          { hreflang: 'ja', href: 'https://takumaru.dev/ja/notes/fixture-note-alpha' },
          { hreflang: 'x-default', href: 'https://takumaru.dev/notes/fixture-note-alpha' },
        ],
        body: '<a href="/">Back</a>',
      })
    );
  });

  app.get('/ja/notes/:slug', (c) => {
    const slug = c.req.param('slug');
    if (slug !== 'fixture-note-alpha') {
      return c.html('<h1>Not found</h1>', 404);
    }
    return c.html(
      htmlPage({
        lang: 'ja',
        title: '1つの画像、2つの窓',
        description: 'ノート詳細。',
        canonical: 'https://takumaru.dev/ja/notes/fixture-note-alpha',
        alternates: [
          { hreflang: 'en', href: 'https://takumaru.dev/notes/fixture-note-alpha' },
          { hreflang: 'ja', href: 'https://takumaru.dev/ja/notes/fixture-note-alpha' },
          { hreflang: 'x-default', href: 'https://takumaru.dev/notes/fixture-note-alpha' },
        ],
        body: '<a href="/ja">戻る</a>',
      })
    );
  });

  app.get('/vt-gate.css', (c) => c.body('', 200, { 'Content-Type': 'text/css; charset=utf-8' }));
  app.get('/styles.css', (c) =>
    c.body("body { background: url('/background.webp'); }", 200, { 'Content-Type': 'text/css; charset=utf-8' })
  );
  app.get('/app.js', (c) => c.body('console.log(1);', 200, { 'Content-Type': 'application/javascript; charset=utf-8' }));
  app.get('/favicon.ico', (c) => c.body('ico', 200, { 'Content-Type': 'image/x-icon' }));
  app.get('/thumbnails/takumaru-dev.webp', (c) => c.body('webp', 200, { 'Content-Type': 'image/webp' }));
  app.get('/background.webp', (c) => c.body('webp', 200, { 'Content-Type': 'image/webp' }));
  app.notFound((c) => c.html('<h1>Not found</h1>', 404));

  const mockEnv = { DB: createMockDb() };
  const { server, baseUrl } = await startNodeServer((req) => app.fetch(req, mockEnv));

  try {
    // Also verify HEAD /robots.txt, HEAD /sitemap.xml, and 404 Cache-Control: no-store
    const headRobots = await fetch(`${baseUrl}/robots.txt`, { method: 'HEAD' });
    assert.equal(headRobots.status, 200);
    const headSitemap = await fetch(`${baseUrl}/sitemap.xml`, { method: 'HEAD' });
    assert.equal(headSitemap.status, 200);
    const missingRes = await fetch(`${baseUrl}/does-not-exist`);
    assert.equal(missingRes.status, 404);
    assert.equal(missingRes.headers.get('cache-control'), 'no-store');

    const { stdout } = await execFileAsync(process.execPath, [
      resolve(rootDir, 'scripts/check-seo.mjs'),
      '--base-url',
      baseUrl,
      '--canonical-origin',
      'https://takumaru.dev',
      '--require-ja',
      '--require-notes',
      '--json',
    ]);

    const report = JSON.parse(stdout);
    assert.equal(report.ok, true);
    assert.equal(report.failures.length, 0);
    assert.equal(report.info.checkedPages.length, 7);
    assert.ok(report.info.checkedAssets.includes('/background.webp'));
    assert.ok(report.info.checkedAssets.includes('/thumbnails/takumaru-dev.webp'));
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});

test('scripts/check-seo.mjs tolerates Cloudflare Managed Content-Signal directives in robots.txt', async () => {
  const app = new Hono();
  app.use('*', crawlMod.createCanonicalRedirectMiddleware());
  app.get('/robots.txt', (c) =>
    c.text(
      [
        '# Cloudflare Managed Content Signals',
        'User-agent: *',
        'Content-Signal: search=yes, ai-input=yes, ai-train=no',
        'Allow: /',
        'Disallow: /cdn-cgi/',
        '',
        'User-agent: *',
        'Allow: /',
        '',
        'Sitemap: https://takumaru.dev/sitemap.xml',
      ].join('\n'),
      200
    )
  );
  app.get('/sitemap.xml', (c) =>
    c.body(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://takumaru.dev/</loc></url></urlset>',
      200,
      { 'Content-Type': 'application/xml; charset=utf-8' }
    )
  );
  app.get('/', (c) =>
    c.html(
      '<!DOCTYPE html><html lang="en"><head><title>Home</title><meta name="description" content="Desc"><link rel="canonical" href="https://takumaru.dev/"></head><body></body></html>'
    )
  );
  app.get('/vt-gate.css', (c) => c.body('', 200, { 'Content-Type': 'text/css' }));
  app.notFound((c) => c.html('<h1>404</h1>', 404));

  const { server, baseUrl } = await startNodeServer((req) => app.fetch(req));
  try {
    const { stdout } = await execFileAsync(process.execPath, [
      resolve(rootDir, 'scripts/check-seo.mjs'),
      '--base-url',
      baseUrl,
      '--canonical-origin',
      'https://takumaru.dev',
      '--json',
    ]);
    const report = JSON.parse(stdout);
    assert.equal(report.ok, true);
    assert.deepEqual(report.info.robotsContentSignals, ['search=yes, ai-input=yes, ai-train=no']);
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});

test('scripts/check-seo.mjs fails on blocking robots.txt, broken assets, trailing-slash internal links, and soft-404s', async () => {
  const app = new Hono();
  app.get('/robots.txt', (c) => c.text('User-agent: *\nDisallow: /\n', 200));
  app.get('/sitemap.xml', (c) =>
    c.body(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://takumaru.dev/</loc></url></urlset>',
      200,
      { 'Content-Type': 'application/xml; charset=utf-8' }
    )
  );
  app.get('/', (c) =>
    c.html(
      '<!DOCTYPE html><html lang="en"><head><title>Home</title><link rel="stylesheet" href="/missing.css"></head><body><a href="/works/fixture-work-portfolio/">Trailing</a></body></html>'
    )
  );
  app.notFound((c) => c.html('<h1>Soft 404</h1>', 200));

  const { server, baseUrl } = await startNodeServer((req) => app.fetch(req));
  try {
    await assert.rejects(
      execFileAsync(process.execPath, [
        resolve(rootDir, 'scripts/check-seo.mjs'),
        '--base-url',
        baseUrl,
        '--canonical-origin',
        'https://takumaru.dev',
        '--json',
      ]),
      (err) => {
        const report = JSON.parse(err.stdout);
        assert.equal(report.ok, false);
        assert.ok(report.failures.some((f) => f.includes('Sitemap directive')));
        assert.ok(report.failures.some((f) => f.includes('Disallow: /')));
        assert.ok(report.failures.some((f) => f.includes('missing.css')));
        assert.ok(report.failures.some((f) => f.includes('trailing slash')));
        assert.ok(report.failures.some((f) => f.includes('expected 404')));
        return true;
      }
    );
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }
});
