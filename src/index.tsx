import { Hono } from 'hono';
import { jsxRenderer } from 'hono/jsx-renderer';
import { Layout } from './components/Layout';
import { NotFoundPage } from './components/NotFoundPage';
import { PortfolioPage } from './components/PortfolioPage';
import { WorkDetailPage } from './components/WorkDetailPage';
import { SITE_TITLE } from './data/portfolio';
import { getPortfolioContent, getWorkBySlug } from './lib/content';

declare module 'hono' {
  interface ContextRenderer {
    (
      content: string | Promise<string>,
      props?: { title?: string; preloadImage?: string | null }
    ): Response | Promise<Response>;
  }
}

const app = new Hono<{ Bindings: Env }>();

app.use(
  '*',
  jsxRenderer(
    ({ children, title, preloadImage }) => (
      <Layout title={title ?? SITE_TITLE} preloadImage={preloadImage}>
        {children}
      </Layout>
    ),
    {
      docType: true,
    }
  )
);

app.get('/', async (c) => {
  const content = await getPortfolioContent(c.env.DB);
  return c.render(
    <PortfolioPage
      selectedWorks={content.selectedWorks}
      archiveWorks={content.archiveWorks}
      notes={content.notes}
    />
  );
});

app.get('/vt-gate.css', async (c) => {
  await new Promise((resolve) => setTimeout(resolve, 700));
  return c.body('', 200, {
    'Content-Type': 'text/css; charset=utf-8',
    'Cache-Control': 'no-store',
  });
});

app.get('/works/:slug', async (c) => {
  const slug = c.req.param('slug');
  const work = await getWorkBySlug(c.env.DB, slug);

  if (!work || !work.hasBody) {
    c.status(404);
    return c.render(<NotFoundPage message="This work entry does not exist or has no body yet." />, {
      title: `Not found — ${SITE_TITLE}`,
    });
  }

  return c.render(<WorkDetailPage work={work} />, {
    title: `${work.title} — ${SITE_TITLE}`,
    preloadImage: work.thumbnailPath,
  });
});

app.notFound((c) => {
  c.status(404);
  return c.render(<NotFoundPage />, {
    title: `Not found — ${SITE_TITLE}`,
  });
});

export default app;
