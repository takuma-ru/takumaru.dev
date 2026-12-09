ALTER TABLE works ADD COLUMN thumbnail_path TEXT;

UPDATE works
SET thumbnail_path = CASE slug
  WHEN 'vue-swipe-modal' THEN '/thumbnails/vue-swipe-modal.webp'
  WHEN 'auto-story-generator' THEN '/thumbnails/auto-story-generator.webp'
  WHEN 'dathra' THEN '/thumbnails/dathra.webp'
  WHEN 'rlse-ts' THEN '/thumbnails/rlse-ts.webp'
  WHEN 'vue-library-docs' THEN '/thumbnails/vue-library-docs.webp'
  WHEN 'chisk-taskmgt' THEN '/thumbnails/chisk-taskmgt.webp'
END
WHERE slug IN (
  'vue-swipe-modal',
  'auto-story-generator',
  'dathra',
  'rlse-ts',
  'vue-library-docs',
  'chisk-taskmgt'
);
