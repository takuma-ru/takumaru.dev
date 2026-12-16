import type { Locale } from '../data/portfolio';
import { workExamples } from '../data/work-examples';
import { highlightCodeBlock } from '../lib/highlight';
import { linkAttributes } from '../lib/links';

interface WorkExampleHeading {
  readonly label: string;
  readonly lead?: string;
  readonly code?: string;
}

export function getWorkExampleHeadings(slug: string, locale: Locale): readonly WorkExampleHeading[] {
  const ja = locale === 'ja';
  if (slug === 'rlse-ts') {
    return [
      { label: ja ? 'リリース設定の実例' : 'A release configuration' },
      { label: 'rlse.config.ts', code: 'rlse.config.ts' },
    ];
  }
  if (slug === 'auto-story-generator') {
    const sourceLead = ja ? '入力' : 'Source';
    const storyLead = ja ? '生成結果' : 'Generated story';
    return [
      { label: ja ? 'React コンポーネントからストーリーを生成する' : 'From React component to Storybook story' },
      { label: `${sourceLead} · TestA.tsx`, lead: sourceLead, code: 'TestA.tsx' },
      { label: `${storyLead} · TestA.stories.tsx`, lead: storyLead, code: 'TestA.stories.tsx' },
    ];
  }
  return [];
}

async function CodeExample({ name }: { name: keyof typeof workExamples }) {
  const { code, lang } = workExamples[name];
  return <div dangerouslySetInnerHTML={{ __html: await highlightCodeBlock(code, lang) }} />;
}

export function WorkExamples({
  slug,
  locale,
  outlineIds = [],
}: {
  slug: string;
  locale: Locale;
  outlineIds?: readonly string[];
}) {
  const ja = locale === 'ja';
  const headings = getWorkExampleHeadings(slug, locale);
  if (slug === 'rlse-ts') {
    return <section class="rich-html work-detail-body">
      <h2 id={outlineIds[0]} tabindex={outlineIds[0] ? -1 : undefined}>{headings[0].label}</h2>
      <p>{ja
        ? 'vanilla-ts の設定では、バージョンの上げ方を引数で選べます。既定値は patch です。ビルド後、npm への公開はドライランで確認し、コミットとプッシュは行いません。'
        : 'The vanilla-ts playground takes the version increment as an argument and defaults to a patch. It builds the package, uses a dry run for npm publishing, and skips committing and pushing.'}</p>
      <h3 id={outlineIds[1]} tabindex={outlineIds[1] ? -1 : undefined}><code>{headings[1].code}</code></h3>
      <CodeExample name="release" />
      <p><a {...linkAttributes('https://github.com/takuma-ru/rlse.ts/blob/9253d05391e85f7c8e9c787a1f46ac3e464b5957/playgrounds/vanilla-ts/rlse.config.ts')}>
        {ja ? 'GitHub で元の設定を見る' : 'View the original configuration on GitHub'}
      </a></p>
    </section>;
  }
  if (slug === 'auto-story-generator') {
    return <section class="rich-html work-detail-body">
      <h2 id={outlineIds[0]} tabindex={outlineIds[0] ? -1 : undefined}>{headings[0].label}</h2>
      <p>{ja
        ? 'React のサンプルでは、TestA が文字列の text を受け取ります。生成されたストーリーは text にテキスト入力用のコントロールを割り当てるため、Storybook 上で表示内容を変更できます。'
        : 'TestA takes a string prop called text. The generated story assigns a text control to that prop so you can edit the rendered paragraph in Storybook.'}</p>
      <h3 id={outlineIds[1]} tabindex={outlineIds[1] ? -1 : undefined}>{headings[1].lead} · <code>{headings[1].code}</code></h3>
      <CodeExample name="component" />
      <h3 id={outlineIds[2]} tabindex={outlineIds[2] ? -1 : undefined}>{headings[2].lead} · <code>{headings[2].code}</code></h3>
      <CodeExample name="story" />
      <p><a {...linkAttributes('https://github.com/takuma-ru/auto-story-generator/tree/8fe330094b5e1649efb378b95177cf481f1e3276/playgrounds/react/src/components/TestA')}>
        {ja ? 'GitHub で両方のファイルを見る' : 'View both files on GitHub'}
      </a></p>
    </section>;
  }
  return null;
}
