import { getEnglishHeadingLang, getLocaleBundle, type Locale } from '../data/portfolio';

export interface AboutSectionProps {
  readonly locale?: Locale;
}

function renderIntroWithHandle(intro: string, locale: Locale) {
  const handle = 'takuma-ru';
  const readingJa = 'たくまる';
  const handleIndex = intro.indexOf(handle);
  if (handleIndex === -1) {
    return intro;
  }

  const afterHandle = intro.slice(handleIndex + handle.length);
  const readingIndex = locale === 'en' ? afterHandle.indexOf(readingJa) : -1;
  if (readingIndex === -1) {
    return (
      <>
        {intro.slice(0, handleIndex)}
        <span class="nowrap">{handle}</span>
        {afterHandle}
      </>
    );
  }

  return (
    <>
      {intro.slice(0, handleIndex)}
      <span class="nowrap">{handle}</span>
      {afterHandle.slice(0, readingIndex)}
      <span lang="ja">{readingJa}</span>
      {afterHandle.slice(readingIndex + readingJa.length)}
    </>
  );
}

export function AboutSection({ locale = 'en' }: AboutSectionProps) {
  const about = getLocaleBundle(locale).about;
  const headingLang = getEnglishHeadingLang(locale);

  return (
    <section id="about" aria-labelledby="about-heading">
      <h2 id="about-heading" lang={headingLang}>{about.heading}</h2>
      <div class="about-content">
        <p class="about-lead">{renderIntroWithHandle(about.intro, locale)}</p>
        <nav class="about-page-links" aria-label={locale === 'ja' ? 'プロフィールと活動' : 'Profile and activity'}>
          <a class="work-link" href={locale === 'ja' ? '/ja/about' : '/about'}>{locale === 'ja' ? 'プロフィールを読む' : 'Read the full profile'}</a>
          <a class="work-link" href={locale === 'ja' ? '/ja/activity' : '/activity'}>{locale === 'ja' ? '公開した制作物と記事を見る' : 'Browse published work and writing'}</a>
        </nav>
      </div>
    </section>
  );
}
