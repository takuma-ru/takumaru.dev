# takumaru.dev

Hono + Cloudflare Workers portfolio backed by Cloudflare D1 (`takumaru-dev-content`, binding `DB`).

## Development

```sh
pnpm install
pnpm run typegen
pnpm exec wrangler d1 migrations apply takumaru-dev-content --local --force
pnpm run content:backfill
pnpm run dev
```

## Save-time content pipeline (`works` and `notes`)

`works` and `notes` store both canonical source (`body_source` / `body_source_ja`, `body_format` / `body_format_ja` in `'html' | 'markdown'`) and pre-rendered sanitized Shiki HTML plus outline metadata (`body_rendered_html*`, `body_rendered_meta*`), while keeping `body_html` / `body_html_ja` populated for safe rollback, OG card generation, and legacy fallback.

Normal Worker reads serve pre-rendered D1 columns directly without running Markdown parsing, HTML sanitization, outline extraction, or Shiki at request time, and automatically fall back to `src/lib/render-content.ts` if a stored render is missing or stale.

### Export and edit an existing Work or Note

The trusted Node CLI (`scripts/content-cli.mjs`) runs through Wrangler D1, defaults to `--local` (`--remote` is explicit opt-in), guards concurrent edits via `content_revision` + `updated_at`, and handles D1 statement/row size limits.

```sh
# 1. Inspect / export current canonical source and revision (local by default; add --remote for production)
pnpm run content:get -- --type note --slug android-chrome-thumbnail-view-transitions --locale en --out /tmp/article.md --json

# 2. Save Markdown (inline HTML allowed) or HTML back with optimistic revision guard
pnpm run content:save -- --type note --slug android-chrome-thumbnail-view-transitions --locale en --format markdown --file /tmp/article.md --expected-revision 1

# Japanese Work example against remote D1
pnpm run content:save -- --remote --type work --slug takumaru-dev --locale ja --format html --file /tmp/work-ja.html --expected-revision 1
```

### Backfill after migrations

Idempotent backfill reads current D1 rows and fills any missing or stale pre-rendered columns without overwriting custom edits or resetting `updated_at`. In CI (`.github/workflows/deploy.yml`), backfill runs after `wrangler d1 migrations apply --remote` and before `wrangler deploy`.

```sh
# Local backfill
pnpm run content:backfill

# Remote backfill
pnpm run content:backfill -- --remote
```

## Save Worker CPU Trial

An isolated trial Worker (`src/trial/save-worker.ts`) and CI workflow (`.github/workflows/save-worker-trial.yml`, triggered only on `experiment/save-worker-cpu`) measure Cloudflare request CPU for save-time `renderContent` + Shiki against a throwaway Worker and scratch D1. See [docs/save-worker-trial.md](docs/save-worker-trial.md).
