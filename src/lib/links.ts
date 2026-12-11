import { DEFAULT_CANONICAL_ORIGIN } from './seo-routing';

const site = new URL(DEFAULT_CANONICAL_ORIGIN);

export function linkAttributes(href: string, rel?: string): Record<string, string> {
  const attributes: Record<string, string> = { href };
  if (rel) attributes.rel = rel;

  let url: URL;
  try {
    url = new URL(href, site);
  } catch {
    return attributes;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return attributes;

  // Expand network-path references before the rich HTML sanitizer checks schemes.
  if (href.trimStart().startsWith('//')) attributes.href = url.href;
  if (url.hostname === site.hostname) return attributes;

  const tokens = (rel ?? '').split(/\s+/).filter(token => token && token.toLowerCase() !== 'opener');
  const existing = new Set(tokens.map(token => token.toLowerCase()));
  for (const token of ['noopener', 'noreferrer']) {
    if (!existing.has(token)) tokens.push(token);
  }
  return { ...attributes, target: '_blank', rel: tokens.join(' ') };
}
