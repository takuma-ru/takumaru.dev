import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { after, test } from 'node:test';
import { build } from 'esbuild';
import { applyMigrations } from './helpers/d1-fixtures.mjs';

const dir = mkdtempSync(join(tmpdir(), 'feed-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));
await build({ entryPoints: [resolve('src/index.tsx')], outfile: join(dir, 'app.cjs'), bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', jsxImportSource: 'hono/jsx' });
const app = createRequire(import.meta.url)(join(dir, 'app.cjs')).default;
const db = new DatabaseSync(':memory:');
applyMigrations(db);
db.exec(`INSERT INTO notes (slug, published_date, title, summary, body_html, title_ja, summary_ja, body_html_ja, published, published_en, published_ja, updated_at) VALUES
 ('synthetic', '2024-01-01', 'A & B', 'Text <tag> & more', '<p>Body</p>', '日本語', '概要 & 説明', '<p>本文</p>', 1, 1, 1, '2024-02-01 12:00:00'),
 ('draft-synthetic', '2024-01-01', 'Draft', '', '<p>Body</p>', '下書き', '', '<p>本文</p>', 0, 1, 1, '2024-01-01');
 INSERT INTO notes (slug, published_date, title, body_html, published, published_en, publish_at) VALUES ('future-synthetic', '2024-01-01', 'Future', '<p>Body</p>', 1, 1, '2999-01-01 00:00:00');
 INSERT INTO notes (slug, published_date, title, body_html, published, published_en, deleted_at) VALUES ('deleted-synthetic', '2024-01-01', 'Deleted', '<p>Body</p>', 1, 1, '2024-01-01');`);
const env = { DB: { prepare(sql) { return { async all() { return { results: db.prepare(sql).all() }; } }; } } };

test('localized Atom routes expose only published entries and discovery links', async () => {
  for (const [prefix, title] of [['', 'A &amp; B'], ['/ja', '日本語']]) {
    const response = await app.request(`${prefix}/feed.xml`, {}, env);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^application\/atom\+xml/);
    assert.match(response.headers.get('cache-control'), /max-age=300/);
    const xml = await response.text();
    assert.ok(xml.includes(title));
    assert.ok(xml.includes(`https://takumaru.dev${prefix}/notes/synthetic`));
    assert.match(xml, /2024-02-01T12:00:00\.000Z/);
    assert.doesNotMatch(xml, /draft-synthetic|future-synthetic|deleted-synthetic|<tag>/);
    assert.match(xml, /&amp;/);
    const page = await app.request(`${prefix}/notes`, {}, env);
    const html = await page.text();
    assert.match(html, new RegExp(`type="application/atom\\+xml"[^>]*href="${prefix}/feed.xml"`));
    assert.ok(html.includes(`href="${prefix}/feed.xml"`));
  }
});
