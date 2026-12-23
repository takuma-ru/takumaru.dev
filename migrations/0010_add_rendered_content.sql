-- Additive save-time content storage for raw Markdown/HTML source, format,
-- pre-rendered Shiki HTML, heading outline metadata, and optimistic revision guard.
-- Legacy body_html and body_html_ja columns are preserved for safe rollback and backfill.

ALTER TABLE works ADD COLUMN body_source TEXT;
ALTER TABLE works ADD COLUMN body_format TEXT NOT NULL DEFAULT 'html' CHECK (body_format IN ('html', 'markdown'));
ALTER TABLE works ADD COLUMN body_rendered_html TEXT;
ALTER TABLE works ADD COLUMN body_rendered_meta TEXT;

ALTER TABLE works ADD COLUMN body_source_ja TEXT;
ALTER TABLE works ADD COLUMN body_format_ja TEXT NOT NULL DEFAULT 'html' CHECK (body_format_ja IN ('html', 'markdown'));
ALTER TABLE works ADD COLUMN body_rendered_html_ja TEXT;
ALTER TABLE works ADD COLUMN body_rendered_meta_ja TEXT;

ALTER TABLE works ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 1;

ALTER TABLE notes ADD COLUMN body_source TEXT;
ALTER TABLE notes ADD COLUMN body_format TEXT NOT NULL DEFAULT 'html' CHECK (body_format IN ('html', 'markdown'));
ALTER TABLE notes ADD COLUMN body_rendered_html TEXT;
ALTER TABLE notes ADD COLUMN body_rendered_meta TEXT;

ALTER TABLE notes ADD COLUMN body_source_ja TEXT;
ALTER TABLE notes ADD COLUMN body_format_ja TEXT NOT NULL DEFAULT 'html' CHECK (body_format_ja IN ('html', 'markdown'));
ALTER TABLE notes ADD COLUMN body_rendered_html_ja TEXT;
ALTER TABLE notes ADD COLUMN body_rendered_meta_ja TEXT;

ALTER TABLE notes ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 1;
