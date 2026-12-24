import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { BreadcrumbItem } from './Breadcrumbs';
import { DetailPageShell } from './DetailPageShell';
import { linkAttributes } from '../lib/links';

export interface ProfileAboutPageProps {
  readonly locale: Locale;
  readonly alternateHref: string;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly heading: string;
}

const OPEN_SOURCE = [
  {
    label: 'auto-story-generator',
    href: 'https://github.com/takuma-ru/auto-story-generator',
    en: 'Generates Storybook stories as React, Vue, and Lit component files change.',
    ja: 'React・Vue・Lit のコンポーネント変更に合わせて Storybook のストーリーを生成するツールです。',
  },
  {
    label: 'rlse.ts',
    href: 'https://github.com/takuma-ru/rlse.ts',
    en: 'A TypeScript toolkit for npm release workflows with dry-run and safety steps.',
    ja: 'ドライランと安全ステップを備えた、TypeScript 製の npm リリースツールです。',
  },
] as const;

export function ProfileAboutPage({ locale, alternateHref, breadcrumbs, heading }: ProfileAboutPageProps) {
  const bundle = getLocaleBundle(locale);
  const about = bundle.about;
  const isJa = locale === 'ja';

  return (
    <DetailPageShell
      locale={locale}
      backHref={bundle.homePath}
      backLabel={isJa ? 'ポートフォリオへ戻る' : 'Back to portfolio'}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      sections={[]}
      header={
        <div class="work-detail-header profile-page-header">
          <h1 tabindex={-1}>{heading}</h1>
          <p class="work-detail-meta">{about.intro}</p>
        </div>
      }
    >
      <div class="work-detail-body profile-page-body">
        <section aria-labelledby="profile-summary-heading">
          <h2 id="profile-summary-heading">{about.summaryHeading}</h2>
          {about.summaryParagraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        </section>
        <section aria-labelledby="profile-experience-heading">
          <h2 id="profile-experience-heading">{about.experienceHeading}</h2>
          <p class="profile-role">
            {about.experienceRole} · <time datetime={about.experiencePeriodIso}>{about.experiencePeriod}</time>
          </p>
          <p>{about.experienceParagraph}</p>
        </section>
        <section aria-labelledby="profile-open-source-heading">
          <h2 id="profile-open-source-heading">{isJa ? 'オープンソース' : 'Open source'}</h2>
          <ul class="profile-link-list">
            {OPEN_SOURCE.map((project) => (
              <li key={project.href}>
                <h3><a class="work-link" {...linkAttributes(project.href, 'noopener noreferrer')}>{project.label}</a></h3>
                <p>{isJa ? project.ja : project.en}</p>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="profile-writing-heading">
          <h2 id="profile-writing-heading">{isJa ? '技術記事' : 'Technical writing'}</h2>
          <p>{isJa ? 'Zenn で公開している記事です。' : 'Selected articles published on Zenn.'}</p>
          <ul class="profile-link-list">
            {about.writingLinks.map((article) => (
              <li key={article.href}>
                <a class="work-link" {...linkAttributes(article.href, 'noopener noreferrer')}>{article.label}</a>
              </li>
            ))}
          </ul>
          <p><a class="work-link" {...linkAttributes('https://zenn.dev/takumaru', 'me noopener noreferrer')}>Zenn (@takumaru)</a></p>
        </section>
      </div>
    </DetailPageShell>
  );
}
