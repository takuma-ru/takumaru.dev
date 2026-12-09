import { SiteFooter } from './SiteFooter';

export function NotFoundPage({ message = 'The requested entry could not be found.' }: { readonly message?: string }) {
  return (
    <>
      <div class="surface" aria-hidden="true" />
      <main class="work-detail">
        <nav class="work-detail-nav">
          <a href="/">← Back to portfolio</a>
        </nav>
        <div class="work-detail-header">
          <h1 tabindex={-1}>Not found</h1>
          <p class="work-detail-meta">{message}</p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
