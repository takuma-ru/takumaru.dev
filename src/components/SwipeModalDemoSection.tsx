import { Button } from './Button';
import type { Locale } from '../data/portfolio';
import { getSwipeModalOutlineHeadings } from '../lib/work-outline';

export { getSwipeModalOutlineHeadings };

interface DemoSectionCopy {
  readonly heading: string;
  readonly introBeforeCode: string;
  readonly introMiddleCode: string;
  readonly introBetweenCode: string;
  readonly introAfterCode: string;
  readonly openLabel: string;
  readonly closedStateLabel: string;
  readonly exampleHeading: string;
  readonly exampleCode: string;
}

const [enHeading, enExampleHeading] = getSwipeModalOutlineHeadings('en');
const [jaHeading, jaExampleHeading] = getSwipeModalOutlineHeadings('ja');

const DEMO_SECTION_COPY: Record<Locale, DemoSectionCopy> = {
  en: {
    heading: enHeading,
    introBeforeCode: 'Open the bottom sheet below to inspect live ',
    introMiddleCode: 'v-model',
    introBetweenCode:
      ' synchronization. Dismiss it by swiping down on the top handle, pressing ',
    introAfterCode:
      ', tapping the backdrop, or activating Close—then reopen it to verify repeat opening and focus restoration.',
    openLabel: 'Open bottom sheet',
    closedStateLabel: 'closed',
    exampleHeading: enExampleHeading,
    exampleCode: `<script setup lang="ts">
import { ref } from 'vue';
import { SwipeModal } from '@takuma-ru/vue-swipe-modal';

const isOpen = ref(false);
</script>

<template>
  <button type="button" @click="isOpen = true">
    Open modal
  </button>

  <SwipeModal v-model="isOpen" snap-point="auto">
    <button type="button" @click="isOpen = false">
      Close
    </button>
    <p>Swipe down or press Escape to close.</p>
  </SwipeModal>
</template>`,
  },
  ja: {
    heading: jaHeading,
    introBeforeCode: '下のボタンからボトムシートを開き、',
    introMiddleCode: 'v-model',
    introBetweenCode: ' の状態同期を確認できます。上部のハンドルを下へスワイプするほか、',
    introAfterCode:
      ' キー、背景のクリック、シート内の「閉じる」ボタンで閉じられ、閉じた後は元のボタンへフォーカスが戻ります。',
    openLabel: 'ボトムシートを開く',
    closedStateLabel: '閉じた状態',
    exampleHeading: jaExampleHeading,
    exampleCode: `<script setup lang="ts">
import { ref } from 'vue';
import { SwipeModal } from '@takuma-ru/vue-swipe-modal';

const isOpen = ref(false);
</script>

<template>
  <button type="button" @click="isOpen = true">
    モーダルを開く
  </button>

  <SwipeModal v-model="isOpen" snap-point="auto">
    <button type="button" @click="isOpen = false">
      閉じる
    </button>
    <p>下へスワイプするか Escape キーで閉じます。</p>
  </SwipeModal>
</template>`,
  },
};

export interface SwipeModalDemoSectionProps {
  readonly locale: Locale;
  readonly highlightedExampleHtml?: string;
  readonly outlineIds?: readonly string[];
}

export function getSwipeModalExampleCode(locale: Locale): string {
  return DEMO_SECTION_COPY[locale].exampleCode;
}

export function SwipeModalDemoSection({ locale, highlightedExampleHtml, outlineIds = [] }: SwipeModalDemoSectionProps) {
  const copy = DEMO_SECTION_COPY[locale];
  const demoHeadingId = outlineIds[0] ?? 'work-demo-heading';

  return (
    <section class="work-demo" aria-labelledby={demoHeadingId}>
      <h2 id={demoHeadingId} tabindex={outlineIds[0] ? -1 : undefined}>{copy.heading}</h2>
      <p class="work-demo-intro">
        {copy.introBeforeCode}
        <code>{copy.introMiddleCode}</code>
        {copy.introBetweenCode}
        <code>Escape</code>
        {copy.introAfterCode}
      </p>
      <div
        id="vue-swipe-modal-demo"
        class="vsm-demo-card"
        data-vsm-demo=""
        data-locale={locale}
      >
        <div class="vsm-demo-bar">
          <Button responsive="full-on-narrow" disabled>
            {copy.openLabel}
          </Button>
          <div class="vsm-state-readout" data-vsm-state="closed">
            <code class="vsm-state-key">v-model</code>
            <span class="vsm-state-sep" aria-hidden="true">
              :
            </span>
            <code class="vsm-state-bool is-closed" data-vsm-value="false">
              false
            </code>
            <span class="vsm-state-label">({copy.closedStateLabel})</span>
          </div>
        </div>
      </div>
      <div class="work-demo-example">
        <h3 id={outlineIds[1]} tabindex={outlineIds[1] ? -1 : undefined}>{copy.exampleHeading}</h3>
        {highlightedExampleHtml ? (
          <div dangerouslySetInnerHTML={{ __html: highlightedExampleHtml }} />
        ) : (
          <pre>
            <code>{copy.exampleCode}</code>
          </pre>
        )}
      </div>
    </section>
  );
}
