INSERT INTO works (
  slug,
  kind,
  title,
  discipline,
  year,
  thumbnail_path,
  body_html,
  sort_order,
  published
)
VALUES (
  'takumaru-dev',
  'selected',
  'takumaru.dev',
  'Portfolio',
  '2026',
  '/thumbnails/takumaru-dev.webp',
  '<p>I built my personal portfolio with Hono TSX on Cloudflare Workers and D1. A scroll-linked hero banner reveals background artwork and collapses into a compact top strip, paired with cross-document shared thumbnail transitions into each project page.</p><p><a href="https://github.com/takuma-ru/takumaru.dev" rel="noopener noreferrer">View takumaru.dev on GitHub</a></p>',
  COALESCE((SELECT MIN(sort_order) - 1 FROM works WHERE kind = 'selected' AND slug != 'takumaru-dev'), 0),
  1
)
ON CONFLICT(slug) DO UPDATE SET
  kind = excluded.kind,
  title = excluded.title,
  discipline = excluded.discipline,
  year = excluded.year,
  thumbnail_path = excluded.thumbnail_path,
  body_html = excluded.body_html,
  sort_order = excluded.sort_order,
  published = excluded.published,
  updated_at = CURRENT_TIMESTAMP;
