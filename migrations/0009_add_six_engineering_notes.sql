-- Publish 6 bilingual (EN + JA) engineering notes (2026-12-22),
-- add the typography topic, assign topics idempotently,
-- and apply reviewed Japanese updates to the 6 prior notes while preserving custom edits.

-- 1. Add the typography topic if not already present.
INSERT INTO topics (slug, label, label_ja, description, description_ja)
SELECT
  'typography',
  'Typography',
  'タイポグラフィ',
  'Notes on cutting font transfer overhead with unicode-range subsets and aligning Latin and Japanese baselines.',
  'unicode-range サブセットによるフォント転送量の削減と、英字・日本語の光学的なベースライン調整を扱います。'
WHERE NOT EXISTS (
  SELECT 1 FROM topics WHERE slug = 'typography'
);

-- 2. Insert each new bilingual note (2026-12-22) idempotently using polished JA copy.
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
  'webkit-view-transition-startup',
  '2026-12-22',
  'Dec 22, 2026',
  'Two ways a shared element transition can fail in WebKit',
  'The page faded but the thumbnail never moved. Fixing how I passed the previous URL exposed a second failure during animation setup.',
  '<p>On <a href="/works/takumaru-dev">this site</a>, a thumbnail moves from a project card into the case study. Sometimes the page faded in normally while the image simply appeared in place.</p><h2>A missing URL looked like a direct visit</h2><p>Opening a URL directly gives the thumbnail no starting point. My <code>pagereveal</code> handler read <code>window.navigation?.activation</code> and skipped naming the image when it could not identify the previous page.</p><p>That also excluded clicks from the list in browsers that could animate across documents but did not expose the previous URL through that API. I added a second source. At <code>pageswap</code> the outgoing document records the navigation in the same tab’s <code>sessionStorage</code>. The next document checks the destination and locale before using that record.</p><h2>Why the page still faded</h2><p>The fix worked in Chrome with the API disabled. In Playwright WebKit 26.0, some runs still showed only <code>root</code> in the animation list. The console pointed to a <code>KeyframeEffect</code> for the banner, several hundred lines before the navigation handlers.</p><pre><code class="language-js">const easing = getComputedStyle(document.documentElement)
  .getPropertyValue(&#x27;--md-easing-standard&#x27;).trim()
  || &#x27;cubic-bezier(.2, 0, 0, 1)&#x27;;</code></pre><p>When the custom property was unavailable at startup, the empty easing string caused a <code>TypeError</code>. The script stopped before registering the handlers. CSS could still start the page fade, which made the failure look specific to the image.</p><h2>Check both snapshots</h2><p>I supplied the same curve as the stylesheet when the value was empty. On production I checked both <code>old</code> and <code>new</code> snapshots for Work and Notes, forward and back, in both languages, with and without the Navigation API. All 16 cases passed in Linux WebKit. I have yet to verify Safari 18.2 on an iPhone.</p>',
  '2026年12月22日',
  'WebKit で View Transitions が動かなかった2つの理由',
  'ページ全体はフェードするのに、サムネイルは動かない。遷移元の URL を受け渡せるようにしても、WebKit では別の原因で同じ症状が出ました。',
  '<p><a href="/ja/works/takumaru-dev">このサイト</a>の一覧で作品を選ぶと、サムネイルが詳細ページの画像の位置まで移動します。ところが WebKit では、画面全体がフェードしても画像だけは最初から移動先に表示されることがありました。</p><h2>遷移元がわからないと処理を抜けていた</h2><p>一覧から作品を開けば、サムネイルの位置から画像を動かせます。URL を直接開いた場合は出発点がありません。そこで遷移先の <code>pagereveal</code> で <code>window.navigation?.activation</code> を読み、遷移元がわからなければ画像に名前を付けずに処理を終えていました。</p><p>ここで見落としていたのが、ページ間の View Transitions に対応していても、この API から遷移元を取得できないブラウザです。一覧から来た人も URL を直接開いた人と同じ扱いになります。</p><p>移動前の <code>pageswap</code> で遷移情報を同じタブの <code>sessionStorage</code> にも記録するようにしました。API から情報を取得できないときに限り、遷移先と言語が一致する記録だけを使います。</p><h2>バナーの初期化でスクリプトが止まる</h2><p>Chrome で遷移情報を取得できない状態を再現すると、修正後は画像が動きました。ところが Playwright の WebKit 26.0 では、アニメーションの一覧にページ全体を表す <code>root</code> しか出ないことがあります。コンソールが示したエラーの発生箇所は、バナー用の <code>KeyframeEffect</code> でした。</p><pre><code class="language-js">const easing = getComputedStyle(document.documentElement)
  .getPropertyValue(&#x27;--md-easing-standard&#x27;).trim()
  || &#x27;cubic-bezier(.2, 0, 0, 1)&#x27;;</code></pre><p>CSS の値をまだ取得できないと、イージングを指定する値が空文字になり、<code>TypeError</code> が発生します。そこでスクリプトの実行が止まり、同じファイルの後半にある遷移イベントの登録まで進みません。ページ全体のフェードは CSS だけで始まるので、画像だけに問題があるように見えました。</p><h2>遷移前後の画像を照合する</h2><p>空文字のときに CSS と同じ曲線を指定し、本番で日英の Work と Notes を往復しました。通常時と Navigation API を無効にした場合の計16通りで、対象ごとに <code>old</code> と <code>new</code> の両方を確認しました。検証環境は Linux 上の WebKit で、iPhone の Safari 18.2 実機は未確認です。</p>',
  1,
  1,
  1
WHERE NOT EXISTS (
  SELECT 1
  FROM notes n
  WHERE n.slug = 'webkit-view-transition-startup'
     OR (
       n.published_date = '2026-12-22'
       AND (
         n.title = 'Two ways a shared element transition can fail in WebKit'
         OR n.title_ja = 'WebKit で View Transitions が動かなかった2つの理由'
         OR n.title_ja = 'WebKit で View Transitions が動かなかった2つの理由'
       )
     )
);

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
  'prefetch-first-transition-frame',
  '2026-12-22',
  'Dec 22, 2026',
  'How much sooner can a transition start with prefetch?',
  'I measured from the click to the first frame callback after transition setup. A half-second hover gave the browser a head start.',
  '<p>When I pause over a project link, can <a href="/works/takumaru-dev">this site</a> use that time to get the thumbnail moving sooner? I toggled prefetch on the same release and measured two links.</p><h2>Subtracting timestamps across documents</h2><p>I started the clock at the click and stopped it in the first <code>requestAnimationFrame</code> callback after <code>viewTransition.ready</code> resolved on the destination. Each document has its own time origin, so I recorded this value on both sides.</p><pre><code class="language-js">const timestamp = performance.timeOrigin + performance.now();</code></pre><p>The interval includes network work left after the click and transition setup. The callback runs before paint, so it cannot tell me the exact instant pixels reached the display.</p><h2>A 500 ms head start</h2><p>I cleared the cache in Chrome 145, left the connection unthrottled and hovered for 500 ms before clicking. I took the median of five runs per condition on each English route.</p><p>The takumaru.dev project went from 189.2 ms to 111.6 ms. The <a href="/notes/android-chrome-thumbnail-view-transitions">Android Chrome Note</a> went from 192.0 ms to 122.3 ms. Chrome’s network events confirmed reuse of the prefetched response. I also checked that the shared elements still had paired snapshots.</p><h2>What if I click immediately?</h2><p>The 500 ms hover happened before the clock started. In a separate immediate-click check, the project went from 215.5 ms to 177.7 ms and the Note from 181.6 ms to 157.7 ms. Those are single observations, with no touch device involved.</p><p>The pause over a link gave the browser time to do useful work. For a touch-first interface I would also measure how often the response arrives in time and how many bytes go to pages nobody opens.</p>',
  '2026年12月22日',
  'prefetch でクリック後の待ち時間は何ミリ秒縮まるか',
  '先読みの有無を切り替え、クリックから遷移先の描画直前までを各条件で5回ずつ測りました。リンクの上でマウスを止めた時間は計測に含めていません。',
  '<p>作品を開こうか迷って、リンクの上でマウスを止める。その間に次のページを取得しておけば、クリックしたあと、どれくらい早くサムネイルが動き始めるでしょうか。<a href="/ja/works/takumaru-dev">このサイト</a>の同じバージョンで先読みの有無だけを変えて比べました。</p><h2>ページをまたいで経過時間を測る</h2><p>計測は一覧でリンクをクリックしたときに始めます。遷移先で <code>viewTransition.ready</code> が解決したあと、最初に <code>requestAnimationFrame</code> のコールバックが呼ばれた時点で計測を終えます。</p><p><code>performance.now()</code> の起点はページごとに違います。そこで、両方のページで次のように時刻を求めました。</p><pre><code class="language-js">const timestamp = performance.timeOrigin + performance.now();</code></pre><p>2つの時刻の差にはクリック後の通信とアニメーションの準備にかかった時間が含まれます。コールバックは描画前に呼ばれるため、実際に画面に映るまでの時間はわかりません。</p><h2>500ms ホバーしてからクリックした結果</h2><p>Chrome 145 でキャッシュを消し、回線速度を制限せず、リンクの上にポインターを500ms置きました。各条件5回の中央値です。</p><p>英語版の「takumaru.dev」は先読みなしで189.2ms、ありで111.6msでした。<a href="/ja/notes/android-chrome-thumbnail-view-transitions">Android Chrome の記事</a>の英語版では192.0msから122.3msに縮まりました。</p><p>Chrome の通信記録で先読みしたキャッシュが使われたことを確認し、アニメーションの一覧で遷移前後の要素が対になっていることも確かめました。</p><h2>タップでも同じだけ縮まるか</h2><p>計測を始めるのは500ms待ったあとです。この間にブラウザは先読みを進められます。すぐにクリックした場合は、作品が215.5msから177.7ms、記事が181.6msから157.7msに縮まりました。ただし、こちらは各条件で1回ずつしか測っていません。</p><p>今回はマウスで操作したので、タッチ端末で同じ効果が得られるかはわかりません。タップが中心の画面では、先読みが間に合った割合と、開かれなかったページの転送量も測りたいです。</p>',
  2,
  1,
  1
WHERE NOT EXISTS (
  SELECT 1
  FROM notes n
  WHERE n.slug = 'prefetch-first-transition-frame'
     OR (
       n.published_date = '2026-12-22'
       AND (
         n.title = 'How much sooner can a transition start with prefetch?'
         OR n.title_ja = 'prefetch でクリック後の待ち時間は何ミリ秒縮まるか'
         OR n.title_ja = 'prefetch でクリックから画面が動くまで何ミリ秒縮まるか'
       )
     )
);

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
  'font-transfer-unicode-range',
  '2026-12-22',
  'Dec 22, 2026',
  'Adding a Japanese font cut the transfer by about 800 KB',
  'Three characters in the English footer sent Chrome looking for a glyph in a 952 KB font file.',
  '<p>I wanted rounder Japanese headings to match the wordmark on <a href="/works/takumaru-dev">this site</a>. Before adding M PLUS Rounded 1c Bold, I disabled the Chrome cache and opened the English homepage to get a baseline.</p><h2>Why did the English page fetch Allo twice?</h2><p>Chrome fetched <code>allo-latin.woff2</code> and then another 952 KB for <code>allo.woff2</code>. The clue was the language switcher in the footer. Its label was 日本語.</p><p>One of Allo’s declared ranges was <code>U+2213-FEFE</code>. That includes 日 at U+65E5. Chrome fetched the file to check for a usable glyph. The request still cost bytes even though another font ultimately drew the character.</p><h2>Accounting for the new requests</h2><p>I narrowed Allo’s ranges to match its glyph coverage and loaded the rounded face on Japanese pages only. On the Japanese homepage, kana cost 32,588 bytes, the core kanji subset 73,744 and the accompanying CSS 39,309. That added 145,641 bytes.</p><p>Removing the redundant request saved 952,353 bytes. Total font and font stylesheet transfer fell from 1,167,958 to 361,246 bytes, a net saving of 806,712 bytes. The English homepage was down to one font request.</p><h2>What could change the result?</h2><p>These numbers describe the headings on the site at the time. A single new title can introduce a kanji from another subset. If the total rises again, the first thing I want to know is which character triggered the extra file.</p>',
  '2026年12月22日',
  '日本語フォントを追加して転送量が約800KB減った理由',
  '英語版のフッターにある「日本語」の3文字を表示するために、ブラウザは約952KBのフォントを余分に読み込んでいました。',
  '<p><a href="/ja/works/takumaru-dev">このサイト</a>のロゴに合わせて、日本語の見出しにも丸みを持たせたくなりました。気になったのは初回表示の重さです。M PLUS Rounded 1c Bold を追加する前に、Chrome のキャッシュを無効にして、まず英語版のトップを開きました。</p><h2>英語のページで2本目の Allo が必要だった理由</h2><p>英字用の <code>allo-latin.woff2</code> に続いて、約952KBの <code>allo.woff2</code> が転送されていました。手がかりは、フッターの言語切り替えに使っている「日本語」の3文字です。</p><p>当時の Allo の <code>unicode-range</code> には <code>U+2213-FEFE</code> という広い範囲が含まれていました。「日」の U+65E5 もその範囲内です。</p><p>ブラウザは Allo に「日」の字形があるかどうかを確かめるためにファイルを取得します。結局、別のフォントで「日」を描いても、Allo のダウンロードにはすでに通信量がかかっています。</p><h2>追加分と削減分を分けて数える</h2><p>Allo の範囲を実際の収録文字に合わせ、丸ゴシックは日本語ページだけで読み込むようにしました。変更後の日本語トップで新たに転送したのは、かなの32,588バイト、よく使う漢字の73,744バイト、専用 CSS の39,309バイトです。合計で145,641バイト増えました。</p><p>一方、Allo の読み込みを1本減らして952,353バイト節約できました。フォントと専用 CSS を合わせた転送量は1,167,958バイトから361,246バイトへ。差し引き806,712バイトの削減です。英語トップで読み込むフォントは1本だけになりました。</p><h2>見出しに使う漢字で転送量は変わる</h2><p>これは変更当時の見出しで測った値です。新しい記事名に別の漢字が入れば、追加のフォントファイルが必要になることがあります。次に転送量が増えたら、そのページでどの文字が新しいファイルを呼んだのかから調べます。</p>',
  3,
  1,
  1
WHERE NOT EXISTS (
  SELECT 1
  FROM notes n
  WHERE n.slug = 'font-transfer-unicode-range'
     OR (
       n.published_date = '2026-12-22'
       AND (
         n.title = 'Adding a Japanese font cut the transfer by about 800 KB'
         OR n.title_ja = '日本語フォントを追加して転送量が約800KB減った理由'
         OR n.title_ja = '日本語フォントを追加して転送量が約800KB減った理由'
       )
     )
);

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
  'allo-japanese-optical-baseline',
  '2026-12-22',
  'Dec 22, 2026',
  'Why English still looked too high next to Japanese',
  'The Latin letters in a heading ended three pixels above 遷. I closed most of that gap without changing line breaks.',
  '<p>In my <a href="/notes/android-chrome-thumbnail-view-transitions">Android Chrome Note</a>, the Latin letters looked as if they were floating. Allo and M PLUS Rounded 1c shared a baseline, yet their outlines ended at different heights.</p><h2>Measure the ink</h2><p>Line height told me very little about the bottom edge of a glyph. I waited for the fonts to load and compared the Latin letters with 遷 in a screenshot. The gap was three pixels in a 32 px heading. Moving everything down three pixels would have overshot in 16 px body copy.</p><h2>Move Allo down by 0.055 em</h2><p>Product and API names occur throughout the Japanese text. To avoid wrapping every Latin run in markup, I added a Japanese language adjustment to the OpenType GPOS table of the Allo files I serve.</p><p><code>YPlacement = -round(0.055 × 2048) = -113</code></p><p>Allo has 2,048 units per em and positive values point up. The offset moves the ink down about 1.8 px in headings and 0.9 px in body text. It leaves advances and line metrics alone.</p><h2>Hover exposed a second copy of the glyph</h2><p>The hover effect draws a second glyph. Unless that copy inherits the language of the original, it can use the same font and still miss the adjustment. I passed the language through to the overlay as well.</p><p>Across 20 English and Japanese samples in Chromium, line breaks and line heights held steady. The heading gap fell to one pixel. The Japanese body font depends on the host, so I would measure again before applying this offset to another font pairing.</p>',
  '2026年12月22日',
  '英字と日本語のベースラインが同じでも下端がずれる理由',
  '見出しの「Android Chrome」と「遷」の下端には3pxの差がありました。英字の位置だけを調整し、改行を変えずに差を1pxまで縮めました。',
  '<p><a href="/ja/notes/android-chrome-thumbnail-view-transitions">Android Chrome の記事</a>の見出しで、英字だけが少し浮いて見えました。英字は Allo、日本語は M PLUS Rounded 1c。ブラウザは同じベースラインに並べているのに、文字の下端は揃っていません。</p><h2>スクリーンショットで文字の下端を比べる</h2><p>行の高さが同じでも、文字の輪郭がどこで終わるかはフォントによって違います。フォントの読み込みを待ってから見出しのスクリーンショットを撮り、英字と「遷」の下端を比べると、32px の見出しで3pxの差がありました。本文は16pxです。こちらも一律に3px下げると今度は英字が沈んで見えます。</p><h2>英字だけを 0.055em 下げる</h2><p>日本語の文中には製品名や API 名が何度も出てきます。そのたびに英字をタグで囲まずに済むよう、配信する Allo の字形の配置を決める表（OpenType GPOS）に、日本語のときだけ使う補正値を追加しました。</p><p><code>YPlacement = -round(0.055 × 2048) = -113</code></p><p>Allo の1emは2048単位で、上向きが正です。113単位下げると、32px の見出しでは約1.8px、16px の本文では約0.9px下がります。横方向の文字送りも行の高さも変わりません。</p><h2>ホバー中にだけ元の位置に戻る</h2><p>カーソルを重ねたときには、元の文字の上にもう一度文字を描きます。重ねる文字に言語を指定しないと、同じ Allo を使っても日本語用の補正が外れます。そこで、元の要素の言語指定を引き継ぐようにしました。</p><p>Chromium で日英の見出しや本文など20例を比べると、改行と行高はそのままで、見出しの差は1pxに縮まりました。本文の日本語フォントは環境によって変わるため、この補正量はこのサイトでの実測値です。</p>',
  4,
  1,
  1
WHERE NOT EXISTS (
  SELECT 1
  FROM notes n
  WHERE n.slug = 'allo-japanese-optical-baseline'
     OR (
       n.published_date = '2026-12-22'
       AND (
         n.title = 'Why English still looked too high next to Japanese'
         OR n.title_ja = '英字と日本語のベースラインが同じでも下端がずれる理由'
         OR n.title_ja = '英字と日本語のベースラインを揃えても下がずれる'
       )
     )
);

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
  'hover-between-glyphs',
  '2026-12-22',
  'Dec 22, 2026',
  'Nine letters under the pointer, with a two-pixel lift at the center',
  'Moving slowly across the space in A B revealed a break in the effect. The hole in an O did the same thing.',
  '<p>The most useful test string for my hover effect was <code>A B</code>. Moving slowly from A to B made the letters start fading back to their usual weight halfway across the gap.</p><h2>The hole in an O</h2><p>My first version painted a glyph on a canvas and sampled the alpha channel under the pointer. The middle of an O looked exactly like the empty margin outside the line.</p><p>I switched to the bounding rectangle of each grapheme. Over an ordinary space I compare horizontal distances to the centers of its neighbors. This is the decision once both candidates have passed the boundary checks.</p><pre><code class="language-js">return Math.abs(x - centerX(left.box)) &lt;= Math.abs(x - centerX(right.box)) ? left : right;</code></pre><p>Both candidates have to share a line. I also stop at control boundaries so moving through the gap between two links cannot light up the other link.</p><h2>Give the eye a center</h2><p>I set the strength to 100%, 75%, 48%, 25% and 9% from the center out. With four neighbors on each side that covers up to nine letters. In a heading the center rises 2 px, the next letter 1.5 px and the outermost just 0.18 px.</p><p>I use the same strength to move Allo’s <code>ROND</code> axis from 64 toward 100 in headings. Body text changes weight but stays at its reading height.</p><h2>Release one letter at a time</h2><p>Moving by one letter can leave eight of the nine overlays in common. I reuse those and update their strength. Only the letters leaving the range start their 650 ms release. Try moving slowly across the space in <a href="/#work">Selected work</a> with a mouse.</p>',
  '2026年12月22日',
  'カーソルの周りの9文字に強弱をつけて中央を2px浮かせる',
  'A から B へマウスを動かすと、空白で太字が一瞬途切れます。文字の間でも効果が続くように、カーソルに一番近い文字の選び方を変えました。',
  '<p>動きを確かめるのに一番役に立った文字列は <code>A B</code> でした。A から B へゆっくりマウスを動かすと、間の空白で文字が元の太さに戻り始めます。O の真ん中でも同じことが起きました。</p><h2>文字の穴と単語の隙間</h2><p>最初は文字を Canvas に描き、ポインターの真下にあるピクセルの透明度で判定していました。ところが O の穴も行の外の余白も、ピクセルは同じように透明です。</p><p>文字を囲む長方形の中なら、O の穴でもその文字を選ぶようにしました。普通の半角スペースの上では左右の文字の中心までの距離を横方向に測り、近いほうを選びます。</p><pre><code class="language-js">return Math.abs(x - centerX(left.box)) &lt;= Math.abs(x - centerX(right.box)) ? left : right;</code></pre><p>空白をまたぐのは、同じ行で両側に候補があるときだけです。別々のリンクの間や、折り返した次の行まで拾うと、まだ触れていないリンクまで反応してしまいます。</p><h2>9文字を同じ太さにすると中心がわからない</h2><p>中心を100%として、そこから1文字離れるごとに効果の強さを75%、48%、25%、9%と下げました。左右4文字ずつ、中央を含めて最大9文字です。見出しでは強さに応じて文字を浮かせます。中心は2px、隣は1.5px、一番外は0.18pxです。</p><p>Allo の見出しでは丸みを調整する <code>ROND</code> も64から最大100まで変えます。本文は読んでいる行が波打たないように、高さを変えずに太さを変えています。</p><h2>離れた文字から順に戻す</h2><p>1文字隣へ動くと、9文字のうち最大8文字は共通です。その8文字は表示を使い回して強さを更新し、範囲から外れた文字だけを650msかけて戻します。<a href="/ja#work">Selected work</a> の単語の間をゆっくり横切ると、中心が切り替わる様子を試せます。</p>',
  5,
  1,
  1
WHERE NOT EXISTS (
  SELECT 1
  FROM notes n
  WHERE n.slug = 'hover-between-glyphs'
     OR (
       n.published_date = '2026-12-22'
       AND (
         n.title = 'Nine letters under the pointer, with a two-pixel lift at the center'
         OR n.title_ja = 'カーソルの周りの9文字に強弱をつけて中央を2px浮かせる'
         OR n.title_ja = 'カーソルの周りの9文字を太くして、中央だけ2px浮かせる'
       )
     )
);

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
  'banner-reload-flash',
  '2026-12-22',
  'Dec 22, 2026',
  'Deleting 23 lines to stop a banner flashing on reload',
  'The layout box still measured 563 px. The browser was already drawing a 24 px strip. One pixel helped me tell the difference.',
  '<p>Scroll down the homepage and the banner shrinks to a 24 px strip. At a phone width, reloading about one and a half screens down made that strip go dark for an instant.</p><h2>I was hiding the banner until it looked ready</h2><p>An earlier fix set <code>visibility: hidden</code> during scroll restoration. It waited up to eight frames for the scroll animations to report a usable <code>currentTime</code> before revealing the banner.</p><p>I had a reason to worry. In a 390 by 844 viewport, scroll had returned to 1,266 px while <code>getBoundingClientRect()</code> could still report the original 563 px height. I expected a full banner to flash into view if I removed the guard.</p><h2>Follow one pixel near the top</h2><p>I captured Chromium’s composited frames and sampled a point 100 px from the left and 10 px from the top. That point should show the artwork while the strip is visible. Its blue channel went from 191 to 26 and back to 191. The dip coincided with my visibility rule.</p><p>I removed just the rule and reloaded at the same position. Even as the DOM reported the old height, the composited image showed a narrow strip. Across four reloads, the blue channel stayed at 191 in every captured frame.</p><h2>The wait could go too</h2><p>I removed five lines of CSS and 18 lines that decided when to show the banner again. I kept the opening animation at the top and the separate behavior that skips it on a scrolled reload.</p><p>I had assumed that a stale layout measurement meant the user saw stale geometry. Measuring the box alone could never have shown me the dark frame my own fix introduced.</p>',
  '2026年12月22日',
  'バナーのちらつきを直すために23行削った',
  '途中までスクロールしてリロードすると、画面上端の帯が一瞬消えました。そこで DOM から取得した高さと、画面に映った帯の色を比べました。',
  '<p>ページの先頭からスクロールするとバナーが縮み、高さ24pxの帯になります。スマホ幅で画面の高さの1.5倍ほど下まで進んでからリロードすると、その帯が一瞬だけ暗くなりました。</p><h2>正しい位置になるまで隠していた</h2><p>以前、スクロール位置が戻った直後に大きなバナーが見えないよう、<code>visibility: hidden</code> で帯を隠す処理を入れました。スクロールアニメーションの <code>currentTime</code> が取得できるまで、最大8フレーム待ってから表示する仕組みです。</p><p>この処理には根拠がありました。幅390px、高さ844pxの画面で、縦位置が1266pxに戻ったあとも、<code>getBoundingClientRect()</code> には縮む前の高さ563pxが残る瞬間があったからです。隠すのをやめれば、大きなバナーが一瞬出てくると予想しました。</p><h2>画面上端の1点を追う</h2><p>Chromium が合成したフレームを記録し、左から100px、上から10pxの点を追いました。帯が見えていれば、ここには背景画像の色が出ます。</p><p>この点の青成分は191から26に下がり、すぐに191に戻りました。26に下がったのは、自分で入れた処理が帯を隠していた間です。</p><p>次に、非表示の指定だけを外して同じ位置でリロードしました。DOM が古い高さを返す瞬間にも、画面にはすでに細い帯が描かれていました。4回の試行で、記録した全フレームの青成分は191のままでした。</p><h2>待つ処理も不要になった</h2><p>非表示にする CSS を5行、表示を再開するための処理を18行削りました。先頭から開いたときのアニメーションと、途中でリロードしたときに登場演出を省く処理は残しました。</p><p>DOM が古い高さを返した瞬間には、画面にもその高さのバナーが映っていると思い込んでいました。自分のコードが帯を隠していたことに気づけたのは、座標を調べたあと、実際に表示されたフレームまで見たからです。</p>',
  6,
  1,
  1
WHERE NOT EXISTS (
  SELECT 1
  FROM notes n
  WHERE n.slug = 'banner-reload-flash'
     OR (
       n.published_date = '2026-12-22'
       AND (
         n.title = 'Deleting 23 lines to stop a banner flashing on reload'
         OR n.title_ja = 'バナーのちらつきを直すために23行削った'
         OR n.title_ja = 'バナーのちらつきを直すために23行削った'
       )
     )
);

-- 3. Assign topics to each unambiguously matched new note when it has no topic links yet.
WITH assignments(slug, title, title_ja, orig_title_ja, topic) AS (VALUES
  ('webkit-view-transition-startup', 'Two ways a shared element transition can fail in WebKit', 'WebKit で View Transitions が動かなかった2つの理由', 'WebKit で View Transitions が動かなかった2つの理由', 'client-side-development'),
  ('webkit-view-transition-startup', 'Two ways a shared element transition can fail in WebKit', 'WebKit で View Transitions が動かなかった2つの理由', 'WebKit で View Transitions が動かなかった2つの理由', 'ui-animation'),
  ('prefetch-first-transition-frame', 'How much sooner can a transition start with prefetch?', 'prefetch でクリック後の待ち時間は何ミリ秒縮まるか', 'prefetch でクリックから画面が動くまで何ミリ秒縮まるか', 'client-side-development'),
  ('prefetch-first-transition-frame', 'How much sooner can a transition start with prefetch?', 'prefetch でクリック後の待ち時間は何ミリ秒縮まるか', 'prefetch でクリックから画面が動くまで何ミリ秒縮まるか', 'ui-animation'),
  ('font-transfer-unicode-range', 'Adding a Japanese font cut the transfer by about 800 KB', '日本語フォントを追加して転送量が約800KB減った理由', '日本語フォントを追加して転送量が約800KB減った理由', 'typography'),
  ('allo-japanese-optical-baseline', 'Why English still looked too high next to Japanese', '英字と日本語のベースラインが同じでも下端がずれる理由', '英字と日本語のベースラインを揃えても下がずれる', 'typography'),
  ('hover-between-glyphs', 'Nine letters under the pointer, with a two-pixel lift at the center', 'カーソルの周りの9文字に強弱をつけて中央を2px浮かせる', 'カーソルの周りの9文字を太くして、中央だけ2px浮かせる', 'client-side-development'),
  ('hover-between-glyphs', 'Nine letters under the pointer, with a two-pixel lift at the center', 'カーソルの周りの9文字に強弱をつけて中央を2px浮かせる', 'カーソルの周りの9文字を太くして、中央だけ2px浮かせる', 'ui-animation'),
  ('banner-reload-flash', 'Deleting 23 lines to stop a banner flashing on reload', 'バナーのちらつきを直すために23行削った', 'バナーのちらつきを直すために23行削った', 'ui-animation')
)
INSERT INTO note_topics (note_id, topic_slug)
SELECT n.id, t.slug
FROM assignments a
JOIN topics t ON t.slug = a.topic
JOIN notes n ON (
  n.slug = a.slug
  OR (
    n.published_date = '2026-12-22'
    AND (n.title = a.title OR n.title_ja = a.title_ja OR n.title_ja = a.orig_title_ja)
  )
)
WHERE (
  SELECT COUNT(*)
  FROM notes n2
  WHERE n2.slug = a.slug
     OR (
       n2.published_date = '2026-12-22'
       AND (n2.title = a.title OR n2.title_ja = a.title_ja OR n2.title_ja = a.orig_title_ja)
     )
) = 1
  AND NOT EXISTS (
    SELECT 1 FROM note_topics existing WHERE existing.note_id = n.id
  );

-- 4. Guarded, idempotent Japanese updates for the 6 prior existing notes.
-- Matches unmodified original EN/JA identity fields across fresh, production, and alternate slugs.
UPDATE notes
SET
  title_ja = 'Android Chrome のページ遷移でサムネイルの動きが途切れた理由',
  summary_ja = '「Viewport size changed」で遷移が中断する場合と、初回だけ画像の読み込みが間に合わない場合がありました。それぞれの原因を切り分けた手順を紹介します。',
  body_html_ja = '<p><a href="/ja/works/takumaru-dev">takumaru.dev</a> のトップページから作品を開くと、サムネイルが詳細ページの画像の位置まで動きます。ところが Android Chrome では、遷移そのものが中断することも、初回だけサムネイルが動かず画面全体がフェードすることもありました。</p><p>最初の実装（<code>1c8d4ff</code>）ではページ間の View Transitions を <code>@view-transition { navigation: auto; }</code> で有効にしました。移動前の <code>pageswap</code> と移動後の <code>pagereveal</code> で、対応する画像に同じ <code>view-transition-name</code> を付ける仕組みです。</p><h3>画面の寸法が同じでも遷移が中断する</h3><p>Android Chrome をリモートデバッグすると、<code>CSS.supports(''view-transition-name: test'')</code> は真で、<code>onpagereveal</code> も使えました。<code>prefers-reduced-motion</code> は無効です。最小構成の検証ページでは遷移が動きました。</p><p>本番では <code>pagereveal</code> 内の <code>event.viewTransition.ready</code> が次のエラーで失敗していました。</p><p><code>InvalidStateError: Transition was aborted because of invalid state. Viewport size changed</code></p><p>ところが <code>pageswap</code> と <code>pagereveal</code> で JavaScript から取得した寸法はどちらも <code>461×836</code> で、<code>visualViewport.scale</code> も1でした。それでも Selected work、Archive、Android の戻る操作を含む6通りのうち5通りで同じエラーが出ました。</p><p>当時の <code>src/components/Layout.tsx</code> では下のコードのように <code>viewport-fit</code> を省略していました。そこで <code>fca5533</code> で遷移前後の両ページに <code>viewport-fit=cover</code> を指定し、画面の端まで使う設定に揃えました。</p><p>HTML の応答を書き換えて試したときも、本番に反映したあとも、6通りすべてで往復ともに <code>viewTransition.ready</code> が正常に解決し、<code>::view-transition-group(work-thumb-&lt;slug&gt;)</code> が有効になりました。</p><pre><code>&lt;!-- fca5533 より前 --&gt;
&lt;meta name="viewport" content="width=device-width,initial-scale=1" /&gt;

&lt;!-- fca5533 --&gt;
&lt;meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" /&gt;</code></pre><h3>初回だけサムネイルが動かない</h3><p>中断エラーが出なくても、キャッシュが空だと画面全体がフェードするだけで、画像が動かないことがありました。</p><p>最初の実装では遷移前後の両方で <code>isThumbReady()</code> を呼び、<code>thumbImg.complete &amp;&amp; thumbImg.naturalWidth &gt; 0</code> を満たすか確認していました。移動先の画像が <code>pagereveal</code> までに読み込まれていなければ <code>viewTransitionName</code> が付かず、2枚の画像を対応付けられません。</p><p>詳細ページには画像の <code>preload</code> がなく、Archive の画像は <code>loading="lazy"</code> のままでした。トップページに戻るときも、Archive の開閉状態やカルーセルの位置、縦のスクロール位置を復元していませんでした。</p><p><code>f638337</code> では遷移元で画像の準備を確かめる処理と、遷移先で画像を対応付ける処理を分けました。詳細ページでは <code>fetchpriority="high"</code> を付けて画像を先読みします。</p><p>トップページに戻るときは <code>&lt;head&gt;</code> のスクリプトが <code>sessionStorage</code> の <code>work-return-state</code> を読みます。対象画像の <code>preload</code> と、描画を最大700ms待たせるスタイルシート <code>/vt-gate.css</code> をここで挿入します。</p><p>続いて <code>app.js</code> で Archive を展開し、対象画像に <code>loading="eager"</code> と <code>decoding="sync"</code> を指定してスクロール位置を戻します。<code>thumbImg.decode()</code> が完了したら描画の待機を解除し、<code>canPairIncomingThumb()</code> で画像を対応付けられるか判定します。</p><pre><code>function canPairIncomingThumb(thumb) {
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
}</code></pre><h3>初期表示で文字やリンクが動く原因</h3><p>同じ時期に、初期表示のあとで文字やリンクが動く問題も直しました。こちらはページを移動しなくても起きます。</p><ul><li><strong>フォントの遅延スワップ（<code>f638337</code>）</strong>。 <code>1c8d4ff</code> では <code>Allo</code> フォント全体を <code>font-display: swap</code> で読み込んでいたため、初回表示後にフォントが切り替わってレイアウトが動く余地がありました。<code>f638337</code> ではラテン文字サブセット（<code>/fonts/allo-latin.woff2</code>）を <code>unicode-range</code> で分離して事前読み込みし、<code>font-display: optional</code> へ変更しています。</li><li><strong>トップページの Explore work の位置ずれ（<code>02ce0d9</code>）</strong>。 <code>viewport-fit=cover</code> 導入後、Android Chrome のブラウザバーや下部インセットが落ち着く過程で <code>100dvh</code> と <code>env(safe-area-inset-bottom)</code> が変化してリンクが上下に動きました。コミット <code>02ce0d9</code> では <code>.hero-space</code> を <code>100svh</code>、<code>.work-nav a</code> の下端基準を <code>env(safe-area-max-inset-bottom, 0px)</code> へ変更して安定化しています。これは初期表示時のインセット変化であり、ページ遷移時の <code>Viewport size changed</code> 中断とは別問題です。</li></ul><h3>再現と確認の手順</h3><p>Android Chrome のリモート DevTools で、まず <code>pagereveal</code> のときに <code>event.viewTransition.ready</code> が失敗した理由と、<code>document.getAnimations()</code> が返すアニメーションの擬似要素を記録します。</p><p>通常の遷移、キャッシュを無効にした初回の遷移、Archive からの移動、システムの戻る操作を順に試します。<code>&lt;meta name="viewport"&gt;</code> に <code>viewport-fit=cover</code> があるかを確認し、最小構成の <code>@view-transition { navigation: auto }</code> のページとも比べると、問題が起きる条件を絞れます。</p><pre><code>addEventListener(''pagereveal'', (event) =&gt; {
  if (!event.viewTransition) return;
  event.viewTransition.ready.then(
    () =&gt; console.log(''vt active'', document.getAnimations().map((a) =&gt; a.effect?.pseudoElement)),
    (err) =&gt; console.error(''vt aborted'', err.name, err.message)
  );
});</code></pre><h3>関連する実績とコミット</h3><ul><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/1c8d4ffd6f16284acb2573dc3baf36fe39efb7e5" rel="noopener noreferrer">コミット 1c8d4ff: Connect work thumbnails across pages and match anchor scroll timing</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/f63833717a67c8fc5249fb769ed3231ea4a07a2c" rel="noopener noreferrer">コミット f638337: Restore thumbnail transitions on cold navigation and avoid late font swaps</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/fca55330b9c1a0639799c0b95d4a92bdfabbbf35" rel="noopener noreferrer">コミット fca5533: Use the edge-to-edge viewport for Android page transitions</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/02ce0d96bb56d8565449fcc903974e44aeedc73a" rel="noopener noreferrer">コミット 02ce0d9: Stabilize the hero link against transient Android viewport insets</a></li></ul>',
  updated_at = CURRENT_TIMESTAMP
WHERE published = 1
  AND published_ja = 1
  AND published_date = '2026-12-11'
  AND title = 'Android Chrome thumbnail View Transitions'
  AND title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
  AND summary_ja = 'Android Chrome でクロスドキュメントのサムネイル View Transitions が Viewport size changed で中断された原因と、viewport-fit=cover 等による修正を整理する。'
  AND body_html_ja = '<p>コミット <code>1c8d4ff</code> では、<a href="/ja/works/takumaru-dev">takumaru.dev</a> のトップページと制作実績詳細ページの間で、サムネイル画像をつなぐクロスドキュメントの View Transitions（<code>@view-transition { navigation: auto; }</code> と <code>pageswap</code> / <code>pagereveal</code> による <code>view-transition-name</code> の付与）を実装しました。しかし Android Chrome では、Android 固有のビューポート中断と、キャッシュがない初回遷移時の画像読み込み待ち不足という 2 つの別個の原因でサムネイル遷移が途切れていました。同じ時期に対処したフォントの遅延スワップやトップページの <code>Explore work</code> リンクの位置ずれとは原因が異なるため、順に切り分けて整理します。</p><h3>Android Chrome でのビューポート中断（fca5533）</h3><p>コミット <code>fca5533</code> より前の <code>src/components/Layout.tsx</code> は、ビューポート指定を <code>&lt;meta name="viewport" content="width=device-width,initial-scale=1" /&gt;</code> としており、<code>viewport-fit=cover</code> を含んでいませんでした。Android Chrome のリモートデバッグで <code>CSS.supports(''view-transition-name: test'')</code> と <code>onpagereveal</code> が有効、かつ <code>prefers-reduced-motion</code> が無効な環境を確認すると、最小構成の <code>@view-transition</code> 検証ページでは遷移が動作する一方、ポートフォリオ本番ページでは <code>pagereveal</code> 内の <code>event.viewTransition.ready</code> が <code>InvalidStateError: Transition was aborted because of invalid state. Viewport size changed</code> で失敗していました。</p><p>実際、<code>pageswap</code> 側と <code>pagereveal</code> 側で JavaScript から取得したビューポート寸法は <code>461×836</code>（<code>visualViewport.scale: 1</code>）で一致していたにもかかわらず、Selected work・Archive・Android のシステム戻るを含む 6 通りの検証試行のうち 5 通りで <code>Viewport size changed</code> による中断が記録されました。そこでコミット <code>fca5533</code> では <code>viewport-fit=cover</code> を追加し、遷移元と遷移先の双方をエッジツーエッジのビューポート設定に揃えました。その結果、HTML 応答を書き換えた事前検証と <code>fca5533</code> 反映後の本番検証の双方で、6 通りすべての往路・復路遷移で <code>viewTransition.ready</code> が正常に解決し、<code>::view-transition-group(work-thumb-&lt;slug&gt;)</code> が有効になりました。</p><pre><code>&lt;!-- fca5533 より前 --&gt;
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
});</code></pre><h3>関連する実績とコミット</h3><ul><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/1c8d4ffd6f16284acb2573dc3baf36fe39efb7e5" rel="noopener noreferrer">コミット 1c8d4ff: Connect work thumbnails across pages and match anchor scroll timing</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/f63833717a67c8fc5249fb769ed3231ea4a07a2c" rel="noopener noreferrer">コミット f638337: Restore thumbnail transitions on cold navigation and avoid late font swaps</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/fca55330b9c1a0639799c0b95d4a92bdfabbbf35" rel="noopener noreferrer">コミット fca5533: Use the edge-to-edge viewport for Android page transitions</a></li><li><a href="https://github.com/takuma-ru/takumaru.dev/commit/02ce0d96bb56d8565449fcc903974e44aeedc73a" rel="noopener noreferrer">コミット 02ce0d9: Stabilize the hero link against transient Android viewport insets</a></li></ul>'
  AND (
    SELECT COUNT(*)
    FROM notes n2
    WHERE n2.published_date = '2026-12-11'
      AND n2.title = 'Android Chrome thumbnail View Transitions'
      AND n2.title_ja = 'Android Chrome のページ遷移でサムネイルが切れる原因と修正'
  ) = 1;

UPDATE notes
SET
  title_ja = 'Dathra でサーバーが描いた画面をクライアントに引き継ぐまで',
  summary_ja = 'Dathra の設計案 #260 では、クライアントが起動前に何を確認し、どんな場合にサーバーの描画をそのまま残すかを決めました。',
  body_html_ja = '<p><a href="/ja/works/dathra">Dathra</a> の設計案 #260 では初期 DOM、状態、サーバー側で描画したインスタンスの識別子は、サーバーが出力したものを基準にします。この設計案は PR #261 でマージされました。</p><p><code>shared</code> と <code>reactivity</code> は共通で使い、その上で動くコードを <code>@dathra/server</code> と <code>@dathra/client</code> の2つに分けます。<code>store</code> を使うかどうかは任意です。</p><h3>起動を中止しても画面を残せる理由</h3><p>クライアントはサーバーが描画したインスタンスを起動する前に、必要な機能の宣言（capability）と対象の要素を検査します。宣言が足りなかったり、内容に矛盾があったりすれば、リソースを確保する前に起動を中止します。この時点ではまだ、サーバーが描画した画面のままです。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/dathra">制作実績: Dathra</a></li><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li><li><a href="https://github.com/dathra/dathra/pull/261" rel="noopener noreferrer">GitHub で Proposal #260（PR #261）を読む</a></li></ul>',
  updated_at = CURRENT_TIMESTAMP
WHERE published = 1
  AND published_ja = 1
  AND published_date = '2026-09-30'
  AND title = 'Where the server hands off to the client'
  AND title_ja = 'サーバー描画からクライアント起動への境界設計'
  AND summary_ja = 'Dathra Proposal #260 で、初期 DOM・状態の正本を持つ @dathra/server と、capability 検証後に起動する @dathra/client へ責務を分ける設計メモ。'
  AND body_html_ja = '<p><a href="/ja/works/dathra">Dathra</a> の Proposal #260（PR #261 でマージ）では、初期 DOM・状態・SSR インスタンスの識別子の正本をサーバー側成果物に置きます。サーバーとクライアントで単一の混在ランタイムを共有するのではなく、<code>shared</code> と <code>reactivity</code> の上に <code>@dathra/server</code> と <code>@dathra/client</code> を物理的に分割し、<code>store</code> は任意利用として残す方針を採っています。</p><h3>アクティベーション前の capability 検証</h3><p>クライアント側で既存の SSR インスタンスを起動する前段で、宣言済みの capability と対象要素を preflight で検査します。宣言の欠落や矛盾がある場合は資源を確保せずに拒否するため、元の SSR 表示を壊さずに済みます。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/dathra">制作実績: Dathra</a></li><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li><li><a href="https://github.com/dathra/dathra/pull/261" rel="noopener noreferrer">GitHub で Proposal #260（PR #261）を読む</a></li></ul>'
  AND (
    SELECT COUNT(*)
    FROM notes n2
    WHERE n2.published_date = '2026-09-30'
      AND n2.title = 'Where the server hands off to the client'
      AND n2.title_ja = 'サーバー描画からクライアント起動への境界設計'
  ) = 1;

UPDATE notes
SET
  title_ja = 'rlse.ts でリリース前チェックを並列実行する',
  summary_ja = 'rlse.ts の steps.parallel() では、並列で実行したタスクの結果を名前ごとに確認できます。途中で失敗したときは、先に完了したタスクの変更を取り消せます。',
  body_html_ja = '<p>検証とビルドが互いの結果を使わないなら、片方が終わるまで待つ必要はありません。<a href="/ja/works/rlse-ts">rlse.ts</a> に追加した <code>steps.parallel()</code> を使うと、こうした作業を1つのリリースステップにまとめて並列に実行できます。</p><h3>先に完了したタスクをどう扱うか</h3><p><code>steps.parallel()</code> はタスク名ごとに成功、失敗、スキップのどれだったかを返します。ドライランではタスクの実行をスキップします。</p><p>本番では、あるタスクが失敗した時点で、同時に始めた別のタスクがすでに完了していることがあります。その場合は完了したタスクのロールバック処理を実行できます。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/rlse-ts">制作実績: rlse.ts</a></li><li><a href="https://github.com/takuma-ru/rlse.ts/pull/42" rel="noopener noreferrer">GitHub で PR #42 を読む</a></li></ul>',
  updated_at = CURRENT_TIMESTAMP
WHERE published = 1
  AND published_ja = 1
  AND published_date = '2026-05-21'
  AND title = 'Running release checks in parallel'
  AND title_ja = 'rlse.ts でリリース前チェックを並列実行する'
  AND summary_ja = 'rlse.ts の steps.parallel() で独立したリリース作業を並列実行し、成否の集約、ドライラン、失敗時のロールバックを扱う設計メモ。'
  AND body_html_ja = '<p><a href="/ja/works/rlse-ts">rlse.ts</a> では、互いに依存しない検証やビルド処理を一つのリリースステップへまとめるために <code>steps.parallel()</code> を導入しました。独立したタスクを逐次待機せずに並列で進められます。</p><h3>結果の集約・ドライラン・ロールバック</h3><p><code>steps.parallel()</code> の実行結果は、どのタスクが成功・失敗・スキップされたかを名前ごとにまとめて返します。ドライラン時は安全にスキップし、本番実行中にいずれかのタスクが失敗した場合は、すでに完了していた兄弟タスクのロールバック処理を実行できます。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/rlse-ts">制作実績: rlse.ts</a></li><li><a href="https://github.com/takuma-ru/rlse.ts/pull/42" rel="noopener noreferrer">GitHub で PR #42 を読む</a></li></ul>'
  AND (
    SELECT COUNT(*)
    FROM notes n2
    WHERE n2.published_date = '2026-05-21'
      AND n2.title = 'Running release checks in parallel'
      AND n2.title_ja = 'rlse.ts でリリース前チェックを並列実行する'
  ) = 1;

UPDATE notes
SET
  title_ja = 'Escape キーで閉じた Vue モーダルの v-model が true のまま残る',
  summary_ja = 'vue-swipe-modal で Escape キーを押すと、画面からモーダルが消えても親は開いたままだと判断していました。修正の手がかりは dialog の cancel イベントです。',
  body_html_ja = '<p>スワイプや閉じるボタンでモーダルを閉じると、Vue のハンドラが親コンポーネントの <code>v-model</code> を更新します。ところが Escape キーを押すと、ブラウザが HTML の <code>&lt;dialog&gt;</code> を閉じます。Vue 側のハンドラを通らないので、画面からモーダルが消えても親の値は <code>true</code> のままです。</p><h3>cancel イベントで親の値を更新する</h3><p><a href="/ja/works/vue-swipe-modal">vue-swipe-modal</a> の PR #107 で、モーダルが <code>cancel</code> イベントを受け取ったときに <code>vModel.value = false</code> を実行するようにしました。これで Escape キーで閉じたときも、スワイプや閉じるボタンを使ったときと同じ値が親に伝わります。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/vue-swipe-modal">制作実績: vue-swipe-modal</a></li><li><a href="https://github.com/takuma-ru/vue-swipe-modal/pull/107" rel="noopener noreferrer">GitHub で PR #107 の変更を見る</a></li></ul>',
  updated_at = CURRENT_TIMESTAMP
WHERE published = 1
  AND published_ja = 1
  AND published_date = '2024-05-09'
  AND title = 'Keeping a Vue modal in sync with Escape'
  AND title_ja = 'Vue モーダルで Escape キーと v-model を同期する'
  AND summary_ja = 'vue-swipe-modal でネイティブ <dialog> の cancel イベントを捕捉し、Escape キー押下時にも親側の v-model を false に揃える修正メモ。'
  AND body_html_ja = '<p>HTML 標準の <code>&lt;dialog&gt;</code> 要素は Escape キーが押されるとブラウザ側で閉じられますが、Vue の独自ハンドラを通らないため、対策がないと親コンポーネントの <code>v-model</code> が開いたままの状態になってしまいます。</p><h3>cancel イベントによる状態同期</h3><p><a href="/ja/works/vue-swipe-modal">vue-swipe-modal</a> の PR #107 では、モーダル要素の <code>cancel</code> イベントを監視して <code>vModel.value = false</code> を設定するようにし、スワイプや閉じるボタンだけでなく Escape キー操作後も親側の状態が画面と一致するようにしました。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/vue-swipe-modal">制作実績: vue-swipe-modal</a></li><li><a href="https://github.com/takuma-ru/vue-swipe-modal/pull/107" rel="noopener noreferrer">GitHub で PR #107 の変更を見る</a></li></ul>'
  AND (
    SELECT COUNT(*)
    FROM notes n2
    WHERE n2.published_date = '2024-05-09'
      AND n2.title = 'Keeping a Vue modal in sync with Escape'
      AND n2.title_ja = 'Vue モーダルで Escape キーと v-model を同期する'
  ) = 1;

UPDATE notes
SET
  title_ja = 'Windows で Storybook のストーリー生成時にファイルが見つからない理由',
  summary_ja = 'auto-story-generator で Windows のファイルパスと検索パターンの区切り文字が合わず、ビルド時にコンポーネントが見つからない問題を直しました。',
  body_html_ja = '<p><a href="/ja/works/auto-story-generator">auto-story-generator</a> は <code>unplugin</code> を使ってコンポーネントのファイルを探し、Storybook のストーリーを生成します。Windows でビルド時の生成（<code>isGenerateStoriesFileAtBuild</code>）を有効にすると、対象のファイルが見つかりませんでした。</p><p>原因はパスの区切り文字です。Windows で <code>process.cwd()</code> が返すパスにはバックスラッシュが入ります。一方、検索に使う glob パターンはスラッシュで区切る前提でした。</p><h3>3か所の区切り文字をスラッシュに揃える</h3><p>PR #76 でファイルの検索に <code>globSync</code> を使うようにしました。プロジェクトのルート、検索パターン、検索に一致したファイルのパスの3か所で、バックスラッシュをスラッシュに置き換えてからストーリーを生成するようにしました。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/auto-story-generator">制作実績: auto-story-generator</a></li><li><a href="https://github.com/takuma-ru/auto-story-generator/pull/76" rel="noopener noreferrer">GitHub で PR #76 の変更を見る</a></li></ul>',
  updated_at = CURRENT_TIMESTAMP
WHERE published = 1
  AND published_ja = 1
  AND published_date = '2024-04-14'
  AND title = 'Finding Storybook components on Windows'
  AND title_ja = 'Windows 環境で Storybook 用コンポーネントを正しく検出する'
  AND summary_ja = 'auto-story-generator のビルド時生成で発生した Windows のパス区切り文字の不一致を、スラッシュ正規化と globSync で解消した修正メモ。'
  AND body_html_ja = '<p><a href="/ja/works/auto-story-generator">auto-story-generator</a> は <code>unplugin</code> 経由でビルド時にコンポーネントファイルを走査し、Storybook のストーリーを自動生成します。しかし Windows 環境では <code>process.cwd()</code> がバックスラッシュ区切りのパスを返す一方、glob パターンはスラッシュを前提とするため、ビルド時生成（<code>isGenerateStoriesFileAtBuild</code>）で対象ファイルが見つからない問題が起きていました。</p><h3>パス区切りの正規化</h3><p>PR #76 では走査処理を <code>globSync</code> へ置き換えたうえで、プロジェクトルート、検索パターン、一致したファイルパスのバックスラッシュをスラッシュへ正規化してからストーリー生成へ渡すようにしました。</p><h3>関連リンク</h3><ul><li><a href="/ja/works/auto-story-generator">制作実績: auto-story-generator</a></li><li><a href="https://github.com/takuma-ru/auto-story-generator/pull/76" rel="noopener noreferrer">GitHub で PR #76 の変更を見る</a></li></ul>'
  AND (
    SELECT COUNT(*)
    FROM notes n2
    WHERE n2.published_date = '2024-04-14'
      AND n2.title = 'Finding Storybook components on Windows'
      AND n2.title_ja = 'Windows 環境で Storybook 用コンポーネントを正しく検出する'
  ) = 1;

UPDATE notes
SET
  title_ja = '高さが変わる React アコーディオンの開閉を4通りで比べる',
  summary_ja = '中身の量で高さが変わるパネルを滑らかに開閉するには、どの時点で高さを測ればよいのでしょうか。同じ React アコーディオンを4通りの方法で実装しました。',
  body_html_ja = '<p>比較の基準にしたのは、HTML の <code>&lt;details&gt;</code> を使い、アニメーションを付けずに開閉する実装です。同じ画面を Web Animations API、Framer Motion、<code>react-spring</code> でも作り、パネルの高さをどう指定するかに注目しました。</p><h3>高さを測って渡す方法と auto を指定する方法</h3><p>Web Animations API を使った実装では、パネルを開いた状態で高さを測り、その値をアニメーションに渡しました。Framer Motion では開いたときの高さを <code>height: auto</code> と指定できます。</p><p>詳しい比較は Zenn で、4通りの実装コードは GitHub で確認できます。</p><h3>関連リンク</h3><ul><li><a href="https://zenn.dev/takumaru/articles/e8b6a0df7a72cd" rel="noopener noreferrer">Zenn で比較記事を読む</a></li><li><a href="https://github.com/takuma-ru/next-anim-lib-comparison" rel="noopener noreferrer">GitHub で 4 つの実装を見る</a></li><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li></ul>',
  updated_at = CURRENT_TIMESTAMP
WHERE published = 1
  AND published_ja = 1
  AND published_date = '2023-06-20'
  AND title = 'Four ways to animate a React accordion'
  AND title_ja = 'React アコーディオンのアニメーション 4 方式を比較する'
  AND summary_ja = '高さが可変な React アコーディオンについて、ネイティブ <details>、Web Animations API、Framer Motion、react-spring の 4 実装を比較した記事メモ。'
  AND body_html_ja = '<p>同じ React アコーディオン UI を題材に、アニメーションなしのネイティブ <code>&lt;details&gt;</code>、Web Animations API、Framer Motion、<code>react-spring</code> の 4 通りの実装を比較しました。中心となった論点は、中身の量に応じて高さが変わるパネルをどう滑らかに開閉するかです。</p><h3>実測制御とライブラリ側の auto 対応</h3><p>Framer Motion では <code>height: auto</code> を目標値としてそのまま指定でき、一方で Web Animations API 版では開いた状態のパネル高さを計測してからアニメーションへ渡しています。詳しい比較記事は Zenn で公開しており、4 つの実装コードも GitHub で参照できます。</p><h3>関連リンク</h3><ul><li><a href="https://zenn.dev/takumaru/articles/e8b6a0df7a72cd" rel="noopener noreferrer">Zenn で比較記事を読む</a></li><li><a href="https://github.com/takuma-ru/next-anim-lib-comparison" rel="noopener noreferrer">GitHub で 4 つの実装を見る</a></li><li><a href="/ja/works/takumaru-dev">制作実績: takumaru.dev</a></li></ul>'
  AND (
    SELECT COUNT(*)
    FROM notes n2
    WHERE n2.published_date = '2023-06-20'
      AND n2.title = 'Four ways to animate a React accordion'
      AND n2.title_ja = 'React アコーディオンのアニメーション 4 方式を比較する'
  ) = 1;
