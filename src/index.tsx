import { DetailPageShell } from './components/DetailPageShell';
import { NotesIndexPage } from './components/NotesIndexPage';
import { ProfileAboutPage } from './components/ProfileAboutPage';
import { ActivityPage } from './components/ActivityPage';
import { NotesSection } from './components/NotesSection';
import { type Context, Hono } from 'hono';
import type { PropsWithChildren } from 'hono/jsx';
import { jsxRenderer } from 'hono/jsx-renderer';
import { Layout } from './components/Layout';
import { createFeedResponse } from './lib/feed';
import { NotFoundPage } from './components/NotFoundPage';
import { NoteDetailPage } from './components/NoteDetailPage';
import { RelatedWorksSection } from './components/RelatedContent';
import { PortfolioPage } from './components/PortfolioPage';
import { getSwipeModalExampleCode } from './components/SwipeModalDemoSection';
import { WorkDetailPage } from './components/WorkDetailPage';
import { WorksIndexPage } from './components/WorksIndexPage';
import {
  ATPROTO_DID_PATH,
  getLocaleBundle,
  KNOWS_ABOUT_TOPICS,
  type Locale,
  PROFILE_SAME_AS,
} from './data/portfolio';
import {
  getNextWork,
  getRelatedNotes,
  getRelatedWorksForNotes,
  getNoteDetail,
  getNotesIndex,
  getPortfolioContent,
  getTopicPage,
  getWorkDetail,
  getWorksIndex,
  topicPath,
} from './lib/content';
import { createAdminSaveApp, type AdminSaveEnv } from './lib/admin-save';
import { handlePublicMedia } from './lib/admin-media';
import { createAtprotoDidResponse } from './lib/atproto';
import { buildPathBreadcrumbs } from './lib/breadcrumbs';
import { registerCrawlRoutes } from './lib/crawl';
import { highlightCodeBlock } from './lib/highlight';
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

const app = new Hono<{ Bindings: AdminSaveEnv }>();

app.route('/api/admin', createAdminSaveApp());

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
app.get(ATPROTO_DID_PATH, () => createAtprotoDidResponse());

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

async function resolvePageOgImage(
  c: Context<{ Bindings: AdminSaveEnv }>,
  locale: Locale,
  kind: 'works' | 'notes',
  item: { slug: string; title: string; thumbnailPath: string | null; thumbnailAlt: string }
): Promise<Pick<SeoRenderProps, 'imagePath' | 'imageAlt' | 'imageWidth' | 'imageHeight'>> {
  const ogPath = getOgImagePath(locale, kind, item.slug);
  if (typeof c.env.ASSETS?.fetch === 'function') {
    try {
      const assetReq = new Request(new URL(ogPath, c.req.url).toString(), { method: 'GET' });
      const assetRes = await c.env.ASSETS.fetch(assetReq);
      await assetRes.body?.cancel().catch(() => {});
      if (!assetRes.ok) {
        if (item.thumbnailPath) {
          return {
            imagePath: item.thumbnailPath,
            imageAlt: item.thumbnailAlt,
          };
        }
        return {};
      }
    } catch {
      if (item.thumbnailPath) {
        return {
          imagePath: item.thumbnailPath,
          imageAlt: item.thumbnailAlt,
        };
      }
      return {};
    }
  }
  return {
    imagePath: ogPath,
    imageAlt: getOgImageAlt(locale, kind, item.title),
    imageWidth: OG_IMAGE_WIDTH,
    imageHeight: OG_IMAGE_HEIGHT,
  };
}

async function renderPortfolio(c: Context<{ Bindings: AdminSaveEnv }>, locale: Locale): Promise<Response> {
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
      title: bundle.homeTitle,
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

async function renderProfileAbout(c: Context<{ Bindings: AdminSaveEnv }>, locale: Locale): Promise<Response> {
  const isJa = locale === 'ja';
  const path = isJa ? '/ja/about' : '/about';
  const alternateHref = isJa ? '/about' : '/ja/about';
  const bundle = getLocaleBundle(locale);
  const heading = isJa ? `${bundle.authorName} について` : `About ${bundle.authorName}`;
  const title = isJa ? heading : `${heading} — ${bundle.siteTitle}`;
  const breadcrumbs = [
    { name: 'Home', path: '/' },
    ...(isJa ? [{ name: '日本語', path: '/ja' }] : []),
    { name: heading, path },
  ];
  return c.render(
    <ProfileAboutPage
      locale={locale}
      alternateHref={alternateHref}
      breadcrumbs={breadcrumbs}
      heading={heading}
    />,
    {
      lang: locale,
      title,
      description: isJa
        ? 'チームラボでのフロントエンド業務、これまでの経験、オープンソース開発と技術記事を紹介します。'
        : 'Frontend work at teamLab, professional experience, open-source projects, and technical writing by takuma-ru.',
      canonicalPath: path,
      alternates: { en: '/about', ja: '/ja/about', xDefault: '/about' },
      pageType: 'about',
      breadcrumbs,
      headline: heading,
      authorName: bundle.authorName,
      jobTitle: bundle.jobTitle,
      knowsAbout: KNOWS_ABOUT_TOPICS,
      sameAs: PROFILE_SAME_AS,
    }
  );
}

async function renderActivity(c: Context<{ Bindings: AdminSaveEnv }>, locale: Locale): Promise<Response> {
  const isJa = locale === 'ja';
  const path = isJa ? '/ja/activity' : '/activity';
  const alternateHref = isJa ? '/activity' : '/ja/activity';
  const heading = isJa ? '活動' : 'Activity';
  const bundle = getLocaleBundle(locale);
  const content = await getPortfolioContent(c.env.DB, locale);
  const breadcrumbs = [
    { name: 'Home', path: '/' },
    ...(isJa ? [{ name: '日本語', path: '/ja' }] : []),
    { name: heading, path },
  ];
  return c.render(
    <ActivityPage
      locale={locale}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      notes={content.notes}
      works={[...content.selectedWorks, ...content.archiveWorks]}
    />,
    {
      lang: locale,
      title: `${heading} — ${bundle.siteTitle}`,
      description: isJa
        ? '公開中の制作物、技術記事、登壇資料を紹介します。'
        : 'Published projects, technical writing, and presentation slides by takuma-ru.',
      canonicalPath: path,
      alternates: { en: '/activity', ja: '/ja/activity', xDefault: '/activity' },
      pageType: 'activity',
      breadcrumbs,
      headline: heading,
      authorName: bundle.authorName,
      sameAs: PROFILE_SAME_AS,
    }
  );
}

async function renderWorkDetail(
  c: Context<{ Bindings: AdminSaveEnv }>,
  slug: string,
  locale: Locale
): Promise<Response> {
  const bundle = getLocaleBundle(locale);
  const hasSwipeModalDemo = slug === 'vue-swipe-modal';
  const [detail, nextWork, highlightedDemoHtml] = await Promise.all([
    getWorkDetail(c.env.DB, slug, locale),
    getNextWork(c.env.DB, slug, locale),
    hasSwipeModalDemo ? highlightCodeBlock(getSwipeModalExampleCode(locale), 'vue') : Promise.resolve(undefined),
  ]);

  if (!detail) {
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

  const { item: work, sections, beforeIds, afterIds } = detail;
  const relatedNotes = await getRelatedNotes(c.env.DB, work, locale);
  const encodedSlug = encodeURIComponent(work.slug);
  const enPath = `/works/${encodedSlug}`;
  const jaPath = `/ja/works/${encodedSlug}`;
  const currentPath = locale === 'ja' ? jaPath : enPath;
  const alternateHref =
    locale === 'en' ? (work.hasJa ? jaPath : null) : work.hasEn ? enPath : null;
  const breadcrumbs = buildPathBreadcrumbs(currentPath, work.title);
  const ogImage = await resolvePageOgImage(c, locale, 'works', work);

  return c.render(
    <WorkDetailPage
      nextWork={nextWork}
      relatedNotes={relatedNotes}
      sections={sections}
      beforeOutlineIds={beforeIds}
      afterOutlineIds={afterIds}
      work={work}
      locale={locale}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
      highlightedDemoHtml={highlightedDemoHtml}
    />,
    {
      lang: locale,
      title: `${work.title} — ${work.discipline || bundle.workBreadcrumbLabel} — ${bundle.siteTitle}`,
      description: work.summary,
      preloadImage: work.thumbnailPath,
      canonicalPath: currentPath,
      alternates: buildAlternates(work.hasEn, work.hasJa, enPath, jaPath),
      pageType: 'work',
      breadcrumbs,
      ...ogImage,
      modifiedTime: work.updatedAt,
      headline: work.title,
      discipline: work.discipline,
      authorName: bundle.authorName,
      sameAs: PROFILE_SAME_AS,
      extraStyles: [
        ...(sections.length ? ['/detail-outline.css'] : []),
        ...(hasSwipeModalDemo ? ['/demos/vue-swipe-modal.css'] : []),
      ],
      extraScripts: [
        ...(sections.length ? ['/detail-outline.js'] : []),
        ...(hasSwipeModalDemo ? ['/demos/vue-swipe-modal.js'] : []),
      ],
    }
  );
}

async function renderNoteDetail(
  c: Context<{ Bindings: AdminSaveEnv }>,
  slug: string,
  locale: Locale
): Promise<Response> {
  const bundle = getLocaleBundle(locale);
  const detail = await getNoteDetail(c.env.DB, slug, locale);

  if (!detail) {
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

  const { item: note, sections } = detail;
  const [relatedNotes, relatedWorks] = await Promise.all([
    getRelatedNotes(c.env.DB, note, locale),
    getRelatedWorksForNotes(c.env.DB, [note], locale),
  ]);
  const encodedSlug = encodeURIComponent(note.slug);
  const enPath = `/notes/${encodedSlug}`;
  const jaPath = `/ja/notes/${encodedSlug}`;
  const currentPath = locale === 'ja' ? jaPath : enPath;
  const alternateHref =
    locale === 'en' ? (note.hasJa ? jaPath : null) : note.hasEn ? enPath : null;
  const breadcrumbs = buildPathBreadcrumbs(currentPath, note.title);
  const ogImage = await resolvePageOgImage(c, locale, 'notes', note);

  return c.render(
    <NoteDetailPage
      note={note}
      relatedNotes={relatedNotes}
      relatedWorks={relatedWorks}
      sections={sections}
      locale={locale}
      breadcrumbs={breadcrumbs}
      alternateHref={alternateHref}
    />,
    {
      lang: locale,
      title: `${note.title} — ${bundle.siteTitle}`,
      description: note.summary,
      preloadImage: note.thumbnailPath,
      canonicalPath: currentPath,
      alternates: buildAlternates(note.hasEn, note.hasJa, enPath, jaPath),
      pageType: 'note',
      extraStyles: sections.length ? ['/detail-outline.css'] : undefined,
      extraScripts: sections.length ? ['/detail-outline.js'] : undefined,
      breadcrumbs,
      ...ogImage,
      publishedTime: note.dateTime,
      modifiedTime: note.updatedAt,
      headline: note.title,
      articleSection: note.topics[0]?.label ?? bundle.notesBreadcrumbLabel,
      keywords: note.topics.map((topic) => topic.label),
      authorName: bundle.authorName,
      sameAs: PROFILE_SAME_AS,
    }
  );
}

async function renderWorksIndex(c: Context<{ Bindings: AdminSaveEnv }>, locale: Locale): Promise<Response> {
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

async function renderNotesIndex(c: Context<{ Bindings: AdminSaveEnv }>, locale: Locale): Promise<Response> {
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

async function renderTopic(c: Context<{ Bindings: AdminSaveEnv }>, locale: Locale) {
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
      <RelatedWorksSection works={topic.relatedWorks} locale={locale} />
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

app.get('/feed.xml', (c) => createFeedResponse(c.env.DB, 'en'));
app.get('/ja/feed.xml', (c) => createFeedResponse(c.env.DB, 'ja'));
app.get('/works', (c) => renderWorksIndex(c, 'en'));
app.get('/ja/works', (c) => renderWorksIndex(c, 'ja'));
app.get('/notes', (c) => renderNotesIndex(c, 'en'));
app.get('/ja/notes', (c) => renderNotesIndex(c, 'ja'));
app.get('/about', (c) => renderProfileAbout(c, 'en'));
app.get('/ja/about', (c) => renderProfileAbout(c, 'ja'));
app.get('/activity', (c) => renderActivity(c, 'en'));
app.get('/ja/activity', (c) => renderActivity(c, 'ja'));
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
app.get('/media/:id', (c) => handlePublicMedia(c.req.raw, c.env.DB));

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
