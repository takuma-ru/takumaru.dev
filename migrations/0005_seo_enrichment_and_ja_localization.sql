-- Non-destructive SEO enrichment and Japanese localization for works and notes.
-- Safe on both fresh local baselines (0001..0004) and populated production D1.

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

-- 1. Fresh-baseline detection for works:
-- Only unpublish unedited 0002 placeholder works and seed missing known works
-- when the fresh 0002 placeholder baseline is still intact and none of the
-- six additional portfolio works have been added yet.
UPDATE works
SET published = 0
WHERE slug IN ('project-1', 'project-2', 'project-3', 'field-index', 'interval-clock', 'type-studies')
  AND body_html IS NULL
  AND EXISTS (SELECT 1 FROM works WHERE slug = 'project-1' AND title = 'Project title' AND body_html IS NULL)
  AND NOT EXISTS (
    SELECT 1 FROM works
    WHERE slug IN ('dathra', 'rlse-ts', 'auto-story-generator', 'vue-swipe-modal', 'chisk-taskmgt', 'vue-library-docs')
  );

INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published)
SELECT
  'dathra',
  'selected',
  'Dathra',
  'JavaScript framework',
  '2025',
  '/thumbnails/dathra.webp',
  '<p>A full-stack JavaScript framework project exploring TC39 Signals. Its design work asks which parts of a server-rendered page need client-side reactivity and which can stay as HTML.</p><p><a href="https://github.com/dathra/dathra" rel="noopener noreferrer">View Dathra on GitHub</a></p>',
  1,
  1
WHERE EXISTS (SELECT 1 FROM works WHERE slug = 'project-1' AND title = 'Project title' AND body_html IS NULL)
  AND NOT EXISTS (SELECT 1 FROM works WHERE slug = 'dathra');

INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published)
SELECT
  'rlse-ts',
  'selected',
  'rlse.ts',
  'Release tooling',
  '2024',
  '/thumbnails/rlse-ts.webp',
  '<p>Write an npm release as a sequence of TypeScript steps. Start with the npm preset, add a clean-working-tree check, then run the flow in dry-run mode before publishing.</p><p><a href="https://github.com/takuma-ru/rlse.ts" rel="noopener noreferrer">View rlse.ts on GitHub</a></p>',
  2,
  1
WHERE EXISTS (SELECT 1 FROM works WHERE slug = 'project-1' AND title = 'Project title' AND body_html IS NULL)
  AND NOT EXISTS (SELECT 1 FROM works WHERE slug = 'rlse-ts');

INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published)
SELECT
  'auto-story-generator',
  'selected',
  'auto-story-generator',
  'Storybook tooling',
  '2024',
  '/thumbnails/auto-story-generator.webp',
  '<p>Generates Storybook stories from component source files as they change. In a React project using Vite, a file pattern tells the plugin which components to turn into stories.</p><p><a href="https://github.com/takuma-ru/auto-story-generator" rel="noopener noreferrer">View auto-story-generator on GitHub</a></p>',
  3,
  1
WHERE EXISTS (SELECT 1 FROM works WHERE slug = 'project-1' AND title = 'Project title' AND body_html IS NULL)
  AND NOT EXISTS (SELECT 1 FROM works WHERE slug = 'auto-story-generator');

INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published)
SELECT
  'vue-swipe-modal',
  'selected',
  'vue-swipe-modal',
  'Vue component',
  '2021',
  '/thumbnails/vue-swipe-modal.webp',
  '<p>A bottom sheet for Vue that people can dismiss with a swipe. The component exposes its open state through <code>v-model</code>, so a button inside the sheet can close it too.</p><p><a href="https://github.com/takuma-ru/vue-swipe-modal" rel="noopener noreferrer">View vue-swipe-modal on GitHub</a></p>',
  4,
  1
WHERE EXISTS (SELECT 1 FROM works WHERE slug = 'project-1' AND title = 'Project title' AND body_html IS NULL)
  AND NOT EXISTS (SELECT 1 FROM works WHERE slug = 'vue-swipe-modal');

INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published)
SELECT
  'chisk-taskmgt',
  'archive',
  'CHISK',
  'Web app',
  '2020',
  '/thumbnails/chisk-taskmgt.webp',
  '<p>A personal task manager built with Vue and Firebase. Finishing tasks adds creatures to a small planet, making progress visible beyond the to-do list. This is the archived taskMGT edition of CHISK.</p><p><a href="https://github.com/takuma-ru/taskMGT" rel="noopener noreferrer">View CHISK on GitHub</a></p>',
  1,
  1
WHERE EXISTS (SELECT 1 FROM works WHERE slug = 'project-1' AND title = 'Project title' AND body_html IS NULL)
  AND NOT EXISTS (SELECT 1 FROM works WHERE slug = 'chisk-taskmgt');

INSERT INTO works (slug, kind, title, discipline, year, thumbnail_path, body_html, sort_order, published)
SELECT
  'vue-library-docs',
  'archive',
  'vue-library-docs',
  'Documentation tooling',
  '2023',
  '/thumbnails/vue-library-docs.webp',
  '<p>A Nuxt layer for documenting Vue libraries. A project can extend the layer in its Nuxt configuration to use its documentation templates and components.</p><p><a href="https://github.com/takuma-ru/vue-library-docs" rel="noopener noreferrer">View vue-library-docs on GitHub</a></p>',
  2,
  1
WHERE EXISTS (SELECT 1 FROM works WHERE slug = 'project-1' AND title = 'Project title' AND body_html IS NULL)
  AND NOT EXISTS (SELECT 1 FROM works WHERE slug = 'vue-library-docs');

-- 2. Fresh-baseline detection for notes:
-- Unpublish 0002 seed notes and insert the five live notes only when none of the
-- five live notes exist yet and the 0002 baseline is still present.
UPDATE notes
SET published = 0
WHERE slug IN ('one-image-two-windows', 'choosing-a-rounded-typeface')
  AND EXISTS (SELECT 1 FROM notes WHERE slug = 'one-image-two-windows' AND title = 'One image, two windows')
  AND NOT EXISTS (
    SELECT 1 FROM notes
    WHERE published_date IN ('2026-09-30', '2026-05-21', '2024-05-09', '2024-04-14', '2023-06-20')
  );

-- Wait: check if fresh baseline still holds by checking unpublished 0002 note + absence of live note
INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published)
SELECT
  'where-the-server-hands-off-to-the-client',
  '2026-09-30',
  'Sep 30, 2026',
  'Where the server hands off to the client',
  '<p>A Dathra design proposal puts the first render on the server. The client can activate an existing part of the page after checking which interactions it supports. The proposal puts those two jobs in separate packages.</p><p><a href="https://github.com/dathra/dathra/pull/261" rel="noopener noreferrer">Read the proposal on GitHub</a></p>',
  1,
  1
WHERE EXISTS (SELECT 1 FROM notes WHERE slug = 'one-image-two-windows' AND title = 'One image, two windows' AND published = 0)
  AND NOT EXISTS (SELECT 1 FROM notes WHERE published_date = '2026-09-30' AND title = 'Where the server hands off to the client')
  AND NOT EXISTS (SELECT 1 FROM notes WHERE slug = 'where-the-server-hands-off-to-the-client');

INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published)
SELECT
  'running-release-checks-in-parallel',
  '2026-05-21',
  'May 21, 2026',
  'Running release checks in parallel',
  '<p>In rlse.ts, <code>steps.parallel()</code> groups independent tasks into one release step. Its result lists which tasks succeeded, failed or were skipped. If a task fails, the step can roll back the tasks that already finished.</p><p><a href="https://github.com/takuma-ru/rlse.ts/pull/42" rel="noopener noreferrer">Read the pull request on GitHub</a></p>',
  2,
  1
WHERE EXISTS (SELECT 1 FROM notes WHERE slug = 'one-image-two-windows' AND title = 'One image, two windows' AND published = 0)
  AND NOT EXISTS (SELECT 1 FROM notes WHERE published_date = '2026-05-21' AND title = 'Running release checks in parallel')
  AND NOT EXISTS (SELECT 1 FROM notes WHERE slug = 'running-release-checks-in-parallel');

INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published)
SELECT
  'keeping-a-vue-modal-in-sync-with-escape',
  '2024-05-09',
  'May 09, 2024',
  'Keeping a Vue modal in sync with Escape',
  '<p>A native dialog can close when someone presses Escape. In a Vue app, the parent component also needs to know that the sheet has closed. In vue-swipe-modal, the dialog’s <code>cancel</code> event now sets <code>v-model</code> to <code>false</code>, so the parent sees the same state as the person using the sheet.</p><p><a href="https://github.com/takuma-ru/vue-swipe-modal/pull/107" rel="noopener noreferrer">See the event handler in PR #107</a></p>',
  3,
  1
WHERE EXISTS (SELECT 1 FROM notes WHERE slug = 'one-image-two-windows' AND title = 'One image, two windows' AND published = 0)
  AND NOT EXISTS (SELECT 1 FROM notes WHERE published_date = '2024-05-09' AND title = 'Keeping a Vue modal in sync with Escape')
  AND NOT EXISTS (SELECT 1 FROM notes WHERE slug = 'keeping-a-vue-modal-in-sync-with-escape');

INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published)
SELECT
  'finding-storybook-components-on-windows',
  '2024-04-14',
  'Apr 14, 2024',
  'Finding Storybook components on Windows',
  '<p>Auto Story Generator scans component files during a build. On Windows, a project path can contain backslashes while a glob pattern uses forward slashes. The fix normalizes the project root, the search pattern and each matched file path before passing them to the story generator.</p><p><a href="https://github.com/takuma-ru/auto-story-generator/pull/76" rel="noopener noreferrer">See the path handling in PR #76</a></p>',
  4,
  1
WHERE EXISTS (SELECT 1 FROM notes WHERE slug = 'one-image-two-windows' AND title = 'One image, two windows' AND published = 0)
  AND NOT EXISTS (SELECT 1 FROM notes WHERE published_date = '2024-04-14' AND title = 'Finding Storybook components on Windows')
  AND NOT EXISTS (SELECT 1 FROM notes WHERE slug = 'finding-storybook-components-on-windows');

INSERT INTO notes (slug, published_date, date_label, title, body_html, sort_order, published)
SELECT
  'four-ways-to-animate-a-react-accordion',
  '2023-06-20',
  'Jun 20, 2023',
  'Four ways to animate a React accordion',
  '<p>I compared four versions of the same React accordion: native <code>details</code>, the Web Animations API, Framer Motion and React Spring. The tricky part was animating a panel whose height depends on its contents. In the Framer Motion version I could animate to <code>height: auto</code>; in the Web Animations API version I measured the open panel first.</p><p><a href="https://zenn.dev/takumaru/articles/e8b6a0df7a72cd" rel="noopener noreferrer">Read the comparison in Japanese</a> · <a href="https://github.com/takuma-ru/next-anim-lib-comparison" rel="noopener noreferrer">See the four implementations</a></p>',
  5,
  1
WHERE EXISTS (SELECT 1 FROM notes WHERE slug = 'one-image-two-windows' AND title = 'One image, two windows' AND published = 0)
  AND NOT EXISTS (SELECT 1 FROM notes WHERE published_date = '2023-06-20' AND title = 'Four ways to animate a React accordion')
  AND NOT EXISTS (SELECT 1 FROM notes WHERE slug = 'four-ways-to-animate-a-react-accordion');

-- 3. Editorial enrichment & Japanese localization for the seven works.
-- Enriches body_html only when it matches the un-enriched baseline so subsequent user edits are preserved.

UPDATE works
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Personal portfolio built with Hono JSX on Cloudflare Workers and D1, featuring scroll-linked artwork, shared view transitions, and bilingual EN/JA routes.'),
  thumbnail_alt = COALESCE(NULLIF(TRIM(thumbnail_alt), ''), 'Mint, cyan, and indigo diagonal gradient artwork used as the takumaru.dev portfolio background'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'takumaru.dev'),
  discipline_ja = COALESCE(NULLIF(TRIM(discipline_ja), ''), 'ポートフォリオ'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'Hono JSX、Cloudflare Workers、Cloudflare D1 で構築した takuma-ru の個人ポートフォリオ。スクロール連動アートワークや View Transitions、日英二言語ルートを備えています。'),
  thumbnail_alt_ja = COALESCE(NULLIF(TRIM(thumbnail_alt_ja), ''), 'takumaru.dev ポートフォリオの背景に使われているミントからシアン、藍色のグラデーションアートワーク'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'I built my personal portfolio with Hono TSX on Cloudflare Workers and D1.') > 0 AND LENGTH(TRIM(body_html)) < 450)
    THEN '<p>I built my personal portfolio with Hono JSX on Cloudflare Workers and Cloudflare D1. Works and notes are stored in D1, sanitized on render with <code>sanitize-html</code>, and served as server-rendered HTML across English and Japanese routes.</p><h3>Interface and motion</h3><p>A scroll-linked hero banner reveals background artwork as it loads and collapses into a compact top strip as the page scrolls. Navigating between the portfolio home and project detail pages uses cross-document View Transitions (<code>pageswap</code> and <code>pagereveal</code>) to pair shared thumbnails, titles, and metadata, while respecting <code>prefers-reduced-motion</code> and system, light, and dark themes.</p><h3>Related work and links</h3><ul><li><a href="/works/dathra">Dathra</a> — explores explicit server-to-client rendering boundaries</li><li><a href="/works/rlse-ts">rlse.ts</a> — TypeScript release workflow runner</li><li><a href="https://github.com/takuma-ru/takumaru.dev" rel="noopener noreferrer">View takumaru.dev on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p>Hono JSX、Cloudflare Workers、Cloudflare D1 を組み合わせて構築した個人ポートフォリオサイトです。制作実績と技術ノートを D1 に格納し、レンダリング時に <code>sanitize-html</code> でサニタイズした上で、英語と日本語の各ルートをサーバーサイドレンダリングで配信しています。</p><h3>UI とモーション設計</h3><p>トップのヒーローバナーはスクロール量に応じて背景アートワークを見せながら上部の細い帯へと収縮します。一覧と個別ページ間の遷移にはクロスドキュメントの View Transitions（<code>pageswap</code> / <code>pagereveal</code>）を用い、サムネイル・タイトル・メタデータを連続して結びつつ、<code>prefers-reduced-motion</code> やシステム・ライト・ダークのテーマ切り替えにも対応しています。</p><h3>関連する実績とリンク</h3><ul><li><a href="/ja/works/dathra">Dathra</a> — サーバー描画とクライアント起動の境界を探るフレームワーク設計</li><li><a href="/ja/works/rlse-ts">rlse.ts</a> — TypeScript 製のリリースワークフローランナー</li><li><a href="https://github.com/takuma-ru/takumaru.dev" rel="noopener noreferrer">GitHub で takumaru.dev を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE slug = 'takumaru-dev';

UPDATE works
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Full-stack JavaScript framework exploring TC39 Signals and explicit boundaries between authoritative server rendering and selective client activation.'),
  thumbnail_alt = COALESCE(NULLIF(TRIM(thumbnail_alt), ''), 'Dathra project card showing its black-and-red geometric emblem and the tagline "A full-stack JS framework that works with the new order TC39 Signals"'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'Dathra'),
  discipline_ja = COALESCE(NULLIF(TRIM(discipline_ja), ''), 'JavaScript フレームワーク'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'TC39 Signals を軸に、サーバーでの初期描画とクライアントでの選択的なアクティベーション境界を検証するフルスタック JavaScript フレームワーク。'),
  thumbnail_alt_ja = COALESCE(NULLIF(TRIM(thumbnail_alt_ja), ''), '黒と赤の幾何学シンボルと「A full-stack JS framework that works with the new order TC39 Signals」のタグラインを載せた Dathra のカード'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'A full-stack JavaScript framework project exploring TC39 Signals.') > 0 AND LENGTH(TRIM(body_html)) < 400)
    THEN '<p>Dathra is an MPL-2.0 TypeScript monorepo exploring how a full-stack JavaScript framework can build on TC39 Signals. Rather than treating every server-rendered element as a hydration target, its architecture focuses on separating static HTML from explicit reactive islands and operations.</p><h3>Package architecture</h3><p>The repository organizes reactivity, shared primitives, components, build plugins, and optional state into focused packages, with design proposals splitting server rendering (<code>@dathra/server</code>) from capability-checked client activation (<code>@dathra/client</code>). Package releases in the workspace use <a href="/works/rlse-ts">rlse.ts</a>.</p><h3>Related notes and links</h3><ul><li><a href="/notes/where-the-server-hands-off-to-the-client">Note: Where the server hands off to the client</a> (Proposal #260)</li><li><a href="/works/takumaru-dev">takumaru.dev</a> — server-rendered Hono portfolio</li><li><a href="https://dathra.takumaru.dev" rel="noopener noreferrer">Dathra Documentation</a></li><li><a href="https://github.com/dathra/dathra" rel="noopener noreferrer">View Dathra on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p>Dathra は、TC39 Signals を基盤にしたフルスタック JavaScript フレームワークの設計を探る MPL-2.0 ライセンスの TypeScript モノレポです。サーバーで描画したページ全体を一律にハイドレーションするのではなく、静的な HTML として残す部分とクライアントでリアクティブに動かす部分の境界を明示するアプローチを検証しています。</p><h3>パッケージ構成と設計</h3><p>リアクティビティ基盤や共通プリミティブ、コンポーネント、ビルドプラグイン、任意のストアをパッケージ単位で整理し、設計提案では初期 DOM と状態の正本を持つ <code>@dathra/server</code> と、宣言された capability を検証してから起動する <code>@dathra/client</code> への責務分割を定めています。リポジトリ内のリリース手順には <a href="/ja/works/rlse-ts">rlse.ts</a> を採用しています。</p><h3>関連ノートとリンク</h3><ul><li><a href="/ja/notes/where-the-server-hands-off-to-the-client">ノート: サーバー描画からクライアント起動への境界設計</a>（Proposal #260）</li><li><a href="/ja/works/takumaru-dev">takumaru.dev</a> — サーバーサイドレンダリングを採用したポートフォリオ</li><li><a href="https://dathra.takumaru.dev" rel="noopener noreferrer">Dathra ドキュメント</a></li><li><a href="https://github.com/dathra/dathra" rel="noopener noreferrer">GitHub で Dathra を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE slug = 'dathra';

UPDATE works
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'TypeScript release workflow runner and rlse CLI with reusable safety steps, presets, dry-run execution, parallel task steps, and rollback hooks.'),
  thumbnail_alt = COALESCE(NULLIF(TRIM(thumbnail_alt), ''), 'Minimalist black rocket silhouette ascending along a curved path on an off-white background for rlse.ts'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'rlse.ts'),
  discipline_ja = COALESCE(NULLIF(TRIM(discipline_ja), ''), 'リリースツール'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), '再利用可能な安全ステップ、プリセット、ドライラン、並列実行、ロールバックフックを備えた TypeScript 製リリースワークフローランナーと rlse CLI。'),
  thumbnail_alt_ja = COALESCE(NULLIF(TRIM(thumbnail_alt_ja), ''), 'オフホワイトの背景に曲線を描いて上昇する黒いロケットのシルエットを用いた rlse.ts のサムネイル'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'Write an npm release as a sequence of TypeScript steps.') > 0 AND LENGTH(TRIM(body_html)) < 400)
    THEN '<p><code>rlse.ts</code> is an MPL-2.0 TypeScript release workflow runner paired with the <code>rlse</code> CLI. Package authors describe releases as explicit TypeScript code in <code>rlse.config.ts</code> (or <code>.js</code>, <code>.mjs</code>, <code>.json</code>), bridging one-off release scripts and heavier workflow tools.</p><h3>Typed steps, presets, and safety checks</h3><p>You can start from <code>presets.npmRelease()</code> and compose steps such as <code>steps.checkCleanWorkingTree()</code>, <code>steps.releaseBranchName()</code>, and <code>steps.parallel()</code>. Each step passes typed results forward, supports dry-run execution before publishing, and can run rollback hooks if a step fails mid-flow.</p><h3>Related notes and links</h3><ul><li><a href="/notes/running-release-checks-in-parallel">Note: Running release checks in parallel</a> (PR #42)</li><li><a href="/works/dathra">Dathra</a> — uses <code>rlse.config.ts</code> in its monorepo</li><li><a href="https://rlse.takumaru.dev" rel="noopener noreferrer">rlse.ts Documentation</a></li><li><a href="https://github.com/takuma-ru/rlse.ts" rel="noopener noreferrer">View rlse.ts on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p><code>rlse.ts</code> は、<code>rlse</code> CLI とともに提供する MPL-2.0 ライセンスの TypeScript 製リリースワークフローランナーです。<code>rlse.config.ts</code>（または <code>.js</code>・<code>.mjs</code>・<code>.json</code>）にリリース手順を通常の TypeScript コードとして記述でき、使い捨てのリリーススクリプトと大規模なリリース管理ツールの間を埋めます。</p><h3>型付きステップと安全機構</h3><p><code>presets.npmRelease()</code> を起点に、<code>steps.checkCleanWorkingTree()</code> や <code>steps.releaseBranchName()</code>、<code>steps.parallel()</code> などのステップを自由に組み合わせられます。各ステップの結果は型付きで後続へ渡され、公開前のドライラン検証や、途中失敗時のロールバック処理にも対応しています。</p><h3>関連ノートとリンク</h3><ul><li><a href="/ja/notes/running-release-checks-in-parallel">ノート: rlse.ts でリリース前チェックを並列実行する</a>（PR #42）</li><li><a href="/ja/works/dathra">Dathra</a> — モノレポのリリース設定に <code>rlse.config.ts</code> を利用</li><li><a href="https://rlse.takumaru.dev" rel="noopener noreferrer">rlse.ts ドキュメント</a></li><li><a href="https://github.com/takuma-ru/rlse.ts" rel="noopener noreferrer">GitHub で rlse.ts を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE slug = 'rlse-ts';

UPDATE works
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Unplugin-based developer tool that generates Storybook story files in real time from component source files across React and Lit, with Vue and Angular in progress.'),
  thumbnail_alt = COALESCE(NULLIF(TRIM(thumbnail_alt), ''), 'Dark card for @takuma-ru/auto-story-generator featuring a layered pink, blue, and orange triangle mark and tagline for Storybook story generation'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'auto-story-generator'),
  discipline_ja = COALESCE(NULLIF(TRIM(discipline_ja), ''), 'Storybook ツール'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'unplugin を基盤に、React や Lit などのコンポーネントファイルから Storybook のストーリーファイルをリアルタイム生成する開発支援プラグイン。'),
  thumbnail_alt_ja = COALESCE(NULLIF(TRIM(thumbnail_alt_ja), ''), 'ピンク・青・オレンジの三角形マークと Storybook 自動生成の説明を配した @takuma-ru/auto-story-generator のカード'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'Generates Storybook stories from component source files as they change.') > 0 AND LENGTH(TRIM(body_html)) < 400)
    THEN '<p><code>@takuma-ru/auto-story-generator</code> is an ISC-licensed TypeScript plugin built on <code>unplugin</code> that generates Storybook story files automatically as component files change. Configuring the plugin inside <code>.storybook/main.ts</code> with a framework preset and glob <code>imports</code> keeps story boilerplate synchronized with component code.</p><h3>Framework presets and build integration</h3><p>The generator supports React and Lit out of the box, with Vue and Angular support tracked in progress. During Vite builds and dev watches, it normalizes project paths across platforms and generates stories for matched components without manual file scaffolding.</p><h3>Related notes and links</h3><ul><li><a href="/notes/finding-storybook-components-on-windows">Note: Finding Storybook components on Windows</a> (PR #76)</li><li><a href="/works/vue-library-docs">vue-library-docs</a> — companion documentation tooling for component libraries</li><li><a href="https://auto-story-generator.takumaru.dev" rel="noopener noreferrer">auto-story-generator Documentation</a></li><li><a href="https://github.com/takuma-ru/auto-story-generator" rel="noopener noreferrer">View auto-story-generator on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p><code>@takuma-ru/auto-story-generator</code> は、<code>unplugin</code> 上に構築した ISC ライセンスの TypeScript プラグインです。<code>.storybook/main.ts</code> にフレームワークプリセットと <code>imports</code> の glob パターンを設定しておくと、コンポーネントファイルの変更に合わせて Storybook のストーリーファイルを自動生成します。</p><h3>対応フレームワークとビルド連携</h3><p>React と Lit をサポートしており、Vue と Angular への対応も進めています。Vite などのビルド時や監視実行時には、OS 間のパス区切り文字の違いを正規化したうえで対象コンポーネントを検出し、手作業での雛形作成を減らします。</p><h3>関連ノートとリンク</h3><ul><li><a href="/ja/notes/finding-storybook-components-on-windows">ノート: Windows 環境で Storybook 用コンポーネントを正しく検出する</a>（PR #76）</li><li><a href="/ja/works/vue-library-docs">vue-library-docs</a> — コンポーネントライブラリ向けのドキュメント基盤</li><li><a href="https://auto-story-generator.takumaru.dev" rel="noopener noreferrer">auto-story-generator ドキュメント</a></li><li><a href="https://github.com/takuma-ru/auto-story-generator" rel="noopener noreferrer">GitHub で auto-story-generator を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE slug = 'auto-story-generator';

UPDATE works
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Swipeable bottom sheet modal component for Vue 3 with v-model state synchronization, snapPoint configuration, and Escape-key dismissal.'),
  thumbnail_alt = COALESCE(NULLIF(TRIM(thumbnail_alt), ''), 'Dark card for @takuma-ru/vue-swipe-modal with its green-and-slate emblem and tagline "Modal window that can be swiped to close. (Swipeable Bottom Sheet)"'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'vue-swipe-modal'),
  discipline_ja = COALESCE(NULLIF(TRIM(discipline_ja), ''), 'Vue コンポーネント'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'スワイプ操作や Escape キーで閉じられる Vue 3 向けボトムシートモーダル。v-model による状態同期とスナップポイント指定に対応しています。'),
  thumbnail_alt_ja = COALESCE(NULLIF(TRIM(thumbnail_alt_ja), ''), '緑とスレート色のロゴと「Modal window that can be swiped to close.」の表記を配した @takuma-ru/vue-swipe-modal のカード'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'A bottom sheet for Vue that people can dismiss with a swipe.') > 0 AND LENGTH(TRIM(body_html)) < 400)
    THEN '<p><code>@takuma-ru/vue-swipe-modal</code> is an MIT-licensed Vue 3 bottom sheet component written in TypeScript (v5+, following earlier v4 support for Vue 2). Visitors can dismiss the sheet by swiping down, clicking controls inside the sheet, or pressing Escape.</p><h3>State synchronization and native dialog behavior</h3><p><code>SwipeModal</code> exposes open state through <code>v-model</code> alongside <code>snapPoint</code> options such as <code>"auto"</code> and customizable CSS hooks (<code>.modal-style</code>) for light and dark color schemes. Handling the underlying <code>&lt;dialog&gt;</code> <code>cancel</code> event ensures Escape-key dismissal updates <code>v-model</code> cleanly.</p><h3>Related notes and links</h3><ul><li><a href="/notes/keeping-a-vue-modal-in-sync-with-escape">Note: Keeping a Vue modal in sync with Escape</a> (PR #107)</li><li><a href="/works/vue-library-docs">vue-library-docs</a> — Nuxt documentation layer for Vue libraries</li><li><a href="https://vue-swipe-modal.takumaru.dev/" rel="noopener noreferrer">vue-swipe-modal Site</a></li><li><a href="https://github.com/takuma-ru/vue-swipe-modal" rel="noopener noreferrer">View vue-swipe-modal on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p><code>@takuma-ru/vue-swipe-modal</code> は、TypeScript で実装された MIT ライセンスの Vue 3 用ボトムシートモーダルコンポーネントです（v5 以降が Vue 3 対応、Vue 2 向けは v4 系で提供）。下方向へのスワイプ操作だけでなく、シート内のボタンや Escape キーでも閉じられます。</p><h3>v-model 同期とダイアログ制御</h3><p><code>SwipeModal</code> は <code>v-model</code> で開閉状態を公開し、<code>snapPoint="auto"</code> などのスナップ指定やライト・ダーク配色向けのスタイル拡張（<code>.modal-style</code>）を備えています。さらに <code>&lt;dialog&gt;</code> 要素の <code>cancel</code> イベントを捕捉して <code>v-model</code> を更新することで、Escape キー操作時にも親側の状態を正確に保ちます。</p><h3>関連ノートとリンク</h3><ul><li><a href="/ja/notes/keeping-a-vue-modal-in-sync-with-escape">ノート: Vue モーダルで Escape キーと v-model を同期する</a>（PR #107）</li><li><a href="/ja/works/vue-library-docs">vue-library-docs</a> — Vue ライブラリ向けのドキュメントテンプレート</li><li><a href="https://vue-swipe-modal.takumaru.dev/" rel="noopener noreferrer">vue-swipe-modal サイト</a></li><li><a href="https://github.com/takuma-ru/vue-swipe-modal" rel="noopener noreferrer">GitHub で vue-swipe-modal を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE slug = 'vue-swipe-modal';

UPDATE works
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Reusable Nuxt layer providing templates, components, and app.config.ts metadata schemas for documenting Vue 2, Vue 3, and Nuxt libraries.'),
  thumbnail_alt = COALESCE(NULLIF(TRIM(thumbnail_alt), ''), 'Light card for @takuma-ru/vue-library-docs showing its blue isometric cube mark and tagline "Documentation template for vue library"'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'vue-library-docs'),
  discipline_ja = COALESCE(NULLIF(TRIM(discipline_ja), ''), 'ドキュメント基盤'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'Vue 2・Vue 3・Nuxt ライブラリのドキュメント向けにテンプレート、コンポーネント、app.config.ts スキーマを提供する再利用可能な Nuxt レイヤー。'),
  thumbnail_alt_ja = COALESCE(NULLIF(TRIM(thumbnail_alt_ja), ''), '青いアイソメトリックキューブのロゴと「Documentation template for vue library」を掲載した @takuma-ru/vue-library-docs のカード'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'A Nuxt layer for documenting Vue libraries.') > 0 AND LENGTH(TRIM(body_html)) < 400)
    THEN '<p><code>@takuma-ru/vue-library-docs</code> is an MIT-licensed Nuxt layer built with Vue to standardize documentation sites for Vue and Nuxt packages. By adding the package to <code>extends</code> in Nuxt config and setting <code>vueLibraryDocs.isUsePlugin</code>, a library repository inherits the documentation templates and components without duplicating site scaffolding.</p><h3>Configuration-driven library metadata</h3><p>Project details—such as <code>libName</code>, repository and npm links, social handles, and a <code>supportVersion</code> matrix covering Vue 2, Vue 2.7, Vue 3, Nuxt 2, and Nuxt 3—live in <code>app.config.ts</code> alongside Markdown pages in <code>content/</code>.</p><h3>Related work and links</h3><ul><li><a href="/works/vue-swipe-modal">vue-swipe-modal</a> — Vue library work documented in the same ecosystem</li><li><a href="/works/auto-story-generator">auto-story-generator</a> — companion tooling for component previews</li><li><a href="https://github.com/takuma-ru/vue-library-docs" rel="noopener noreferrer">View vue-library-docs on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p><code>@takuma-ru/vue-library-docs</code> は、Vue・Nuxt 向けパッケージのドキュメントサイトを素早く整えるための MIT ライセンス Nuxt レイヤーです。Nuxt 設定の <code>extends</code> に指定して <code>vueLibraryDocs.isUsePlugin</code> を有効にするだけで、共通のテンプレートやコンポーネントを各ライブラリ側へ組み込めます。</p><h3>設定ファイル駆動のライブラリ情報</h3><p><code>app.config.ts</code> にライブラリ名やリポジトリ・npm の URL、SNS アカウント、さらに Vue 2 / 2.7 / 3 および Nuxt 2 / 3 への対応状況（<code>supportVersion</code>）を記述し、<code>content/</code> 配下の Markdown からドキュメントページを構成できます。</p><h3>関連する実績とリンク</h3><ul><li><a href="/ja/works/vue-swipe-modal">vue-swipe-modal</a> — 同じ Vue エコシステムで公開しているライブラリ</li><li><a href="/ja/works/auto-story-generator">auto-story-generator</a> — コンポーネント開発向けの関連ツール</li><li><a href="https://github.com/takuma-ru/vue-library-docs" rel="noopener noreferrer">GitHub で vue-library-docs を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE slug = 'vue-library-docs';

UPDATE works
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Archived personal task manager built with Vue 2, Vuex, Vuetify, and Firebase as a PWA and Android TWA where completed tasks add creatures to a planet.'),
  thumbnail_alt = COALESCE(NULLIF(TRIM(thumbnail_alt), ''), 'Screenshot of the CHISK web app showing a green-and-blue planet populated by penguin-like creatures alongside a Japanese task list sidebar'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'CHISK'),
  discipline_ja = COALESCE(NULLIF(TRIM(discipline_ja), ''), 'Web アプリ'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'Vue 2、Vuex、Vuetify、Firebase で構築し、PWA・TWA にも対応させたアーカイブ済み個人タスク管理アプリ。タスク達成で惑星に生き物が増えていきます。'),
  thumbnail_alt_ja = COALESCE(NULLIF(TRIM(thumbnail_alt_ja), ''), 'ペンギンのような生き物が暮らす緑と青の惑星と日本語のタスク一覧サイドバーを表示した CHISK の画面'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'A personal task manager built with Vue and Firebase.') > 0 AND LENGTH(TRIM(body_html)) < 400)
    THEN '<p>CHISK (archived under the <code>taskMGT</code> repository) is a personal task management web application built in 2020 with Vue 2.6, Vuex, Vue Router, Vuetify, and Firebase. As tasks are completed, small creatures appear on a planet view, turning everyday task completion into visible visual feedback.</p><h3>PWA and Trusted Web Activity packaging</h3><p>The project was structured as a Progressive Web App hosted on Firebase and wrapped as an Android Trusted Web Activity (TWA) for installable mobile usage alongside the web interface.</p><h3>Related work and links</h3><ul><li><a href="/works/vue-swipe-modal">vue-swipe-modal</a> — later Vue UI component work</li><li><a href="/works/takumaru-dev">takumaru.dev</a> — current portfolio architecture</li><li><a href="https://taskmgt.takumaru.dev/" rel="noopener noreferrer">Open archived CHISK app</a></li><li><a href="https://github.com/takuma-ru/taskMGT" rel="noopener noreferrer">View CHISK on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p>CHISK（<code>taskMGT</code> リポジトリとしてアーカイブ）は、2020 年に Vue 2.6、Vuex、Vue Router、Vuetify、Firebase を用いて制作した個人向けタスク管理 Web アプリケーションです。タスクを完了するたびに画面中央の惑星へ小さな生き物が増える仕組みを取り入れ、日々の達成感を視覚的に確認できるようにしました。</p><h3>PWA と TWA によるモバイル対応</h3><p>Firebase 上で配信する PWA として実装したうえで、Android 向けの Trusted Web Activity（TWA）としてもパッケージ化し、Web アプリのままネイティブアプリに近い操作感を目指しました。</p><h3>関連する実績とリンク</h3><ul><li><a href="/ja/works/vue-swipe-modal">vue-swipe-modal</a> — 後に制作した Vue UI コンポーネントライブラリ</li><li><a href="/ja/works/takumaru-dev">takumaru.dev</a> — 現在のポートフォリオ構成</li><li><a href="https://taskmgt.takumaru.dev/" rel="noopener noreferrer">アーカイブ版 CHISK を開く</a></li><li><a href="https://github.com/takuma-ru/taskMGT" rel="noopener noreferrer">GitHub で CHISK を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE slug = 'chisk-taskmgt';

-- 4. Editorial enrichment & Japanese localization for the five published notes.
-- Matched unambiguously by (published_date, title) with COUNT(*) = 1 guard so remote slugs are preserved.

UPDATE notes
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'How Dathra Proposal #260 separates authoritative server rendering in @dathra/server from capability-verified client activation in @dathra/client.'),
  date_label_ja = COALESCE(NULLIF(TRIM(date_label_ja), ''), '2026年9月30日'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'サーバー描画からクライアント起動への境界設計'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'Dathra Proposal #260 で、初期 DOM・状態の正本を持つ @dathra/server と、capability 検証後に起動する @dathra/client へ責務を分ける設計メモ。'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'A Dathra design proposal puts the first render on the server.') > 0 AND LENGTH(TRIM(body_html)) < 450)
    THEN '<p>In <a href="/works/dathra">Dathra</a> Proposal #260 (merged in PR #261), the initial DOM, serialized state, and SSR instance identity belong to the server artifact. Rather than shipping one mixed runtime to both environments, the proposal splits responsibilities into <code>@dathra/server</code> and <code>@dathra/client</code> over shared <code>reactivity</code> and <code>shared</code> primitives, with <code>store</code> kept optional.</p><h3>Preflight capability checks before activation</h3><p>Before activating an existing SSR instance on the client, a preflight step validates declared capabilities and target references. If preflight detects missing or conflicting declarations, activation is rejected before acquiring resources so the server-rendered HTML stays intact.</p><h3>Related links</h3><ul><li><a href="/works/dathra">Work: Dathra</a></li><li><a href="/works/takumaru-dev">Work: takumaru.dev</a></li><li><a href="https://github.com/dathra/dathra/pull/261" rel="noopener noreferrer">Read Proposal #260 (PR #261) on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p><a href="/ja/works/dathra">Dathra</a> の Proposal #260（PR #261 でマージ）では、初期 DOM・状態・SSR インスタンスの識別子の正本をサーバー側成果物に置きます。サーバーとクライアントで単一の混在ランタイムを共有するのではなく、<code>shared</code> と <code>reactivity</code> の上に <code>@dathra/server</code> と <code>@dathra/client</code> を物理的に分割し、<code>store</code> は任意利用として残す方針を採っています。</p><h3>アクティベーション前の capability 検証</h3><p>クライアント側で既存の SSR インスタンスを起動する前段で、宣言済みの capability と対象要素を preflight で検査します。宣言の欠落や矛盾がある場合は資源を確保せずに拒否するため、元の SSR 表示を壊さずに済みます。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/dathra">制作実績: Dathra</a></li><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li><li><a href="https://github.com/dathra/dathra/pull/261" rel="noopener noreferrer">GitHub で Proposal #260（PR #261）を読む</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE published_date = '2026-09-30'
  AND title = 'Where the server hands off to the client'
  AND (SELECT COUNT(*) FROM notes n2 WHERE n2.published_date = '2026-09-30' AND n2.title = 'Where the server hands off to the client') = 1;

UPDATE notes
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Adding steps.parallel() to rlse.ts to run independent release tasks concurrently with aggregate results, dry-run skipping, and failure rollback.'),
  date_label_ja = COALESCE(NULLIF(TRIM(date_label_ja), ''), '2026年5月21日'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'rlse.ts でリリース前チェックを並列実行する'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'rlse.ts の steps.parallel() で独立したリリース作業を並列実行し、成否の集約、ドライラン、失敗時のロールバックを扱う設計メモ。'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'In rlse.ts, <code>steps.parallel()</code> groups independent tasks into one release step.') > 0 AND LENGTH(TRIM(body_html)) < 450)
    THEN '<p>In <a href="/works/rlse-ts">rlse.ts</a>, <code>steps.parallel()</code> groups independent tasks into a single release flow step so checks or artifact builds do not have to run sequentially when they do not depend on each other.</p><h3>Aggregate outcomes, dry-run, and rollback</h3><p>The step returns an aggregate summary listing which named tasks succeeded, failed, or were skipped. During dry-run invocations, tasks are skipped cleanly; during real runs, if one parallel task fails, the step can trigger rollback hooks for sibling tasks that already completed.</p><h3>Related links</h3><ul><li><a href="/works/rlse-ts">Work: rlse.ts</a></li><li><a href="https://github.com/takuma-ru/rlse.ts/pull/42" rel="noopener noreferrer">Read PR #42 on GitHub</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p><a href="/ja/works/rlse-ts">rlse.ts</a> では、互いに依存しない検証やビルド処理を一つのリリースステップへまとめるために <code>steps.parallel()</code> を導入しました。独立したタスクを逐次待機せずに並列で進められます。</p><h3>結果の集約・ドライラン・ロールバック</h3><p><code>steps.parallel()</code> の実行結果は、どのタスクが成功・失敗・スキップされたかを名前ごとにまとめて返します。ドライラン時は安全にスキップし、本番実行中にいずれかのタスクが失敗した場合は、すでに完了していた兄弟タスクのロールバック処理を実行できます。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/rlse-ts">制作実績: rlse.ts</a></li><li><a href="https://github.com/takuma-ru/rlse.ts/pull/42" rel="noopener noreferrer">GitHub で PR #42 を読む</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE published_date = '2026-05-21'
  AND title = 'Running release checks in parallel'
  AND (SELECT COUNT(*) FROM notes n2 WHERE n2.published_date = '2026-05-21' AND n2.title = 'Running release checks in parallel') = 1;

UPDATE notes
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Handling the native <dialog> cancel event in vue-swipe-modal so pressing Escape updates v-model to false in the parent component.'),
  date_label_ja = COALESCE(NULLIF(TRIM(date_label_ja), ''), '2024年5月9日'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'Vue モーダルで Escape キーと v-model を同期する'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'vue-swipe-modal でネイティブ <dialog> の cancel イベントを捕捉し、Escape キー押下時にも親側の v-model を false に揃える修正メモ。'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'A native dialog can close when someone presses Escape.') > 0 AND LENGTH(TRIM(body_html)) < 480)
    THEN '<p>A native HTML <code>&lt;dialog&gt;</code> element closes automatically when a user presses Escape, bypassing custom swipe or close-button handlers. Without listening to that dismissal path, a Vue parent component bound via <code>v-model</code> still thinks the bottom sheet is open.</p><h3>Synchronizing via the cancel event</h3><p>In <a href="/works/vue-swipe-modal">vue-swipe-modal</a> (PR #107), attaching a <code>cancel</code> event listener on the dialog element sets <code>vModel.value = false</code>, keeping the parent state aligned with what is visible on screen.</p><h3>Related links</h3><ul><li><a href="/works/vue-swipe-modal">Work: vue-swipe-modal</a></li><li><a href="https://github.com/takuma-ru/vue-swipe-modal/pull/107" rel="noopener noreferrer">See the event handler in PR #107</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p>HTML 標準の <code>&lt;dialog&gt;</code> 要素は Escape キーが押されるとブラウザ側で閉じられますが、Vue の独自ハンドラを通らないため、対策がないと親コンポーネントの <code>v-model</code> が開いたままの状態になってしまいます。</p><h3>cancel イベントによる状態同期</h3><p><a href="/ja/works/vue-swipe-modal">vue-swipe-modal</a> の PR #107 では、モーダル要素の <code>cancel</code> イベントを監視して <code>vModel.value = false</code> を設定するようにし、スワイプや閉じるボタンだけでなく Escape キー操作後も親側の状態が画面と一致するようにしました。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/vue-swipe-modal">制作実績: vue-swipe-modal</a></li><li><a href="https://github.com/takuma-ru/vue-swipe-modal/pull/107" rel="noopener noreferrer">GitHub で PR #107 の変更を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE published_date = '2024-05-09'
  AND title = 'Keeping a Vue modal in sync with Escape'
  AND (SELECT COUNT(*) FROM notes n2 WHERE n2.published_date = '2024-05-09' AND n2.title = 'Keeping a Vue modal in sync with Escape') = 1;

UPDATE notes
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Normalizing Windows backslashes and glob inputs in auto-story-generator so build-time Storybook story generation matches component files across platforms.'),
  date_label_ja = COALESCE(NULLIF(TRIM(date_label_ja), ''), '2024年4月14日'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'Windows 環境で Storybook 用コンポーネントを正しく検出する'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), 'auto-story-generator のビルド時生成で発生した Windows のパス区切り文字の不一致を、スラッシュ正規化と globSync で解消した修正メモ。'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'Auto Story Generator scans component files during a build.') > 0 AND LENGTH(TRIM(body_html)) < 480)
    THEN '<p><a href="/works/auto-story-generator">auto-story-generator</a> scans component source files during a build via <code>unplugin</code> to emit Storybook stories. On Windows, <code>process.cwd()</code> produces backslash-separated paths while glob matchers expect forward slashes, causing build-time detection (<code>isGenerateStoriesFileAtBuild</code>) to miss matching files.</p><h3>Cross-platform path normalization</h3><p>PR #76 switches the scan to <code>globSync</code> and normalizes backslashes in the project root, search pattern, and matched component paths before passing them to story generation.</p><h3>Related links</h3><ul><li><a href="/works/auto-story-generator">Work: auto-story-generator</a></li><li><a href="https://github.com/takuma-ru/auto-story-generator/pull/76" rel="noopener noreferrer">See the path handling in PR #76</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p><a href="/ja/works/auto-story-generator">auto-story-generator</a> は <code>unplugin</code> 経由でビルド時にコンポーネントファイルを走査し、Storybook のストーリーを自動生成します。しかし Windows 環境では <code>process.cwd()</code> がバックスラッシュ区切りのパスを返す一方、glob パターンはスラッシュを前提とするため、ビルド時生成（<code>isGenerateStoriesFileAtBuild</code>）で対象ファイルが見つからない問題が起きていました。</p><h3>パス区切りの正規化</h3><p>PR #76 では走査処理を <code>globSync</code> へ置き換えたうえで、プロジェクトルート、検索パターン、一致したファイルパスのバックスラッシュをスラッシュへ正規化してからストーリー生成へ渡すようにしました。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/auto-story-generator">制作実績: auto-story-generator</a></li><li><a href="https://github.com/takuma-ru/auto-story-generator/pull/76" rel="noopener noreferrer">GitHub で PR #76 の変更を見る</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE published_date = '2024-04-14'
  AND title = 'Finding Storybook components on Windows'
  AND (SELECT COUNT(*) FROM notes n2 WHERE n2.published_date = '2024-04-14' AND n2.title = 'Finding Storybook components on Windows') = 1;

UPDATE notes
SET
  summary = COALESCE(NULLIF(TRIM(summary), ''), 'Comparing four React accordion animation approaches: native <details>, Web Animations API, Framer Motion, and react-spring.'),
  date_label_ja = COALESCE(NULLIF(TRIM(date_label_ja), ''), '2023年6月20日'),
  title_ja = COALESCE(NULLIF(TRIM(title_ja), ''), 'React アコーディオンのアニメーション 4 方式を比較する'),
  summary_ja = COALESCE(NULLIF(TRIM(summary_ja), ''), '高さが可変な React アコーディオンについて、ネイティブ <details>、Web Animations API、Framer Motion、react-spring の 4 実装を比較した記事メモ。'),
  body_html = CASE
    WHEN body_html IS NULL OR TRIM(body_html) = '' OR (instr(body_html, 'I compared four versions of the same React accordion') > 0 AND LENGTH(TRIM(body_html)) < 550)
    THEN '<p>I built and compared four versions of the same React accordion: native <code>&lt;details&gt;</code> without animation, the Web Animations API, Framer Motion, and <code>react-spring</code>. The main challenge was animating a disclosure panel whose height depends on its contents.</p><h3>Measuring vs. library-handled auto height</h3><p>Framer Motion could animate directly toward <code>height: auto</code>, whereas the Web Animations API implementation measured the expanded panel height before starting the animation. The companion Japanese write-up on Zenn and all four Next.js comparison projects are linked below.</p><h3>Related links</h3><ul><li><a href="https://zenn.dev/takumaru/articles/e8b6a0df7a72cd" rel="noopener noreferrer">Read the comparison in Japanese on Zenn</a></li><li><a href="https://github.com/takuma-ru/next-anim-lib-comparison" rel="noopener noreferrer">See the four implementations on GitHub</a></li><li><a href="/works/takumaru-dev">Work: takumaru.dev</a></li></ul>'
    ELSE body_html
  END,
  body_html_ja = COALESCE(
    NULLIF(TRIM(body_html_ja), ''),
    '<p>同じ React アコーディオン UI を題材に、アニメーションなしのネイティブ <code>&lt;details&gt;</code>、Web Animations API、Framer Motion、<code>react-spring</code> の 4 通りの実装を比較しました。中心となった論点は、中身の量に応じて高さが変わるパネルをどう滑らかに開閉するかです。</p><h3>実測制御とライブラリ側の auto 対応</h3><p>Framer Motion では <code>height: auto</code> を目標値としてそのまま指定でき、一方で Web Animations API 版では開いた状態のパネル高さを計測してからアニメーションへ渡しています。詳しい比較記事は Zenn で公開しており、4 つの実装コードも GitHub で参照できます。</p><h3>関連リンク</h3><ul><li><a href="https://zenn.dev/takumaru/articles/e8b6a0df7a72cd" rel="noopener noreferrer">Zenn で比較記事を読む</a></li><li><a href="https://github.com/takuma-ru/next-anim-lib-comparison" rel="noopener noreferrer">GitHub で 4 つの実装を見る</a></li><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li></ul>'
  ),
  published_ja = CASE WHEN NULLIF(TRIM(COALESCE(body_html_ja, '')), '') IS NULL THEN 1 ELSE published_ja END
WHERE published_date = '2023-06-20'
  AND title = 'Four ways to animate a React accordion'
  AND (SELECT COUNT(*) FROM notes n2 WHERE n2.published_date = '2023-06-20' AND n2.title = 'Four ways to animate a React accordion') = 1;
