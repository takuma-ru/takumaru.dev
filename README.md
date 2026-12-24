# takumaru.dev

Hono + Cloudflare Workers portfolio backed exclusively by Cloudflare D1 (`takumaru-dev-content`, binding `DB`).

Editorial content (Works, Notes, Topics, and uploaded Media) lives in D1 rather than in Git migrations or static source files. Live syntax highlighting runs dynamically through Shiki (`src/lib/highlight.ts`), and interactive Work demos/code examples (`src/demos/`, `src/components/WorkExamples.tsx`) are bundled with the application.

## Development (D1-only setup)

`wrangler d1 migrations apply` applies schema migrations only and leaves a local fresh empty DB with zero editorial rows. The Worker supports an empty DB cleanly (`/` and `/ja` render with empty Work/Notes sections, `/search-index.json` returns `[]`, and `/works`, `/notes`, detail, and topic routes return `404`).

```sh
pnpm install
pnpm run typegen
pnpm exec wrangler d1 migrations apply takumaru-dev-content --local --force
pnpm run content:backfill
pnpm run dev
```

### Optional explicit local fixture

To populate a local Wrangler D1 database with synthetic test data (explicit local opt-in only; never run against `--remote`):

```sh
pnpm exec wrangler d1 execute takumaru-dev-content --local --file tests/fixtures/content.sql
pnpm run content:backfill
```

## OG card generation (`OG_D1_SOURCE`)

`scripts/build-assets.mjs` generates localized `1200x630` OG card PNGs via `scripts/generate-og-images.mjs`:

- `OG_D1_SOURCE=remote`: Queries remote production D1 only and fails closed if credentials or D1 queries fail. `.github/workflows/deploy.yml` sets `OG_D1_SOURCE=remote` explicitly during production deploys.
- `OG_D1_SOURCE=local`: Queries the migrated local Wrangler D1 SQLite database (supports an empty DB with `0` cards).
- `OG_D1_SOURCE=migrations`: Applies `migrations/*.sql` in memory and loads `tests/fixtures/content.sql` if present (for local/test builds only).
- `OG_D1_SOURCE=auto` (default locally): Uses `remote` when both `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set (failing closed if only one is set or the remote query fails), otherwise `local` if a migrated Wrangler SQLite database exists, otherwise `migrations`.

## Save-time content pipeline (`works` and `notes`)

`works` and `notes` store both canonical source (`body_source` / `body_source_ja`, `body_format` / `body_format_ja` in `'html' | 'markdown'`) and pre-rendered sanitized Shiki HTML plus outline metadata (`body_rendered_html*`, `body_rendered_meta*`), while keeping `body_html` / `body_html_ja` populated for safe rollback, OG card generation, and legacy fallback.

Normal Worker reads serve pre-rendered D1 columns directly without running Markdown parsing, HTML sanitization, outline extraction, or Shiki at request time, and automatically fall back to `src/lib/render-content.ts` if a stored render is missing or stale.

### Export and edit an existing Work or Note

The trusted Node CLI (`scripts/content-cli.mjs`) runs through Wrangler D1, defaults to `--local` (`--remote` is explicit opt-in), guards concurrent edits via `content_revision` + `updated_at`, and handles D1 statement/row size limits.

```sh
# 1. Inspect / export current canonical source and revision (local by default; add --remote for production)
pnpm run content:get -- --type note --slug example-note --locale en --out /tmp/article.md --json

# 2. Save Markdown (inline HTML allowed) or HTML back with optimistic revision guard
pnpm run content:save -- --type note --slug example-note --locale en --format markdown --file /tmp/article.md --expected-revision 1

# Japanese Work example against remote D1
pnpm run content:save -- --remote --type work --slug example-work --locale ja --format html --file /tmp/work-ja.html --expected-revision 1
```

### Backfill, SEO checks, and deploy

- **Backfill (`pnpm run content:backfill` / `--remote`)**: Reads existing D1 rows and idempotently fills missing or stale pre-rendered columns without overwriting canonical source, overwriting custom edits, resetting `updated_at`, or reseeding rows.
- **SEO checks (`pnpm run check:seo` / `pnpm run check:seo:prod`)**: Read-only HTTP crawl and canonical/redirect verification; never modifies D1 or source files.
- **CI deploy (`.github/workflows/deploy.yml`)**: Runs typecheck, validates secrets, applies schema migrations (`wrangler d1 migrations apply --remote --force`), runs `node scripts/content-cli.mjs backfill --remote`, and deploys with `OG_D1_SOURCE=remote` without reseeding editorial content or overwriting source.

## Production Admin Save API

Authenticated same-origin `GET` / `PUT` endpoints (`/api/admin/{notes|works}/:slug?locale=en|ja`) for updating existing localized Work and Note bodies in production D1 are documented in [docs/production-save-api.md](docs/production-save-api.md).
