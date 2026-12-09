import { Hono } from 'hono';
import { jsxRenderer } from 'hono/jsx-renderer';
import { Layout } from './components/Layout';
import { PortfolioPage } from './components/PortfolioPage';
import { SITE_TITLE } from './data/portfolio';

const app = new Hono<{ Bindings: Env }>();

app.use(
  '/',
  jsxRenderer(({ children }) => <Layout title={SITE_TITLE}>{children}</Layout>, {
    docType: true,
  })
);

app.get('/', (c) => {
  return c.render(<PortfolioPage />);
});

export default app;
