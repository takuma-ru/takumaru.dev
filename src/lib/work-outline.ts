import type { Locale } from '../data/portfolio';

export interface WorkExampleHeading {
  readonly label: string;
  readonly lead?: string;
  readonly code?: string;
}

export function getSwipeModalOutlineHeadings(locale: Locale): readonly [string, string] {
  return locale === 'ja'
    ? ['ライブデモ', '最小限の Vue 実装例']
    : ['Live demo', 'Minimal Vue example'];
}

export function getWorkExampleHeadings(slug: string, locale: Locale): readonly WorkExampleHeading[] {
  const ja = locale === 'ja';
  if (slug === 'rlse-ts') {
    return [
      { label: ja ? 'リリース設定の実例' : 'A release configuration' },
      { label: 'rlse.config.ts', code: 'rlse.config.ts' },
    ];
  }
  if (slug === 'auto-story-generator') {
    const sourceLead = ja ? '入力' : 'Source';
    const storyLead = ja ? '生成結果' : 'Generated story';
    return [
      { label: ja ? 'React コンポーネントからストーリーを生成する' : 'From React component to Storybook story' },
      { label: `${sourceLead} · TestA.tsx`, lead: sourceLead, code: 'TestA.tsx' },
      { label: `${storyLead} · TestA.stories.tsx`, lead: storyLead, code: 'TestA.stories.tsx' },
    ];
  }
  return [];
}

export function getWorkOutlineLabels(
  slug: string,
  locale: Locale
): {
  readonly beforeLabels: readonly string[];
  readonly afterLabels: readonly string[];
} {
  const beforeLabels = slug === 'vue-swipe-modal' ? getSwipeModalOutlineHeadings(locale) : [];
  const afterLabels = getWorkExampleHeadings(slug, locale).map(({ label }) => label);
  return { beforeLabels, afterLabels };
}
