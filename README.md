# takumaru.dev

Hono + Cloudflare Workers portfolio backed by Cloudflare D1 (`takumaru-dev-content`, binding `DB`).

## Development

```sh
pnpm install
pnpm run typegen
pnpm exec wrangler d1 migrations apply takumaru-dev-content --local --force
pnpm run dev
```

## Editing content with Wrangler

Works (`works`) and Notes (`notes`) live in D1 and are seeded once by `migrations/0002_seed_initial_content.sql`.
For local edits, pass `--local` instead of `--remote`.

### Add or update a Work body (unlocks `/works/<slug>` link on the homepage)

```sh
pnpm exec wrangler d1 execute takumaru-dev-content --remote --command \
  "UPDATE works SET body_html = '<p>Project notes and <a href=\"https://example.com\">details</a>.</p>', updated_at = CURRENT_TIMESTAMP WHERE slug = 'field-index';"
```

### Add a new Note (HTML body is sanitized on render)

```sh
pnpm exec wrangler d1 execute takumaru-dev-content --remote --command \
  "INSERT INTO notes (slug, published_date, date_label, title, body_html) VALUES ('new-note', '2026-12-10', 'Dec 10, 2026', 'New note', '<p>Body with <strong>rich</strong> text.</p>');"
```

### Add a new Selected or Archive Work

```sh
pnpm exec wrangler d1 execute takumaru-dev-content --remote --command \
  "INSERT INTO works (slug, kind, title, discipline, year, body_html, sort_order) VALUES ('new-work', 'archive', 'New Work', NULL, '2026', '<p>Write-up.</p>', 0);"
```
