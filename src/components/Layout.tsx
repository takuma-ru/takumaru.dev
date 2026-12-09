import type { PropsWithChildren } from 'hono/jsx';
import { SITE_TITLE } from '../data/portfolio';

export interface LayoutProps {
  readonly title?: string;
}

export function Layout({ title = SITE_TITLE, children }: PropsWithChildren<LayoutProps>) {
  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{title}</title>
        <script
          dangerouslySetInnerHTML={{
            __html: 'document.documentElement.classList.add("loading-art")',
          }}
        />
        <link rel="stylesheet" href="/styles.css" />
        <script defer src="/app.js" />
      </head>
      <body id="top">{children}</body>
    </html>
  );
}
