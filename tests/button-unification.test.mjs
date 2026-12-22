import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { parseDocument } from 'htmlparser2';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const CANONICAL_JSX_BUTTON_FILE = 'src/components/Button.tsx';
const CANONICAL_VUE_BUTTON_FILE = 'src/demos/vue-swipe-modal/Button.ts';
const CANONICAL_BUTTON_CORE_FILE = 'src/components/button-core.ts';
const PRECOMPUTED_HIGHLIGHTS_FILE = 'src/lib/precomputed-highlights.ts';

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

function sanitizeSourceForButtonScan(relPath, rawSource) {
  let source = rawSource;
  if (relPath === 'src/components/SwipeModalDemoSection.tsx') {
    source = source.replace(/exampleCode:\s*`[\s\S]*?`,/g, "exampleCode: '',");
  }
  if (relPath === 'src/lib/highlight.ts') {
    source = source.replace(
      /\/<\(\?:meta\|[^/]+\/i\.test\(trimmed\)/g,
      'false',
    );
  }
  return stripComments(source);
}

function detectButtonViolationsInFile(relPath, rawSource) {
  const violations = [];

  if (relPath.endsWith('.css')) {
    const cleanCss = rawSource.replace(/\/\*[\s\S]*?\*\//g, '');
    if (/\.search-retry\b/.test(cleanCss)) {
      violations.push(`${relPath}: bespoke .search-retry CSS selector is forbidden`);
    }
    if (/\.search-entry\s+kbd\b|\.work-actions\s+\.search-entry\s*\{|\.work-actions\s+\.search-entry\s+span\b|\.vsm-open-btn\b/.test(cleanCss)) {
      violations.push(`${relPath}: button visual styling must use canonical Button rules`);
    }
    return violations;
  }

  if (relPath === PRECOMPUTED_HIGHLIGHTS_FILE) {
    return violations;
  }

  const code = sanitizeSourceForButtonScan(relPath, rawSource);

  if (relPath !== CANONICAL_JSX_BUTTON_FILE && /(?:<button(?:\s|>|\/)|<\/button>)/.test(code)) {
    violations.push(`${relPath}: raw <button> JSX/HTML markup is only allowed in ${CANONICAL_JSX_BUTTON_FILE}`);
  }

  if (
    /\bcreateElement(?:NS)?\s*\(\s*(?:[^)]*,\s*)?['"`]button['"`]/i.test(code) ||
    /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b[^;\n]*<button(?:\s|>|\/)/i.test(code)
  ) {
    violations.push(`${relPath}: dynamic DOM button creation is forbidden; clone an SSR <template> or use canonical Button`);
  }

  if (relPath !== CANONICAL_VUE_BUTTON_FILE && /\bh\s*\(\s*['"`]button['"`]/.test(code)) {
    violations.push(`${relPath}: Vue h('button', ...) is only allowed in ${CANONICAL_VUE_BUTTON_FILE}`);
  }

  if (relPath !== CANONICAL_BUTTON_CORE_FILE && relPath !== CANONICAL_JSX_BUTTON_FILE) {
    const manualClassMatch = code.match(
      /(?:class|className)\s*[:=]\s*['"`][^'"`]*\b(?:button|button-icon|button-compact|search-retry(?!-template))\b[^'"`]*['"`]/,
    );
    if (manualClassMatch) {
      violations.push(`${relPath}: manual button class assignment (${manualClassMatch[0]}) is only allowed in ${CANONICAL_BUTTON_CORE_FILE}`);
    }
  }

  return violations;
}

async function listSrcFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listSrcFiles(fullPath)));
    } else if (/\.(?:ts|tsx|js|jsx|mjs|css)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function collectElements(node, predicate, out = []) {
  if (!node) return out;
  if (node.type === 'tag' && predicate(node)) {
    out.push(node);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectElements(child, predicate, out);
    }
  }
  // htmlparser2 parses <template> children under node.children in default mode
  return out;
}

function getTextContent(node) {
  if (!node) return '';
  if (node.type === 'text') return node.data ?? '';
  if (!Array.isArray(node.children)) return '';
  return node.children.map(getTextContent).join('');
}

function createSqliteD1Adapter(db) {
  function bindStatement(sql, params = []) {
    return {
      bind(...nextParams) {
        return bindStatement(sql, nextParams);
      },
      async first() {
        return db.prepare(sql).get(...params) ?? null;
      },
      async all() {
        return { results: db.prepare(sql).all(...params) };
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

let tempDir;
let workerApp;
let buttonCore;
let sqliteDb;

before(async () => {
  sqliteDb = new DatabaseSync(':memory:');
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
    const sql = await readFile(resolve(rootDir, 'migrations', name), 'utf8');
    sqliteDb.exec(sql);
  }

  const esbuildPath = require.resolve('esbuild', { paths: [rootDir] });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = await mkdtemp(join(tmpdir(), 'takumaru-button-test-'));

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
      entryPoints: [resolve(rootDir, 'src/components/button-core.ts')],
      outfile: join(tempDir, 'button-core.cjs'),
      bundle: true,
      format: 'cjs',
      platform: 'node',
      target: 'node24',
    }),
  ]);

  workerApp = require(join(tempDir, 'worker.cjs')).default;
  buttonCore = require(join(tempDir, 'button-core.cjs'));
});

after(async () => {
  sqliteDb?.close();
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('regression guard: no raw button JSX, DOM button creation, Vue h("button"), manual button classes, or bespoke retry CSS outside canonical implementations', async () => {
  const srcFiles = await listSrcFiles(resolve(rootDir, 'src'));
  const allViolations = [];

  for (const filePath of srcFiles) {
    const relPath = relative(rootDir, filePath).replaceAll('\\', '/');
    const content = await readFile(filePath, 'utf8');
    allViolations.push(...detectButtonViolationsInFile(relPath, content));
  }

  assert.deepEqual(allViolations, [], `Button unification violations found:\n${allViolations.join('\n')}`);
});

test('regression guard self-test: detector catches raw JSX, DOM creation, Vue h("button"), manual classes, and bespoke retry CSS', () => {
  assert.ok(
    detectButtonViolationsInFile('src/components/Bad.tsx', 'export function Bad() { return <button type="button">Hi</button>; }').length > 0,
  );
  assert.ok(
    detectButtonViolationsInFile('src/components/SwipeModalDemoSection.tsx', 'export function Bad() { return <button type="button">Hi</button>; }').length > 0,
  );
  assert.ok(
    detectButtonViolationsInFile('src/client/bad.js', "const b = document.createElement('button');").length > 0,
  );
  assert.ok(
    detectButtonViolationsInFile('src/client/bad-html.js', 'el.innerHTML = "<button>Click</button>";').length > 0,
  );
  assert.ok(
    detectButtonViolationsInFile('src/demos/vue-swipe-modal/main.ts', "return () => h('button', { type: 'button' }, 'Open');").length > 0,
  );
  assert.ok(
    detectButtonViolationsInFile('src/client/bad-class.js', "el.className = 'button button-icon';").length > 0,
  );
  assert.ok(
    detectButtonViolationsInFile('src/client/styles.css', '.site-search .search-retry { border: 1px solid red; }').length > 0,
  );
  assert.ok(
    detectButtonViolationsInFile('src/client/styles.css', '.work-actions .search-entry { width: 44px; padding: 0; }').length > 0,
  );
  assert.ok(
    detectButtonViolationsInFile('src/demos/vue-swipe-modal/demo.css', '.vsm-open-btn { width: 100%; }').length > 0,
  );
});

test('button-core builds canonical class lists, deduplicates reserved tokens, and normalizes types/pressed state', () => {
  assert.equal(buttonCore.getButtonClasses(), 'button');
  assert.equal(buttonCore.getButtonClasses({ variant: 'icon' }), 'button button-icon');
  assert.equal(buttonCore.getButtonClasses({ size: 'compact' }), 'button button-compact');
  assert.equal(buttonCore.getButtonClasses({ responsive: 'icon-on-narrow' }), 'button button-icon-on-narrow');
  assert.equal(buttonCore.getButtonClasses({ responsive: 'full-on-narrow' }), 'button button-full-on-narrow');
  assert.equal(
    buttonCore.getButtonClasses({
      variant: 'icon',
      size: 'compact',
      responsive: 'icon-on-narrow',
      extraClass: ['button', 'button-icon', 'vsm-open-btn', { 'is-active': true, 'is-hidden': false }],
    }),
    'button button-icon button-compact button-icon-on-narrow vsm-open-btn is-active',
  );
  assert.equal(buttonCore.normalizeButtonType(), 'button');
  assert.equal(buttonCore.normalizeButtonType('submit'), 'submit');
  assert.equal(buttonCore.normalizePressedState(true), 'true');
  assert.equal(buttonCore.normalizePressedState(false), 'false');
  assert.equal(buttonCore.normalizePressedState(undefined), undefined);
  assert.equal(buttonCore.normalizePressedState(false, 'mixed'), 'mixed');
});

test('all SSR pages render every real button and SSR template button through canonical Button classes while preserving code examples', async () => {
  const env = { DB: createSqliteD1Adapter(sqliteDb) };
  const routes = [
    { path: '/', expectCopyTemplate: false, locale: 'en' },
    { path: '/ja', expectCopyTemplate: false, locale: 'ja' },
    { path: '/works', expectCopyTemplate: false, locale: 'en' },
    { path: '/ja/works', expectCopyTemplate: false, locale: 'ja' },
    { path: '/notes', expectCopyTemplate: false, locale: 'en' },
    { path: '/ja/notes', expectCopyTemplate: false, locale: 'ja' },
    { path: '/works/vue-swipe-modal', expectCopyTemplate: true, locale: 'en' },
    { path: '/ja/works/vue-swipe-modal', expectCopyTemplate: true, locale: 'ja' },
    { path: '/notes/keeping-a-vue-modal-in-sync-with-escape', expectCopyTemplate: true, locale: 'en' },
    { path: '/does-not-exist', expectCopyTemplate: false, locale: 'en' },
  ];

  for (const { path, expectCopyTemplate, locale } of routes) {
    const res = await workerApp.fetch(new Request(`https://takumaru.dev${path}`), env);
    const html = await res.text();
    const doc = parseDocument(html);

    const buttons = collectElements(doc, (el) => el.name === 'button');
    assert.ok(buttons.length > 0, `${path} should render canonical buttons`);

    for (const button of buttons) {
      const classes = (button.attribs?.class ?? '').split(/\s+/).filter(Boolean);
      assert.ok(
        classes.includes('button'),
        `${path} button missing canonical .button class: ${JSON.stringify(button.attribs)}`,
      );
      assert.ok(
        button.attribs?.type === 'button' || button.attribs?.type === 'submit',
        `${path} button missing explicit type: ${JSON.stringify(button.attribs)}`,
      );
    }

    const retryTemplates = collectElements(
      doc,
      (el) => el.name === 'template' && el.attribs?.id === 'search-retry-template',
    );
    assert.equal(retryTemplates.length, 1, `${path} should include #search-retry-template`);
    const retryButtons = collectElements(retryTemplates[0], (el) => el.name === 'button');
    assert.equal(retryButtons.length, 1);
    assert.equal(retryButtons[0].attribs?.class, 'button');
    assert.equal(getTextContent(retryButtons[0]).trim(), locale === 'ja' ? '再試行' : 'Retry');

    const searchEntries = collectElements(doc, (el) => el.name === 'button' && el.attribs?.class?.includes('search-entry'));
    assert.ok(searchEntries.length > 0, `${path} should render a search button`);
    const responsiveSearchEntries = searchEntries.filter((button) => button.attribs?.class?.includes('button-icon-on-narrow'));
    assert.equal(responsiveSearchEntries.length, path === '/' || path === '/ja' ? 1 : 0);
    for (const searchEntry of searchEntries) {
      assert.equal(collectElements(searchEntry, (el) => el.name === 'kbd' && el.attribs?.class?.includes('button-shortcut')).length, 1);
    }
    if (responsiveSearchEntries[0]) {
      assert.equal(collectElements(responsiveSearchEntries[0], (el) => el.name === 'span' && el.attribs?.class?.includes('button-label-collapsible')).length, 1);
    }

    const copyTemplates = collectElements(
      doc,
      (el) => el.name === 'template' && el.attribs?.id === 'code-copy-template',
    );
    if (expectCopyTemplate) {
      assert.equal(copyTemplates.length, 1, `${path} should include #code-copy-template`);
      const copyButtons = collectElements(copyTemplates[0], (el) => el.name === 'button');
      assert.equal(copyButtons.length, 1);
      assert.equal(copyButtons[0].attribs?.class, 'button button-icon button-compact');
      const svgs = collectElements(copyButtons[0], (el) => el.name === 'svg');
      assert.equal(svgs.length, 1);
      assert.equal(svgs[0].attribs?.['aria-hidden'], 'true');
      assert.equal(svgs[0].attribs?.focusable, 'false');
    } else {
      assert.equal(copyTemplates.length, 0, `${path} should not include #code-copy-template`);
    }
  }
});

test('Button owns shared states, responsive sizing, shortcuts, and SSR templates without caller-specific visual selectors', async () => {
  await execFileAsync(process.execPath, [resolve(rootDir, 'scripts/build-assets.mjs')]);

  const [stylesCss, copyJs, searchJs, demoJs] = await Promise.all([
    readFile(resolve(rootDir, 'src/client/styles.css'), 'utf8'),
    readFile(resolve(rootDir, 'dist/assets/code-copy.js'), 'utf8'),
    readFile(resolve(rootDir, 'dist/assets/site-search.js'), 'utf8'),
    readFile(resolve(rootDir, 'dist/assets/demos/vue-swipe-modal.js'), 'utf8'),
  ]);

  assert.match(stylesCss, /\.button\s*\{[\s\S]*?min-block-size:\s*44px;[\s\S]*?min-inline-size:\s*44px;/);
  assert.match(stylesCss, /\.button-icon\s*\{[\s\S]*?inline-size:\s*44px;[\s\S]*?block-size:\s*44px;/);
  assert.match(stylesCss, /\.button-compact\s*\{[\s\S]*?min-inline-size:\s*32px;[\s\S]*?min-block-size:\s*32px;/);
  assert.match(stylesCss, /\.button-icon\.button-compact\s*\{[\s\S]*?inline-size:\s*32px;[\s\S]*?block-size:\s*32px;/);
  assert.match(stylesCss, /@media\s*\(max-width:\s*32rem\)\s*\{[\s\S]*?\.button-icon-on-narrow\s*\{[\s\S]*?width:\s*44px;[\s\S]*?padding:\s*0;[\s\S]*?\.button-label-collapsible\s*\{[\s\S]*?display:\s*none;/);
  assert.match(stylesCss, /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?\.button-full-on-narrow\s*\{[\s\S]*?width:\s*100%;/);
  assert.match(stylesCss, /\.button-shortcut\s*\{[\s\S]*?display:\s*none;[\s\S]*?color:\s*var\(--color-text-muted\);/);
  assert.doesNotMatch(stylesCss, /\.search-entry\s+kbd\b|\.work-actions\s+\.search-entry\s*\{|\.work-actions\s+\.search-entry\s+span\b/);
  assert.match(stylesCss, /@media\s*\(any-pointer:\s*coarse\)\s*\{[\s\S]*?\.button-compact\s*\{[\s\S]*?44px/);
  assert.match(stylesCss, /\.button:hover:enabled/);
  assert.match(stylesCss, /\.button:active:enabled/);
  assert.match(stylesCss, /\.button:focus-visible/);
  assert.match(stylesCss, /\.button:disabled/);
  assert.match(stylesCss, /\.button\[aria-pressed="true"\]/);
  assert.doesNotMatch(stylesCss, /\.search-retry\b/);

  assert.match(copyJs, /code-copy-template/);
  assert.match(copyJs, /cloneNode\(true\)/);
  assert.match(searchJs, /search-retry-template/);
  assert.match(searchJs, /cloneNode\(true\)/);
  assert.match(demoJs, /button-full-on-narrow/);
});
