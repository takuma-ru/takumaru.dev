INSERT OR IGNORE INTO works (slug, kind, title, discipline, year, body_html, sort_order)
VALUES
  ('project-1', 'selected', 'Project title', 'Discipline', 'Year', NULL, 1),
  ('project-2', 'selected', 'Project title', 'Discipline', 'Year', NULL, 2),
  ('project-3', 'selected', 'Project title', 'Discipline', 'Year', NULL, 3),
  ('field-index', 'archive', 'Field Index', NULL, '2025', NULL, 1),
  ('interval-clock', 'archive', 'Interval Clock', NULL, '2024', NULL, 2),
  ('type-studies', 'archive', 'Type Studies', NULL, '2023', NULL, 3);

INSERT OR IGNORE INTO notes (slug, published_date, date_label, title, body_html, sort_order)
VALUES
  (
    'one-image-two-windows',
    '2026-12-08',
    'Dec 08, 2026',
    'One image, two windows',
    '<p>The wordmark and the band borrow colour from the same image. The space between them gives the eye a moment to recognise the gradient in both places.</p>',
    1
  ),
  (
    'choosing-a-rounded-typeface',
    '2026-12-04',
    'Dec 04, 2026',
    'Choosing a rounded typeface',
    '<p>I paired the wordmark with Allo. Its rounded strokes echo the curves of the logo.</p>',
    2
  );
