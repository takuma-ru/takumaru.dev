import type { Locale } from '../data/portfolio';

type Translate = (en: string, ja: string) => string;

function Choice({ label, choices, code = false }: {
  label: string;
  choices: readonly [string, string][];
  code?: boolean;
}) {
  return <>
    <label>{label} <select disabled>
      {choices.map(([name, preview]) => <option value={preview}>{name}</option>)}
    </select></label>
    {code
      ? <pre><code data-result="">{choices[0][1]}</code></pre>
      : <output data-result="">{choices[0][1]}</output>}
  </>;
}

const samples = {
  'rlse-ts': (t: Translate) => <>
    <h2>{t('Release preflight', 'リリース前チェック')}</h2>
    <p>{t('Simulate a dry run from main with two different working trees.', 'main ブランチの作業ツリーを切り替えて、ドライランの結果を確認できます。')}</p>
    <Choice label={t('Working tree', '作業ツリー')} choices={[
      [t('Clean', '変更なし'), t('✓ Clean working tree\n✓ Release branch: main\nDry run complete', '✓ 作業ツリーに変更なし\n✓ リリースブランチ: main\nドライラン完了')],
      [t('Uncommitted edits', '未コミットの変更あり'), t('× Uncommitted edits\nRelease blocked at the working tree check', '× 未コミットの変更あり\n作業ツリーのチェックでリリースを停止')],
    ]} />
  </>,
  'auto-story-generator': (t: Translate) => <>
    <h2>{t('Story file preview', 'ストーリーファイルのプレビュー')}</h2>
    <p>{t('Pick a sample React component to see the corresponding Storybook story.', 'React コンポーネントを選ぶと、対応する Storybook ストーリーの例を表示します。')}</p>
    <Choice label={t('Component file', 'コンポーネントファイル')} code choices={['Button', 'Badge'].map(name => [
      name + '.tsx', `import { ${name} } from './${name}';\n\nexport default { component: ${name} };\nexport const Default = {};`,
    ])} />
  </>,
  'takumaru-dev': (t: Translate) => <>
    <h2>{t('Bilingual route preview', '言語別のページ表示')}</h2>
    <p>{t('Switch the sample request to see which path and Work link the portfolio serves.', 'リクエストの言語を切り替えると、ページのパスと制作実績へのリンクが変わります。')}</p>
    <Choice label={t('Request language', 'リクエストの言語')} code choices={[
      ['English', 'GET /works/takumaru-dev\n<html lang="en">\n<a href="/#work">Back to work</a>'],
      ['日本語', 'GET /ja/works/takumaru-dev\n<html lang="ja">\n<a href="/ja#work">制作実績に戻る</a>'],
    ]} />
  </>,
  'vue-library-docs': (t: Translate) => <>
    <h2>{t('Documentation header preview', 'ドキュメント見出しのプレビュー')}</h2>
    <p>{t('Edit libName to change the heading of this sample library guide.', 'libName を編集すると、ライブラリガイドの見出しが変わります。')}</p>
    <label>libName <input type="text" maxlength={48} value="Sample UI" disabled /></label>
    <output data-result="" data-suffix={t(' guide', ' ガイド')}>Sample UI{t(' guide', ' ガイド')}</output>
  </>,
  'chisk-taskmgt': (t: Translate) => <>
    <h2>{t('Populate a planet', '惑星の生き物を増やす')}</h2>
    <p>{t('Complete a sample task to add a creature to the planet.', 'タスクにチェックを入れると、惑星に生き物が現れます。')}</p>
    {[t('Water the plants', '植物に水をやる'), t('Sort the photos', '写真を整理する'), t('Write a note', 'ノートを書く')].map(task =>
      <label><input type="checkbox" disabled /> {task}</label>
    )}
    <div aria-hidden="true" class="sample-planet">🌍 <span data-creatures="" /></div>
    <output data-result="" data-prefix={t('Creatures', '生き物の数')}>{t('Creatures', '生き物の数')} · 0</output>
  </>,
  dathra: (t: Translate) => <>
    <h2>{t('Activate a counter island', 'カウンターを有効にする')}</h2>
    <p>{t('The server renders the counter at zero. Activate the island to attach its click handler.', 'サーバーが初期値の 0 を表示します。カウンターを有効にすると、ボタンで値を増やせます。')}</p>
    <label><input type="checkbox" disabled /> {t('Activate island', 'カウンターを有効にする')}</label>
    <button type="button" disabled>{t('Increment', '1 増やす')}</button>
    <output data-result="">0</output>
  </>,
};

export function hasWorkSample(slug: string): slug is keyof typeof samples {
  return Object.hasOwn(samples, slug);
}

export function WorkSample({ slug, locale }: { slug: string; locale: Locale }) {
  if (!hasWorkSample(slug)) return null;
  const t: Translate = (en, ja) => locale === 'ja' ? ja : en;
  return <section class="work-sample" data-work-sample={slug}>
    <small>{t('Local simulation', 'ローカルシミュレーション')}</small>
    {samples[slug](t)}
    <noscript>{t('Enable JavaScript to try this sample.', '操作するには JavaScript を有効にしてください。')}</noscript>
  </section>;
}
