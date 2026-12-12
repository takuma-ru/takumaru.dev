import { createHighlighterCore, type HighlighterCore, type LanguageInput, type ThemeInput } from 'shiki/core';
import { createJavaScriptRawEngine } from 'shiki/engine/javascript';
import { PRECOMPUTED_HIGHLIGHTS } from './precomputed-highlights';

export const SHIKI_LIGHT_THEME = 'github-light-high-contrast';
export const SHIKI_DARK_THEME = 'github-dark-default';

export type HighlightLanguage =
  | 'html'
  | 'vue'
  | 'javascript'
  | 'tsx'
  | 'typescript'
  | 'css'
  | 'json'
  | 'shellscript'
  | 'text';

const LANGUAGE_ALIASES: Record<string, HighlightLanguage> = {
  html: 'html',
  htm: 'html',
  xml: 'html',
  svg: 'html',
  vue: 'vue',
  'vue-html': 'vue',
  js: 'javascript',
  javascript: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'tsx',
  css: 'css',
  json: 'json',
  jsonc: 'json',
  sh: 'shellscript',
  bash: 'shellscript',
  shell: 'shellscript',
  zsh: 'shellscript',
  shellscript: 'shellscript',
  console: 'shellscript',
  text: 'text',
  txt: 'text',
  plaintext: 'text',
  plain: 'text',
};

const GRAMMAR_LOADERS: Record<Exclude<HighlightLanguage, 'text'>, () => LanguageInput> = {
  html: () => import('@shikijs/langs-precompiled/html') as unknown as LanguageInput,
  vue: () => import('@shikijs/langs-precompiled/vue') as unknown as LanguageInput,
  javascript: () => import('@shikijs/langs-precompiled/javascript') as unknown as LanguageInput,
  tsx: () => import('@shikijs/langs-precompiled/tsx') as unknown as LanguageInput,
  typescript: () => import('@shikijs/langs-precompiled/typescript') as unknown as LanguageInput,
  css: () => import('@shikijs/langs-precompiled/css') as unknown as LanguageInput,
  json: () => import('@shikijs/langs-precompiled/json') as unknown as LanguageInput,
  shellscript: () => import('@shikijs/langs-precompiled/shellscript') as unknown as LanguageInput,
};

const MAX_CACHE_ENTRIES = 200;
const highlightCache = new Map<string, string>();
const loadingLanguages = new Map<Exclude<HighlightLanguage, 'text'>, Promise<void>>();
let highlighterPromise: Promise<HighlighterCore> | null = null;

function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      engine: createJavaScriptRawEngine(),
      themes: [
        import('shiki/themes/github-light-high-contrast.mjs') as unknown as ThemeInput,
        import('shiki/themes/github-dark-default.mjs') as unknown as ThemeInput,
      ],
      langs: [],
    }).catch((error) => {
      highlighterPromise = null;
      throw error;
    });
  }
  return highlighterPromise;
}

async function ensureLanguageLoaded(highlighter: HighlighterCore, lang: Exclude<HighlightLanguage, 'text'>): Promise<void> {
  if (highlighter.getLoadedLanguages().includes(lang)) {
    return;
  }
  let pending = loadingLanguages.get(lang);
  if (!pending) {
    pending = Promise.resolve(GRAMMAR_LOADERS[lang]())
      .then((mod) => highlighter.loadLanguage(mod))
      .finally(() => {
        loadingLanguages.delete(lang);
      });
    loadingLanguages.set(lang, pending);
  }
  await pending;
}

export function normalizeHighlightLanguage(rawLang: string | null | undefined): HighlightLanguage {
  if (!rawLang) {
    return 'text';
  }
  const normalized = rawLang.trim().toLowerCase();
  return LANGUAGE_ALIASES[normalized] ?? 'text';
}

export function escapeCodeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeHtmlEntities(escaped: string): string {
  return escaped.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|quot|apos|nbsp|amp);/gi, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    if (lower === 'nbsp') return ' ';
    if (lower === 'amp') return '&';
    if (lower.startsWith('#x')) {
      const cp = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : full;
    }
    if (lower.startsWith('#')) {
      const cp = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : full;
    }
    return full;
  });
}

function extractExplicitLanguage(preAttrs: string, codeAttrs: string): string | null {
  const dataLangMatch = /\bdata-lang="([^"]+)"/i.exec(preAttrs) ?? /\bdata-lang="([^"]+)"/i.exec(codeAttrs);
  if (dataLangMatch?.[1]) {
    return dataLangMatch[1];
  }
  const classText = `${/\bclass="([^"]+)"/i.exec(codeAttrs)?.[1] ?? ''} ${/\bclass="([^"]+)"/i.exec(preAttrs)?.[1] ?? ''}`;
  const classMatch = /(?:^|\s)(?:language|lang)-([a-z0-9-]+)(?=\s|$)/i.exec(classText);
  return classMatch?.[1] ?? null;
}

export function detectUnlabelledLanguage(code: string): HighlightLanguage {
  const trimmed = code.trim();
  if (!trimmed) {
    return 'text';
  }

  if (/<script\b[^>]*\bsetup\b/i.test(trimmed) || (/<template\b/i.test(trimmed) && /<\/template>/i.test(trimmed) && /<(?:script|style)\b/i.test(trimmed))) {
    return 'vue';
  }

  const hasJsSyntax =
    /^\s*(?:export\s+)?(?:async\s+)?function\s+[A-Za-z_$][\w$]*\s*\(/m.test(trimmed) ||
    /\b(?:addEventListener|document\.querySelector(?:All)?|document\.getAnimations|window\.[A-Za-z_$])\b/.test(trimmed) ||
    (/\b(?:const|let)\s+[A-Za-z_$][\w$]*\s*=/.test(trimmed) && (/[;{}]/.test(trimmed) || /=>/.test(trimmed)));

  const hasHtmlStructure =
    /<!DOCTYPE\s+html>/i.test(trimmed) ||
    /<!--[\s\S]*?-->/.test(trimmed) ||
    /<(?:meta|link|html|head|body|title|div|span|section|article|main|header|footer|nav|img|a|p|ul|ol|li|pre|code|button|form|input|template)\b[^>]*>/i.test(trimmed);

  if (hasHtmlStructure && !hasJsSyntax) {
    return 'html';
  }

  const hasTsTypes =
    /\binterface\s+[A-Z][\w$]*\b/.test(trimmed) ||
    /\btype\s+[A-Z][\w$]*\s*=/.test(trimmed) ||
    /:\s*(?:string|number|boolean|void|unknown|never|any|Record<|Promise<|Readonly(?:Array)?<)/.test(trimmed);

  if (hasJsSyntax) {
    return hasTsTypes ? 'typescript' : 'javascript';
  }

  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === 'object') {
        return 'json';
      }
    } catch {
      // Fall through to plaintext checks.
    }
  }

  if (
    /(?:^|\n)\s*(?:@[a-z-]+[^{]*\{|[.#][a-zA-Z_-][\w-]*(?:\s+[.#a-zA-Z_-][\w-]*)*\s*\{[^}]*:[^{}]+\})/.test(trimmed) &&
    !/\b(?:function|const|let|var|return)\b/.test(trimmed)
  ) {
    return 'css';
  }

  return 'text';
}

export function renderPlaintextPre(code: string, langLabel = 'text'): string {
  return `<pre class="shiki shiki-themes ${SHIKI_LIGHT_THEME} ${SHIKI_DARK_THEME} is-plaintext" data-lang="${escapeCodeHtml(langLabel)}" tabindex="0"><code>${escapeCodeHtml(code)}</code></pre>`;
}

export async function highlightCodeBlock(
  code: string,
  lang: HighlightLanguage,
  options?: { readonly bypassPrecomputed?: boolean }
): Promise<string> {
  if (lang === 'text') {
    return renderPlaintextPre(code, 'text');
  }

  const cacheKey = `${lang}\0${code}`;
  if (!options?.bypassPrecomputed) {
    const precomputed = PRECOMPUTED_HIGHLIGHTS[cacheKey];
    if (precomputed !== undefined) {
      return precomputed;
    }
  }
  const cached = highlightCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const highlighter = await getHighlighter();
    await ensureLanguageLoaded(highlighter, lang);
    const html = highlighter.codeToHtml(code, {
      lang,
      themes: {
        light: SHIKI_LIGHT_THEME,
        dark: SHIKI_DARK_THEME,
      },
      defaultColor: false,
      transformers: [
        {
          pre(node) {
            node.properties['data-lang'] = lang;
          },
        },
      ],
    });
    if (highlightCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = highlightCache.keys().next().value;
      if (oldestKey !== undefined) {
        highlightCache.delete(oldestKey);
      }
    }
    highlightCache.set(cacheKey, html);
    return html;
  } catch {
    return renderPlaintextPre(code, 'text');
  }
}

const PRE_BLOCK_RE = /<pre(\s[^>]*)?>([\s\S]*?)<\/pre>/gi;
const INNER_CODE_RE = /^\s*<code(\s[^>]*)?>([\s\S]*?)<\/code>\s*$/i;
const FENCED_WRAPPER_RE = /^```([a-z0-9-]+)?[ \t]*\r?\n([\s\S]*?)\r?\n```\s*$/i;

export async function highlightRichHtmlCodeBlocks(safeHtml: string): Promise<string> {
  if (!safeHtml || !/<pre(?:\s|>)/i.test(safeHtml)) {
    return safeHtml;
  }

  const matches = [...safeHtml.matchAll(PRE_BLOCK_RE)];
  if (matches.length === 0) {
    return safeHtml;
  }

  const replacements = await Promise.all(
    matches.map(async (match) => {
      const preAttrs = match[1] ?? '';
      const preInner = match[2] ?? '';
      const codeMatch = INNER_CODE_RE.exec(preInner);
      const codeAttrs = codeMatch?.[1] ?? '';
      const rawEncodedCode = (codeMatch ? codeMatch[2] : preInner).replace(/<[^>]+>/g, '');
      let plainCode = decodeHtmlEntities(rawEncodedCode);

      let explicitLang = extractExplicitLanguage(preAttrs, codeAttrs);
      const fenceMatch = FENCED_WRAPPER_RE.exec(plainCode);
      if (fenceMatch) {
        explicitLang = explicitLang ?? fenceMatch[1] ?? null;
        plainCode = fenceMatch[2];
      }

      const resolvedLang = explicitLang
        ? normalizeHighlightLanguage(explicitLang)
        : detectUnlabelledLanguage(plainCode);

      return highlightCodeBlock(plainCode, resolvedLang);
    })
  );

  let result = '';
  let lastIndex = 0;
  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const start = m.index ?? 0;
    result += safeHtml.slice(lastIndex, start) + replacements[i];
    lastIndex = start + m[0].length;
  }
  result += safeHtml.slice(lastIndex);
  return result;
}
