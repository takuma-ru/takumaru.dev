import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let tempDir;
let highlightMod;
let htmlMod;
let precomputedMod;
let demoMod;

function extractPlaintextFromPre(preHtml) {
  return preHtml
    .replace(/^<pre[^>]*><code[^>]*>/i, '')
    .replace(/<\/code><\/pre>$/i, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

before(async () => {
  const esbuildPath = require.resolve('esbuild', { paths: [rootDir] });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-shiki-test-'));

  await esbuild.build({
    entryPoints: [
      resolve(rootDir, 'src/lib/highlight.ts'),
      resolve(rootDir, 'src/lib/html.ts'),
      resolve(rootDir, 'src/lib/precomputed-highlights.ts'),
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

  highlightMod = require(join(tempDir, 'lib/highlight.js'));
  htmlMod = require(join(tempDir, 'lib/html.js'));
  precomputedMod = require(join(tempDir, 'lib/precomputed-highlights.js'));
  demoMod = require(join(tempDir, 'components/SwipeModalDemoSection.js'));
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('rich links derive their target from the destination and retain safe rel tokens', () => {
  for (const href of ['http://example.net/path', 'https://docs.takumaru.dev/', '//example.net/path']) {
    const html = htmlMod.sanitizeRichHtml(`<a href="${href}" target="named" rel="ugc OpEnEr NOOPENER">Link</a>`);
    assert.ok(html.includes(`href="${new URL(href, 'https://takumaru.dev').href}"`));
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="ugc NOOPENER noreferrer"/);
  }
  for (const href of ['/works/item', '../notes', '#top', 'mailto:me@example.net', '//takumaru.dev/ja', 'https://TAKUMARU.dev/ja']) {
    const html = htmlMod.sanitizeRichHtml(`<a href="${href}" target="_blank" rel="tag">Link</a>`);
    assert.match(html, /href="/);
    assert.match(html, /rel="tag"/);
    assert.doesNotMatch(html, /target=/);
  }
  assert.equal(htmlMod.sanitizeRichHtml('<a href="javascript:alert(1)" target="_blank">Link</a>'), '<a>Link</a>');
});

test('precomputed Shiki outputs stay synchronized with live Shiki JS engine rendering', async () => {
  const entries = Object.entries(precomputedMod.PRECOMPUTED_HIGHLIGHTS);
  assert.equal(entries.length, 12);
  for (const [key, cachedHtml] of entries) {
    const splitAt = key.indexOf('\0');
    const lang = key.slice(0, splitAt);
    const code = key.slice(splitAt + 1);
    const liveHtml = await highlightMod.highlightCodeBlock(code, lang, { bypassPrecomputed: true });
    assert.equal(cachedHtml, liveHtml, `Precomputed entry for ${lang} should match live output`);
    assert.equal(extractPlaintextFromPre(cachedHtml), code, 'Copied text and whitespace must match input');
  }

  for (const locale of ['en', 'ja']) {
    const vueCode = demoMod.getSwipeModalExampleCode(locale);
    assert.ok(`vue\0${vueCode}` in precomputedMod.PRECOMPUTED_HIGHLIGHTS);
  }
});

test('sanitizeRichHtml preserves safe language-* classes while blocking XSS, and highlights D1 blocks safely', async () => {
  const rawHtml = [
    '<p>Inline <code>viewport-fit=cover</code> stays inline.</p>',
    '<pre><code class="language-ts evil-class" onclick="alert(1)">const answer: string = &quot;&lt;safe&gt;&quot;;</code></pre>',
    '<pre><code class="language-unknown">plain line 1\n\n  indented line 2</code></pre>',
    '<pre><code>InvalidStateError: Transition was aborted.\nfoo = bar</code></pre>',
    '<pre><code>&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;</code></pre>',
    '<script>alert("xss")</script>',
    '<img src="https://example.com/a.png" onerror="alert(1)" alt="ok">',
  ].join('');

  const safeHtml = htmlMod.sanitizeRichHtml(rawHtml);
  assert.doesNotMatch(safeHtml, /onclick|onerror|<script|evil-class/i);
  assert.match(safeHtml, /<code class="language-ts">/);

  const highlighted = await highlightMod.highlightRichHtmlCodeBlocks(safeHtml);
  assert.ok(highlighted.includes('<p>Inline <code>viewport-fit=cover</code> stays inline.</p>'));
  assert.match(highlighted, /data-lang="typescript"/);
  assert.match(highlighted, /--shiki-light:#[^;]+;--shiki-dark:#/);
  assert.match(highlighted, /class="[^"]*is-plaintext[^"]*" data-lang="text"/);
  assert.doesNotMatch(highlighted, /<script|onclick|onerror/i);

  const pres = [...highlighted.matchAll(/<pre\b[^>]*>[\s\S]*?<\/pre>/g)].map((m) => m[0]);
  assert.equal(pres.length, 4);
  assert.equal(extractPlaintextFromPre(pres[0]), 'const answer: string = "<safe>";');
  assert.equal(extractPlaintextFromPre(pres[1]), 'plain line 1\n\n  indented line 2');
  assert.equal(extractPlaintextFromPre(pres[2]), 'InvalidStateError: Transition was aborted.\nfoo = bar');
  assert.equal(extractPlaintextFromPre(pres[3]), '<script>alert("xss")</script>');
});

test('Android Note unlabelled HTML and JS blocks detect cleanly while preserving ambiguous blocks as plaintext', () => {
  assert.equal(
    highlightMod.detectUnlabelledLanguage('<!-- before fca5533 -->\n<meta name="viewport" content="width=device-width,initial-scale=1" />'),
    'html'
  );
  assert.equal(
    highlightMod.detectUnlabelledLanguage('function canPairIncomingThumb(thumb) {\n  return Boolean(thumb);\n}'),
    'javascript'
  );
  assert.equal(
    highlightMod.detectUnlabelledLanguage("addEventListener('pagereveal', (event) => {\n  console.log(event);\n});"),
    'javascript'
  );
  assert.equal(highlightMod.detectUnlabelledLanguage('pnpm run typecheck && pnpm run build'), 'text');
  assert.equal(highlightMod.detectUnlabelledLanguage('461x836 visualViewport.scale: 1'), 'text');
});

test('styles.css supports manual dark/light, system light, forced-colors, keyboard focus, and overflow on Shiki blocks', () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
  assert.match(styles, /pre\.shiki[\s\S]*overflow-x:\s*auto;/);
  assert.match(styles, /pre\.shiki span\[style\*="--shiki-dark"\]/);
  assert.match(styles, /:root\[data-theme="light"\] pre\.shiki/);
  assert.match(styles, /@media \(prefers-color-scheme:\s*light\)[\s\S]*:root:not\(\[data-theme="dark"\]\) pre\.shiki/);
  assert.match(styles, /@media \(forced-colors:\s*active\)[\s\S]*pre\.shiki span\s*\{[^}]*color:\s*CanvasText\s*!important;/);
});
