# Production Admin CMS & Save API (`takumaru.dev`)

The main Cloudflare Worker (`src/index.tsx`) exposes same-origin authenticated endpoints under `/api/admin/*` (`src/lib/admin-save.ts`, `src/lib/admin-media.ts`) for full editorial lifecycle management directly against production D1 (`takumaru-dev-content`, binding `DB`).

Ordinary public routes (`/`, `/works/*`, `/notes/*`, `/ja/*`, `/robots.txt`, `/sitemap.xml`, `/media/:id`) bypass admin authentication. Public media reads (`/media/:id`) are gated by the `cms_visible_works` and `cms_visible_notes` SQL views so uploaded media is only served while referenced by a currently live, non-deleted item.

## Endpoints

### Collection & Metadata Reads

- `GET /api/admin/{notes|works}`
  - Lists items with bilingual metadata, publication status (`"draft" | "scheduled" | "published"`), live state (`isLive`), `thumbnailPath`, `sortOrder`, `deletedAt`, `contentRevision`, `createdAt`, and `updatedAt` (plus `kind`, `year`, `discipline` for works; `publishedDate`, `dateLabel`, `tags` for notes).
  - Query parameters:
    - `deleted`: `"exclude"` (default), `"only"`, or `"include"` (shorthand `includeDeleted=1` is equivalent to `deleted=include`).
    - `status`: optional `"draft" | "scheduled" | "published"`.
    - `locale`: optional `"en" | "ja"` (filters by that locale when combined with `status`, or items with localized title/body/publication).
    - `slug`: optional exact slug filter.
- `GET /api/admin/{notes|works}/:slug/meta`
  - Returns `{ "ok": true, "type": "...", "item": { ... } }` for a single item (including soft-deleted items so revision and `deletedAt` can be inspected before restoring).
- `GET /api/admin/topics`
  - Lists existing topic/tag definitions (`slug`, `label`, `labelJa`, `description`, `descriptionJa`, `published`).

### Creation (Draft Default)

- `POST /api/admin/{notes|works}`
  - Requires `Content-Type: application/json` and `Origin: https://takumaru.dev`.
  - Creates a new Work or Note as a **draft by default** (`en.published: false`, `ja.published: false`, `deletedAt: null`, `contentRevision: 1`). Returns `201 Created` (`409` if `slug` already exists).
  - At least one locale (`en.title` or `ja.title`) must provide a non-empty title (`422` otherwise), supporting **English-only**, **Japanese-only**, and **bilingual** creation.
  - Top-level fields:
    - `slug` (required): lowercase alphanumeric/hyphen slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, not `topics` or `index`).
    - `thumbnailPath` (optional): `null`, `"/media/<64 lowercase hex>"`, or a safe local static image path (e.g. `"/thumbnails/example.webp"`).
    - `sortOrder` (optional integer, default `0`).
    - Works only: `kind` (`"selected" | "archive"`, default `"selected"`), `year` (non-empty string, default current UTC year).
    - Notes only: `publishedDate` (`"YYYY-MM-DD"`, default today's UTC date), `tags` (array of existing topic slug strings or `{ slug, label, labelJa?, description?, descriptionJa? }` objects for new tags).
  - Per-locale objects `en` and `ja` (each optional):
    - `title`, `summary`, `thumbnailAlt`, `published` (boolean, default `false`), `publishAt` (`null` or UTC/offset ISO-8601 timestamp), optional initial `source` + `format` (`"markdown" | "html"`), plus `discipline` (works) or `dateLabel` (notes).

### Metadata, Tags, Thumbnails & Scheduling (`PATCH`)

- `PATCH /api/admin/{notes|works}/:slug` (also aliased at `PATCH /api/admin/{notes|works}/:slug/meta`)
  - Requires `Content-Type: application/json`, `Origin: https://takumaru.dev`, and `expectedRevision` (positive integer; `expectedUpdatedAt` optional).
  - Rejects edits on soft-deleted rows with `409` until restored.
  - Performs atomic compare-and-swap (`WHERE id = ? AND content_revision = ? AND updated_at = ? AND deleted_at IS NULL`). On Notes, tag replacement (`note_topics`) is executed in the same D1 batch guarded by `mutation_token` and incremented `content_revision`, so concurrent conflicts never mutate tags.
  - Returns `200` with `{ "ok": true, "unchanged": true, ... }` without bumping `contentRevision` when no effective values or tags changed.
  - Allowed fields:
    - Top-level: `expectedRevision`, `expectedUpdatedAt`, `thumbnailPath`, `sortOrder`, plus `kind`/`year` (works) or `publishedDate`/`tags` (notes).
    - `en` / `ja` objects: `title`, `summary`, `thumbnailAlt`, `published`, `publishAt`, plus `discipline` (works) or `dateLabel` (notes).

### Localized Body Read & Save (`GET` / `PUT`)

- `GET /api/admin/{notes|works}/:slug?locale=en|ja`
  - Returns the canonical editable `source`, `format` (`"markdown"` or `"html"`), `contentRevision`, and `updatedAt` for an existing localized body (`404` if missing, deleted, or missing localized body).
  - Calling `GET /api/admin/{notes|works}/:slug` without `?locale=` returns `400`; use `GET /api/admin/{notes|works}/:slug/meta` for full item metadata.
- `PUT /api/admin/{notes|works}/:slug?locale=en|ja`
  - Requires `Content-Type: application/json`, `Origin: https://takumaru.dev`, and a JSON object body:
    ```json
    {
      "source": "## Updated heading\n\nBody text.",
      "format": "markdown",
      "expectedRevision": 1,
      "expectedUpdatedAt": "2026-12-24 00:00:00"
    }
    ```
  - Requires an existing localized title on the target locale (`404` if missing) and a non-deleted row (`409` if deleted). Works for both existing articles and newly created drafts that already have a localized title.
  - Runs the shared `renderContent` + `getWorkOutlineLabels` pipeline (Markdown/HTML -> `sanitize-html` -> outline IDs -> Shiki highlighting) **before** any D1 write.
  - Rejects empty, whitespace-only, or XSS-stripped empty bodies with `422`.
  - Bounds request bodies (`512 KiB`) and total D1 row size (`900,000` bytes across all columns) with `413`.
  - Performs an atomic compare-and-swap update (`WHERE id = ? AND content_revision = ? AND updated_at = ? AND deleted_at IS NULL`) without altering titles, publication flags, schedules, or the opposite locale.

### Soft Delete & Restore

- `DELETE /api/admin/{notes|works}/:slug`
  - Requires `Content-Type: application/json`, `Origin: https://takumaru.dev`, and `{ "expectedRevision": n, "expectedUpdatedAt"?: "..." }`.
  - Sets `deleted_at = CURRENT_TIMESTAMP` and increments `content_revision` via atomic CAS, preserving localized bodies, metadata, tags, and publication flags. Returns `200` with `unchanged: true` if already deleted (after CAS check).
- `POST /api/admin/{notes|works}/:slug/restore`
  - Requires `Content-Type: application/json`, `Origin: https://takumaru.dev`, and `{ "expectedRevision": n, "expectedUpdatedAt"?: "..." }`.
  - Clears `deleted_at = NULL` and increments `content_revision` via atomic CAS.

### Media Upload & Public Media Gating

- `POST /api/admin/media`
  - Requires Cloudflare Access JWT and `Origin: https://takumaru.dev` (same-origin checks run before reading the image stream).
  - Accepts raw `image/jpeg`, `image/png`, or `image/webp` body `<= 1 MiB` (rejecting SVG, mismatched magic bytes, or invalid dimensions with `415`/`413`).
  - Stores content-addressed bytes in `admin_media` (`id` = 64-char lowercase SHA-256 hex) and returns:
    ```json
    {
      "ok": true,
      "id": "<64 lowercase hex>",
      "thumbnailPath": "/media/<64 lowercase hex>",
      "mediaType": "image/webp",
      "width": 1200,
      "height": 630,
      "size": 12345
    }
    ```
- `GET /media/:id`
  - Public read endpoint (`src/index.tsx` -> `handlePublicMedia`). Serves stored bytes only while `/media/<id>` is referenced as `thumbnail_path` in `cms_visible_works` or `cms_visible_notes`; otherwise returns `404` (`Cache-Control: no-store`).

## Locale, Scheduling & Visibility Semantics

1. **No unintentional cross-locale publishing**:
   - `en` and `ja` each have independent publication state (`published_en` / `published_ja`) and schedule timestamps (`publish_at` / `publish_at_ja`).
   - Publishing or unpublishing `ja` never alters `en.published` or `en.publishAt`, and vice versa.
   - Publishing an English-only item exposes `/works/:slug` or `/notes/:slug` without `hreflang="ja"`. Publishing a Japanese-only item exposes `/ja/works/:slug` or `/ja/notes/:slug` without `hreflang="en"` or `x-default`.
   - Setting `en.published: true` requires a non-empty `en.title` (and non-empty EN body for Notes). Setting `ja.published: true` requires both non-empty `ja.title` and non-empty JA body (`422` otherwise).
2. **Future scheduling (`publishAt`)**:
   - `publishAt` accepts either an ISO-8601 timestamp with explicit timezone (`"2026-12-30T09:00:00+09:00"` or `"2026-12-30T00:00:00Z"`) or UTC `"YYYY-MM-DD HH:MM:SS"`, normalized to UTC in D1. Pass `null` to clear.
   - When `published: true` and `publishAt` is in the future, the locale's admin `status` is `"scheduled"` and `isLive` is `false`. Updating `published: true` without passing `publishAt` preserves an existing future schedule; pass `publishAt: null` to publish immediately.
3. **Public hiding & OG fallback**:
   - Drafts, soft-deleted items, and future-scheduled locales are excluded from homepages, `/works`, `/notes`, topic pages, `/search-index.json`, `/ja/search-index.json`, detail routes (`404` with `Cache-Control: no-store`), `hreflang` alternates, `/sitemap.xml`, `cms_visible_*` views, and build-time OG image generation (`scripts/generate-og-images.mjs`).
   - When a newly published item does not yet have a prebuilt static `/og/<locale>/<kind>/<slug>.png` asset in `ASSETS`, detail SSR pages fall back to `item.thumbnailPath` (if set) or `/thumbnails/takumaru-dev.webp` instead of emitting a broken `og:image` URL.

## Security & Cloudflare Access

- **Existing Google-only Access policy**: `/api/admin/*` is protected at the edge by the existing Google-only Cloudflare Access policy on `takumaru.dev` (`ACCESS_ALLOWED_EMAIL`), granting the owner full access to all `/api/admin/*` endpoints.
- **Optional dedicated AI Service Auth (`ACCESS_AI_CLIENT_ID`)**: When `ACCESS_AI_CLIENT_ID` is configured, `/api/admin/*` additionally accepts a single dedicated Cloudflare Access Service Token scoped strictly to the Notes editorial workflow:
  - **Allowed**: `GET /api/admin/notes`, `POST /api/admin/notes`, `GET /api/admin/notes/:slug?locale=en|ja`, `PUT /api/admin/notes/:slug?locale=en|ja`, `GET /api/admin/notes/:slug/meta`, `PATCH /api/admin/notes/:slug`, `PATCH /api/admin/notes/:slug/meta`, `GET /api/admin/topics`, and `POST /api/admin/media`.
  - **Forbidden (`403`)**: `DELETE /api/admin/notes/:slug`, `POST /api/admin/notes/:slug/restore`, and all `/api/admin/works*` endpoints.
- **Cryptographic JWT verification (`jose`)**: Every `/api/admin/*` request verifies the `Cf-Access-Jwt-Assertion` header against `https://takumaru-dev-pages.cloudflareaccess.com/cdn-cgi/access/certs` (`RS256`/`ES256`, exact `issuer`, exact `ACCESS_AUD` audience, required `exp`, `clockTolerance: 0`):
  - Owner JWTs must carry a valid single `email` claim matching `ACCESS_ALLOWED_EMAIL` (case-insensitive, constant-time).
  - Service Auth JWTs (only accepted when `ACCESS_AI_CLIENT_ID` is configured) must have no `email` claim, `type === "app"`, empty `sub === ""` (per Cloudflare Access Service Token JWT claims), and an exact `common_name` claim matching `ACCESS_AI_CLIENT_ID` (constant-time).
- **No bypasses or raw header trust**: `Authorization: Bearer ...` headers, cookies without `Cf-Access-Jwt-Assertion`, raw `CF-Access-Client-Id` / `CF-Access-Client-Secret` headers without a verified `Cf-Access-Jwt-Assertion`, and dev bypasses are rejected (`401`). Missing or malformed `ACCESS_AUD` / `ACCESS_ALLOWED_EMAIL` / `ACCESS_AI_CLIENT_ID` (when provided as non-empty) / `DB` configuration fails closed with `503` before touching D1.
- **Same-origin & response hardening**: Requests must target `https://takumaru.dev` (`403` otherwise); all non-`GET` methods (`POST`, `PUT`, `PATCH`, `DELETE`) require `Origin: https://takumaru.dev` (including Service Auth clients); any non-matching `Origin` or cross-site `Sec-Fetch-Site` is rejected (`403`); no CORS headers are emitted; admin JSON responses carry `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`; raw exceptions are never leaked.

### Cloudflare Service Auth Policy & Token Provisioning

1. **Create a dedicated Service Token in Cloudflare Zero Trust**:
   - Navigate to **Zero Trust > Access > Service Auth > Service Tokens** and create a single dedicated token (for example, `takumaru-dev-notes-ai`) with a deliberate expiration duration and rotation plan.
   - Copy the generated **Client ID** (`<32-hex>.access`) and **Client Secret**. Never commit either value into repository files, workflows, or logs.
2. **Attach a `Service Auth` policy to the `/api/admin/*` Access Application**:
   - Open the existing `takumaru.dev` Access Application whose Application Audience matches `ACCESS_AUD`.
   - Keep the existing human owner **Allow** policy (Google IdP) unchanged.
   - Add a separate policy with Action set to **Service Auth** (do **not** use `Allow` or `Bypass`), and add an **Include** rule matching **Service Token** = the dedicated token created in step 1.
   - When an authorized caller sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` to `https://takumaru.dev/api/admin/...`, Cloudflare Access validates them at the edge and forwards a signed `Cf-Access-Jwt-Assertion` JWT containing `type: "app"`, `sub: ""`, and `common_name: "<client-id>.access"` to the Worker.
3. **Configure Worker and caller secrets**:
   - Set the optional GitHub Actions repository secret `ACCESS_AI_CLIENT_ID` to the exact Client ID string (`<32-hex>.access`), then deploy.
   - Provide `CF-Access-Client-Id` and `CF-Access-Client-Secret` only to the dedicated AI Notes client environment (not to GitHub Actions).
   - Non-`GET` requests (`POST`, `PUT`, `PATCH`) from the automated client must still include `Origin: https://takumaru.dev` and `Content-Type: application/json` (or `image/jpeg|png|webp` for `/api/admin/media`).
4. **Revocation / Disabling**:
   - To disable Service Auth immediately, revoke or delete the Service Token in Cloudflare Zero Trust (or remove it from the `Service Auth` policy), remove `ACCESS_AI_CLIENT_ID` from GitHub repository secrets, and delete the existing Worker secret with `wrangler secret delete ACCESS_AI_CLIENT_ID` if it was previously deployed.

## Browser `fetch` Examples

Run from a signed-in browser session on `https://takumaru.dev` (Cloudflare Access attaches `Cf-Access-Jwt-Assertion` automatically on authenticated same-origin requests):

```js
// 1. Create a Japanese-only draft Note, upload a thumbnail, save JA Markdown, and schedule/publish JA only
async function createAndPublishJapaneseNote(imageBytes) {
  const mediaRes = await fetch('/api/admin/media', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'image/webp' },
    body: imageBytes,
  });
  const media = await mediaRes.json();
  if (!mediaRes.ok) throw new Error(media.error);

  const createRes = await fetch('/api/admin/notes', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      slug: 'ja-only-release-note',
      publishedDate: '2026-12-24',
      thumbnailPath: media.thumbnailPath,
      tags: ['developer-tools', { slug: 'cloudflare-d1', label: 'Cloudflare D1', labelJa: 'Cloudflare D1' }],
      ja: {
        title: '日本語のみのリリースノート',
        summary: '日本語だけで公開する記事の例です。',
        thumbnailAlt: 'リリースノートの図解',
      },
    }),
  });
  const created = await createRes.json();
  if (!createRes.ok) throw new Error(created.error);

  const putRes = await fetch('/api/admin/notes/ja-only-release-note?locale=ja', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      source: '## 本文\n\n日本語のみのノート本文です。',
      format: 'markdown',
      expectedRevision: created.contentRevision,
      expectedUpdatedAt: created.updatedAt,
    }),
  });
  const saved = await putRes.json();
  if (!putRes.ok) throw new Error(saved.error);

  const patchRes = await fetch('/api/admin/notes/ja-only-release-note', {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      expectedRevision: saved.contentRevision,
      expectedUpdatedAt: saved.updatedAt,
      ja: {
        published: true,
        publishAt: null,
      },
    }),
  });
  const published = await patchRes.json();
  if (!patchRes.ok) throw new Error(published.error);
  return published;
}

// 2. Edit an existing localized article body (preserve existing GET/PUT flow)
async function editLocalizedArticle({ type, slug, locale, nextSource, nextFormat }) {
  const endpoint = `/api/admin/${type}/${encodeURIComponent(slug)}?locale=${encodeURIComponent(locale)}`;

  const getRes = await fetch(endpoint, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  const current = await getRes.json();
  if (!getRes.ok) {
    throw new Error(`GET ${getRes.status}: ${current.error}`);
  }

  const putRes = await fetch(endpoint, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      source: nextSource,
      format: nextFormat ?? current.format,
      expectedRevision: current.contentRevision,
      expectedUpdatedAt: current.updatedAt,
    }),
  });
  const result = await putRes.json();
  if (putRes.status === 409) {
    throw new Error(`Conflict at revision ${result.currentRevision}; re-fetch and retry.`);
  }
  if (!putRes.ok) {
    throw new Error(`PUT ${putRes.status}: ${result.error}`);
  }
  return result;
}
```

## Deployment Secrets (`.github/workflows/deploy.yml`)

Configure these GitHub repository secrets before running the deploy workflow (never commit real owner emails, tokens, Client IDs, Client Secrets, or AUD values into repository files or logs):

- `ACCESS_AUD` (required): Cloudflare Access Application Audience (AUD) tag for `https://takumaru-dev-pages.cloudflareaccess.com`.
- `ACCESS_ALLOWED_EMAIL` (required): Single owner Google account email authorized to call `/api/admin/*`.
- `ACCESS_AI_CLIENT_ID` (optional): Exact Cloudflare Access Service Token Client ID (`<id>.access`) authorized for the Notes-only Service Auth scope. When unset/empty, deployment succeeds with Service Auth disabled.

The workflow validates all required secrets (and `ACCESS_AI_CLIENT_ID` when non-empty) before applying D1 migrations, writes `ACCESS_AUD`, `ACCESS_ALLOWED_EMAIL`, and (when set) `ACCESS_AI_CLIENT_ID` into a `0600` temporary JSON file cleaned up on exit, and passes it to `wrangler deploy --secrets-file` so Worker code and secrets deploy atomically without printing secret values.
