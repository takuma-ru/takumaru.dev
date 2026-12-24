import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { applyMigrations, migrationFiles } from './helpers/d1-fixtures.mjs';

test('retired editorial migrations preserve existing authored rows', () => {
  const db = new DatabaseSync(':memory:');
  try {
    applyMigrations(db, { through: '0005_seo_enrichment_and_ja_localization.sql' });
    db.exec(`
      INSERT INTO works (slug, kind, title, discipline, year, body_html, body_html_ja, sort_order)
      VALUES ('preserved-work', 'selected', 'Synthetic work title', 'Synthetic discipline', '2000',
        '<p>Authored work body.</p>', '<p>作成済みの実績本文です。</p>', 1);
      INSERT INTO notes (slug, published_date, title, body_html, body_html_ja, sort_order)
      VALUES ('preserved-note', '2000-01-01', 'Synthetic note title', '<p>Authored note body.</p>',
        '<p>作成済みのノート本文です。</p>', 1);
    `);

    const workBefore = db.prepare("SELECT * FROM works WHERE slug = 'preserved-work'").get();
    const noteBefore = db.prepare("SELECT * FROM notes WHERE slug = 'preserved-note'").get();
    for (const file of migrationFiles.filter((name) => name >= '0006_fix_work_note_links.sql' && name <= '0009_add_six_engineering_notes.sql')) {
      db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
    }

    assert.deepEqual(db.prepare("SELECT * FROM works WHERE slug = 'preserved-work'").get(), workBefore);
    assert.deepEqual(db.prepare("SELECT * FROM notes WHERE slug = 'preserved-note'").get(), noteBefore);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM topics').get().count, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM note_topics').get().count, 0);
  } finally {
    db.close();
  }
});
