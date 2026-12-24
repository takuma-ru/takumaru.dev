import type { Locale } from '../data/portfolio';
import { normalizeText, resolveTrustedUrl } from './seo';

export type SharePlatform = 'x' | 'bluesky' | 'reddit';

export interface ShareIntentTarget {
  readonly id: SharePlatform;
  readonly ariaLabel: string;
  readonly href: string;
}

export interface ShareActionsModel {
  readonly label: string;
  readonly canonicalUrl: string;
  readonly title: string;
  readonly intents: readonly ShareIntentTarget[];
  readonly copyLabel: string;
  readonly nativeLabel: string;
}

export const APPROVED_SHARE_INTENT_BASES: Record<SharePlatform, string> = {
  x: 'https://x.com/intent/tweet',
  bluesky: 'https://bsky.app/intent/compose',
  reddit: 'https://www.reddit.com/submit',
};

const PLATFORM_LABELS: Record<Locale, Record<SharePlatform, string>> = {
  en: {
    x: 'Share on X',
    bluesky: 'Share on Bluesky',
    reddit: 'Share on Reddit',
  },
  ja: {
    x: 'X で共有',
    bluesky: 'Bluesky で共有',
    reddit: 'Reddit で共有',
  },
};

export function resolveCanonicalShareUrl(rawUrl: string): string | null {
  return resolveTrustedUrl(rawUrl);
}

export function buildShareIntentUrl(
  platform: SharePlatform,
  canonicalUrl: string,
  title: string
): string {
  const base = APPROVED_SHARE_INTENT_BASES[platform];
  if (platform === 'x') {
    return `${base}?text=${encodeURIComponent(title)}&url=${encodeURIComponent(canonicalUrl)}`;
  }
  if (platform === 'bluesky') {
    const postText = title ? `${title}\n${canonicalUrl}` : canonicalUrl;
    return `${base}?text=${encodeURIComponent(postText)}`;
  }
  return `${base}?url=${encodeURIComponent(canonicalUrl)}&title=${encodeURIComponent(title)}`;
}

export function buildShareActionsModel(params: {
  readonly url: string;
  readonly title: string;
  readonly locale: Locale;
}): ShareActionsModel | null {
  const canonicalUrl = resolveCanonicalShareUrl(params.url);
  if (!canonicalUrl) {
    return null;
  }

  const title = normalizeText(params.title);
  const locale = params.locale === 'ja' ? 'ja' : 'en';
  const platformLabels = PLATFORM_LABELS[locale];
  const platforms: readonly SharePlatform[] = ['x', 'bluesky', 'reddit'];

  return {
    label: locale === 'ja' ? '共有' : 'Share',
    canonicalUrl,
    title,
    intents: platforms.map((id) => ({
      id,
      ariaLabel: platformLabels[id],
      href: buildShareIntentUrl(id, canonicalUrl, title),
    })),
    copyLabel: locale === 'ja' ? 'リンクをコピー' : 'Copy link',
    nativeLabel: locale === 'ja' ? 'その他の方法で共有' : 'More sharing options',
  };
}
