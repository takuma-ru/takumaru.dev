import { Marked, type Tokens } from 'marked';
import { detailOutline, type DetailHeading } from './detail-outline';
import { escapeCodeHtml, highlightRichHtmlCodeBlocks } from './highlight';
import { extractExternalUrls, sanitizeRichHtml, stripHtmlToText } from './html';

export const RENDER_PIPELINE_VERSION = 1;

export type ContentFormat = 'markdown' | 'html';

export interface RenderContentOptions {
  readonly source: string;
  readonly format: ContentFormat;
  readonly beforeLabels?: readonly string[];
  readonly afterLabels?: readonly string[];
}

export interface RenderedContent {
  readonly html: string;
  readonly safeHtml: string;
  readonly sections: readonly DetailHeading[];
  readonly beforeIds: readonly string[];
  readonly afterIds: readonly string[];
}

export interface RenderedBodyMeta {
  readonly v: number;
  readonly sourceFp: string;
  readonly bodyHtmlFp: string;
  readonly hasBody: boolean;
  readonly summaryText: string;
  readonly externalUrls: readonly string[];
  readonly sections: readonly DetailHeading[];
  readonly beforeIds: readonly string[];
  readonly afterIds: readonly string[];
}

const markdownParser = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    code({ text, lang }: Tokens.Code): string {
      const langToken = (lang ?? '').trim().match(/^\S*/)?.[0] ?? '';
      const escapedCode = escapeCodeHtml(text);
      if (langToken) {
        return `<pre><code class="language-${escapeCodeHtml(langToken)}">${escapedCode}</code></pre>\n`;
      }
      return `<pre><code>${escapedCode}</code></pre>\n`;
    },
  },
});

/**
 * Renders raw Markdown (including inline HTML) or raw HTML through the shared
 * sanitization, heading-outline, and Shiki syntax-highlighting pipeline.
 */
export async function renderContent({
  source,
  format,
  beforeLabels = [],
  afterLabels = [],
}: RenderContentOptions): Promise<RenderedContent> {
  if (format !== 'markdown' && format !== 'html') {
    throw new TypeError(`Unsupported content format: ${String(format)}`);
  }

  const rawHtml =
    format === 'markdown' ? (source ? markdownParser.parse(source, { async: false }) : '') : source;
  const safeHtml = sanitizeRichHtml(rawHtml);
  const outline = detailOutline(safeHtml, beforeLabels, afterLabels);
  const html = await highlightRichHtmlCodeBlocks(outline.body);

  return {
    html,
    safeHtml,
    sections: outline.sections,
    beforeIds: outline.beforeIds,
    afterIds: outline.afterIds,
  };
}

/**
 * Computes a fast synchronous 64-bit hex fingerprint (two-seed FNV-1a) for
 * stale-render detection on Worker reads without parsing or sanitizing HTML.
 */
export function computeStringFingerprint(value: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i) & 0xffff;
    h2 = Math.imul(h2, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export function computeSourceFingerprint({
  source,
  format,
  beforeLabels = [],
  afterLabels = [],
}: RenderContentOptions): string {
  const payload = [
    String(RENDER_PIPELINE_VERSION),
    format,
    beforeLabels.join('\x1f'),
    afterLabels.join('\x1f'),
    source,
  ].join('\0');
  return computeStringFingerprint(payload);
}

export function buildRenderedBodyMeta(
  rendered: RenderedContent,
  options: RenderContentOptions,
  legacyBodyHtml: string
): RenderedBodyMeta {
  const rawText = stripHtmlToText(rendered.safeHtml);
  return {
    v: RENDER_PIPELINE_VERSION,
    sourceFp: computeSourceFingerprint(options),
    bodyHtmlFp: computeStringFingerprint(legacyBodyHtml),
    hasBody: rendered.safeHtml.length > 0,
    summaryText: rawText.length > 161 ? rawText.slice(0, 161) : rawText,
    externalUrls: extractExternalUrls(rendered.safeHtml),
    sections: rendered.sections,
    beforeIds: rendered.beforeIds,
    afterIds: rendered.afterIds,
  };
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isDetailHeadingArray(value: unknown): value is DetailHeading[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        typeof (item as DetailHeading).id === 'string' &&
        typeof (item as DetailHeading).label === 'string'
    )
  );
}

export function parseRenderedBodyMeta(raw: string | null | undefined): RenderedBodyMeta | null {
  if (!raw) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }
  const meta = parsed as Record<string, unknown>;
  if (
    meta.v !== RENDER_PIPELINE_VERSION ||
    typeof meta.sourceFp !== 'string' ||
    meta.sourceFp.length === 0 ||
    typeof meta.bodyHtmlFp !== 'string' ||
    meta.bodyHtmlFp.length === 0 ||
    typeof meta.hasBody !== 'boolean' ||
    typeof meta.summaryText !== 'string' ||
    !isStringArray(meta.externalUrls) ||
    !isDetailHeadingArray(meta.sections) ||
    !isStringArray(meta.beforeIds) ||
    !isStringArray(meta.afterIds)
  ) {
    return null;
  }
  return {
    v: meta.v,
    sourceFp: meta.sourceFp,
    bodyHtmlFp: meta.bodyHtmlFp,
    hasBody: meta.hasBody,
    summaryText: meta.summaryText,
    externalUrls: meta.externalUrls,
    sections: meta.sections,
    beforeIds: meta.beforeIds,
    afterIds: meta.afterIds,
  };
}
