import { Button, ButtonIcon, ButtonLabel, ButtonShortcut } from './Button';
import type { Locale } from '../data/portfolio';

export function SearchEntry({ locale, collapseLabelOnNarrow = false }: {
  readonly locale: Locale;
  readonly collapseLabelOnNarrow?: boolean;
}) {
  return (
    <Button
      class="search-entry"
      responsive={collapseLabelOnNarrow ? 'icon-on-narrow' : undefined}
      hidden
      aria-controls="site-search"
      aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"
      aria-label={locale === 'ja' ? 'サイト内検索' : 'Search site'}
    >
      <ButtonIcon name="search" />
      <ButtonLabel collapseOnNarrow={collapseLabelOnNarrow}>
        {locale === 'ja' ? '検索' : 'Search'}
      </ButtonLabel>
      <ButtonShortcut />
    </Button>
  );
}
