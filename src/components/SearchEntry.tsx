import { Button, ButtonIcon } from './Button';
import type { Locale } from '../data/portfolio';

export function SearchEntry({ locale }: { readonly locale: Locale }) {
  return (
    <Button class="search-entry" hidden aria-controls="site-search"
      aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"
      aria-label={locale === 'ja' ? 'サイト内検索' : 'Search site'}>
      <ButtonIcon name="search" />
      <span>{locale === 'ja' ? '検索' : 'Search'}</span>
      <kbd aria-hidden="true" />
    </Button>
  );
}
