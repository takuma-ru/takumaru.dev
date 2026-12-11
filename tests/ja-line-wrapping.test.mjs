import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-ja-wrap-test-'));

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

  workerApp = require(join(tempDir, 'worker.cjs')).default;
});

after(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('styles.css applies Japanese phrase-aware wrapping and balance/pretty progressively without altering English or prose', () => {
  const styles = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');

  const headingRule = styles.match(
    /html:lang\(ja\)\s+h1:not\(\.wordmark\),\s*html:lang\(ja\)\s+h2,\s*html:lang\(ja\)\s+h3,\s*html:lang\(ja\)\s+h4,\s*html:lang\(ja\)\s+#about\s+\.about-lead\s*\{([^}]+)\}/
  );
  assert.ok(headingRule, 'Expected html:lang(ja) heading rule');
  assert.match(headingRule[1], /word-break:\s*auto-phrase;/);
  assert.match(headingRule[1], /overflow-wrap:\s*anywhere;/);
  assert.match(headingRule[1], /text-wrap:\s*balance;/);

  const summaryRule = styles.match(
    /html:lang\(ja\)\s+\.note-summary,\s*html:lang\(ja\)\s+\.work-demo-intro,\s*html:lang\(ja\)\s+\.work-detail-meta,\s*html:lang\(ja\)\s+summary\s*\{([^}]+)\}/
  );
  assert.ok(summaryRule, 'Expected html:lang(ja) summary/UI rule');
  assert.match(summaryRule[1], /word-break:\s*auto-phrase;/);
  assert.match(summaryRule[1], /overflow-wrap:\s*anywhere;/);
  assert.match(summaryRule[1], /text-wrap:\s*pretty;/);

  assert.match(styles, /\.nowrap\s*\{\s*white-space:\s*nowrap;\s*\}/);

  // Body paragraphs must keep normal paragraph flow rather than auto-phrase/balance.
  const proseRule = styles.match(
    /html:lang\(ja\)\s+\.editorial\s+p,\s*html:lang\(ja\)\s+#about\s+\.about-body\s+p,\s*html:lang\(ja\)\s+\.rich-html\s+p,\s*html:lang\(ja\)\s+\.rich-html\s+li\s*\{([^}]+)\}/
  );
  assert.ok(proseRule);
  assert.doesNotMatch(proseRule[1], /auto-phrase|balance/);
});

test('AboutSection wraps only takuma-ru handle with .nowrap on JA while keeping selectable text identical', async () => {
  const db = createDb();
  const env = { DB: wrapSqliteAsD1(db) };

  const jaRes = await workerApp.fetch(new Request('https://takumaru.dev/ja'), env);
  assert.equal(jaRes.status, 200);
  const jaHtml = await jaRes.text();
  assert.match(
    jaHtml,
    /<p class="about-lead">Vue が好きな Web エンジニア、takumaru（<span class="nowrap">takuma-ru<\/span>）です。<\/p>/
  );
  const jaPlain = jaHtml
    .match(/<p class="about-lead">([\s\S]*?)<\/p>/)?.[1]
    .replace(/<[^>]+>/g, '');
  assert.equal(jaPlain, 'Vue が好きな Web エンジニア、takumaru（takuma-ru）です。');

  const enRes = await workerApp.fetch(new Request('https://takumaru.dev/'), env);
  assert.equal(enRes.status, 200);
  const enHtml = await enRes.text();
  assert.match(enHtml, /<p class="about-lead">I’m takumaru, a web engineer who likes Vue\.<\/p>/);
});
