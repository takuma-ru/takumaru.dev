import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createFixtureDatabase } from './helpers/d1-fixtures.mjs';

const require = createRequire(import.meta.url);
const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
let tempDir;
let content;

before(async () => {
  const esbuildPath = require.resolve('esbuild', { paths: [join(rootDir, 'node_modules')] });
  const esbuild = await import(pathToFileURL(esbuildPath).href);
  tempDir = mkdtempSync(join(tmpdir(), 'takumaru-related-content-test-'));
  await esbuild.build({
    entryPoints: [resolve(rootDir, 'src/lib/content.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    outdir: tempDir,
  });
  content = require(join(tempDir, 'content.js'));
});

after(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

test('related ranking requires links or multiple specific terms and caps results at three', () => {
  const current = {
    slug: 'fixture-note-current',
    title: 'Storybook workflow',
    summary: 'Vue component automation tutorial.',
    relatedText: 'Performance caching architecture.',
    topics: [{ slug: 'frontend', label: 'Frontend' }],
  };
  const candidates = [
    {
      slug: 'fixture-note-topic-old', title: 'Another note', summary: 'Independent text.',
      dateTime: '2024-01-01', topics: [{ slug: 'frontend', label: 'Frontend' }],
    },
    {
      slug: 'fixture-note-topic-new', title: 'Recent topic note', summary: 'Independent text.',
      dateTime: '2025-01-01', topics: [{ slug: 'frontend', label: 'Frontend' }],
    },
    {
      slug: 'fixture-note-term', title: 'Storybook automation', summary: 'Vue components guide.',
      dateTime: '2026-01-01',
    },
    {
      slug: 'fixture-note-second-term', title: 'Vue component tests', summary: 'Storybook workflow.',
      dateTime: '2024-06-01', topics: [{ slug: 'frontend', label: 'Frontend' }],
    },
    {
      slug: 'fixture-note-body-only', title: 'Independent subject', summary: 'Separate discussion.',
      relatedText: 'Storybook workflow, Vue components, and automation.', dateTime: '2027-01-01',
    },
    {
      slug: 'fixture-note-linked', title: 'Explicitly linked', summary: 'Synthetic text.',
      dateTime: '2023-01-01', relatedNoteSlugs: ['fixture-note-current'],
    },
    {
      slug: 'fixture-note-empty', title: 'Generic note', summary: 'About this note and its work.',
      dateTime: '2027-01-01',
    },
    {
      slug: 'fixture-note-current', title: 'Current note', summary: 'Must be omitted.',
      dateTime: '2028-01-01', topics: [{ slug: 'frontend', label: 'Frontend' }],
    },
  ];

  const related = content.rankRelatedItems(current, candidates, 'notes', 'notes');
  assert.deepEqual(related.map((item) => item.slug), [
    'fixture-note-linked',
    'fixture-note-term',
    'fixture-note-second-term',
  ]);
});

test('related ranking ignores topic-only and generic overlap even across several topics', () => {
  const current = {
    slug: 'fixture-note-topic-source', title: 'Reading notes', summary: 'A short entry.',
    topics: [{ slug: 'frontend', label: 'Frontend' }, { slug: 'tools', label: 'Tools' }],
  };
  const candidates = [
    {
      slug: 'fixture-note-many-topics', title: 'Independent entry', summary: 'Different subject.',
      topics: [{ slug: 'frontend', label: 'Frontend' }, { slug: 'tools', label: 'Tools' }],
    },
    {
      slug: 'fixture-note-generic', title: 'A simple project guide', summary: 'Software tools and design.',
      topics: [{ slug: 'frontend', label: 'Frontend' }, { slug: 'tools', label: 'Tools' }],
    },
  ];
  assert.deepEqual(content.rankRelatedItems(current, candidates, 'notes', 'notes'), []);
});

test('cross-type ranking requires explicit links or project mentions', () => {
  const currentWork = {
    slug: 'fixture-work-storybook',
    title: 'Storybook Generator',
    summary: 'Synthetic component automation.',
    relatedText: 'Generates Storybook stories for Vue components.',
  };
  const candidates = [
    {
      slug: 'fixture-note-explicit', title: 'Build notes', summary: 'Unrelated words.',
      relatedNoteSlugs: [], relatedWorkSlugs: ['fixture-work-storybook'], dateTime: '2024-01-01',
    },
    {
      slug: 'fixture-note-term', title: 'Vue component stories', summary: 'Synthetic story.',
      dateTime: '2025-01-01',
    },
    {
      slug: 'fixture-note-project', title: 'Portfolio reflection', summary: 'A synthetic account.',
      relatedText: 'A project write-up for Storybook Generator.', dateTime: '2024-01-01',
    },
    {
      slug: 'fixture-note-unrelated', title: 'Travel journal', summary: 'Mountains and trains.',
      dateTime: '2026-01-01',
    },
  ];

  const related = content.rankRelatedItems(currentWork, candidates, 'works', 'notes');
  assert.deepEqual(related.map((item) => item.slug), [
    'fixture-note-explicit',
    'fixture-note-project',
  ]);
});

test('D1 related sections follow canonical links and project names in the requested locale', async () => {
  const sqlite = createFixtureDatabase(DatabaseSync);
  try {
    const note = sqlite.prepare(`UPDATE notes
      SET body_html = ?, body_source = ?, body_format = 'markdown', body_html_ja = ?
      WHERE slug = ?`);
    note.run(
      '<a href="/works/fixture-work-alpha">Stale fallback</a>',
      'Read the [write-up][ref].\n\n[ref]: /ja/works/fixture-work-portfolio "Details"',
      '<p>こちらは編集用の原稿です。</p>',
      'fixture-note-alpha'
    );
    note.run(
      '<p>Overlapping project details.</p>',
      'A case study for Polarity Beacon.',
      '<p>極性ビーコンの事例です。</p>',
      'fixture-note-beta'
    );
    sqlite.exec(`
      UPDATE works SET title = 'Polarity Beacon', title_ja = '極性ビーコン',
        body_html_ja = '<p><a href=../notes/fixture-note-alpha>記事</a></p>'
        WHERE slug = 'fixture-work-portfolio';
      UPDATE works SET body_html = '<p><a href="/notes/fixture-note-alpha">Draft</a></p>',
        published_en = 0 WHERE slug = 'fixture-work-alpha';
      UPDATE works SET body_html = '<p><a href="/notes/fixture-note-alpha">Scheduled</a></p>',
        publish_at = '2999-01-01' WHERE slug = 'fixture-archive-alpha';
      UPDATE works SET body_html = '<p><a href="/notes/fixture-note-alpha">Deleted</a></p>',
        deleted_at = '2025-01-01' WHERE slug = 'fixture-archive-beta';
    `);

    const selectedCandidates = [];
    function statement(sql, args = []) {
      return {
        bind: (...values) => statement(sql, values),
        async first() { return sqlite.prepare(sql).get(...args) ?? null; },
        async all() {
          const results = sqlite.prepare(sql).all(...args);
          if (sql.includes('AS needle')) selectedCandidates.push(...results.map(({ slug }) => slug));
          return { results };
        },
      };
    }
    const db = {
      prepare: statement,
      batch: (statements) => Promise.all(statements.map((statement) => statement.all())),
    };
    const slugs = (items) => items.map(({ slug }) => slug);
    for (const locale of ['en', 'ja']) {
      const { item: work } = await content.getWorkDetail(db, 'fixture-work-portfolio', locale);
      const { item: alpha } = await content.getNoteDetail(db, 'fixture-note-alpha', locale);
      const { item: beta } = await content.getNoteDetail(db, 'fixture-note-beta', locale);
      assert.deepEqual(slugs(await content.getRelatedNotes(db, work, locale)),
        ['fixture-note-alpha', 'fixture-note-beta']);
      assert.deepEqual(slugs(await content.getRelatedWorksForNotes(db, [alpha], locale)), [work.slug]);
      assert.deepEqual(slugs(await content.getRelatedWorksForNotes(db, [beta], locale)), [work.slug]);
      assert.deepEqual(slugs((await content.getTopicPage(db, 'fixture-topic', locale)).relatedWorks), [work.slug]);
      assert.deepEqual(slugs(await content.getRelatedNotes(db, alpha, locale)), []);
      assert.ok(!selectedCandidates.includes('fixture-work-alpha'));
    }
  } finally {
    sqlite.close();
  }
});

test('ranking rejects generic overlap and preserves cross-type links for identical slugs', () => {
  const work = { slug: 'fixture-shared', title: 'Polar Beacon', summary: 'A software project and design tool.' };
  const generic = { slug: 'fixture-generic', title: 'Software design tool', summary: 'A new project and tool.' };
  const substring = { slug: 'fixture-substring', title: 'Circumpolar beacons', summary: '' };
  const backlink = { slug: work.slug, title: 'Unrelated title', summary: '', relatedWorkSlugs: [work.slug] };
  const wrongKind = { ...backlink, slug: 'fixture-wrong-kind', relatedWorkSlugs: [], relatedNoteSlugs: [work.slug] };
  assert.deepEqual(content.rankRelatedItems(work, [generic, substring, backlink, wrongKind], 'works', 'notes'), [backlink]);
});
