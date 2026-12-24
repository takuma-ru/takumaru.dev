#!/usr/bin/env node

import { argv, exit } from 'node:process';

const DEFAULT_BASE_URL = process.env.SEO_CHECK_BASE_URL || 'https://takumaru.dev';
const DEFAULT_CANONICAL_ORIGIN = 'https://takumaru.dev';

function parseArgs(args) {
  const opts = {
    baseUrl: DEFAULT_BASE_URL,
    canonicalOrigin: DEFAULT_CANONICAL_ORIGIN,
    retries: 0,
    retryDelayMs: 3000,
    timeoutMs: 15000,
    requireJa: false,
    requireNotes: false,
    allowMissingHeadMeta: false,
    requireStructuredData: false,
    checkHttp: false,
    checkWww: false,
    json: false,
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--base-url' && args[i + 1]) {
      opts.baseUrl = args[++i];
    } else if (arg === '--canonical-origin' && args[i + 1]) {
      opts.canonicalOrigin = args[++i];
    } else if (arg === '--retries' && args[i + 1]) {
      opts.retries = Number(args[++i]);
    } else if (arg === '--retry-delay-ms' && args[i + 1]) {
      opts.retryDelayMs = Number(args[++i]);
    } else if (arg === '--timeout-ms' && args[i + 1]) {
      opts.timeoutMs = Number(args[++i]);
    } else if (arg === '--require-ja') {
      opts.requireJa = true;
    } else if (arg === '--require-notes') {
      opts.requireNotes = true;
    } else if (arg === '--allow-missing-head-meta') {
      opts.allowMissingHeadMeta = true;
    } else if (arg === '--require-structured-data') {
      opts.requireStructuredData = true;
    } else if (arg === '--check-http') {
      opts.checkHttp = true;
    } else if (arg === '--check-www') {
      opts.checkWww = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/check-seo.mjs [--base-url <url>] [--canonical-origin <url>] [--retries <n>] [--retry-delay-ms <ms>] [--timeout-ms <ms>] [--require-ja] [--require-notes] [--allow-missing-head-meta] [--require-structured-data] [--check-http] [--check-www] [--json]'
      );
      exit(0);
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }

  opts.baseUrl = opts.baseUrl.replace(/\/+$/, '');
  opts.canonicalOrigin = opts.canonicalOrigin.replace(/\/+$/, '');
  return opts;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, init, retries, retryDelayMs, timeoutMs) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...init,
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (response.status >= 500 && attempt < retries) {
        await response.body?.cancel().catch(() => {});
        await sleep(retryDelayMs);
        continue;
      }
      return response;
    } catch (error) {
      clearTimeout(timer);
      lastError = error;
      if (attempt < retries) {
        await sleep(retryDelayMs);
        continue;
      }
    }
  }
  throw lastError;
}

function decodeXmlEntities(text) {
  return text
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&#39;', "'");
}

function parseAttributes(tagSource) {
  const attrs = {};
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = attrRe.exec(tagSource)) !== null) {
    const name = match[1].toLowerCase();
    const value = decodeXmlEntities(match[2] ?? match[3] ?? match[4] ?? '');
    attrs[name] = value;
  }
  return attrs;
}

function extractTags(html, tagName) {
  const re = new RegExp(`<${tagName}\\b([^>]*)>`, 'gi');
  const results = [];
  let match;
  while ((match = re.exec(html)) !== null) {
    results.push(parseAttributes(match[1]));
  }
  return results;
}

function extractTagText(html, tagName) {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = re.exec(html);
  return match ? decodeXmlEntities(match[1]).trim() : '';
}

function extractJsonLdGraphs(html) {
  const blocks = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    const attrs = parseAttributes(match[1]);
    if (attrs.type?.toLowerCase() !== 'application/ld+json') {
      continue;
    }
    blocks.push(match[2].trim());
  }
  return blocks;
}

function stripTags(html) {
  return decodeXmlEntities(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
}

function parseRobotsTxt(body) {
  const lines = body.split(/\r?\n/);
  const sitemaps = [];
  const contentSignals = [];
  const wildcardDisallows = [];
  const wildcardAllows = [];

  let currentAgents = [];
  let inRules = false;

  for (const rawLine of lines) {
    const withoutComment = rawLine.replace(/#.*$/, '').trim();
    if (!withoutComment) {
      currentAgents = [];
      inRules = false;
      continue;
    }
    const colonIndex = withoutComment.indexOf(':');
    if (colonIndex === -1) {
      continue;
    }
    const field = withoutComment.slice(0, colonIndex).trim().toLowerCase();
    const value = withoutComment.slice(colonIndex + 1).trim();

    if (field === 'sitemap') {
      sitemaps.push(value);
    } else if (field === 'content-signal') {
      contentSignals.push(value);
    } else if (field === 'user-agent') {
      if (inRules) {
        currentAgents = [];
        inRules = false;
      }
      currentAgents.push(value.toLowerCase());
    } else {
      inRules = true;
      if (currentAgents.includes('*')) {
        if (field === 'disallow' && value !== '') {
          wildcardDisallows.push(value);
        } else if (field === 'allow' && value !== '') {
          wildcardAllows.push(value);
        }
      }
    }
  }

  return { sitemaps, contentSignals, wildcardDisallows, wildcardAllows };
}

function isValidW3CDatetime(value) {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const [, y, m, d] = dateOnly.map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  const fullIso =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!fullIso) {
    return false;
  }
  const [, y, m, d] = fullIso.map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

function parseSitemapXml(xml) {
  if (!/<urlset\b[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/i.test(xml)) {
    throw new Error('sitemap.xml missing standard <urlset> namespace');
  }
  const entries = [];
  const urlBlockRe = /<url\b[^>]*>([\s\S]*?)<\/url>/gi;
  let blockMatch;
  while ((blockMatch = urlBlockRe.exec(xml)) !== null) {
    const block = blockMatch[1];
    const loc = extractTagText(block, 'loc');
    const lastmodMatch = /<lastmod\b[^>]*>([\s\S]*?)<\/lastmod>/i.exec(block);
    const lastmod = lastmodMatch ? decodeXmlEntities(lastmodMatch[1]).trim() : undefined;
    entries.push({ loc, lastmod });
  }
  return entries;
}

function getRouteIdentity(pathname) {
  const isJa = pathname === '/ja' || pathname.startsWith('/ja/');
  const locale = isJa ? 'ja' : 'en';
  const basePath = isJa ? pathname.slice(3) || '/' : pathname;
  return { locale, basePath };
}

function isHtmlCandidatePath(pathname) {
  if (pathname === '/vt-gate.css' || pathname === '/robots.txt' || pathname === '/sitemap.xml') {
    return false;
  }
  if (pathname.startsWith('/thumbnails/') || pathname.startsWith('/fonts/') || pathname.startsWith('/og/') || pathname.startsWith('/media/')) {
    return false;
  }
  const isContentDetail = /^\/(?:ja\/)?(?:works|notes)\/[^/]+$/.test(pathname);
  if (!isContentDetail && /\.(?:css|js|mjs|map|webp|png|jpe?g|gif|svg|ico|woff2?|ttf|otf|txt|xml|json|webmanifest)$/i.test(pathname)) {
    return false;
  }
  return true;
}

function extractCssAssetPaths(cssText) {
  const paths = [];
  const urlRe = /url\(\s*(['"]?)(\/[^'")\s]+)\1\s*\)/g;
  let match;
  while ((match = urlRe.exec(cssText)) !== null) {
    paths.push(match[2]);
  }
  return paths;
}

async function main() {
  const opts = parseArgs(argv.slice(2));
  const failures = [];
  const warnings = [];
  const info = {
    baseUrl: opts.baseUrl,
    canonicalOrigin: opts.canonicalOrigin,
    robotsContentSignals: [],
    sitemapUrls: [],
    checkedPages: [],
    checkedAssets: [],
    checkedRedirects: [],
    checkedNotFound: [],
  };

  function fail(message) {
    failures.push(message);
  }

  // 1. Check robots.txt
  const robotsUrl = `${opts.baseUrl}/robots.txt`;
  const robotsRes = await fetchWithRetry(robotsUrl, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
  const robotsBody = await robotsRes.text();
  if (robotsRes.status !== 200) {
    fail(`/robots.txt returned ${robotsRes.status}, expected 200`);
  }
  const robotsContentType = robotsRes.headers.get('content-type') || '';
  if (!robotsContentType.toLowerCase().includes('text/plain')) {
    fail(`/robots.txt Content-Type was "${robotsContentType}", expected text/plain`);
  }
  const robotsXRobots = (robotsRes.headers.get('x-robots-tag') || '').toLowerCase();
  if (robotsXRobots.includes('noindex') || robotsXRobots.includes('none')) {
    fail(`/robots.txt has blocking X-Robots-Tag: ${robotsXRobots}`);
  }
  const parsedRobots = parseRobotsTxt(robotsBody);
  info.robotsContentSignals = parsedRobots.contentSignals;
  const expectedSitemap = `${opts.canonicalOrigin}/sitemap.xml`;
  if (!parsedRobots.sitemaps.includes(expectedSitemap)) {
    fail(`/robots.txt missing expected Sitemap directive "${expectedSitemap}" (found: ${JSON.stringify(parsedRobots.sitemaps)})`);
  }
  const forbiddenDisallows = new Set(['/', '/ja', '/works', '/works/', '/notes', '/notes/', '/styles.css', '/app.js', '/fonts', '/fonts/', '/thumbnails', '/thumbnails/', '/og', '/og/']);
  for (const disallow of parsedRobots.wildcardDisallows) {
    if (forbiddenDisallows.has(disallow)) {
      fail(`/robots.txt User-agent: * has blocking Disallow: ${disallow}`);
    }
  }

  // 2. Check sitemap.xml
  const sitemapUrl = `${opts.baseUrl}/sitemap.xml`;
  const sitemapRes = await fetchWithRetry(sitemapUrl, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
  const sitemapXml = await sitemapRes.text();
  if (sitemapRes.status !== 200) {
    fail(`/sitemap.xml returned ${sitemapRes.status}, expected 200`);
  }
  const sitemapContentType = sitemapRes.headers.get('content-type') || '';
  if (!sitemapContentType.toLowerCase().includes('xml')) {
    fail(`/sitemap.xml Content-Type was "${sitemapContentType}", expected XML`);
  }

  let sitemapEntries = [];
  try {
    sitemapEntries = parseSitemapXml(sitemapXml);
  } catch (error) {
    fail(`/sitemap.xml parse error: ${error.message}`);
  }

  if (sitemapEntries.length === 0) {
    fail('/sitemap.xml contains zero <url> entries');
  }

  const sitemapPaths = new Set();
  const routeGroups = new Map();
  const nowSkewMs = Date.now() + 5 * 60 * 1000;

  for (const entry of sitemapEntries) {
    if (!entry.loc) {
      fail('/sitemap.xml contains a <url> without <loc>');
      continue;
    }
    let parsedLoc;
    try {
      parsedLoc = new URL(entry.loc);
    } catch {
      fail(`/sitemap.xml contains invalid URL in <loc>: ${entry.loc}`);
      continue;
    }
    if (parsedLoc.origin !== opts.canonicalOrigin) {
      fail(`/sitemap.xml <loc> "${entry.loc}" does not match canonical origin "${opts.canonicalOrigin}"`);
    }
    if (parsedLoc.pathname !== '/' && parsedLoc.pathname.endsWith('/')) {
      fail(`/sitemap.xml <loc> "${entry.loc}" has non-root trailing slash`);
    }
    if (!isHtmlCandidatePath(parsedLoc.pathname)) {
      fail(`/sitemap.xml <loc> "${entry.loc}" includes excluded non-page resource`);
    }
    if (sitemapPaths.has(parsedLoc.pathname)) {
      fail(`/sitemap.xml contains duplicate <loc> path: ${parsedLoc.pathname}`);
    }
    sitemapPaths.add(parsedLoc.pathname);
    info.sitemapUrls.push(entry.loc);

    const { locale, basePath } = getRouteIdentity(parsedLoc.pathname);
    const group = routeGroups.get(basePath) ?? {};
    group[locale] = parsedLoc.pathname;
    routeGroups.set(basePath, group);

    if (entry.lastmod !== undefined) {
      if (!isValidW3CDatetime(entry.lastmod)) {
        fail(`/sitemap.xml <lastmod> for ${entry.loc} is invalid: "${entry.lastmod}"`);
      } else {
        const ts = Date.parse(entry.lastmod);
        if (!Number.isNaN(ts) && ts > nowSkewMs) {
          fail(`/sitemap.xml <lastmod> for ${entry.loc} is in the future: "${entry.lastmod}"`);
        }
      }
      if (parsedLoc.pathname === '/' || parsedLoc.pathname === '/ja') {
        warnings.push(`Home route ${parsedLoc.pathname} carries <lastmod>${entry.lastmod}</lastmod>`);
      }
    }
  }

  if (!sitemapPaths.has('/')) {
    fail('/sitemap.xml is missing canonical root "/"');
  }
  const hasJaInSitemap = Array.from(sitemapPaths).some((p) => p === '/ja' || p.startsWith('/ja/'));
  const hasNotesInSitemap = Array.from(sitemapPaths).some((p) => p.startsWith('/notes/') || p.startsWith('/ja/notes/'));
  if (opts.requireJa && !hasJaInSitemap) {
    fail('--require-ja set, but /sitemap.xml contains no /ja routes');
  }
  if (opts.requireNotes && !hasNotesInSitemap) {
    fail('--require-notes set, but /sitemap.xml contains no /notes/ routes');
  }

  // 3. Crawl every public HTML page in sitemap + internal HTML links
  const pagesToCheck = Array.from(sitemapPaths);
  const visitedPages = new Set();
  const discoveredAssets = new Set();
  const internalLinkSources = new Map();
  const seenTitles = new Map();

  while (pagesToCheck.length > 0) {
    const pathname = pagesToCheck.shift();
    if (!pathname || visitedPages.has(pathname)) {
      continue;
    }
    visitedPages.add(pathname);

    const targetUrl = `${opts.baseUrl}${pathname}`;
    const res = await fetchWithRetry(targetUrl, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
    const html = await res.text();

    if (res.status !== 200) {
      fail(`Public page ${pathname} returned status ${res.status}, expected 200`);
      continue;
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html')) {
      fail(`Public page ${pathname} returned Content-Type "${ct}", expected text/html`);
      continue;
    }
    const xRobots = (res.headers.get('x-robots-tag') || '').toLowerCase();
    if (xRobots.includes('noindex') || xRobots.includes('none')) {
      fail(`Public page ${pathname} has blocking X-Robots-Tag: ${xRobots}`);
    }

    info.checkedPages.push(pathname);

    const { locale, basePath } = getRouteIdentity(pathname);
    const htmlTags = extractTags(html, 'html');
    const htmlLang = htmlTags[0]?.lang?.toLowerCase();
    if (htmlLang !== locale) {
      fail(`Public page ${pathname} has <html lang="${htmlLang || ''}">, expected "${locale}"`);
    }

    const title = extractTagText(html, 'title');
    if (!title) {
      fail(`Public page ${pathname} has empty or missing <title>`);
    } else {
      const existingPaths = seenTitles.get(title) ?? [];
      existingPaths.push(pathname);
      seenTitles.set(title, existingPaths);
    }

    const metas = extractTags(html, 'meta');
    const robotsMeta = metas.find((m) => m.name?.toLowerCase() === 'robots');
    if (robotsMeta?.content && /\b(noindex|none)\b/i.test(robotsMeta.content)) {
      fail(`Public page ${pathname} has blocking <meta name="robots" content="${robotsMeta.content}">`);
    }

    const links = extractTags(html, 'link');
    const canonicalLinks = links.filter((l) => l.rel?.toLowerCase().split(/\s+/).includes('canonical'));
    const descriptionMeta = metas.find((m) => m.name?.toLowerCase() === 'description');

    if (!opts.allowMissingHeadMeta) {
      if (!descriptionMeta?.content?.trim()) {
        fail(`Public page ${pathname} is missing non-empty <meta name="description">`);
      }
      if (canonicalLinks.length !== 1) {
        fail(`Public page ${pathname} has ${canonicalLinks.length} canonical <link> tags, expected 1`);
      } else {
        const expectedCanonical = new URL(`${opts.canonicalOrigin}${pathname}`).href;
        let actualCanonical;
        try {
          actualCanonical = new URL(canonicalLinks[0].href).href;
        } catch {
          actualCanonical = canonicalLinks[0].href;
        }
        if (actualCanonical !== expectedCanonical) {
          fail(`Public page ${pathname} canonical href was "${canonicalLinks[0].href}", expected "${expectedCanonical}"`);
        }
      }
    }

    const alternateLinks = links.filter(
      (l) => l.rel?.toLowerCase().split(/\s+/).includes('alternate') && l.hreflang
    );
    const group = routeGroups.get(basePath);
    const hasBothLocales = Boolean(group?.en && group?.ja);

    if (hasBothLocales && (!opts.allowMissingHeadMeta || alternateLinks.length > 0)) {
      const expectedEnHref = new URL(`${opts.canonicalOrigin}${group.en}`).href;
      const expectedJaHref = new URL(`${opts.canonicalOrigin}${group.ja}`).href;
      const byHreflang = new Map(
        alternateLinks.map((l) => {
          try {
            return [l.hreflang.toLowerCase(), new URL(l.href).href];
          } catch {
            return [l.hreflang.toLowerCase(), l.href];
          }
        })
      );
      if (byHreflang.get('en') !== expectedEnHref) {
        fail(`Public page ${pathname} missing/mismatched hreflang="en" (got "${byHreflang.get('en')}", expected "${expectedEnHref}")`);
      }
      if (byHreflang.get('ja') !== expectedJaHref) {
        fail(`Public page ${pathname} missing/mismatched hreflang="ja" (got "${byHreflang.get('ja')}", expected "${expectedJaHref}")`);
      }
      if (byHreflang.get('x-default') !== expectedEnHref) {
        fail(`Public page ${pathname} missing/mismatched hreflang="x-default" (got "${byHreflang.get('x-default')}", expected "${expectedEnHref}")`);
      }
    } else if (!hasBothLocales && alternateLinks.length > 0) {
      for (const alt of alternateLinks) {
        if (!alt.href) continue;
        let parsedAlt;
        try {
          parsedAlt = new URL(alt.href);
        } catch {
          fail(`Public page ${pathname} has invalid alternate href: "${alt.href}"`);
          continue;
        }
        if (parsedAlt.origin === opts.canonicalOrigin && !sitemapPaths.has(parsedAlt.pathname)) {
          fail(`Public page ${pathname} alternate hreflang="${alt.hreflang}" points to "${parsedAlt.pathname}" which is not in sitemap.xml`);
        }
      }
    }

    // Collect referenced static assets from HTML
    for (const link of links) {
      const relTokens = (link.rel || '').toLowerCase().split(/\s+/);
      if (
        link.href &&
        (relTokens.includes('stylesheet') || relTokens.includes('preload') || relTokens.includes('icon'))
      ) {
        if (link.href.startsWith('/')) {
          discoveredAssets.add(link.href.split('#')[0]);
        }
      }
    }
    for (const script of extractTags(html, 'script')) {
      if (script.src?.startsWith('/')) {
        discoveredAssets.add(script.src.split('#')[0]);
      }
    }
    for (const img of extractTags(html, 'img')) {
      if (img.src?.startsWith('/')) {
        discoveredAssets.add(img.src.split('#')[0]);
      }
    }

    const ogImageMeta = metas.find((m) => m.property?.toLowerCase() === 'og:image');
    const ogImageAltMeta = metas.find((m) => m.property?.toLowerCase() === 'og:image:alt');
    const ogImageWidthMeta = metas.find((m) => m.property?.toLowerCase() === 'og:image:width');
    const ogImageHeightMeta = metas.find((m) => m.property?.toLowerCase() === 'og:image:height');
    const twitterCardMeta = metas.find((m) => m.name?.toLowerCase() === 'twitter:card');
    const twitterImageMeta = metas.find((m) => m.name?.toLowerCase() === 'twitter:image');
    const twitterImageAltMeta = metas.find((m) => m.name?.toLowerCase() === 'twitter:image:alt');

    for (const [label, tag] of [
      ['og:image', ogImageMeta],
      ['twitter:image', twitterImageMeta],
    ]) {
      if (tag?.content) {
        try {
          const parsedImg = new URL(tag.content);
          if (parsedImg.origin !== opts.canonicalOrigin) {
            fail(`Public page ${pathname} ${label} "${tag.content}" does not match canonical origin "${opts.canonicalOrigin}"`);
          } else {
            discoveredAssets.add(parsedImg.pathname);
          }
        } catch {
          fail(`Public page ${pathname} ${label} is not an absolute URL: "${tag.content}"`);
        }
      }
    }

    if (ogImageMeta?.content) {
      if (!ogImageAltMeta?.content?.trim()) {
        fail(`Public page ${pathname} has og:image without non-empty og:image:alt`);
      }
      if (twitterCardMeta?.content !== 'summary_large_image') {
        fail(`Public page ${pathname} has og:image without twitter:card="summary_large_image"`);
      }
      if (twitterImageMeta?.content !== ogImageMeta.content) {
        fail(`Public page ${pathname} twitter:image does not match og:image`);
      }
      if (!twitterImageAltMeta?.content?.trim()) {
        fail(`Public page ${pathname} has twitter:image without non-empty twitter:image:alt`);
      }
    }

    const ogTitleMeta = metas.find((m) => m.property?.toLowerCase() === 'og:title');
    if (ogTitleMeta?.content && title && ogTitleMeta.content.trim() !== title) {
      fail(`Public page ${pathname} og:title ("${ogTitleMeta.content}") does not match <title> ("${title}")`);
    }

    const jsonLdBlocks = extractJsonLdGraphs(html);
    if (opts.requireStructuredData && jsonLdBlocks.length === 0) {
      fail(`Public page ${pathname} is missing <script type="application/ld+json">`);
    }
    if (jsonLdBlocks.length > 0) {
      const nodes = [];
      for (const block of jsonLdBlocks) {
        try {
          const parsed = JSON.parse(block);
          if (Array.isArray(parsed['@graph'])) {
            nodes.push(...parsed['@graph']);
          } else if (parsed && typeof parsed === 'object') {
            nodes.push(parsed);
          }
        } catch (error) {
          fail(`Public page ${pathname} has invalid JSON-LD: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      const expectedPersonId = `${opts.canonicalOrigin}/#person`;
      const expectedProfileUrl = `${opts.canonicalOrigin}${locale === 'ja' ? '/ja/about' : '/about'}`;
      const expectedCanonical = `${opts.canonicalOrigin}${pathname}`;

      if (pathname === '/' || pathname === '/ja' || pathname === '/about' || pathname === '/ja/about') {
        const website = nodes.find((node) => node['@type'] === 'WebSite');
        if ((pathname === '/' || pathname === '/ja') && (!website || website.name !== 'takuma-ru')) {
          fail(`Homepage ${pathname} JSON-LD missing WebSite with name "takuma-ru"`);
        }
        const profilePage = nodes.find((node) => node['@type'] === 'ProfilePage');
        const person = profilePage?.mainEntity;
        if (!profilePage || !person || person['@type'] !== 'Person') {
          fail(`Homepage ${pathname} JSON-LD missing ProfilePage with Person mainEntity`);
        } else {
          if (person['@id'] !== expectedPersonId) {
            fail(`Homepage ${pathname} Person @id was "${person['@id']}", expected "${expectedPersonId}"`);
          }
          if (person.name !== 'takuma-ru') {
            fail(`Homepage ${pathname} Person name was "${person.name}", expected "takuma-ru"`);
          }
          if (person.url !== expectedCanonical) {
            fail(`Profile page ${pathname} Person url was "${person.url}", expected "${expectedCanonical}"`);
          }
          const altNames = Array.isArray(person.alternateName) ? person.alternateName : [person.alternateName];
          for (const expectedAlt of ['takumaru', 'たくまる']) {
            if (!altNames.includes(expectedAlt)) {
              fail(`Homepage ${pathname} Person.alternateName missing "${expectedAlt}"`);
            }
          }
          const sameAs = Array.isArray(person.sameAs) ? person.sameAs : [];
          if (!sameAs.includes('https://zenn.dev/takumaru')) {
            fail(`Homepage ${pathname} Person.sameAs missing "https://zenn.dev/takumaru"`);
          }
        }

        const leadMatch = html.match(/<p\s+class="about-lead"[^>]*>([\s\S]*?)<\/p>/i);
        if (leadMatch) {
          const leadText = stripTags(leadMatch[1]);
          for (const token of ['takuma-ru', 'takumaru', 'たくまる']) {
            if (!leadText.includes(token)) {
              fail(`Homepage ${pathname} visible intro missing "${token}"`);
            }
          }
        }
      } else if (/^\/(?:ja\/)?notes\/[^/]+$/.test(pathname) && !/^\/(?:ja\/)?notes\/topics\//.test(pathname)) {
        const blogPosting = nodes.find((node) => node['@type'] === 'BlogPosting');
        if (!blogPosting) {
          fail(`Note page ${pathname} JSON-LD missing BlogPosting`);
        } else {
          if (!blogPosting.headline) {
            fail(`Note page ${pathname} BlogPosting missing headline`);
          }
          if (blogPosting.inLanguage !== locale) {
            fail(`Note page ${pathname} BlogPosting inLanguage was "${blogPosting.inLanguage}", expected "${locale}"`);
          }
          if (blogPosting.mainEntityOfPage?.['@id'] !== expectedCanonical) {
            fail(`Note page ${pathname} BlogPosting mainEntityOfPage.@id mismatch`);
          }
          const author = blogPosting.author;
          if (!author || author['@id'] !== expectedPersonId || author.name !== 'takuma-ru' || author.url !== expectedProfileUrl) {
            fail(`Note page ${pathname} BlogPosting author mismatch (expected @id=${expectedPersonId}, name=takuma-ru, url=${expectedProfileUrl})`);
          }
          const altNames = Array.isArray(author?.alternateName) ? author.alternateName : [author?.alternateName];
          if (!altNames.includes('takumaru') || !altNames.includes('たくまる')) {
            fail(`Note page ${pathname} BlogPosting author.alternateName missing readings`);
          }
          if (!blogPosting.datePublished || !isValidW3CDatetime(String(blogPosting.datePublished))) {
            fail(`Note page ${pathname} BlogPosting missing or invalid datePublished: "${blogPosting.datePublished}"`);
          }
          if (blogPosting.dateModified !== undefined && !isValidW3CDatetime(String(blogPosting.dateModified))) {
            fail(`Note page ${pathname} BlogPosting invalid dateModified: "${blogPosting.dateModified}"`);
          }
          if (!blogPosting.articleSection) {
            fail(`Note page ${pathname} BlogPosting missing articleSection`);
          }
          const tagAnchors = [...html.matchAll(/<a\b[^>]*rel="tag"[^>]*>([\s\S]*?)<\/a>/gi)].map((m) =>
            stripTags(m[1]).replace(/^#/, '')
          );
          if (tagAnchors.length > 0) {
            const kw = Array.isArray(blogPosting.keywords) ? blogPosting.keywords : [];
            for (const tagLabel of tagAnchors) {
              if (!kw.includes(tagLabel)) {
                fail(`Note page ${pathname} BlogPosting keywords missing topic "${tagLabel}"`);
              }
            }
          }
          if (ogImageMeta?.content && !ogImageMeta.content.endsWith('/thumbnails/takumaru-dev.webp')) {
            const images = Array.isArray(blogPosting.image) ? blogPosting.image : [];
            if (!images.includes(ogImageMeta.content)) {
              fail(`Note page ${pathname} BlogPosting image missing "${ogImageMeta.content}"`);
            }
          }
        }
        const articleAuthorMeta = metas.find((m) => m.property?.toLowerCase() === 'article:author');
        if (articleAuthorMeta?.content && articleAuthorMeta.content !== expectedProfileUrl) {
          fail(`Note page ${pathname} article:author was "${articleAuthorMeta.content}", expected "${expectedProfileUrl}"`);
        }
      } else if (/^\/(?:ja\/)?works\/[^/]+$/.test(pathname)) {
        const workNode = nodes.find((node) => node['@type'] === 'CreativeWork');
        if (!workNode) {
          fail(`Work page ${pathname} JSON-LD missing CreativeWork`);
        } else {
          if (workNode.inLanguage !== locale) {
            fail(`Work page ${pathname} CreativeWork inLanguage was "${workNode.inLanguage}", expected "${locale}"`);
          }
          if (workNode.mainEntityOfPage?.['@id'] !== expectedCanonical) {
            fail(`Work page ${pathname} CreativeWork mainEntityOfPage.@id mismatch`);
          }
          const author = workNode.author;
          if (!author || author['@id'] !== expectedPersonId || author.name !== 'takuma-ru' || author.url !== expectedProfileUrl) {
            fail(`Work page ${pathname} CreativeWork author mismatch`);
          }
        }
      } else if (/^\/(?:ja\/)?(?:works|notes|activity|notes\/topics\/[^/]+)$/.test(pathname)) {
        const collectionNode = nodes.find((node) => node['@type'] === 'CollectionPage');
        if (!collectionNode || collectionNode.inLanguage !== locale) {
          fail(`Collection page ${pathname} JSON-LD missing CollectionPage for locale "${locale}"`);
        }
      }

      const footerMatch = html.match(/<footer\b[^>]*class="site-footer"[^>]*>([\s\S]*?)<\/footer>/i);
      if (footerMatch && !footerMatch[1].includes('https://zenn.dev/takumaru')) {
        fail(`Public page ${pathname} footer Elsewhere missing Zenn profile link`);
      }
    }

    const isDetailSocialRoute = /^\/(?:ja\/)?(?:works|notes)\/[^/]+$/.test(pathname);
    if (
      !opts.allowMissingHeadMeta &&
      isDetailSocialRoute &&
      ogImageMeta?.content?.includes('/og/')
    ) {
      if (ogImageWidthMeta?.content !== '1200' || ogImageHeightMeta?.content !== '630') {
        fail(
          `Detail page ${pathname} expected og:image:width=1200 and og:image:height=630 (got ${ogImageWidthMeta?.content || ''}x${ogImageHeightMeta?.content || ''})`
        );
      }
    }

    // Collect internal <a href> links
    for (const anchor of extractTags(html, 'a')) {
      const href = anchor.href?.trim();
      if (!href || href.startsWith('#') || /^(?:mailto|tel|javascript|data):/i.test(href)) {
        continue;
      }
      let resolved;
      try {
        resolved = new URL(href, `${opts.canonicalOrigin}${pathname}`);
      } catch {
        continue;
      }
      if (resolved.origin !== opts.canonicalOrigin) {
        continue;
      }
      const cleanPath = resolved.pathname;
      if (cleanPath !== '/' && cleanPath.endsWith('/') && isHtmlCandidatePath(cleanPath)) {
        fail(`Internal link on ${pathname} uses non-canonical trailing slash: "${href}"`);
        continue;
      }
      if (!isHtmlCandidatePath(cleanPath)) {
        discoveredAssets.add(cleanPath);
        continue;
      }
      if (!internalLinkSources.has(cleanPath)) {
        internalLinkSources.set(cleanPath, pathname);
      }
      if (!visitedPages.has(cleanPath)) {
        pagesToCheck.push(cleanPath);
      }
    }
  }

  for (const [linkedPath, sourcePath] of internalLinkSources.entries()) {
    if (!sitemapPaths.has(linkedPath)) {
      fail(`Internal link "${linkedPath}" (linked from ${sourcePath}) is not included in /sitemap.xml`);
    }
  }

  for (const [pageTitle, paths] of seenTitles.entries()) {
    if (paths.length > 1) {
      warnings.push(`Duplicate <title> "${pageTitle}" shared by: ${paths.join(', ')}`);
    }
  }

  // 4. Verify all discovered static assets (+ CSS url(...) references)
  const assetQueue = Array.from(discoveredAssets);
  const checkedAssetSet = new Set();
  while (assetQueue.length > 0) {
    const assetPath = assetQueue.shift();
    if (!assetPath || checkedAssetSet.has(assetPath)) {
      continue;
    }
    checkedAssetSet.add(assetPath);

    const res = await fetchWithRetry(`${opts.baseUrl}${assetPath}`, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => {});
      fail(`Asset ${assetPath} returned status ${res.status}, expected 200`);
      continue;
    }
    if (ct.includes('text/html')) {
      await res.body?.cancel().catch(() => {});
      fail(`Asset ${assetPath} returned text/html instead of an asset media type`);
      continue;
    }
    info.checkedAssets.push(assetPath);

    if (assetPath.endsWith('.css') && assetPath !== '/vt-gate.css') {
      const cssText = await res.text();
      for (const cssAssetPath of extractCssAssetPaths(cssText)) {
        if (!checkedAssetSet.has(cssAssetPath)) {
          assetQueue.push(cssAssetPath);
        }
      }
    } else {
      await res.body?.cancel().catch(() => {});
    }
  }

  // 5. Verify canonical trailing-slash redirects and exclusions
  const sitemapPathList = Array.from(sitemapPaths);
  const firstEnWork = sitemapPathList.find((p) => /^\/works\/[^/]+$/.test(p)) ?? '/works/__seo-check-work__';
  const firstJaWork = sitemapPathList.find((p) => /^\/ja\/works\/[^/]+$/.test(p)) ?? '/ja/works/__seo-check-work__';
  const firstEnNote = sitemapPathList.find((p) => /^\/notes\/[^/]+$/.test(p)) ?? '/notes/__seo-check-note__';
  const firstJaNote = sitemapPathList.find((p) => /^\/ja\/notes\/[^/]+$/.test(p)) ?? '/ja/notes/__seo-check-note__';

  const redirectCases = [
    { from: '/ja/?seo_check=1', expectedPath: '/ja', expectedSearch: '?seo_check=1' },
    { from: '/works/?seo_check=1', expectedPath: '/works', expectedSearch: '?seo_check=1' },
    { from: '/ja/works/?seo_check=1', expectedPath: '/ja/works', expectedSearch: '?seo_check=1' },
    { from: '/notes/?seo_check=1', expectedPath: '/notes', expectedSearch: '?seo_check=1' },
    { from: '/ja/notes/?seo_check=1', expectedPath: '/ja/notes', expectedSearch: '?seo_check=1' },
    { from: `${firstEnWork}/?seo_check=1`, expectedPath: firstEnWork, expectedSearch: '?seo_check=1' },
    { from: `${firstEnNote}/?seo_check=1`, expectedPath: firstEnNote, expectedSearch: '?seo_check=1' },
    { from: `${firstJaWork}/?seo_check=1`, expectedPath: firstJaWork, expectedSearch: '?seo_check=1' },
    { from: `${firstJaNote}/?seo_check=1`, expectedPath: firstJaNote, expectedSearch: '?seo_check=1' },
  ];

  for (const testCase of redirectCases) {
    const res = await fetchWithRetry(`${opts.baseUrl}${testCase.from}`, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
    await res.body?.cancel().catch(() => {});
    if (res.status !== 308) {
      fail(`Redirect check ${testCase.from} returned ${res.status}, expected 308`);
      continue;
    }
    const location = res.headers.get('location');
    if (!location) {
      fail(`Redirect check ${testCase.from} missing Location header`);
      continue;
    }
    const resolvedLocation = new URL(location, opts.baseUrl);
    if (resolvedLocation.pathname !== testCase.expectedPath || resolvedLocation.search !== testCase.expectedSearch) {
      fail(
        `Redirect check ${testCase.from} pointed to "${location}", expected pathname "${testCase.expectedPath}" and search "${testCase.expectedSearch}"`
      );
    }
    info.checkedRedirects.push(`${testCase.from} -> ${location}`);
  }

  for (const excludedDirect of ['/vt-gate.css', '/robots.txt', '/sitemap.xml']) {
    const res = await fetchWithRetry(`${opts.baseUrl}${excludedDirect}`, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
    await res.body?.cancel().catch(() => {});
    if (res.status !== 200) {
      fail(`Excluded resource ${excludedDirect} returned ${res.status}, expected 200 without redirect`);
    }
  }

  for (const nonNormalizedSlash of ['/robots.txt/', '/sitemap.xml/', '/vt-gate.css/']) {
    const res = await fetchWithRetry(`${opts.baseUrl}${nonNormalizedSlash}`, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
    await res.body?.cancel().catch(() => {});
    if (res.status !== 404) {
      fail(`Trailing-slash control path ${nonNormalizedSlash} returned ${res.status}, expected 404 (not redirect)`);
    }
  }

  if (opts.checkHttp) {
    const httpApex = `http://${new URL(opts.canonicalOrigin).host}/?seo_check=1`;
    const res = await fetchWithRetry(httpApex, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
    await res.body?.cancel().catch(() => {});
    if (res.status !== 301 && res.status !== 308) {
      fail(`HTTP apex check ${httpApex} returned ${res.status}, expected 301 or 308`);
    } else {
      const loc = new URL(res.headers.get('location') || '', httpApex);
      if (loc.origin !== opts.canonicalOrigin || loc.search !== '?seo_check=1') {
        fail(`HTTP apex check redirected to "${loc.href}", expected "${opts.canonicalOrigin}/?seo_check=1"`);
      }
      info.checkedRedirects.push(`${httpApex} -> ${loc.href}`);
    }
  }

  if (opts.checkWww) {
    const wwwApex = `https://www.${new URL(opts.canonicalOrigin).host}/?seo_check=1`;
    const res = await fetchWithRetry(wwwApex, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
    await res.body?.cancel().catch(() => {});
    if (res.status !== 301 && res.status !== 308) {
      fail(`WWW apex check ${wwwApex} returned ${res.status}, expected 301 or 308`);
    } else {
      const loc = new URL(res.headers.get('location') || '', wwwApex);
      if (loc.origin !== opts.canonicalOrigin || loc.search !== '?seo_check=1') {
        fail(`WWW apex check redirected to "${loc.href}", expected "${opts.canonicalOrigin}/?seo_check=1"`);
      }
      info.checkedRedirects.push(`${wwwApex} -> ${loc.href}`);
    }
  }

  // 6. Verify genuine 404 handling
  const notFoundPaths = [
    '/__seo-check-missing-page__',
    '/works/__seo-check-missing-work__',
    '/notes/__seo-check-missing-note__',
    '/ja/works/__seo-check-missing-work__',
    '/ja/notes/__seo-check-missing-note__',
  ];

  for (const nfPath of notFoundPaths) {
    const res = await fetchWithRetry(`${opts.baseUrl}${nfPath}`, {}, opts.retries, opts.retryDelayMs, opts.timeoutMs);
    await res.body?.cancel().catch(() => {});
    if (res.status !== 404) {
      fail(`404 check ${nfPath} returned status ${res.status}, expected 404`);
      continue;
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html')) {
      fail(`404 check ${nfPath} returned Content-Type "${ct}", expected text/html`);
    }
    info.checkedNotFound.push(nfPath);
  }

  if (opts.json) {
    console.log(JSON.stringify({ ok: failures.length === 0, failures, warnings, info }, null, 2));
  } else {
    console.log(
      `SEO check against ${opts.baseUrl}: ${info.checkedPages.length} pages, ${info.checkedAssets.length} assets, ${info.checkedRedirects.length} redirects, ${info.checkedNotFound.length} 404 checks.`
    );
    if (info.robotsContentSignals.length > 0) {
      console.log(`Observed Cloudflare Content-Signal directives: ${info.robotsContentSignals.join(' | ')}`);
    }
    for (const warning of warnings) {
      console.warn(`WARN: ${warning}`);
    }
    for (const failure of failures) {
      console.error(`FAIL: ${failure}`);
    }
  }

  if (failures.length > 0) {
    exit(1);
  }
}

main().catch((error) => {
  console.error(`SEO check crashed: ${error instanceof Error ? error.stack || error.message : String(error)}`);
  exit(1);
});
