import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { applyMigrations, seedSyntheticContent } from './helpers/d1-fixtures.mjs';

test('CMS schema migration derives locale publication flags and visibility views', () => {
  const db = new DatabaseSync(':memory:');
  try {
    applyMigrations(db, { through: '0010_add_rendered_content.sql' });
    db.exec(`
      INSERT INTO works (slug, kind, title, year, body_html, published, published_ja)
      VALUES ('hidden-work', 'selected', 'Synthetic hidden work', '2000', '<p>Body.</p>', 0, 1);
      INSERT INTO notes (slug, published_date, title, body_html, published, published_ja)
      VALUES ('hidden-note', '2000-01-01', 'Synthetic hidden note', '<p>Body.</p>', 0, 1);
    `);

    for (const file of ['0011_cms_lifecycle.sql', '0012_admin_media.sql']) {
      db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
    }
    assert.deepEqual(
      { ...db.prepare("SELECT published, published_en, published_ja FROM works WHERE slug = 'hidden-work'").get() },
      { published: 0, published_en: 0, published_ja: 0 }
    );
    assert.deepEqual(
      { ...db.prepare("SELECT published, published_en, published_ja FROM notes WHERE slug = 'hidden-note'").get() },
      { published: 0, published_en: 0, published_ja: 0 }
    );

    seedSyntheticContent(db);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM cms_visible_works').get().count, 7);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM cms_visible_notes').get().count, 4);

    db.exec("UPDATE works SET published_en = 0, published_ja = 0 WHERE slug = 'fixture-work-alpha'");
    db.exec("UPDATE notes SET publish_at = '2999-01-01 00:00:00', publish_at_ja = '2999-01-01 00:00:00' WHERE slug = 'fixture-note-beta'");
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM cms_visible_works').get().count, 6);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM cms_visible_notes').get().count, 3);
  } finally {
    db.close();
  }
});
