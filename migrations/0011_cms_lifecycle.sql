-- Additive CMS lifecycle columns, visibility indexes, and public media visibility views.
-- Preserves all existing live rows and legacy columns.

ALTER TABLE works ADD COLUMN published_en INTEGER NOT NULL DEFAULT 1 CHECK (published_en IN (0, 1));
ALTER TABLE works ADD COLUMN publish_at TEXT;
ALTER TABLE works ADD COLUMN publish_at_ja TEXT;
ALTER TABLE works ADD COLUMN deleted_at TEXT;

ALTER TABLE notes ADD COLUMN published_en INTEGER NOT NULL DEFAULT 1 CHECK (published_en IN (0, 1));
ALTER TABLE notes ADD COLUMN publish_at TEXT;
ALTER TABLE notes ADD COLUMN publish_at_ja TEXT;
ALTER TABLE notes ADD COLUMN deleted_at TEXT;
ALTER TABLE notes ADD COLUMN thumbnail_path TEXT;
ALTER TABLE notes ADD COLUMN thumbnail_alt TEXT;
ALTER TABLE notes ADD COLUMN thumbnail_alt_ja TEXT;
ALTER TABLE notes ADD COLUMN mutation_token TEXT;

UPDATE works SET published_en = published;
UPDATE works SET published_ja = 0 WHERE published = 0;

UPDATE notes SET published_en = published;
UPDATE notes SET published_ja = 0 WHERE published = 0;

CREATE INDEX IF NOT EXISTS idx_works_cms_visibility
  ON works (deleted_at, published, published_en, published_ja, kind, sort_order, id);

CREATE INDEX IF NOT EXISTS idx_notes_cms_visibility
  ON notes (deleted_at, published, published_en, published_ja, published_date DESC, sort_order, id DESC);

CREATE VIEW IF NOT EXISTS cms_visible_works AS
SELECT id, slug, thumbnail_path
FROM works
WHERE deleted_at IS NULL
  AND published = 1
  AND (
    (
      published_en = 1
      AND (publish_at IS NULL OR datetime(publish_at) <= datetime('now'))
      AND NULLIF(TRIM(COALESCE(title, '')), '') IS NOT NULL
      AND (
        (
          NULLIF(TRIM(COALESCE(body_source, body_html, '')), '') IS NOT NULL
          AND (
            body_rendered_meta IS NULL
            OR NOT json_valid(body_rendered_meta)
            OR json_extract(body_rendered_meta, '$.hasBody') = 1
          )
        )
        OR (body_html IS NULL AND body_source IS NULL)
      )
    )
    OR (
      published_ja = 1
      AND (publish_at_ja IS NULL OR datetime(publish_at_ja) <= datetime('now'))
      AND NULLIF(TRIM(COALESCE(title_ja, '')), '') IS NOT NULL
      AND NULLIF(TRIM(COALESCE(body_source_ja, body_html_ja, '')), '') IS NOT NULL
      AND (
        body_rendered_meta_ja IS NULL
        OR NOT json_valid(body_rendered_meta_ja)
        OR json_extract(body_rendered_meta_ja, '$.hasBody') = 1
      )
    )
  );

CREATE VIEW IF NOT EXISTS cms_visible_notes AS
SELECT id, slug, thumbnail_path
FROM notes
WHERE deleted_at IS NULL
  AND published = 1
  AND (
    (
      published_en = 1
      AND (publish_at IS NULL OR datetime(publish_at) <= datetime('now'))
      AND NULLIF(TRIM(COALESCE(title, '')), '') IS NOT NULL
      AND NULLIF(TRIM(COALESCE(body_source, body_html, '')), '') IS NOT NULL
      AND (
        body_rendered_meta IS NULL
        OR NOT json_valid(body_rendered_meta)
        OR json_extract(body_rendered_meta, '$.hasBody') = 1
      )
    )
    OR (
      published_ja = 1
      AND (publish_at_ja IS NULL OR datetime(publish_at_ja) <= datetime('now'))
      AND NULLIF(TRIM(COALESCE(title_ja, '')), '') IS NOT NULL
      AND NULLIF(TRIM(COALESCE(body_source_ja, body_html_ja, '')), '') IS NOT NULL
      AND (
        body_rendered_meta_ja IS NULL
        OR NOT json_valid(body_rendered_meta_ja)
        OR json_extract(body_rendered_meta_ja, '$.hasBody') = 1
      )
    )
  );
