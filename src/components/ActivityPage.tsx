import { getLocaleBundle, type Locale } from '../data/portfolio';
import type { NoteItem, WorkItem } from '../lib/content';
import type { BreadcrumbItem } from './Breadcrumbs';
import { DetailPageShell } from './DetailPageShell';
import { NoteList } from './NotesSection';

export interface ActivityPageProps {
  readonly locale: Locale;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly alternateHref: string;
  readonly notes: readonly NoteItem[];
  readonly works: readonly WorkItem[];
}

export function ActivityPage({ locale, breadcrumbs, alternateHref, notes, works }: ActivityPageProps) {
  const bundle = getLocaleBundle(locale);
  const isJa = locale === 'ja';
  const publishedWorks = works.filter((work) => work.hasBody);

  return (
    <DetailPageShell
      locale={locale}
      backHref={bundle.homePath}
      backLabel={isJa ? 'ポートフォリオへ戻る' : 'Back to portfolio'}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      sections={[]}
      header={
        <div class="work-detail-header">
          <h1 tabindex={-1}>{isJa ? '活動' : 'Activity'}</h1>
          <p class="work-detail-meta">
            {isJa
              ? '公開中の制作物、技術記事、登壇資料をまとめています。'
              : 'Published projects, technical writing, and presentation slides.'}
          </p>
        </div>
      }
    >
      <div class="work-detail-body activity-page-body">
        <section aria-labelledby="activity-projects-heading">
          <h2 id="activity-projects-heading">{isJa ? '制作物' : 'Projects'}</h2>
          {publishedWorks.length ? (
            <ul class="related-content-list">
              {publishedWorks.map((work) => (
                <li key={work.slug}>
                  <span class="activity-meta">{work.discipline ? `${work.discipline} · ` : ''}{work.year}</span>
                  <h3><a class="work-link" href={`${bundle.worksBasePath}/${encodeURIComponent(work.slug)}`}>{work.title}</a></h3>
                  <p>{work.summary}</p>
                </li>
              ))}
            </ul>
          ) : <p>{isJa ? '現在、表示できる制作物はありません。' : 'There are no public projects to show yet.'}</p>}
        </section>
        <section aria-labelledby="activity-writing-heading">
          <h2 id="activity-writing-heading">{isJa ? '技術記事' : 'Technical writing'}</h2>
          {notes.length ? <NoteList notes={notes} locale={locale} /> : <p>{isJa ? '現在、表示できる記事はありません。' : 'There are no public articles to show yet.'}</p>}
        </section>
        <section aria-labelledby="activity-talks-heading">
          <h2 id="activity-talks-heading">{isJa ? '登壇' : 'Talks'}</h2>
          <ul class="profile-link-list">
            <li>
              <span class="activity-meta">TSKaigi 2026</span>
              <h3>enum よ、さようなら</h3>
              <p>{isJa ? 'チームラボで発表した登壇資料です。' : 'Slides from a talk at teamLab.'}</p>
              <a class="work-link" href="https://speakerdeck.com/teamlab/tskaigi-goodbye-enum" rel="noopener noreferrer">
                {isJa ? 'スライドを見る（Speaker Deck）' : 'View slides on Speaker Deck'}
              </a>
            </li>
          </ul>
        </section>
      </div>
    </DetailPageShell>
  );
}
