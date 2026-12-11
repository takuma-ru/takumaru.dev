-- Publish bilingual (EN + JA) note on Android Chrome cross-document thumbnail View Transitions
-- and link it from the takumaru-dev portfolio work entry in a scoped, idempotent, non-destructive way.

INSERT INTO notes (
  slug,
  published_date,
  date_label,
  title,
  summary,
  body_html,
  date_label_ja,
  title_ja,
  summary_ja,
  body_html_ja,
  sort_order,
  published,
  published_ja
)
SELECT
  'android-chrome-thumbnail-view-transitions',
  '2026-12-11',
  'Dec 11, 2026',
  'Android Chrome thumbnail View Transitions',
  'Why cross-document thumbnail View Transitions aborted on Android Chrome with Viewport size changed, and how viewport-fit=cover fixed it.',
  '<p>In commit <code>1c8d4ff</code>, <a href="/works/takumaru-dev">takumaru.dev</a> connected project thumbnails between the portfolio home and detail pages using cross-document View Transitions (<code>@view-transition { navigation: auto; }</code> plus dynamic <code>view-transition-name</code> assignment in <code>pageswap</code> and <code>pagereveal</code>). On Android Chrome, however, thumbnail transitions failed for two separate reasons: an Android-specific viewport abort and uncached cold-navigation image readiness. A late font swap and an <code>Explore work</code> layout shift on the homepage also occurred during the same series of fixes, though their causes were distinct.</p><h3>Android viewport abort: Viewport size changed (fca5533)</h3><p>Before commit <code>fca5533</code>, <code>src/components/Layout.tsx</code> emitted <code>&lt;meta name="viewport" content="width=device-width,initial-scale=1" /&gt;</code> without <code>viewport-fit=cover</code>. In remote-debugging checks on Android Chrome (with <code>CSS.supports(''view-transition-name: test'')</code> and <code>onpagereveal</code> present, and <code>prefers-reduced-motion</code> disabled), a minimal <code>@view-transition</code> test page transitioned normally, whereas the full portfolio page aborted when awaiting <code>event.viewTransition.ready</code> in <code>pagereveal</code> with <code>InvalidStateError: Transition was aborted because of invalid state. Viewport size changed</code>.</p><p>Notably, JavaScript-visible dimensions captured in <code>pageswap</code> and <code>pagereveal</code> matched across those navigations (<code>461×836</code>, <code>visualViewport.scale: 1</code>), yet five of six pre-fix matrix trials across Selected work, Archive, and Android system Back aborted with <code>Viewport size changed</code>. Adding <code>viewport-fit=cover</code> in commit <code>fca5533</code> opted both the outgoing and incoming documents into the edge-to-edge viewport consistently. Both a response-rewritten verification check and a live re-test after deploying <code>fca5533</code> completed all six of six forward and return transitions with <code>::view-transition-group(work-thumb-&lt;slug&gt;)</code> active.</p><pre><code>&lt;!-- before fca5533 --&gt;
&lt;meta name="viewport" content="width=device-width,initial-scale=1" /&gt;

&lt;!-- fca5533 --&gt;
&lt;meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" /&gt;</code></pre><h3>Cold navigation, image readiness, and fallback state (f638337)</h3><p>Even without a viewport abort, cold navigations could still fall back to a plain cross-fade in commit <code>1c8d4ff</code>. Both <code>pageswap</code> and <code>pagereveal</code> required <code>isThumbReady()</code> (<code>thumbImg.complete &amp;&amp; thumbImg.naturalWidth &gt; 0</code>), archive thumbnails defaulted to <code>loading="lazy"</code>, work detail pages had no image preload, and returning home did not restore an open Archive section, carousel scroll offset, or vertical scroll position. If the destination <code>&lt;img&gt;</code> was not yet decoded when <code>pagereveal</code> fired, pairing was skipped.</p><p>Commit <code>f638337</code> separated outgoing readiness from incoming pairing. Work detail pages preload their hero thumbnail with <code>fetchpriority="high"</code>, and a small inline head boot script reads <code>work-return-state</code> from <code>sessionStorage</code> on return navigations to preload the target thumbnail and install a temporary render-blocking stylesheet gate (<code>/vt-gate.css</code>, bounded by a 700 ms timeout). Once <code>app.js</code> restores Archive state, switches the target image to <code>loading="eager"</code> and <code>decoding="sync"</code>, and waits for <code>thumbImg.decode()</code>, it releases the gate and pairs the incoming thumbnail through <code>canPairIncomingThumb()</code>:</p><pre><code>function canPairIncomingThumb(thumb) {
  if (!thumb || thumb.classList.contains(''is-fallback'')) return false;
  const thumbImg = thumb.querySelector(''img'');
  if (!thumbImg) return false;
  return !(thumbImg.complete &amp;&amp; thumbImg.naturalWidth === 0);
}

function releaseVtGateAfterThumb(thumb) {
  const release = window.__vtGateRelease;
  if (!release) return;
  const thumbImg = thumb &amp;&amp; !thumb.classList.contains(''is-fallback'') ? thumb.querySelector(''img'') : null;
  if (!thumbImg || (thumbImg.complete &amp;&amp; thumbImg.naturalWidth === 0)) { release(); return; }
  const finish = () =&gt; thumbImg.complete &amp;&amp; thumbImg.naturalWidth &gt; 0 &amp;&amp; typeof thumbImg.decode === ''function''
    ? thumbImg.decode().catch(() =&gt; {}).finally(release)
    : release();
  if (thumbImg.complete) { finish(); return; }
  thumbImg.addEventListener(''load'', finish, { once: true });
  thumbImg.addEventListener(''error'', release, { once: true });
}</code></pre><h3>Separating font swaps and the Explore work shift</h3><p>Two adjacent issues from the same week had separate causes and fixes:</p><ul><li><strong>Late font swaps (<code>f638337</code>):</strong> <code>1c8d4ff</code> loaded the full <code>Allo</code> font with <code>font-display: swap</code>, which could reflow text after first paint on cold loads. Commit <code>f638337</code> split out a preloaded Latin subset (<code>/fonts/allo-latin.woff2</code> with <code>unicode-range</code>) and switched <code>@font-face</code> to <code>font-display: optional</code>.</li><li><strong>Homepage Explore work shift (<code>02ce0d9</code>):</strong> After <code>viewport-fit=cover</code> enabled edge-to-edge rendering, the homepage <code>Explore work</code> link could shift as Android Chrome browser bars and bottom insets settled because <code>.hero-space</code> used <code>100dvh</code> and <code>.work-nav a</code> used <code>env(safe-area-inset-bottom)</code>. Commit <code>02ce0d9</code> switched those to <code>100svh</code> and <code>env(safe-area-max-inset-bottom, 0px)</code>. That initial-render inset shift is distinct from cross-document <code>Viewport size changed</code> aborts.</li></ul><h3>Practical reproduction and check</h3><p>To verify cross-document View Transitions on Android Chrome via remote DevTools, listen to <code>pagereveal</code> and inspect both <code>event.viewTransition.ready</code> rejections and active <code>document.getAnimations()</code> pseudo-elements across warm and uncached navigations, Archive cards, and Android system Back:</p><pre><code>addEventListener(''pagereveal'', (event) =&gt; {
  if (!event.viewTransition) return;
  event.viewTransition.ready.then(
    () =&gt; console.log(''vt active'', document.getAnimations().map((a) =&gt; a.effect?.pseudoElement)),
    (err) =&gt; console.error(''vt aborted'', err.name, err.message)
  );
});</code></pre><h3>Related work and commits</h3><ul><li><a href="/works/takumaru-dev">Work: takumaru.dev</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/1c8d4ffd6f16284acb2573dc3baf36fe39efb7e5" rel="noopener noreferrer">Commit 1c8d4ff: Connect work thumbnails across pages and match anchor scroll timing</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/f63833717a67c8fc5249fb769ed3231ea4a07a2c" rel="noopener noreferrer">Commit f638337: Restore thumbnail transitions on cold navigation and avoid late font swaps</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/fca55330b9c1a0639799c0b95d4a92bdfabbbf35" rel="noopener noreferrer">Commit fca5533: Use the edge-to-edge viewport for Android page transitions</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/02ce0d96bb56d8565449fcc903974e44aeedc73a" rel="noopener noreferrer">Commit 02ce0d9: Stabilize the hero link against transient Android viewport insets</a></li></ul>',
  '2026年12月11日',
  'Android Chrome のページ遷移でサムネイルが切れる原因と修正',
  'Android Chrome でクロスドキュメントのサムネイル View Transitions が Viewport size changed で中断された原因と、viewport-fit=cover 等による修正を整理する。',
  '<p>コミット <code>1c8d4ff</code> では、<a href="/ja/works/takumaru-dev">takumaru.dev</a> のトップページと制作実績詳細ページの間で、サムネイル画像をつなぐクロスドキュメントの View Transitions（<code>@view-transition { navigation: auto; }</code> と <code>pageswap</code> / <code>pagereveal</code> による <code>view-transition-name</code> の付与）を実装しました。しかし Android Chrome では、Android 固有のビューポート中断と、キャッシュがない初回遷移時の画像読み込み待ち不足という 2 つの別個の原因でサムネイル遷移が途切れていました。同じ時期に対処したフォントの遅延スワップやトップページの <code>Explore work</code> リンクの位置ずれとは原因が異なるため、順に切り分けて整理します。</p><h3>Android Chrome でのビューポート中断（fca5533）</h3><p>コミット <code>fca5533</code> より前の <code>src/components/Layout.tsx</code> は、ビューポート指定を <code>&lt;meta name="viewport" content="width=device-width,initial-scale=1" /&gt;</code> としており、<code>viewport-fit=cover</code> を含んでいませんでした。Android Chrome のリモートデバッグで <code>CSS.supports(''view-transition-name: test'')</code> と <code>onpagereveal</code> が有効、かつ <code>prefers-reduced-motion</code> が無効な環境を確認すると、最小構成の <code>@view-transition</code> 検証ページでは遷移が動作する一方、ポートフォリオ本番ページでは <code>pagereveal</code> 内の <code>event.viewTransition.ready</code> が <code>InvalidStateError: Transition was aborted because of invalid state. Viewport size changed</code> で失敗していました。</p><p>実際、<code>pageswap</code> 側と <code>pagereveal</code> 側で JavaScript から取得したビューポート寸法は <code>461×836</code>（<code>visualViewport.scale: 1</code>）で一致していたにもかかわらず、Selected work・Archive・Android のシステム戻るを含む 6 通りの検証試行のうち 5 通りで <code>Viewport size changed</code> による中断が記録されました。そこでコミット <code>fca5533</code> では <code>viewport-fit=cover</code> を追加し、遷移元と遷移先の双方をエッジツーエッジのビューポート設定に揃えました。その結果、HTML 応答を書き換えた事前検証と <code>fca5533</code> 反映後の本番検証の双方で、6 通りすべての往路・復路遷移で <code>viewTransition.ready</code> が正常に解決し、<code>::view-transition-group(work-thumb-&lt;slug&gt;)</code> が有効になりました。</p><pre><code>&lt;!-- fca5533 より前 --&gt;
&lt;meta name="viewport" content="width=device-width,initial-scale=1" /&gt;

&lt;!-- fca5533 --&gt;
&lt;meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" /&gt;</code></pre><h3>コールドナビゲーション時の画像準備と状態復元（f638337）</h3><p>一方、ビューポート中断が起きない環境でも、キャッシュがないコールドナビゲーションでは <code>1c8d4ff</code> のままでは通常のクロスフェードにフォールバックする場合がありました。<code>1c8d4ff</code> では <code>pageswap</code> と <code>pagereveal</code> の双方が <code>isThumbReady()</code>（<code>thumbImg.complete &amp;&amp; thumbImg.naturalWidth &gt; 0</code>）を要求しており、さらに Archive サムネイルが <code>loading="lazy"</code> のまま、詳細ページには画像の <code>preload</code> がなく、ホームへの戻り遷移でも Archive の開閉状態やカルーセル位置・縦スクロール位置を復元していなかったためです。遷移先の <code>&lt;img&gt;</code> が <code>pagereveal</code> 時点でデコード前だと、<code>viewTransitionName</code> が付かず共有要素遷移が成立しませんでした。</p><p>この問題に対し、コミット <code>f638337</code> では遷移元の準備確認と遷移先のペアリング条件を分離しました。詳細ページには <code>fetchpriority="high"</code> 付きで画像の <code>preload</code> を出力し、ホームへの戻り遷移では <code>&lt;head&gt;</code> の初期化スクリプトが <code>sessionStorage</code> の <code>work-return-state</code> を読んで対象画像の <code>preload</code> と一時的なレンダーブロック用スタイルシート（<code>/vt-gate.css</code>、上限 700 ms タイムアウト）を差し込みます。<code>app.js</code> 側で Archive の展開と対象画像の <code>loading="eager"</code>・<code>decoding="sync"</code> 化、スクロール復元を行ったうえで <code>thumbImg.decode()</code> の完了後にゲートを解放し、<code>canPairIncomingThumb()</code> で遷移先サムネイルを結び付けます。</p><pre><code>function canPairIncomingThumb(thumb) {
  if (!thumb || thumb.classList.contains(''is-fallback'')) return false;
  const thumbImg = thumb.querySelector(''img'');
  if (!thumbImg) return false;
  return !(thumbImg.complete &amp;&amp; thumbImg.naturalWidth === 0);
}

function releaseVtGateAfterThumb(thumb) {
  const release = window.__vtGateRelease;
  if (!release) return;
  const thumbImg = thumb &amp;&amp; !thumb.classList.contains(''is-fallback'') ? thumb.querySelector(''img'') : null;
  if (!thumbImg || (thumbImg.complete &amp;&amp; thumbImg.naturalWidth === 0)) { release(); return; }
  const finish = () =&gt; thumbImg.complete &amp;&amp; thumbImg.naturalWidth &gt; 0 &amp;&amp; typeof thumbImg.decode === ''function''
    ? thumbImg.decode().catch(() =&gt; {}).finally(release)
    : release();
  if (thumbImg.complete) { finish(); return; }
  thumbImg.addEventListener(''load'', finish, { once: true });
  thumbImg.addEventListener(''error'', release, { once: true });
}</code></pre><h3>フォントスワップおよび Explore work の揺れとの切り分け</h3><p>近接した時期に対処した次の 2 点は、クロスドキュメントのサムネイル遷移中断とは別の機構による現象です。</p><ul><li><strong>フォントの遅延スワップ（<code>f638337</code>）:</strong> <code>1c8d4ff</code> では <code>Allo</code> フォント全体を <code>font-display: swap</code> で読み込んでいたため、初回表示後にフォントが切り替わってレイアウトが動く余地がありました。<code>f638337</code> ではラテン文字サブセット（<code>/fonts/allo-latin.woff2</code>）を <code>unicode-range</code> で分離して事前読み込みし、<code>font-display: optional</code> へ変更しています。</li><li><strong>トップページの Explore work の位置ずれ（<code>02ce0d9</code>）:</strong> <code>viewport-fit=cover</code> 導入後、トップページの <code>Explore work</code> リンクでは、Android Chrome のブラウザバーや下部インセットが落ち着く過程で <code>100dvh</code> と <code>env(safe-area-inset-bottom)</code> が変化して初期描画が揺れる現象がありました。コミット <code>02ce0d9</code> では <code>.hero-space</code> を <code>100svh</code>、<code>.work-nav a</code> の下端基準を <code>env(safe-area-max-inset-bottom, 0px)</code> へ変更して安定化しています。これは初期表示時のインセット変化であり、ページ遷移時の <code>Viewport size changed</code> 中断とは別問題です。</li></ul><h3>再現と確認の手順</h3><p>Android Chrome のリモート DevTools で同じ挙動を確かめる場合は、<code>pagereveal</code> で <code>event.viewTransition.ready</code> の拒否理由と <code>document.getAnimations()</code> が返す擬似要素をログに出力し、通常遷移・キャッシュ無効の初回遷移・Archive 内の項目・システム戻るキーをそれぞれ試します。あわせて、<code>&lt;meta name="viewport"&gt;</code> に <code>viewport-fit=cover</code> が含まれているかと、最小構成の <code>@view-transition { navigation: auto }</code> ページとの差異を確認すると原因を切り分けやすくなります。</p><pre><code>addEventListener(''pagereveal'', (event) =&gt; {
  if (!event.viewTransition) return;
  event.viewTransition.ready.then(
    () =&gt; console.log(''vt active'', document.getAnimations().map((a) =&gt; a.effect?.pseudoElement)),
    (err) =&gt; console.error(''vt aborted'', err.name, err.message)
  );
});</code></pre><h3>関連する実績とコミット</h3><ul><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/1c8d4ffd6f16284acb2573dc3baf36fe39efb7e5" rel="noopener noreferrer">コミット 1c8d4ff: Connect work thumbnails across pages and match anchor scroll timing</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/f63833717a67c8fc5249fb769ed3231ea4a07a2c" rel="noopener noreferrer">コミット f638337: Restore thumbnail transitions on cold navigation and avoid late font swaps</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/fca55330b9c1a0639799c0b95d4a92bdfabbbf35" rel="noopener noreferrer">コミット fca5533: Use the edge-to-edge viewport for Android page transitions</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/02ce0d96bb56d8565449fcc903974e44aeedc73a" rel="noopener noreferrer">コミット 02ce0d9: Stabilize the hero link against transient Android viewport insets</a></li></ul>',
  1,
  1,
  1
WHERE NOT EXISTS (
  SELECT 1
  FROM notes n
  WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
     OR (
       n.published_date = '2026-12-11'
       AND (
         n.title = 'Android Chrome thumbnail View Transitions'
         OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
       )
     )
);

-- Link takumaru-dev work (EN) to the published note without overwriting custom author content.
UPDATE works
SET
  body_html = REPLACE(
    body_html,
    '<h3>Related work and links</h3><ul>',
    '<h3>Related work and links</h3><ul><li><a href="/notes/' || (
      SELECT n.slug
      FROM notes n
      WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
         OR (
           n.published_date = '2026-12-11'
           AND (
             n.title = 'Android Chrome thumbnail View Transitions'
             OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
           )
         )
    ) || '">Note: Android Chrome thumbnail View Transitions</a></li>'
  ),
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'takumaru-dev'
  AND instr(COALESCE(body_html, ''), '<h3>Related work and links</h3><ul>') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
       OR (
         n.published_date = '2026-12-11'
         AND (
           n.title = 'Android Chrome thumbnail View Transitions'
           OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
         )
       )
  ) = 1
  AND (
    SELECT n.published
    FROM notes n
    WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
       OR (
         n.published_date = '2026-12-11'
         AND (
           n.title = 'Android Chrome thumbnail View Transitions'
           OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
         )
       )
  ) = 1
  AND NULLIF(TRIM(COALESCE((
    SELECT n.body_html
    FROM notes n
    WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
       OR (
         n.published_date = '2026-12-11'
         AND (
           n.title = 'Android Chrome thumbnail View Transitions'
           OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
         )
       )
  ), '')), '') IS NOT NULL
  AND instr(
    COALESCE(body_html, ''),
    '/notes/' || (
      SELECT n.slug
      FROM notes n
      WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
         OR (
           n.published_date = '2026-12-11'
           AND (
             n.title = 'Android Chrome thumbnail View Transitions'
             OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
           )
         )
    )
  ) = 0;

-- Link takumaru-dev work (JA) to the published Japanese note without overwriting custom author content.
UPDATE works
SET
  body_html_ja = REPLACE(
    body_html_ja,
    '<h3>関連する実績とリンク</h3><ul>',
    '<h3>関連する実績とリンク</h3><ul><li><a href="/ja/notes/' || (
      SELECT n.slug
      FROM notes n
      WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
         OR (
           n.published_date = '2026-12-11'
           AND (
             n.title = 'Android Chrome thumbnail View Transitions'
             OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
           )
         )
    ) || '">ノート: Android Chrome のページ遷移でサムネイルが切れる原因と修正</a></li>'
  ),
  updated_at = CURRENT_TIMESTAMP
WHERE slug = 'takumaru-dev'
  AND instr(COALESCE(body_html_ja, ''), '<h3>関連する実績とリンク</h3><ul>') > 0
  AND (
    SELECT COUNT(*)
    FROM notes n
    WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
       OR (
         n.published_date = '2026-12-11'
         AND (
           n.title = 'Android Chrome thumbnail View Transitions'
           OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
         )
       )
  ) = 1
  AND (
    SELECT CASE
      WHEN n.published = 1
        AND n.published_ja = 1
        AND NULLIF(TRIM(COALESCE(n.title_ja, '')), '') IS NOT NULL
        AND NULLIF(TRIM(COALESCE(n.body_html_ja, '')), '') IS NOT NULL
      THEN 1
      ELSE 0
    END
    FROM notes n
    WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
       OR (
         n.published_date = '2026-12-11'
         AND (
           n.title = 'Android Chrome thumbnail View Transitions'
           OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
         )
       )
  ) = 1
  AND instr(
    COALESCE(body_html_ja, ''),
    '/ja/notes/' || (
      SELECT n.slug
      FROM notes n
      WHERE n.slug = 'android-chrome-thumbnail-view-transitions'
         OR (
           n.published_date = '2026-12-11'
           AND (
             n.title = 'Android Chrome thumbnail View Transitions'
             OR n.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
           )
         )
    )
  ) = 0;
