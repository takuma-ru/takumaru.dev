import { DetailPageShell } from './components/DetailPageShell';
import { NotesIndexPage } from './components/NotesIndexPage';
import { NotesSection } from './components/NotesSection';
import { type Context, Hono } from 'hono';
import type { PropsWithChildren } from 'hono/jsx';
import { jsxRenderer } from 'hono/jsx-renderer';
import { Layout } from './components/Layout';
import { NotFoundPage } from './components/NotFoundPage';
import { detailOutline } from './lib/detail-outline';
import { NoteDetailPage } from './components/NoteDetailPage';
import { PortfolioPage } from './components/PortfolioPage';
import { getSwipeModalExampleCode, getSwipeModalOutlineHeadings } from './components/SwipeModalDemoSection';
import { WorkDetailPage } from './components/WorkDetailPage';
import { WorksIndexPage } from './components/WorksIndexPage';
import { getWorkExampleHeadings } from './components/WorkExamples';
import {
  getLocaleBundle,
  KNOWS_ABOUT_TOPICS,
  type Locale,
  PROFILE_SAME_AS,
} from './data/portfolio';
import {
  getNextWork,
  getNoteBySlug,
  getNotesIndex,
  getPortfolioContent,
  getTopicPage,
  getWorkBySlug,
  getWorksIndex,
  topicPath,
} from './lib/content';
import { buildPathBreadcrumbs } from './lib/breadcrumbs';
import { registerCrawlRoutes } from './lib/crawl';
import { highlightCodeBlock, highlightRichHtmlCodeBlocks } from './lib/highlight';
import { getOgImageAlt, getOgImagePath, OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from './lib/og';
import type { SeoRenderProps } from './lib/seo';

declare module 'hono' {
  interface ContextRenderer {
    (content: string | Promise<string>, props?: SeoRenderProps): Response | Promise<Response>;
  }
}

const LayoutWithSeo = Layout as unknown as (
  props: PropsWithChildren<SeoRenderProps>
) => ReturnType<typeof Layout>;

const app = new Hono<{ Bindings: Env }>();

app.use(
  '*',
  jsxRenderer(
    ({ children, ...seoProps }) => <LayoutWithSeo {...seoProps}>{children}</LayoutWithSeo>,
    {
      docType: true,
    }
  )
);

registerCrawlRoutes(app);

function buildAlternates(
  hasEn: boolean,
  hasJa: boolean,
  enPath: string,
  jaPath: string
): SeoRenderProps['alternates'] {
  if (hasEn && hasJa) {
    return { en: enPath, ja: jaPath, xDefault: enPath };
  }
  if (hasEn) {
    return { en: enPath, xDefault: enPath };
  }
  if (hasJa) {
    return { ja: jaPath };
  }
  return undefined;
}

async function renderPortfolio(c: Context<{ Bindings: Env }>, locale: Locale): Promise<Response> {
  const bundle = getLocaleBundle(locale);
  const content = await getPortfolioContent(c.env.DB, locale);
  const homePath = bundle.homePath;

  return c.render(
    <PortfolioPage
      selectedWorks={content.selectedWorks}
      archiveWorks={content.archiveWorks}
      notes={content.notes}
      locale={locale}
    />,
    {
      lang: locale,
      title: bundle.siteTitle,
      documentTitle: bundle.homeTitle,
      description: bundle.homeMetaDescription,
      canonicalPath: homePath,
      alternates: { en: '/', ja: '/ja', xDefault: '/' },
      pageType: 'home',
      breadcrumbs: [{ name: bundle.homeBreadcrumbLabel, path: homePath }],
      imagePath: '/background.webp',
      imageAlt:
        locale === 'ja'
          ? 'takuma-ru ポートフォリオの背景グラデーションアートワーク'
          : 'Gradient artwork for the takuma-ru portfolio',
      headline: bundle.about.intro,
      authorName: bundle.authorName,
      jobTitle: bundle.jobTitle,
      knowsAbout: KNOWS_ABOUT_TOPICS,
      sameAs: PROFILE_SAME_AS,
    }
  );
}

async function renderWorkDetail(
  c: Context<{ Bindings: Env }>,
  slug: string,
  locale: Locale
): Promise<Response> {
  const bundle = getLocaleBundle(locale);
  const work = await getWorkBySlug(c.env.DB, slug, locale);

  if (!work || !work.hasBody) {
    c.status(404);
    return c.render(<NotFoundPage message={bundle.notFound.workMessage} locale={locale} />, {
      lang: locale,
      title: `${bundle.notFound.title} — ${bundle.siteTitle}`,
      description: bundle.notFound.workMessage,
      canonicalPath: null,
      robots: 'noindex, follow',
      pageType: 'not_found',
    });
  }

  const encodedSlug = encodeURIComponent(work.slug);
  const enPath = `/works/${encodedSlug}`;
  const jaPath = `/ja/works/${encodedSlug}`;
  const currentPath = locale === 'ja' ? jaPath : enPath;
  const alternateHref =
    locale === 'en' ? (work.hasJa ? jaPath : null) : work.hasEn ? enPath : null;
  const breadcrumbs = buildPathBreadcrumbs(currentPath, work.title);
  const hasSwipeModalDemo = work.slug === 'vue-swipe-modal';
  const beforeOutlineLabels = hasSwipeModalDemo ? getSwipeModalOutlineHeadings(locale) : [];
  const afterOutlineLabels = getWorkExampleHeadings(work.slug, locale).map(({ label }) => label);
  const outline = detailOutline(work.safeBodyHtml, beforeOutlineLabels, afterOutlineLabels);
  const [nextWork, highlightedBodyHtml, highlightedDemoHtml] = await Promise.all([
    getNextWork(c.env.DB, slug, locale),
    highlightRichHtmlCodeBlocks(outline.body),
    hasSwipeModalDemo ? highlightCodeBlock(getSwipeModalExampleCode(locale), 'vue') : Promise.resolve(undefined),
  ]);

  return c.render(
    <WorkDetailPage
      nextWork={nextWork}
      sections={outline.sections}
      beforeOutlineIds={outline.beforeIds}
      afterOutlineIds={outline.afterIds}
      work={{ ...work, safeBodyHtml: highlightedBodyHtml }}
      locale={locale}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      highlightedDemoHtml={highlightedDemoHtml}
    />,
    {
      lang: locale,
      title: `${work.title} — ${bundle.siteTitle}`,
      description: work.summary,
      preloadImage: work.thumbnailPath,
      canonicalPath: currentPath,
      alternates: buildAlternates(work.hasEn, work.hasJa, enPath, jaPath),
      pageType: 'work',
      breadcrumbs,
      imagePath: getOgImagePath(locale, 'works', work.slug),
      imageAlt: getOgImageAlt(locale, 'works', work.title),
      imageWidth: OG_IMAGE_WIDTH,
      imageHeight: OG_IMAGE_HEIGHT,
      modifiedTime: work.updatedAt,
      headline: work.title,
      discipline: work.discipline,
      authorName: bundle.authorName,
      sameAs: work.externalUrls.length > 0 ? work.externalUrls : undefined,
      extraStyles: [
        ...(outline.sections.length ? ['/detail-outline.css'] : []),
        ...(hasSwipeModalDemo ? ['/demos/vue-swipe-modal.css'] : []),
      ],
      extraScripts: [
        ...(outline.sections.length ? ['/detail-outline.js'] : []),
        ...(hasSwipeModalDemo ? ['/demos/vue-swipe-modal.js'] : []),
      ],
    }
  );
}

async function renderNoteDetail(
  c: Context<{ Bindings: Env }>,
  slug: string,
  locale: Locale
): Promise<Response> {
  const bundle = getLocaleBundle(locale);
  const note = await getNoteBySlug(c.env.DB, slug, locale);

  if (!note || !note.hasBody) {
    c.status(404);
    return c.render(<NotFoundPage message={bundle.notFound.noteMessage} locale={locale} />, {
      lang: locale,
      title: `${bundle.notFound.title} — ${bundle.siteTitle}`,
      description: bundle.notFound.noteMessage,
      canonicalPath: null,
      robots: 'noindex, follow',
      pageType: 'not_found',
    });
  }

  const encodedSlug = encodeURIComponent(note.slug);
  const enPath = `/notes/${encodedSlug}`;
  const jaPath = `/ja/notes/${encodedSlug}`;
  const currentPath = locale === 'ja' ? jaPath : enPath;
  const alternateHref =
    locale === 'en' ? (note.hasJa ? jaPath : null) : note.hasEn ? enPath : null;
  const breadcrumbs = buildPathBreadcrumbs(currentPath, note.title);

  const outline = detailOutline(note.safeBodyHtml);
  const highlightedBodyHtml = await highlightRichHtmlCodeBlocks(outline.body);

  return c.render(
    <NoteDetailPage
      note={{ ...note, safeBodyHtml: highlightedBodyHtml }}
      sections={outline.sections}
      locale={locale}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
    />,
    {
      lang: locale,
      title: `${note.title} — ${bundle.siteTitle}`,
      description: note.summary,
      canonicalPath: currentPath,
      alternates: buildAlternates(note.hasEn, note.hasJa, enPath, jaPath),
      pageType: 'note',
      extraStyles: outline.sections.length ? ['/detail-outline.css'] : undefined,
      extraScripts: outline.sections.length ? ['/detail-outline.js'] : undefined,
      breadcrumbs,
      imagePath: getOgImagePath(locale, 'notes', note.slug),
      imageAlt: getOgImageAlt(locale, 'notes', note.title),
      imageWidth: OG_IMAGE_WIDTH,
      imageHeight: OG_IMAGE_HEIGHT,
      publishedTime: note.dateTime,
      modifiedTime: note.updatedAt,
      headline: note.title,
      authorName: bundle.authorName,
      sameAs: note.externalUrls.length > 0 ? note.externalUrls : undefined,
    }
  );
}

async function renderWorksIndex(c: Context<{ Bindings: Env }>, locale: Locale): Promise<Response> {
  const bundle = getLocaleBundle(locale);
  const index = await getWorksIndex(c.env.DB, locale);
  if (!index.selectedWorks.length && !index.archiveWorks.length) {
    return c.notFound();
  }
  const currentPath = bundle.worksBasePath;
  const alternates = buildAlternates(index.hasEn, index.hasJa, '/works', '/ja/works');
  const breadcrumbs = buildPathBreadcrumbs(currentPath, bundle.workBreadcrumbLabel);

  return c.render(
    <WorksIndexPage
      selectedWorks={index.selectedWorks}
      archiveWorks={index.archiveWorks}
      locale={locale}
      breadcrumbs={breadcrumbs}
      alternateHref={locale === 'ja' ? alternates?.en : alternates?.ja}
    />,
    {
      lang: locale,
      pageType: 'works',
      canonicalPath: currentPath,
      alternates,
      breadcrumbs,
      title: bundle.work.indexTitle,
      description: bundle.work.indexDescription,
      headline: locale === 'ja' ? bundle.workBreadcrumbLabel : bundle.work.indexHeading,
    }
  );
}

async function renderNotesIndex(c: Context<{ Bindings: Env }>, locale: Locale): Promise<Response> {
  const bundle = getLocaleBundle(locale);
  const index = await getNotesIndex(c.env.DB, locale);
  if (!index.notes.length) {
    return c.notFound();
  }
  const currentPath = bundle.notesBasePath;
  const alternates = buildAlternates(index.hasEn, index.hasJa, '/notes', '/ja/notes');
  const breadcrumbs = buildPathBreadcrumbs(currentPath, bundle.notesBreadcrumbLabel);

  return c.render(
    <NotesIndexPage
      notes={index.notes}
      topics={index.topics}
      locale={locale}
      breadcrumbs={breadcrumbs}
      alternateHref={locale === 'ja' ? alternates?.en : alternates?.ja}
    />,
    {
      lang: locale,
      pageType: 'notes',
      canonicalPath: currentPath,
      alternates,
      breadcrumbs,
      title: bundle.notes.indexTitle,
      description: bundle.notes.indexDescription,
      headline: locale === 'ja' ? bundle.notesBreadcrumbLabel : bundle.notes.heading,
    }
  );
}

async function renderTopic(c: Context<{ Bindings: Env }>, locale: Locale) {
  const slug = c.req.param('slug')!;
  const topic = await getTopicPage(c.env.DB, slug, locale);
  if (!topic) return c.notFound();
  const bundle = getLocaleBundle(locale);
  const path = topicPath(slug, locale);
  const alternates = buildAlternates(topic.hasEn, topic.hasJa, topicPath(slug, 'en'), topicPath(slug, 'ja'));
  const breadcrumbs = buildPathBreadcrumbs(path, topic.label);
  return c.render(
    <DetailPageShell
      locale={locale}
      backHref={bundle.notesBasePath}
      backLabel={bundle.notes.backToNotesLabel}
      breadcrumbs={breadcrumbs}
      alternateHref={locale === 'ja' ? alternates?.en : alternates?.ja}
      sections={[]}
      header={
        <div class="work-detail-header">
          <h1>{topic.label}</h1>
          <p class="work-detail-meta topic-description">{topic.description}</p>
        </div>
      }
    >
      <NotesSection notes={topic.notes} locale={locale} />
    </DetailPageShell>,
    {
      lang: locale, pageType: 'topic', canonicalPath: path, alternates, breadcrumbs,
      title: `${topic.label} — ${bundle.notesBreadcrumbLabel} — ${bundle.siteTitle}`,
      description: topic.description, headline: topic.label,
    }
  );
}

for (const locale of ['en', 'ja'] as const) {
  const bundle = getLocaleBundle(locale);
  app.get(`${locale === 'ja' ? '/ja' : ''}/search-index.json`, async (c) => {
    const content = await getPortfolioContent(c.env.DB, locale);
    const works = [...content.selectedWorks, ...content.archiveWorks].map(work => ({
      kind: 'work', title: work.title, keywords: work.discipline ?? '',
      href: work.hasBody ? `${bundle.worksBasePath}/${encodeURIComponent(work.slug)}` : `${bundle.worksBasePath}#work-${encodeURIComponent(work.slug)}`,
    }));
    const notes = content.notes.map(note => ({
      kind: 'note', title: note.title, keywords: note.topics.map(topic => topic.label).join(' '),
      href: `${bundle.notesBasePath}/${encodeURIComponent(note.slug)}`,
    }));
    const tags = new Map(content.notes.flatMap(note => note.topics.map(topic => [topic.slug, {
      kind: 'tag', title: topic.label, keywords: topic.slug, href: topicPath(topic.slug, locale),
    }] as const)));
    c.header('Cache-Control', 'public, max-age=60');
    return c.json([...works, ...notes, ...tags.values()]);
  });
}

app.get('/works', (c) => renderWorksIndex(c, 'en'));
app.get('/ja/works', (c) => renderWorksIndex(c, 'ja'));
app.get('/notes', (c) => renderNotesIndex(c, 'en'));
app.get('/ja/notes', (c) => renderNotesIndex(c, 'ja'));
app.get('/notes/topics/:slug', (c) => renderTopic(c, 'en'));
app.get('/ja/notes/topics/:slug', (c) => renderTopic(c, 'ja'));

app.get('/', (c) => renderPortfolio(c, 'en'));
app.get('/ja', (c) => renderPortfolio(c, 'ja'));

app.get('/vt-gate.css', async (c) => {
  await new Promise((resolve) => setTimeout(resolve, 700));
  return c.body('', 200, {
    'Content-Type': 'text/css; charset=utf-8',
    'Cache-Control': 'no-store',
  });
});

app.get('/works/:slug', (c) => renderWorkDetail(c, c.req.param('slug'), 'en'));
app.get('/ja/works/:slug', (c) => renderWorkDetail(c, c.req.param('slug'), 'ja'));

app.get('/notes/:slug', (c) => renderNoteDetail(c, c.req.param('slug'), 'en'));
app.get('/ja/notes/:slug', (c) => renderNoteDetail(c, c.req.param('slug'), 'ja'));

app.notFound((c) => {
  const locale: Locale = c.req.path === '/ja' || c.req.path.startsWith('/ja/') ? 'ja' : 'en';
  const bundle = getLocaleBundle(locale);
  c.status(404);
  return c.render(<NotFoundPage locale={locale} />, {
    lang: locale,
    title: `${bundle.notFound.title} — ${bundle.siteTitle}`,
    description: bundle.notFound.defaultMessage,
    canonicalPath: null,
    robots: 'noindex, follow',
    pageType: 'not_found',
  });
});

export default app;
