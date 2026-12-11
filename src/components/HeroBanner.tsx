import { ART_PREVIEW_DATA_URI, getLocaleBundle, type Locale, WORDMARK_GLYPHS } from '../data/portfolio';

export interface HeroBannerProps {
  readonly locale?: Locale;
}

export function HeroBanner({ locale = 'en' }: HeroBannerProps) {
  const bundle = getLocaleBundle(locale);
  const alternateHome = getLocaleBundle(bundle.alternateLocale).homePath;

  return (
    <>
      <div class="surface" aria-hidden="true" />
      <header>
        <h1 tabindex={-1} class="wordmark" style={{ margin: 0 }}>
          <span class="wordmark-text">takuma-ru</span>
          {WORDMARK_GLYPHS.map((glyph, index) => (
            <span
              key={`${glyph.letter}-${index}`}
              class="wordmark-glyph"
              aria-hidden="true"
              style={{
                '--delay': glyph.delay,
                '--glyph': `url(${glyph.uri})`,
              }}
            />
          ))}
        </h1>
        <nav class="locale-nav" aria-label={bundle.languageNavLabel}>
          <a href={alternateHome} hreflang={bundle.alternateLocale} lang={bundle.alternateLocale}>
            {bundle.alternateLanguageName}
          </a>
        </nav>
      </header>

      <div class="banner-slot">
        <div class="pinned">
          <div class="window">
            <img class="texture" draggable={false} src={ART_PREVIEW_DATA_URI} alt="" />
          </div>
          <span class="refresh-label">
            <span role="status" />
            <svg aria-hidden="true" focusable="false">
              <defs>
                <mask
                  id="refresh-cutout"
                  maskUnits="userSpaceOnUse"
                  x="0"
                  y="0"
                  width="100%"
                  height="32"
                  style={{ 'mask-type': 'luminance' }}
                >
                  <rect width="100%" height="32" rx="16" fill="white" />
                  <g fill="none" stroke="black" strokeWidth="2">
                    <circle cx="20" cy="16" r="10" />
                    <path class="refresh-arrow" d="M20 11v10m-4-4 4 4 4-4" />
                  </g>
                  <g fill="black" dominantBaseline="central">
                    <text class="pull-copy" x="40" y="16">
                      {bundle.hero.pullCopy}
                    </text>
                    <text class="release-copy" x="40" y="16">
                      {bundle.hero.releaseCopy}
                    </text>
                  </g>
                </mask>
              </defs>
              <rect width="100%" height="32" fill="var(--color-refresh-label)" mask="url(#refresh-cutout)" />
            </svg>
          </span>
        </div>
      </div>

      <div class="hero-space" aria-hidden="true" />
      <nav class="work-nav">
        <a href="#work">{bundle.hero.exploreWorkLabel}</a>
      </nav>
    </>
  );
}
