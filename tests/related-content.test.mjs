import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const rootDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
let tempDir;
let rankRelatedItems;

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
  ({ rankRelatedItems } = require(join(tempDir, 'content.js')));
});

after(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

test('related ranking uses explicit links, shared topics, relevant terms, recency, and a three-item cap', () => {
  const current = {
    slug: 'fixture-note-current',
    title: 'Storybook workflow',
    summary: 'A synthetic TypeScript note.',
    relatedText: 'This note covers Storybook automation and Vue components.',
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
      slug: 'fixture-note-term', title: 'Storybook automation', summary: 'Synthetic story.',
      dateTime: '2026-01-01',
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

  const related = rankRelatedItems(current, candidates, 'notes');
  assert.deepEqual(related.map((item) => item.slug), [
    'fixture-note-linked',
    'fixture-note-topic-new',
    'fixture-note-topic-old',
  ]);
});

test('related ranking recognizes explicit links in either direction and relevant work terms', () => {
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
      slug: 'fixture-note-unrelated', title: 'Travel journal', summary: 'Mountains and trains.',
      dateTime: '2026-01-01',
    },
  ];

  const related = rankRelatedItems(currentWork, candidates, 'notes');
  assert.deepEqual(related.map((item) => item.slug), [
    'fixture-note-explicit',
    'fixture-note-term',
  ]);
});
