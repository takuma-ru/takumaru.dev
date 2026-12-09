import { ART_PREVIEW_DATA_URI, WORDMARK_GLYPHS } from '../data/portfolio';

export function HeroBanner() {
  return (
    <>
      <div class="surface" aria-hidden="true" />
      <header>
        <h1 tabindex={-1} class="wordmark" style={{ margin: 0 }} aria-label="takuma-ru">
          {WORDMARK_GLYPHS.map((glyph, index) => (
            <span
              key={`${glyph.letter}-${index}`}
              aria-hidden="true"
              style={{
                '--delay': glyph.delay,
                '--glyph': `url(${glyph.uri})`,
              }}
            />
          ))}
        </h1>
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
                      PULL DOWN
                    </text>
                    <text class="release-copy" x="40" y="16">
                      RELEASE TO REFRESH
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
        <a href="#work">Explore work ↓</a>
      </nav>
    </>
  );
}
