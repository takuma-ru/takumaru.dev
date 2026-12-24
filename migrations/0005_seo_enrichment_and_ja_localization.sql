ALTER TABLE works ADD COLUMN summary TEXT;
ALTER TABLE works ADD COLUMN thumbnail_alt TEXT;
ALTER TABLE works ADD COLUMN title_ja TEXT;
ALTER TABLE works ADD COLUMN discipline_ja TEXT;
ALTER TABLE works ADD COLUMN summary_ja TEXT;
ALTER TABLE works ADD COLUMN thumbnail_alt_ja TEXT;
ALTER TABLE works ADD COLUMN body_html_ja TEXT;
ALTER TABLE works ADD COLUMN published_ja INTEGER NOT NULL DEFAULT 0 CHECK (published_ja IN (0, 1));

ALTER TABLE notes ADD COLUMN summary TEXT;
ALTER TABLE notes ADD COLUMN date_label_ja TEXT;
ALTER TABLE notes ADD COLUMN title_ja TEXT;
ALTER TABLE notes ADD COLUMN summary_ja TEXT;
ALTER TABLE notes ADD COLUMN body_html_ja TEXT;
ALTER TABLE notes ADD COLUMN published_ja INTEGER NOT NULL DEFAULT 0 CHECK (published_ja IN (0, 1));

-- Historical SEO and localization backfills are retired. Existing D1 content is
-- preserved in place; fresh local databases receive synthetic test content only.
