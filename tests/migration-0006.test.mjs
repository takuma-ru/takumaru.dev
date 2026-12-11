import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadMigration(name) {
  return readFileSync(resolve(rootDir, 'migrations', name), 'utf8');
}

const MIGRATIONS_BASE = [
  loadMigration('0001_create_content_tables.sql'),
  loadMigration('0002_seed_initial_content.sql'),
  loadMigration('0003_add_work_thumbnails.sql'),
  loadMigration('0004_add_takumaru_dev_work.sql'),
];
const MIGRATION_0005 = loadMigration('0005_seo_enrichment_and_ja_localization.sql');
const MIGRATION_0006 = loadMigration('0006_fix_work_note_links.sql');

function createBaseDb() {
  const db = new DatabaseSync(':memory:');
  for (const sql of MIGRATIONS_BASE) {
    db.exec(sql);
  }
  return db;
}

function seedRemoteBaseline(db, noteSlugs) {
  db.exec(
    "DELETE FROM works WHERE slug IN ('project-1','project-2','project-3','field-index','interval-clock','type-studies')"
  );
  const insertWork = db.prepare(
    'INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)'
  );
  const remoteWorks = [
    [
      'dathra',
      'selected',
      'Dathra',
      'JavaScript framework',
      '2025',
      '/thumbnails/dathra.webp',
      '<p>A full-stack JavaScript framework project exploring TC39 Signals. Its design work asks which parts of a server-rendered page need client-side reactivity and which can stay as HTML.</p><p><a href="https://github.com/dathra/dathra" rel="noopener noreferrer">View Dathra on GitHub</a></p>',
      1,
    ],
    [
      'rlse-ts',
      'selected',
      'rlse.ts',
      'Release tooling',
      '2024',
      '/thumbnails/rlse-ts.webp',
      '<p>Write an npm release as a sequence of TypeScript steps. Start with the npm preset, add a clean-working-tree check, then run the flow in dry-run mode before publishing.</p><p><a href="https://github.com/takuma-ru/rlse.ts" rel="noopener noreferrer">View rlse.ts on GitHub</a></p>',
      2,
    ],
    [
      'auto-story-generator',
      'selected',
      'auto-story-generator',
      'Storybook tooling',
      '2024',
      '/thumbnails/auto-story-generator.webp',
      '<p>Generates Storybook stories from component source files as they change. In a React project using Vite, a file pattern tells the plugin which components to turn into stories.</p><p><a href="https://github.com/takuma-ru/auto-story-generator" rel="noopener noreferrer">View auto-story-generator on GitHub</a></p>',
      3,
    ],
    [
      'vue-swipe-modal',
      'selected',
      'vue-swipe-modal',
      'Vue component',
      '2021',
      '/thumbnails/vue-swipe-modal.webp',
      '<p>A bottom sheet for Vue that people can dismiss with a swipe. The component exposes its open state through <code>v-model</code>, so a button inside the sheet can close it too.</p><p><a href="https://github.com/takuma-ru/vue-swipe-modal" rel="noopener noreferrer">View vue-swipe-modal on GitHub</a></p>',
      4,
    ],
    [
      'chisk-taskmgt',
      'archive',
      'CHISK',
      'Web app',
      '2020',
      '/thumbnails/chisk-taskmgt.webp',
      '<p>A personal task manager built with Vue and Firebase. Finishing tasks adds creatures to a small planet, making progress visible beyond the to-do list. This is the archived taskMGT edition of CHISK.</p><p><a href="https://github.com/takuma-ru/taskMGT" rel="noopener noreferrer">View CHISK on GitHub</a></p>',
      1,
    ],
    [
      'vue-library-docs',
      'archive',
      'vue-library-docs',
      'Documentation tooling',
      '2023',
      '/thumbnails/vue-library-docs.webp',
      '<p>A Nuxt layer for documenting Vue libraries. A project can extend the layer in its Nuxt configuration to use its documentation templates and components.</p><p><a href="https://github.com/takuma-ru/vue-library-docs" rel="noopener noreferrer">View vue-library-docs on GitHub</a></p>',
      2,
    ],
  ];
  for (const row of remoteWorks) {
    insertWork.run(...row);
  }

  db.exec('DELETE FROM notes');
  const insertNote = db.prepare(
    'INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published) VALUES (?, ?, ?, ?, ?, ?, 1)'
  );
  const remoteNotes = [
    [
      noteSlugs.dathra,
      '2026-09-30',
      'Sep 30, 2026',
      'Where the server hands off to the client',
      '<p>A Dathra design proposal puts the first render on the server. The client can activate an existing part of the page after checking which interactions it supports. The proposal puts those two jobs in separate packages.</p><p><a href="https://github.com/dathra/dathra/pull/261" rel="noopener noreferrer">Read the proposal on GitHub</a></p>',
      1,
    ],
    [
      noteSlugs.rlse,
      '2026-05-21',
      'May 21, 2026',
      'Running release checks in parallel',
      '<p>In rlse.ts, <code>steps.parallel()</code> groups independent tasks into one release step. Its result lists which tasks succeeded, failed or were skipped. If a task fails, the step can roll back the tasks that already finished.</p><p><a href="https://github.com/takuma-ru/rlse.ts/pull/42" rel="noopener noreferrer">Read the pull request on GitHub</a></p>',
      2,
    ],
    [
      noteSlugs.vsm,
      '2024-05-09',
      'May 09, 2024',
      'Keeping a Vue modal in sync with Escape',
      '<p>A native dialog can close when someone presses Escape. In a Vue app, the parent component also needs to know that the sheet has closed. In vue-swipe-modal, the dialog’s <code>cancel</code> event now sets <code>v-model</code> to <code>false</code>, so the parent sees the same state as the person using the sheet.</p><p><a href="https://github.com/takuma-ru/vue-swipe-modal/pull/107" rel="noopener noreferrer">See the event handler in PR #107</a></p>',
      3,
    ],
    [
      noteSlugs.asg,
      '2024-04-14',
      'Apr 14, 2024',
      'Finding Storybook components on Windows',
      '<p>Auto Story Generator scans component files during a build. On Windows, a project path can contain backslashes while a glob pattern uses forward slashes. The fix normalizes the project root, the search pattern and each matched file path before passing them to the story generator.</p><p><a href="https://github.com/takuma-ru/auto-story-generator/pull/76" rel="noopener noreferrer">See the path handling in PR #76</a></p>',
      4,
    ],
    [
      noteSlugs.anim,
      '2023-06-20',
      'Jun 20, 2023',
      'Four ways to animate a React accordion',
      '<p>I compared four versions of the same React accordion: native <code>details</code>, the Web Animations API, Framer Motion and React Spring. The tricky part was animating a panel whose height depends on its contents. In the Framer Motion version I could animate to <code>height: auto</code>; in the Web Animations API version I measured the open panel first.</p><p><a href="https://zenn.dev/takumaru/articles/e8b6a0df7a72cd" rel="noopener noreferrer">Read the comparison in Japanese</a> · <a href="https://github.com/takuma-ru/next-anim-lib-comparison" rel="noopener noreferrer">See the four implementations</a></p>',
      5,
    ],
  ];
  for (const row of remoteNotes) {
    insertNote.run(...row);
  }
}

function collectInternalLinks(html) {
  return [...String(html || '').matchAll(/href="(\/[^"#?]+)"/g)].map((m) => m[1]);
}

function assertAllWorkAndNoteLinksResolve(db) {
  const publishedWorks = new Set(
    db
      .prepare("SELECT slug FROM works WHERE published = 1 AND NULLIF(TRIM(COALESCE(body_html, '')), '') IS NOT NULL")
      .all()
      .map((r) => r.slug)
  );
  const publishedWorksJa = new Set(
    db
      .prepare(
        "SELECT slug FROM works WHERE published = 1 AND published_ja = 1 AND NULLIF(TRIM(COALESCE(title_ja, '')), '') IS NOT NULL AND NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NOT NULL"
      )
      .all()
      .map((r) => r.slug)
  );
  const publishedNotes = new Set(
    db
      .prepare("SELECT slug FROM notes WHERE published = 1 AND NULLIF(TRIM(COALESCE(body_html, '')), '') IS NOT NULL")
      .all()
      .map((r) => r.slug)
  );
  const publishedNotesJa = new Set(
    db
      .prepare(
        "SELECT slug FROM notes WHERE published = 1 AND published_ja = 1 AND NULLIF(TRIM(COALESCE(title_ja, '')), '') IS NOT NULL AND NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NOT NULL"
      )
      .all()
      .map((r) => r.slug)
  );

  for (const row of db.prepare('SELECT slug, body_html, body_html_ja FROM works WHERE published = 1').all()) {
    for (const href of collectInternalLinks(row.body_html)) {
      if (href.startsWith('/works/')) {
        assert.ok(publishedWorks.has(href.slice('/works/'.length)), `Broken EN work link ${href} in ${row.slug}`);
      } else if (href.startsWith('/notes/')) {
        assert.ok(publishedNotes.has(href.slice('/notes/'.length)), `Broken EN note link ${href} in ${row.slug}`);
      } else {
        assert.fail(`Unexpected EN href ${href} in work ${row.slug}`);
      }
    }
    for (const href of collectInternalLinks(row.body_html_ja)) {
      if (href.startsWith('/ja/works/')) {
        assert.ok(publishedWorksJa.has(href.slice('/ja/works/'.length)), `Broken JA work link ${href} in ${row.slug}`);
      } else if (href.startsWith('/ja/notes/')) {
        assert.ok(publishedNotesJa.has(href.slice('/ja/notes/'.length)), `Broken JA note link ${href} in ${row.slug}`);
      } else {
        assert.fail(`Unexpected JA href ${href} in work ${row.slug}`);
      }
    }
  }

  for (const row of db.prepare('SELECT slug, body_html, body_html_ja FROM notes WHERE published = 1').all()) {
    for (const href of collectInternalLinks(row.body_html)) {
      assert.ok(
        href.startsWith('/works/') && publishedWorks.has(href.slice('/works/'.length)),
        `Broken EN work link ${href} in note ${row.slug}`
      );
    }
    for (const href of collectInternalLinks(row.body_html_ja)) {
      assert.ok(
        href.startsWith('/ja/works/') && publishedWorksJa.has(href.slice('/ja/works/'.length)),
        `Broken JA work link ${href} in note ${row.slug}`
      );
    }
  }
}

test('0006 keeps fresh local baseline links valid across all works and notes', () => {
  const db = createBaseDb();
  db.exec(MIGRATION_0005);
  db.exec(MIGRATION_0006);

  assertAllWorkAndNoteLinksResolve(db);

  const dathra = db.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'dathra'").get();
  assert.match(dathra.body_html, /href="\/notes\/where-the-server-hands-off-to-the-client"/);
  assert.match(dathra.body_html_ja, /href="\/ja\/notes\/where-the-server-hands-off-to-the-client"/);
});

test('0006 resolves live production note slugs on migrated fixture', () => {
  const db = createBaseDb();
  seedRemoteBaseline(db, {
    dathra: 'dathra-server-client-boundary',
    rlse: 'rlse-parallel-steps',
    vsm: 'vue-dialog-cancel',
    asg: 'storybook-windows-paths',
    anim: 'animating-a-react-accordion',
  });
  db.exec(MIGRATION_0005);
  db.exec(MIGRATION_0006);

  assertAllWorkAndNoteLinksResolve(db);

  const expectedLinks = {
    dathra: 'dathra-server-client-boundary',
    'rlse-ts': 'rlse-parallel-steps',
    'auto-story-generator': 'storybook-windows-paths',
    'vue-swipe-modal': 'vue-dialog-cancel',
  };
  for (const [workSlug, noteSlug] of Object.entries(expectedLinks)) {
    const row = db.prepare('SELECT body_html, body_html_ja FROM works WHERE slug = ?').get(workSlug);
    assert.ok(row.body_html.includes(`href="/notes/${noteSlug}"`), `Expected EN ${noteSlug} in ${workSlug}`);
    assert.ok(row.body_html_ja.includes(`href="/ja/notes/${noteSlug}"`), `Expected JA ${noteSlug} in ${workSlug}`);
  }
});

test('0006 resolves arbitrary note slugs without assuming local or prod slug names', () => {
  const db = createBaseDb();
  seedRemoteBaseline(db, {
    dathra: 'custom-slug-alpha',
    rlse: 'custom-slug-beta',
    vsm: 'custom-slug-gamma',
    asg: 'custom-slug-delta',
    anim: 'custom-slug-epsilon',
  });
  db.exec(MIGRATION_0005);
  db.exec(MIGRATION_0006);

  assertAllWorkAndNoteLinksResolve(db);

  const rlse = db.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'rlse-ts'").get();
  assert.match(rlse.body_html, /href="\/notes\/custom-slug-beta"/);
  assert.match(rlse.body_html_ja, /href="\/ja\/notes\/custom-slug-beta"/);
});

test('0006 preserves custom work edits', () => {
  const db = createBaseDb();
  seedRemoteBaseline(db, {
    dathra: 'dathra-server-client-boundary',
    rlse: 'rlse-parallel-steps',
    vsm: 'vue-dialog-cancel',
    asg: 'storybook-windows-paths',
    anim: 'animating-a-react-accordion',
  });
  db.exec(MIGRATION_0005);

  const customFullBody = '<p>Owner custom prose with no fabricated slug.</p>';
  db.prepare("UPDATE works SET body_html = ? WHERE slug = 'rlse-ts'").run(customFullBody);

  // Also test partial custom edit keeping a fabricated link alongside new prose
  db.prepare(
    "UPDATE works SET body_html = body_html || '<p>Owner addendum.</p>', body_html_ja = body_html_ja || '<p>追記です。</p>' WHERE slug = 'dathra'"
  ).run();

  db.exec(MIGRATION_0006);

  const rlse = db.prepare("SELECT body_html FROM works WHERE slug = 'rlse-ts'").get();
  assert.equal(rlse.body_html, customFullBody);

  const dathra = db.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'dathra'").get();
  assert.match(dathra.body_html, /href="\/notes\/dathra-server-client-boundary"/);
  assert.match(dathra.body_html, /<p>Owner addendum\.<\/p>/);
  assert.match(dathra.body_html_ja, /href="\/ja\/notes\/dathra-server-client-boundary"/);
  assert.match(dathra.body_html_ja, /<p>追記です。<\/p>/);
});

test('0006 skips ambiguous duplicate note matches without guessing', () => {
  const db = createBaseDb();
  seedRemoteBaseline(db, {
    dathra: 'dathra-server-client-boundary',
    rlse: 'rlse-parallel-steps',
    vsm: 'vue-dialog-cancel',
    asg: 'storybook-windows-paths',
    anim: 'animating-a-react-accordion',
  });
  db.exec(MIGRATION_0005);

  // Inject an ambiguous duplicate note sharing the same published_date + title
  db.prepare(
    "INSERT INTO notes (slug, published_date, title, body_html, published) VALUES ('ambiguous-dathra-copy', '2026-09-30', 'Where the server hands off to the client', '<p>Dup</p>', 1)"
  ).run();

  db.exec(MIGRATION_0006);

  // Ambiguous dathra note reference must remain untouched rather than guessing LIMIT 1,
  // while unambiguous notes (rlse-ts, etc.) still resolve cleanly.
  const dathra = db.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'dathra'").get();
  assert.match(dathra.body_html, /href="\/notes\/where-the-server-hands-off-to-the-client"/);
  assert.match(dathra.body_html_ja, /href="\/ja\/notes\/where-the-server-hands-off-to-the-client"/);

  const rlse = db.prepare("SELECT body_html FROM works WHERE slug = 'rlse-ts'").get();
  assert.match(rlse.body_html, /href="\/notes\/rlse-parallel-steps"/);
});

test('0006 strips fabricated links cleanly when target note or JA translation is unpublished', () => {
  const db = createBaseDb();
  seedRemoteBaseline(db, {
    dathra: 'dathra-server-client-boundary',
    rlse: 'rlse-parallel-steps',
    vsm: 'vue-dialog-cancel',
    asg: 'storybook-windows-paths',
    anim: 'animating-a-react-accordion',
  });
  db.exec(MIGRATION_0005);

  // Unpublish dathra note completely, and unpublish only JA for rlse-ts note
  db.prepare("UPDATE notes SET published = 0 WHERE slug = 'dathra-server-client-boundary'").run();
  db.prepare("UPDATE notes SET published_ja = 0 WHERE slug = 'rlse-parallel-steps'").run();

  db.exec(MIGRATION_0006);

  assertAllWorkAndNoteLinksResolve(db);

  const dathra = db.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'dathra'").get();
  assert.doesNotMatch(dathra.body_html, /\/notes\//);
  assert.doesNotMatch(dathra.body_html_ja, /\/ja\/notes\//);

  const rlse = db.prepare("SELECT body_html, body_html_ja FROM works WHERE slug = 'rlse-ts'").get();
  assert.match(rlse.body_html, /href="\/notes\/rlse-parallel-steps"/);
  assert.doesNotMatch(rlse.body_html_ja, /\/ja\/notes\//);
});
