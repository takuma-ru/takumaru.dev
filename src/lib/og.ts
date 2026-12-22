import type { Locale } from '../data/portfolio';

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_IMAGE_FORMAT = 'png' as const;

export type OgCardKind = 'works' | 'notes';

/** Returns the site-relative asset path for a localized Work or Note social card. */
export function getOgImagePath(locale: Locale, kind: OgCardKind, slug: string): string {
  return `/og/${locale}/${kind}/${encodeURIComponent(slug)}.${OG_IMAGE_FORMAT}`;
}

/** Returns localized descriptive alt text for a generated Work or Note social card. */
export function getOgImageAlt(locale: Locale, kind: OgCardKind, title: string): string {
  const category = kind === 'works' ? 'Work' : 'Notes';
  if (locale === 'ja') {
    return `takumaru.dev の ${category}「${title}」の SNS カード`;
  }
  return `${title} — ${category} social card on takumaru.dev`;
}
