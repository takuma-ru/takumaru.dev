import type { Locale } from '../data/portfolio';

export function SearchEntry({ locale }: { readonly locale: Locale }) {
  return (
    <button class="search-entry" type="button" hidden aria-controls="site-search"
      aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"
      aria-label={locale === 'ja' ? 'サイト内検索' : 'Search site'}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m15.5 15.5 5 5" />
      </svg>
      <span>{locale === 'ja' ? '検索' : 'Search'}</span>
      <kbd aria-hidden="true" />
    </button>
  );
}
