import sanitizeHtml from 'sanitize-html';
import { linkAttributes } from './links';

const ALLOWED_TAGS = [
  'p',
  'br',
  'hr',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'pre',
  'code',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'a',
  'figure',
  'figcaption',
  'dl',
  'dt',
  'dd',
  'sup',
  'sub',
  'img',
] as const;

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...ALLOWED_TAGS],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading'],
    code: ['class'],
    pre: ['class', 'data-lang'],
  },
  allowedClasses: {
    code: [/^language-[a-z0-9-]+$/i, /^lang-[a-z0-9-]+$/i],
    pre: [/^language-[a-z0-9-]+$/i, /^lang-[a-z0-9-]+$/i],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: {
    a: ['http', 'https', 'mailto'],
    img: ['http', 'https'],
  },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  nonTextTags: ['style', 'script', 'textarea', 'option', 'noscript', 'svg', 'math'],
  transformTags: {
    a: (_tagName, attribs) => {
      const nextAttribs = attribs.href ? linkAttributes(attribs.href, attribs.rel) : {};
      if (attribs.title) {
        nextAttribs.title = attribs.title;
      }
      return { tagName: 'a', attribs: nextAttribs };
    },
    img: (_tagName, attribs) => {
      const nextAttribs: Record<string, string> = {};
      if (attribs.src) {
        nextAttribs.src = attribs.src;
      }
      if (attribs.alt !== undefined) {
        nextAttribs.alt = attribs.alt;
      }
      if (attribs.width) {
        nextAttribs.width = attribs.width;
      }
      if (attribs.height) {
        nextAttribs.height = attribs.height;
      }
      nextAttribs.loading = attribs.loading === 'eager' ? 'eager' : 'lazy';
      return { tagName: 'img', attribs: nextAttribs };
    },
  },
};

export function sanitizeRichHtml(rawHtml: string | null | undefined): string {
  if (!rawHtml) {
    return '';
  }
  return sanitizeHtml(rawHtml, SANITIZE_OPTIONS).trim();
}

export function stripHtmlToText(rawHtml: string | null | undefined): string {
  if (!rawHtml) {
    return '';
  }
  return rawHtml
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractExternalUrls(safeBodyHtml: string): readonly string[] {
  const urls = new Set<string>();
  const hrefRegex = /href="(https:\/\/[^"]+)"/gi;
  let match: RegExpExecArray | null;
  while ((match = hrefRegex.exec(safeBodyHtml)) !== null) {
    urls.add(match[1]);
  }
  return [...urls];
}
