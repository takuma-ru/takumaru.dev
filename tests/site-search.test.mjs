import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(resolve(rootDir, 'src/client/styles.css'), 'utf8');
const searchJs = readFileSync(resolve(rootDir, 'src/client/site-search.js'), 'utf8');
const demoCss = readFileSync(resolve(rootDir, 'src/demos/vue-swipe-modal/demo.css'), 'utf8');

test('site-search removes outer border while preserving input underline, forced-colors boundary, and grid geometry on base', () => {
  const baseBlock = css.match(/\.site-search\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  assert.match(baseBlock, /\bborder:\s*0\s*;/);
  assert.match(baseBlock, /grid-template-columns:/);
  assert.match(baseBlock, /grid-template-areas:/);
  assert.match(baseBlock, /align-content:\s*start\s*;/);
  assert.match(baseBlock, /gap:/);
  assert.doesNotMatch(baseBlock, /\bdisplay:\s*grid\s*;/);

  const openBlock = css.match(/\.site-search\[open\]\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  assert.match(openBlock, /\bdisplay:\s*grid\s*;/);

  const inputBlock = css.match(/\.site-search input\s*\{([\s\S]*?)\}/)?.[1] ?? '';
  assert.match(inputBlock, /border-bottom:\s*1px solid var\(--color-card-icon\)/);

  const forcedBlock = css.match(/@media \(forced-colors:\s*active\)\s*\{[\s\S]*?\.site-search\s*\{([\s\S]*?)\}/g)?.at(-1) ?? '';
  assert.match(forcedBlock, /border:\s*1px solid CanvasText\s*;/);
  assert.match(demoCss, /dialog\.swipe-modal\.modal-style\.vsm-sheet/);
});

test('site-search animates open and close with @starting-style, allow-discrete, reduced-motion guard, and no JS timers', () => {
  const motionBlock = css.match(
    /@media \(prefers-reduced-motion:\s*no-preference\)\s*\{\s*@supports \(transition-behavior:\s*allow-discrete\)\s*\{([\s\S]*?)\n\s*\}\n\}/,
  )?.[1] ?? '';

  assert.ok(motionBlock.length > 0, 'Expected reduced-motion + allow-discrete guarded motion block');
  assert.match(motionBlock, /display\s+var\(--md-sys-motion-duration-short3\)\s+allow-discrete/);
  assert.match(motionBlock, /overlay\s+var\(--md-sys-motion-duration-short3\)\s+allow-discrete/);
  assert.match(motionBlock, /display\s+200ms\s+allow-discrete/);
  assert.match(motionBlock, /overlay\s+200ms\s+allow-discrete/);
  assert.match(motionBlock, /@starting-style\s*\{[\s\S]*?\.site-search\[open\][\s\S]*?translateY\((?:6|7|8)px\)[\s\S]*?\.site-search\[open\]::backdrop[\s\S]*?opacity:\s*0/);
  assert.match(motionBlock, /\.site-search\s*\{[\s\S]*?translateY\(4px\)/);
  assert.match(motionBlock, /\.site-search::backdrop\s*\{[\s\S]*?opacity:\s*0/);
  assert.match(motionBlock, /\.site-search\[open\]::backdrop\s*\{[\s\S]*?opacity:\s*1/);

  assert.doesNotMatch(searchJs, /\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b/);
  assert.match(searchJs, /if \(dialog\.open\) return;/);
});
