import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { applyMigrations, seedSyntheticContent } from './helpers/d1-fixtures.mjs';

test('fresh migrations preserve schema parity without seeding editorial rows', () => {
  const db = new DatabaseSync(':memory:');
  try {
    applyMigrations(db);

    for (const table of ['works', 'notes', 'topics', 'note_topics']) {
      assert.equal(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count, 0, `${table} starts empty`);
    }

    const workColumns = new Set(db.prepare('PRAGMA table_info(works)').all().map(({ name }) => name));
    const noteColumns = new Set(db.prepare('PRAGMA table_info(notes)').all().map(({ name }) => name));
    for (const column of ['thumbnail_path', 'summary', 'title_ja', 'body_source', 'body_rendered_html', 'published_en', 'publish_at', 'deleted_at']) {
      assert.ok(workColumns.has(column), `works schema includes ${column}`);
    }
    for (const column of ['thumbnail_path', 'summary', 'title_ja', 'body_source', 'body_rendered_html', 'published_en', 'publish_at', 'deleted_at', 'mutation_token']) {
      assert.ok(noteColumns.has(column), `notes schema includes ${column}`);
    }
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'view' AND name = 'cms_visible_works'").get());
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'view' AND name = 'cms_visible_notes'").get());
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'admin_media'").get());

    seedSyntheticContent(db);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM works').get().count, 7);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM notes').get().count, 4);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM topics').get().count, 1);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM note_topics').get().count, 4);
    assert.equal(db.prepare('SELECT title FROM notes WHERE slug = ?').get('fixture-note-alpha').title, 'Fixture note alpha');
  } finally {
    db.close();
  }
});
