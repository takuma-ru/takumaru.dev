import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function createMigratedDb() {
  const db = new DatabaseSync(':memory:');
  for (const name of readdirSync(resolve(rootDir, 'migrations')).filter((file) => file.endsWith('.sql')).sort()) {
    db.exec(readFileSync(resolve(rootDir, 'migrations', name), 'utf8'));
  }
  db.exec(readFileSync(resolve(rootDir, 'tests/fixtures/content.sql'), 'utf8'));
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

function extractPlaintextFromPre(preHtml) {
  return preHtml
    .replace(/^<pre[^>]*><code[^>]*>/i, '')
    .replace(/<\/code><\/pre>$/i, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/g, '&');
}

let tempDir;
let renderContentMod;
let htmlMod;
let outlineMod;
let highlightMod;
let contentMod;
let workExamplesMod;
let swipeModalDemoMod;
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
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-render-content-test-'));

  await esbuild.build({
    entryPoints: [
      resolve(rootDir, 'src/index.tsx'),
      resolve(rootDir, 'src/lib/render-content.ts'),
      resolve(rootDir, 'src/lib/html.ts'),
      resolve(rootDir, 'src/lib/detail-outline.ts'),
      resolve(rootDir, 'src/lib/highlight.ts'),
      resolve(rootDir, 'src/lib/content.ts'),
      resolve(rootDir, 'src/components/WorkExamples.tsx'),
      resolve(rootDir, 'src/components/SwipeModalDemoSection.tsx'),
    ],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    jsx: 'automatic',
    jsxImportSource: 'hono/jsx',
    outdir: tempDir,
  });

  workerApp = require(join(tempDir, 'index.js')).default;
  renderContentMod = require(join(tempDir, 'lib/render-content.js'));
  htmlMod = require(join(tempDir, 'lib/html.js'));
  outlineMod = require(join(tempDir, 'lib/detail-outline.js'));
  highlightMod = require(join(tempDir, 'lib/highlight.js'));
  contentMod = require(join(tempDir, 'lib/content.js'));
  workExamplesMod = require(join(tempDir, 'components/WorkExamples.js'));
  swipeModalDemoMod = require(join(tempDir, 'components/SwipeModalDemoSection.js'));
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('renderContent blocks XSS vectors across Markdown, inline HTML, and HTML inputs', async () => {
  const markdownXss = [
    'Safe paragraph with **bold** and `inline <script>`.',
    '',
    '[js](javascript:alert(1))',
    '[entity](&#x6a;avascript:alert(1))',
    '[tabbed](java\tscript:alert(1))',
    '[data](data:text/html,<script>alert(1)</script>)',
    '[vb](vbscript:msgbox(1))',
    '[safe external](https://example.com/docs "Docs")',
    '[safe internal](/works/fixture-work-portfolio)',
    '',
    '![bad](javascript:alert(1))',
    '![good](https://example.com/image.png)',
    '',
    '<script>alert("xss")</script>',
    '<style>body{display:none}</style>',
    '<svg onload="alert(1)"><circle cx="1" cy="1" r="1" /></svg>',
    '<math><mtext>x</mtext></math>',
    '<iframe src="https://evil.example/embed"></iframe>',
    '<img src="x" onerror="alert(1)" alt="bad-src">',
    '<img src="https://example.com/safe.webp" onerror="alert(1)" alt="safe-src">',
    '<p onclick="alert(1)" style="color:red">Inline HTML paragraph</p>',
    '<h2 id="injected" onclick="alert(1)">Heading One</h2>',
    '<h3 onmouseover="alert(2)">Heading Two</h3>',
    '<figure><img src="https://example.com/fig.png" alt="Fig"><figcaption>Caption</figcaption></figure>',
    '<pre class="evil-pre"><code class="language-ts evil-class" onclick="alert(1)">const safe: string = "&lt;xss&gt;";</code></pre>',
    '',
    '```html',
    '<script>alert("code-xss")</script>',
    '<img src="x" onerror="alert(1)">',
    '```',
  ].join('\n');

  const mdResult = await renderContentMod.renderContent({
    source: markdownXss,
    format: 'markdown',
  });

  const withoutCodeBlocks = mdResult.html
    .replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/g, '')
    .replace(/<code>[\s\S]*?<\/code>/g, '');

  assert.doesNotMatch(
    withoutCodeBlocks,
    /<script|<style|<svg|<math|<iframe|onclick|onerror|onmouseover|onload|javascript:|data:text\/html|vbscript:|evil-class|evil-pre|id="injected"/i
  );
  assert.doesNotMatch(mdResult.html, /<a\b[^>]*>tabbed<\/a>/);
  assert.match(mdResult.html, /<strong>bold<\/strong>/);
  assert.match(mdResult.html, /<code>inline &lt;script&gt;<\/code>/);
  assert.match(mdResult.html, /<a>js<\/a>/);
  assert.match(mdResult.html, /<a>entity<\/a>/);
  assert.match(mdResult.html, /<a>data<\/a>/);
  assert.match(mdResult.html, /<a>vb<\/a>/);
  assert.match(
    mdResult.html,
    /<a href="https:\/\/example\.com\/docs" target="_blank" rel="noopener noreferrer" title="Docs">safe external<\/a>/
  );
  assert.match(mdResult.html, /<a href="\/works\/fixture-work-portfolio">safe internal<\/a>/);
  assert.match(mdResult.html, /<img alt="bad" loading="lazy" \/>/);
  assert.match(mdResult.html, /<img src="https:\/\/example\.com\/image\.png" alt="good" loading="lazy" \/>/);
  assert.match(mdResult.html, /<img src="x" alt="bad-src" loading="lazy" \/>/);
  assert.match(mdResult.html, /<img src="https:\/\/example\.com\/safe\.webp" alt="safe-src" loading="lazy" \/>/);
  assert.match(mdResult.html, /<figure><img src="https:\/\/example\.com\/fig\.png" alt="Fig" loading="lazy" \/><figcaption>Caption<\/figcaption><\/figure>/);
  assert.match(mdResult.html, /<h2 id="section-heading-one" tabindex="-1">Heading One<\/h2>/);
  assert.match(mdResult.html, /<h3 id="section-heading-two" tabindex="-1">Heading Two<\/h3>/);
  assert.match(mdResult.html, /data-lang="typescript"/);
  assert.match(mdResult.html, /data-lang="html"/);

  const pres = [...mdResult.html.matchAll(/<pre\b[^>]*>[\s\S]*?<\/pre>/g)].map((m) => m[0]);
  assert.equal(pres.length, 2);
  assert.equal(extractPlaintextFromPre(pres[0]), 'const safe: string = "<xss>";');
  assert.equal(
    extractPlaintextFromPre(pres[1]),
    '<script>alert("code-xss")</script>\n<img src="x" onerror="alert(1)">'
  );

  const htmlResult = await renderContentMod.renderContent({
    source: '<script>alert(1)</script><p onclick="alert(1)">Safe <a href="javascript:alert(1)">link</a></p>',
    format: 'html',
  });
  assert.equal(htmlResult.html, '<p>Safe <a>link</a></p>');
  assert.equal(htmlResult.safeHtml, '<p>Safe <a>link</a></p>');

  await assert.rejects(
    () => renderContentMod.renderContent({ source: 'x', format: 'rst' }),
    TypeError
  );
});

test('renderContent builds outlines from Markdown and inline HTML headings while enforcing h2-h4 policy', async () => {
  const singleHeading = await renderContentMod.renderContent({
    source: [
      '# Ignored Top Heading',
      '',
      '## Only Valid Heading',
      '',
      '##### Ignored Deep Heading',
      '',
      'Body text.',
    ].join('\n'),
    format: 'markdown',
  });
  assert.deepEqual(singleHeading.sections, []);
  assert.doesNotMatch(singleHeading.html, /<h1|<h5|id="section-/);
  assert.match(singleHeading.html, /<h2>Only Valid Heading<\/h2>/);

  const multiHeading = await renderContentMod.renderContent({
    source: [
      '## Overview',
      '',
      '### Source · `TestA.tsx`',
      '',
      '<h4>HTML Subheading</h4>',
      '',
      '## Overview',
      '',
      '## 見出しの日本語テスト',
    ].join('\n'),
    format: 'markdown',
    beforeLabels: ['Live demo'],
    afterLabels: ['References'],
  });

  assert.deepEqual(multiHeading.beforeIds, ['section-live-demo']);
  assert.deepEqual(multiHeading.afterIds, ['section-references']);
  assert.deepEqual(multiHeading.sections, [
    { id: 'section-live-demo', label: 'Live demo' },
    { id: 'section-overview', label: 'Overview' },
    { id: 'section-source-testa-tsx', label: 'Source · TestA.tsx' },
    { id: 'section-html-subheading', label: 'HTML Subheading' },
    { id: 'section-overview-2', label: 'Overview' },
    { id: 'section-見出しの日本語テスト', label: '見出しの日本語テスト' },
    { id: 'section-references', label: 'References' },
  ]);
  assert.match(multiHeading.html, /<h2 id="section-overview" tabindex="-1">Overview<\/h2>/);
  assert.match(multiHeading.html, /<h3 id="section-source-testa-tsx" tabindex="-1">Source · <code>TestA\.tsx<\/code><\/h3>/);
  assert.match(multiHeading.html, /<h4 id="section-html-subheading" tabindex="-1">HTML Subheading<\/h4>/);
  assert.match(multiHeading.html, /<h2 id="section-overview-2" tabindex="-1">Overview<\/h2>/);
  assert.match(multiHeading.html, /<h2 id="section-見出しの日本語テスト" tabindex="-1">見出しの日本語テスト<\/h2>/);
});

test('renderContent highlights new Markdown fenced and indented code blocks with Shiki and exact plaintext fidelity', async () => {
  const runtimeSnippet = 'const count = records.length;';

  const markdown = [
    '```ts title="example"',
    'export interface Item {',
    '  readonly id: number;',
    '}',
    '```',
    '',
    '```tsx',
    'export const Badge = ({ label }: { label: string }) => <span>{label}</span>;',
    '```',
    '',
    '```js',
    runtimeSnippet,
    '```',
    '',
    '```vue',
    '<template><button type="button">OK</button></template>',
    '```',
    '',
    '```css',
    '.panel { color: CanvasText; }',
    '```',
    '',
    '```json',
    '{"ok": true, "count": 2}',
    '```',
    '',
    '```bash',
    'pnpm run typecheck && pnpm run build',
    '```',
    '',
    '```',
    'function greet(name: string) {',
    '  return `hello ${name}`;',
    '}',
    '```',
    '',
    '```unknownlang',
    'line 1',
    '  line 2',
    '```',
    '',
    '    const indented = true;',
  ].join('\n');

  const result = await renderContentMod.renderContent({
    source: markdown,
    format: 'markdown',
  });

  const pres = [...result.html.matchAll(/<pre\b[^>]*>[\s\S]*?<\/pre>/g)].map((m) => m[0]);
  assert.equal(pres.length, 10);

  const expectedLangs = [
    'typescript',
    'tsx',
    'javascript',
    'vue',
    'css',
    'json',
    'shellscript',
    'typescript',
    'text',
    'javascript',
  ];
  const expectedCode = [
    'export interface Item {\n  readonly id: number;\n}',
    'export const Badge = ({ label }: { label: string }) => <span>{label}</span>;',
    runtimeSnippet,
    '<template><button type="button">OK</button></template>',
    '.panel { color: CanvasText; }',
    '{"ok": true, "count": 2}',
    'pnpm run typecheck && pnpm run build',
    'function greet(name: string) {\n  return `hello ${name}`;\n}',
    'line 1\n  line 2',
    'const indented = true;',
  ];

  for (let i = 0; i < pres.length; i += 1) {
    assert.match(pres[i], new RegExp(`data-lang="${expectedLangs[i]}"`));
    assert.equal(extractPlaintextFromPre(pres[i]), expectedCode[i]);
  }
  assert.match(pres[2], /--shiki-light:#[^;]+;--shiki-dark:#/);
  assert.match(pres[8], /class="[^"]*is-plaintext[^"]*"/);
});

test('renderContent and integrated Work/Notes routes preserve exact parity for synthetic localized content', async () => {
  const sqliteDb = createMigratedDb();
  const d1 = wrapSqliteAsD1(sqliteDb);
  const env = { DB: d1 };

  const works = sqliteDb
    .prepare('SELECT slug, title, title_ja, body_html, body_html_ja, published, published_ja FROM works WHERE published = 1 ORDER BY id')
    .all();
  const notes = sqliteDb
    .prepare('SELECT slug, title, title_ja, body_html, body_html_ja, published, published_ja FROM notes WHERE published = 1 ORDER BY id')
    .all();

  let checkedCount = 0;

  for (const work of works) {
    for (const locale of ['en', 'ja']) {
      const rawBody =
        locale === 'ja'
          ? work.published_ja === 1 && work.title_ja?.trim() && work.body_html_ja
            ? work.body_html_ja
            : null
          : work.title?.trim() && work.body_html
            ? work.body_html
            : null;
      if (!rawBody) continue;

      const beforeLabels =
        work.slug === 'vue-swipe-modal' ? swipeModalDemoMod.getSwipeModalOutlineHeadings(locale) : [];
      const afterLabels = workExamplesMod
        .getWorkExampleHeadings(work.slug, locale)
        .map(({ label }) => label);

      const expectedSafeHtml = htmlMod.sanitizeRichHtml(rawBody);
      if (!expectedSafeHtml) continue;
      const expectedOutline = outlineMod.detailOutline(expectedSafeHtml, beforeLabels, afterLabels);
      const expectedHtml = await highlightMod.highlightRichHtmlCodeBlocks(expectedOutline.body);

      const rendered = await renderContentMod.renderContent({
        source: rawBody,
        format: 'html',
        beforeLabels,
        afterLabels,
      });

      assert.equal(rendered.safeHtml, expectedSafeHtml, `Work ${work.slug} (${locale}) safeHtml parity`);
      assert.equal(rendered.html, expectedHtml, `Work ${work.slug} (${locale}) html parity`);
      assert.deepEqual(rendered.sections, expectedOutline.sections, `Work ${work.slug} (${locale}) sections parity`);
      assert.deepEqual(rendered.beforeIds, expectedOutline.beforeIds, `Work ${work.slug} (${locale}) beforeIds parity`);
      assert.deepEqual(rendered.afterIds, expectedOutline.afterIds, `Work ${work.slug} (${locale}) afterIds parity`);

      const routePath = locale === 'ja' ? `/ja/works/${work.slug}` : `/works/${work.slug}`;
      const res = await workerApp.fetch(new Request(`https://takumaru.dev${routePath}`), env);
      assert.equal(res.status, 200, `Route ${routePath} should return 200`);
      const pageHtml = await res.text();
      assert.ok(
        pageHtml.includes(`<div class="rich-html work-detail-body">${expectedHtml}</div>`),
        `Route ${routePath} body must match expected pipeline output`
      );
      checkedCount += 1;
    }
  }

  for (const note of notes) {
    for (const locale of ['en', 'ja']) {
      const rawBody =
        locale === 'ja'
          ? note.published_ja === 1 && note.title_ja?.trim() && note.body_html_ja
            ? note.body_html_ja
            : null
          : note.title?.trim() && note.body_html
            ? note.body_html
            : null;
      if (!rawBody) continue;

      const expectedSafeHtml = htmlMod.sanitizeRichHtml(rawBody);
      if (!expectedSafeHtml) continue;
      const expectedOutline = outlineMod.detailOutline(expectedSafeHtml);
      const expectedHtml = await highlightMod.highlightRichHtmlCodeBlocks(expectedOutline.body);

      const rendered = await renderContentMod.renderContent({
        source: rawBody,
        format: 'html',
      });

      assert.equal(rendered.safeHtml, expectedSafeHtml, `Note ${note.slug} (${locale}) safeHtml parity`);
      assert.equal(rendered.html, expectedHtml, `Note ${note.slug} (${locale}) html parity`);
      assert.deepEqual(rendered.sections, expectedOutline.sections, `Note ${note.slug} (${locale}) sections parity`);

      const routePath = locale === 'ja' ? `/ja/notes/${note.slug}` : `/notes/${note.slug}`;
      const res = await workerApp.fetch(new Request(`https://takumaru.dev${routePath}`), env);
      assert.equal(res.status, 200, `Route ${routePath} should return 200`);
      const pageHtml = await res.text();
      assert.ok(
        pageHtml.includes(`<div class="rich-html work-detail-body">${expectedHtml}</div>`),
        `Route ${routePath} body must match expected pipeline output`
      );
      checkedCount += 1;
    }
  }

  assert.equal(checkedCount, 22, 'Expected all 22 localized synthetic Work + Note variants');
});

test('fallback detail routes avoid double sanitization on unbackfilled rows and reject unsafe-only bodies with 404', async () => {
  const sqliteDb = createMigratedDb();
  const unsafeNoteHtml = '<script>alert(1)</script><style>body{}</style>';
  const mixedWorkHtml = '<p>Safe intro</p><script>alert(1)</script><a href="https://example.com" rel="ugc opener">Ext</a>';

  sqliteDb
    .prepare(
      "INSERT INTO notes (slug, published_date, title, body_html, published, published_ja) VALUES ('unsafe-only-note', '2026-12-23', 'Unsafe Note', ?, 1, 0)"
    )
    .run(unsafeNoteHtml);
  sqliteDb
    .prepare(
      "INSERT INTO works (slug, kind, title, year, body_html, published, published_ja) VALUES ('mixed-raw-work', 'archive', 'Mixed Work', '2026', ?, 1, 0)"
    )
    .run(mixedWorkHtml);

  const d1 = wrapSqliteAsD1(sqliteDb);
  const workDetail = await contentMod.getWorkDetail(d1, 'mixed-raw-work', 'en');
  assert.ok(workDetail);
  assert.doesNotMatch(workDetail.item.safeBodyHtml, /<script>alert\(1\)<\/script>/);

  const resMixed = await workerApp.fetch(new Request('https://takumaru.dev/works/mixed-raw-work'), { DB: d1 });
  assert.equal(resMixed.status, 200);
  const mixedPage = await resMixed.text();
  assert.doesNotMatch(mixedPage, /<script>alert\(1\)<\/script>/);
  assert.match(
    mixedPage,
    /<a href="https:\/\/example\.com" rel="ugc noopener noreferrer" target="_blank">Ext<\/a>/
  );

  const resUnsafe = await workerApp.fetch(new Request('https://takumaru.dev/notes/unsafe-only-note'), { DB: d1 });
  assert.equal(resUnsafe.status, 404);

  const esbuildPath = require.resolve('esbuild', {
    paths: [
      join(rootDir, 'node_modules'),
      join(rootDir, 'node_modules/wrangler/node_modules'),
      join(rootDir, 'node_modules/.pnpm'),
    ],
  });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  const spyOut = join(tempDir, 'worker-spy.cjs');
  await esbuild.build({
    entryPoints: [resolve(rootDir, 'src/index.tsx')],
    outfile: spyOut,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    jsx: 'automatic',
    jsxImportSource: 'hono/jsx',
    plugins: [
      {
        name: 'sanitize-spy',
        setup(build) {
          build.onLoad({ filter: /[/\\]src[/\\]lib[/\\]html\.ts$/ }, (args) => ({
            contents: readFileSync(args.path, 'utf8').replace(
              'export function sanitizeRichHtml(rawHtml: string | null | undefined): string {',
              'export function sanitizeRichHtml(rawHtml: string | null | undefined): string {\n  globalThis.__sanitizeSpy?.push(rawHtml);'
            ),
            loader: 'ts',
          }));
        },
      },
    ],
  });
  const spyApp = require(spyOut).default;

  try {
    globalThis.__sanitizeSpy = [];
    const mixedSpyRes = await spyApp.fetch(new Request('https://takumaru.dev/works/mixed-raw-work'), { DB: d1 });
    assert.equal(mixedSpyRes.status, 200);
    assert.equal(
      globalThis.__sanitizeSpy.filter((arg) => arg === mixedWorkHtml).length,
      1,
      'Active EN work body must be sanitized exactly once'
    );

    const noteRow = sqliteDb
      .prepare("SELECT id, body_html, body_html_ja FROM notes WHERE slug = 'fixture-note-alpha'")
      .get();
    sqliteDb.prepare("DELETE FROM note_topics WHERE note_id = ? AND topic_slug = 'fixture-topic'").run(noteRow.id);

    globalThis.__sanitizeSpy = [];
    const bilingualNoteRes = await spyApp.fetch(
      new Request('https://takumaru.dev/notes/fixture-note-alpha'),
      { DB: d1 }
    );
    assert.equal(bilingualNoteRes.status, 200);
    assert.equal(
      globalThis.__sanitizeSpy.filter((arg) => arg === noteRow.body_html).length,
      1,
      'Active EN note body must be sanitized exactly once'
    );
    assert.equal(globalThis.__sanitizeSpy.length, 2, 'Only active EN and alternate JA check should run once each');

    sqliteDb.prepare("INSERT INTO note_topics (note_id, topic_slug) VALUES (?, 'fixture-topic')").run(noteRow.id);
    globalThis.__sanitizeSpy = [];
    const withRelatedNotes = await spyApp.fetch(
      new Request('https://takumaru.dev/notes/fixture-note-alpha'), { DB: d1 }
    );
    assert.equal(withRelatedNotes.status, 200);
    assert.match(await withRelatedNotes.text(), /id="related-notes-heading"/);
    const relatedBodies = sqliteDb.prepare(
      "SELECT body_html FROM notes WHERE slug IN ('fixture-note-beta', 'fixture-note-gamma', 'fixture-note-delta')"
    ).all().map(({ body_html }) => body_html);
    assert.deepEqual(
      globalThis.__sanitizeSpy.sort(),
      [noteRow.body_html, noteRow.body_html_ja, ...relatedBodies].sort(),
      'Each eligible related body is checked only once and only in the active locale'
    );
  } finally {
    delete globalThis.__sanitizeSpy;
  }
});
