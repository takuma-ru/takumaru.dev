// The source text stays in its original shaping, selection and accessibility tree.
const media = matchMedia('(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)');
const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const mask = document.createElement('canvas');
const ink = mask.getContext('2d', { willReadFrequently: true });
const overlay = document.createElement('span');
overlay.className = 'glyph-hover';
overlay.setAttribute('aria-hidden', 'true');
const range = document.createRange();
let sample;
let frame;
let point;

function clear() {
  cancelAnimationFrame(frame);
  frame = 0;
  point = sample = null;
  overlay.remove();
}

function caretAt(x, y) {
  if (document.caretPositionFromPoint) {
    const caret = document.caretPositionFromPoint(x, y);
    return caret && [caret.offsetNode, caret.offset];
  }
  const caret = document.caretRangeFromPoint?.(x, y);
  return caret && [caret.startContainer, caret.startOffset];
}

function prepare(node, part, box) {
  const parent = node.parentElement;
  const style = getComputedStyle(parent);
  const latin = /^[\p{Script=Latin}\p{Number}]/u.test(part.segment);
  const weight = Number(style.fontWeight);
  const font = `${style.fontStyle} ${weight} ${style.fontSize} ${style.fontFamily}`;
  mask.width = Math.ceil(box.width);
  mask.height = Math.ceil(box.height);
  ink.font = font;
  const glyph = style.textTransform === 'uppercase' ? part.segment.toUpperCase() : part.segment;
  const metrics = ink.measureText(glyph);
  const baseline = (box.height + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2;
  ink.fillText(glyph, 0, baseline);

  // Retain the Japanese face, including the static rounded heading font.
  const vary = latin && style.fontFamily.startsWith('Allo');
  Object.assign(overlay.style, {
    left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px',
    font, lineHeight: box.height + 'px', letterSpacing: '0px', color: style.color,
    fontWeight: vary ? Math.min(900, weight + 110) : weight,
    fontVariationSettings: vary ? '"ROND" 80' : style.fontVariationSettings,
    webkitTextStrokeWidth: vary ? '0px' : '0.044em',
    backgroundImage: 'none', transform: 'none',
  });
  if (style.color === 'rgba(0, 0, 0, 0)') {
    const art = parent.closest('h2, #about h3, #skills h3');
    if (!art) return null;
    const background = getComputedStyle(art);
    const rect = art.getBoundingClientRect();
    Object.assign(overlay.style, {
      backgroundImage: background.backgroundImage, backgroundSize: background.backgroundSize,
      backgroundPosition: `calc(${background.backgroundPositionX} + ${rect.left - box.left}px) calc(${background.backgroundPositionY} + ${rect.top - box.top}px)`,
      backgroundClip: 'text', backgroundRepeat: 'no-repeat',
      transform: vary ? 'none' : 'scaleX(1.025)',
    });
  }
  overlay.dataset.glyph = glyph;
  return { node, index: part.index, box, pixels: ink.getImageData(0, 0, mask.width, mask.height).data };
}

function paint() {
  frame = 0;
  const { clientX: x, clientY: y, target } = point;
  const caret = caretAt(x, y);
  const node = caret?.[0];
  if (node?.nodeType !== Node.TEXT_NODE || !target.contains(node) ||
      node.parentElement.closest('[aria-hidden="true"],input,textarea,select,[contenteditable],svg')) return clear();
  const parts = segmenter.segment(node.data);
  for (const offset of [caret[1], caret[1] - 1]) {
    const part = parts.containing(offset);
    if (!part || !/^[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Number}\p{Punctuation}][\p{Mark}]*$/u.test(part.segment)) continue;
    range.setStart(node, part.index);
    range.setEnd(node, part.index + part.segment.length);
    const box = range.getBoundingClientRect();
    if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) continue;
    if (sample?.node !== node || sample.index !== part.index ||
        sample.box.x !== box.x || sample.box.y !== box.y || sample.box.width !== box.width || sample.box.height !== box.height) {
      sample = prepare(node, part, box);
    }
    const pixel = Math.floor(y - box.top) * mask.width + Math.floor(x - box.left);
    if (sample && sample.pixels[pixel * 4 + 3] >= 24) {
      if (!overlay.isConnected) document.body.append(overlay);
      return;
    }
  }
  overlay.remove();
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
document.documentElement.addEventListener('pointerleave', clear);
for (const type of ['scroll', 'resize', 'blur', 'pagehide', 'pageswap', 'pointerdown', 'keydown', 'selectionchange']) {
  window.addEventListener(type, clear, { capture: true, passive: true });
}
configure();
