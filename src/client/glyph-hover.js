// The source text stays in its original shaping, selection and accessibility tree.
const media = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)');
const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const mask = document.createElement('canvas');
const ink = mask.getContext('2d', { willReadFrequently: true });
const layers = new Set();
const range = document.createRange();
const headingLabels = new WeakMap();
const maxRoundness = 100; // ROND max from both shipped Allo WOFF2 fvar tables.
const supported = /^[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Number}\p{Punctuation}][\p{Mark}]*$/u;
let sample;
let center;
let frame;
let point;

function removeLayer(layer) {
  layers.delete(layer);
  layer.sourceWrapper?.replaceWith(...layer.sourceWrapper.childNodes);
  if (layer.a11yTarget) {
    const label = headingLabels.get(layer.a11yTarget);
    if (label && --label.count === 0) {
      if (label.original === null) layer.a11yTarget.removeAttribute('aria-label');
      else layer.a11yTarget.setAttribute('aria-label', label.original);
      headingLabels.delete(layer.a11yTarget);
    }
  }
  if (layer.animation) {
    layer.animation.onfinish = null;
    layer.animation.cancel();
  }
  layer.motion?.cancel();
  layer.overlay.remove();
  if (layer.headingElement && ![...layers].some(other => other.headingElement === layer.headingElement)) {
    layer.headingElement.normalize();
  }
}

function visualState(overlay) {
  const style = getComputedStyle(overlay);
  return {
    fontWeight: style.fontWeight,
    fontVariationSettings: style.fontVariationSettings,
    transform: style.transform,
    webkitTextStrokeWidth: style.webkitTextStrokeWidth,
  };
}

function animateTo(layer, target) {
  const from = visualState(layer.overlay);
  layer.motion?.cancel();
  Object.assign(layer.overlay.style, target);
  layer.motion = layer.overlay.animate([from, target], {
    duration: 160, easing: 'ease-out',
  });
  layer.motion.onfinish = () => {
    layer.motion?.cancel();
    layer.motion = null;
  };
}

function releaseOutside(keep) {
  for (const layer of layers) {
    if (keep?.has(layer) || layer.animation) continue;
    if (layer.heading) {
      const from = visualState(layer.overlay);
      layer.motion?.cancel();
      layer.motion = null;
      layer.animation = layer.overlay.animate([from, {
        fontWeight: layer.weight,
        fontVariationSettings: layer.baseVariation,
        transform: 'none',
        webkitTextStrokeWidth: '0px',
      }], { duration: 650, easing: 'ease-out', fill: 'forwards' });
    } else {
      layer.animation = layer.overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 650, easing: 'ease-out', fill: 'forwards',
      });
    }
    layer.animation.onfinish = () => removeLayer(layer);
  }
  // Keep up to nine live letters and 32 fading ones even on high-refresh displays.
  for (const layer of layers) {
    if (layers.size <= (keep?.size ?? 0) + 32) break;
    if (layer.animation) removeLayer(layer);
  }
}

function release() {
  if (!center) return;
  center = null;
  releaseOutside();
}

function clear() {
  cancelAnimationFrame(frame);
  frame = 0;
  point = sample = center = null;
  for (const layer of layers) removeLayer(layer);
}

function caretAt(x, y) {
  if (document.caretPositionFromPoint) {
    const caret = document.caretPositionFromPoint(x, y);
    return caret && [caret.offsetNode, caret.offset];
  }
  const caret = document.caretRangeFromPoint?.(x, y);
  return caret && [caret.startContainer, caret.startOffset];
}

function glyphAt(node, part) {
  range.setStart(node, part.index);
  range.setEnd(node, part.index + part.segment.length);
  return { node, part, box: range.getBoundingClientRect() };
}

function samePosition(a, b) {
  const same = (x, y) => a?.heading || b?.heading ? Math.abs(x - y) < 0.25 : x === y;
  return a && a.node === b.node && a.part.index === b.part.index &&
    same(a.box.x, b.box.x) && same(a.box.y, b.box.y) &&
    same(a.box.width, b.box.width) && same(a.box.height, b.box.height);
}

function typography({ node, part }) {
  const parent = node.parentElement;
  const style = getComputedStyle(parent);
  const heading = parent.closest('h1, h2, h3, h4, h5, h6');
  const weight = Number(style.fontWeight);
  const font = `${style.fontStyle} ${weight} ${style.fontSize} ${style.fontFamily}`;
  const baseRoundness = Number(style.fontVariationSettings.match(/(?:"|')ROND(?:"|')\s+([\d.]+)/)?.[1] ?? 50);
  const lang = parent.closest('[lang]')?.lang || document.documentElement.lang;
  const glyph = style.textTransform === 'uppercase' ? part.segment.toUpperCase() : part.segment;
  return { parent, style, headingElement: heading, heading: Boolean(heading), weight, font, baseVariation: style.fontVariationSettings, baseRoundness, lang, glyph };
}

function sampleInk(position) {
  const { font, lang, glyph } = typography(position);
  const { box } = position;
  mask.width = Math.ceil(box.width);
  mask.height = Math.ceil(box.height);
  mask.lang = lang;
  ink.lang = lang;
  ink.font = font;
  const metrics = ink.measureText(glyph);
  const baseline = (box.height + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
  ink.fillText(glyph, 0, baseline);
  return { ...position, pixels: ink.getImageData(0, 0, mask.width, mask.height).data };
}

function createLayer(position) {
  const { parent, style, headingElement, heading, weight, font, baseVariation, baseRoundness, lang, glyph } = typography(position);
  const { box, part } = position;
  const latin = /^[\p{Script=Latin}\u0000-\u024f\u2000-\u206f]/u.test(part.segment);
  // Retain the Japanese face, including the static rounded heading font.
  const overlay = document.createElement('span');
  overlay.className = 'glyph-hover';
  overlay.lang = lang;
  overlay.setAttribute('aria-hidden', 'true');
  const japanese = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(glyph);
  const vary = latin && style.fontFamily.startsWith('Allo');
  const gradient = style.color === 'rgba(0, 0, 0, 0)';
  Object.assign(overlay.style, {
    left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px',
    font, lineHeight: box.height + 'px', letterSpacing: '0px', color: style.color,
    fontSynthesisWeight: style.fontSynthesisWeight,
    fontVariationSettings: vary ? `"ROND" ${heading ? baseRoundness : 80}` : baseVariation,
    backgroundImage: 'none', transform: 'none',
  });
  if (vary && /^ja(?:-|$)/i.test(lang)) {
    // The glyph can paint below its original range after Japanese GPOS placement.
    // Keep its line height and baseline, extending only the overlay's paint box.
    overlay.style.height = `calc(${box.height}px + 0.08em)`;
  }
  if (gradient) {
    const art = parent.closest('h2, #about h3, #skills h3');
    if (!art) return null;
    const background = getComputedStyle(art);
    const rect = art.getBoundingClientRect();
    Object.assign(overlay.style, {
      backgroundImage: background.backgroundImage, backgroundSize: background.backgroundSize,
      backgroundPosition: `calc(${background.backgroundPositionX} + ${rect.left - box.left}px) calc(${background.backgroundPositionY} + ${rect.top - box.top}px)`,
      backgroundClip: 'text', backgroundRepeat: 'no-repeat',
      transform: !heading && !vary ? 'scaleX(1.025)' : 'none',
    });
  }
  let sourceWrapper = null;
  let a11yTarget = null;
  let layerPosition = position;
  if (heading) {
    a11yTarget = parent.closest('a') || headingElement;
    let label = headingLabels.get(a11yTarget);
    if (!label) {
      const original = a11yTarget.getAttribute('aria-label');
      if (original === null) a11yTarget.setAttribute('aria-label', a11yTarget.textContent.trim());
      label = { original, count: 0 };
      headingLabels.set(a11yTarget, label);
    }
    label.count++;
    sourceWrapper = document.createElement('span');
    sourceWrapper.style.visibility = 'hidden';
    const sourceRange = document.createRange();
    sourceRange.setStart(position.node, part.index);
    sourceRange.setEnd(position.node, part.index + part.segment.length);
    sourceRange.surroundContents(sourceWrapper);
    const sourceNode = sourceWrapper.firstChild;
    layerPosition = {
      ...position,
      node: sourceNode,
      part: { ...part, index: 0 },
      box: (() => {
        const sourceGlyph = document.createRange();
        sourceGlyph.selectNodeContents(sourceNode);
        return sourceGlyph.getBoundingClientRect();
      })(),
    };
  }
  overlay.dataset.glyph = glyph;
  // Preserve small counters in body kanji when the system fallback has heavy strokes.
  const denseKanji = /^\p{Script=Han}/u.test(glyph) && parseFloat(style.fontSize) <= 18;
  const japanesePeak = denseKanji ? 700 : 750;
  const peakStroke = japanese ? (denseKanji ? 0.055 : 0.06) : 0.044;
  const peak = vary ? 900 : japanese ? Math.max(japanesePeak, weight) : weight;
  return {
    ...layerPosition, overlay, sourceWrapper, a11yTarget, headingElement, heading,
    baseVariation, baseRoundness, gradient, weight, vary, peak, peakStroke,
  };
}

// Walk through ordinary inline formatting, but stop at controls, blocks and line breaks.
function inlineTextSibling(node, direction) {
  const forward = direction > 0;
  const inline = el => el?.matches('span, em, strong, b, i, small, mark, code, u, s, abbr, time') &&
    !el.matches('[role], [tabindex], [aria-hidden], [contenteditable]') && getComputedStyle(el).display === 'inline';
  let cursor = node;
  while (cursor) {
    const sibling = forward ? cursor.nextSibling : cursor.previousSibling;
    if (!sibling) {
      cursor = cursor.parentElement;
      if (!inline(cursor)) break;
      continue;
    }
    cursor = sibling;
    while (inline(cursor.nodeType === Node.ELEMENT_NODE ? cursor : null) && cursor.firstChild) {
      cursor = forward ? cursor.firstChild : cursor.lastChild;
    }
    if (cursor.nodeType === Node.TEXT_NODE && cursor.length) return cursor;
    if (cursor.nodeType !== Node.COMMENT_NODE && cursor.nodeType !== Node.TEXT_NODE && !inline(cursor)) break;
  }
  return null;
}

function joinedAtBoundary(first, second) {
  return segmenter.segment(first + second).containing(0).segment !== first;
}

function wholeGrapheme({ node, part }) {
  if (part.index === 0) {
    const previous = inlineTextSibling(node, -1);
    if (previous && joinedAtBoundary(segmenter.segment(previous.data).containing(previous.length - 1).segment, part.segment)) return false;
  }
  if (part.index + part.segment.length === node.length) {
    const next = inlineTextSibling(node, 1);
    if (next && joinedAtBoundary(part.segment, segmenter.segment(next.data).containing(0).segment)) return false;
  }
  return true;
}

function adjacent(position, direction, centerBox) {
  let { node, part } = position;
  let offset = direction > 0 ? part.index + part.segment.length : part.index - 1;
  if (offset < 0 || offset >= node.length) {
    const sibling = inlineTextSibling(node, direction);
    if (!sibling) return null;
    const otherParts = segmenter.segment(sibling.data);
    const other = otherParts.containing(direction > 0 ? 0 : sibling.length - 1);
    node = sibling;
    part = other;
  } else {
    part = segmenter.segment(node.data).containing(offset);
  }
  const next = glyphAt(node, part);
  const middle = next.box.top + next.box.height / 2;
  const centerMiddle = centerBox.top + centerBox.height / 2;
  if (!next.box.width || middle <= centerBox.top || middle >= centerBox.bottom ||
      centerMiddle <= next.box.top || centerMiddle >= next.box.bottom) return null;
  // An overflow clip or overlapping control can hide part of the source line.
  const visible = document.elementFromPoint(next.box.left + next.box.width / 2, middle);
  return visible?.contains(node) && wholeGrapheme(next) ? next : null;
}

function emphasize(position, strength, keep) {
  if (!supported.test(position.part.segment)) return;
  let layer = [...layers].find(candidate => candidate.node === position.node && candidate.part.index === position.part.index);
  if (layer && !samePosition(layer, position)) {
    removeLayer(layer);
    layer = null;
  }
  if (!layer) {
    layer = createLayer(position);
    if (!layer) return;
    layers.add(layer);
    document.body.append(layer.overlay);
  } else if (layer.animation) {
    layer.animation.onfinish = null;
    layer.animation.cancel();
    layer.animation = null;
  }
  const { overlay, vary, weight, peak, peakStroke, heading, gradient, baseRoundness } = layer;
  const target = {
    fontWeight: String(Math.round(weight + strength * (peak - weight))),
    fontVariationSettings: vary
      ? `"ROND" ${heading ? Math.min(maxRoundness, baseRoundness + strength * (maxRoundness - baseRoundness)) : 80}`
      : layer.baseVariation,
    transform: heading
      ? `translateY(${-2 * strength}px)${gradient && !vary ? ` scaleX(${1 + strength * 0.025})` : ''}`
      : overlay.style.transform !== 'none' ? `scaleX(${1 + strength * 0.025})` : 'none',
    webkitTextStrokeWidth: `${vary ? (strength === 1 ? 0.016 : 0) : strength * layer.peakStroke}em`,
  };
  if (heading) animateTo(layer, target);
  else Object.assign(overlay.style, target);
  keep.add(layer);
  return layer;
}

function emphasizeNeighbors(position) {
  if (samePosition(center, position)) return;
  const keep = new Set();
  center = emphasize(position, 1, keep) || position;
  for (const direction of [-1, 1]) {
    let next = center;
    for (const strength of [0.75, 0.48, 0.25, 0.09]) {
      next = adjacent(next, direction, center.box);
      if (!next) break;
      next = emphasize(next, strength, keep) || next;
    }
  }
  releaseOutside(keep);
}

function paint() {
  frame = 0;
  const { clientX: x, clientY: y, target } = point;
  const caret = caretAt(x, y);
  const node = caret?.[0];
  if (node?.nodeType !== Node.TEXT_NODE || !target.contains(node) ||
      node.parentElement.closest('[aria-hidden="true"],input,textarea,select,[contenteditable],svg')) return release();
  const parts = segmenter.segment(node.data);
  for (const offset of [caret[1], caret[1] - 1]) {
    const part = parts.containing(offset);
    if (!part || !supported.test(part.segment)) continue;
    const position = glyphAt(node, part);
    const box = position.box;
    if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) continue;
    if (!samePosition(sample, position)) sample = sampleInk(position);
    const pixel = Math.floor(y - box.top) * mask.width + Math.floor(x - box.left);
    if (sample.pixels[pixel * 4 + 3] >= 24 && wholeGrapheme(position)) {
      emphasizeNeighbors(position);
      return;
    }
  }
  release();
}

function move(event) {
  if (event.pointerType !== 'mouse' || event.buttons || !getSelection()?.isCollapsed) return clear();
  point = event;
  if (!frame) frame = requestAnimationFrame(paint);
}

function configure() {
  clear();
  document.removeEventListener('pointermove', move);
  if (media.matches && segmenter && ink) document.addEventListener('pointermove', move, { passive: true });
}

media.addEventListener('change', configure);
document.documentElement.addEventListener('pointerleave', () => {
  cancelAnimationFrame(frame);
  frame = 0;
  point = sample = null;
  release();
});
for (const type of ['scroll', 'resize', 'blur', 'pagehide', 'pageswap', 'pointerdown', 'keydown', 'selectionchange']) {
  window.addEventListener(type, clear, { capture: true, passive: true });
}
configure();
