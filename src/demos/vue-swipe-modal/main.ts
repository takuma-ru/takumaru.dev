import {
  createApp,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { SwipeModal } from '@takuma-ru/vue-swipe-modal';
import { VueButton } from './Button';
import {
  createDialogLifecycleCoordinator,
  finishAnimations,
  getActiveTargetAnimations,
} from './lifecycle';

type Locale = 'en' | 'ja';

interface DemoCopy {
  readonly openLabel: string;
  readonly modelLabel: string;
  readonly openStateLabel: string;
  readonly closedStateLabel: string;
  readonly sheetTitle: string;
  readonly closeLabel: string;
  readonly closeAriaLabel: string;
  readonly sheetStatePrefix: string;
  readonly sheetHint: string;
}

const DEMO_COPY: Record<Locale, DemoCopy> = {
  en: {
    openLabel: 'Open bottom sheet',
    modelLabel: 'v-model',
    openStateLabel: 'open',
    closedStateLabel: 'closed',
    sheetTitle: 'vue-swipe-modal bottom sheet',
    closeLabel: 'Close',
    closeAriaLabel: 'Close bottom sheet',
    sheetStatePrefix: 'Active v-model state:',
    sheetHint:
      'Swipe down on the drag handle, press Escape, tap the backdrop, or activate Close.',
  },
  ja: {
    openLabel: 'ボトムシートを開く',
    modelLabel: 'v-model',
    openStateLabel: '表示中',
    closedStateLabel: '閉じた状態',
    sheetTitle: 'vue-swipe-modal ボトムシート',
    closeLabel: '閉じる',
    closeAriaLabel: 'ボトムシートを閉じる',
    sheetStatePrefix: '現在の v-model 状態:',
    sheetHint:
      '上部のドラッグハンドルを下へスワイプするほか、Escape キー、背景のクリック、「閉じる」ボタンでも閉じられます。',
  },
};

function resolveLocale(el: HTMLElement): Locale {
  if (el.dataset.locale === 'ja' || document.documentElement.lang === 'ja') {
    return 'ja';
  }
  return 'en';
}

function getDocumentAnimations() {
  return document.getAnimations();
}

const SwipeModalDemo = defineComponent({
  name: 'SwipeModalDemo',
  props: {
    locale: {
      type: String as () => Locale,
      required: true,
    },
  },
  setup(props) {
    const copy = DEMO_COPY[props.locale];
    const isOpen = ref(false);
    const snapPoint = ref<string>('auto');
    const triggerRef = ref<InstanceType<typeof VueButton> | null>(null);
    const modalRef = ref<InstanceType<typeof SwipeModal> | null>(null);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let isOpening = false;
    let isMounted = true;
    const lifecycle = createDialogLifecycleCoordinator(getDocumentAnimations);

    const getTriggerEl = (): HTMLButtonElement | null => {
      const el = triggerRef.value?.$el;
      return el instanceof HTMLButtonElement ? el : null;
    };

    const getDialogEl = (): HTMLDialogElement | null => {
      const el = modalRef.value?.$el;
      return el instanceof HTMLDialogElement ? el : null;
    };

    const restoreTriggerFocus = (): void => {
      const trigger = getTriggerEl();
      const dialogEl = getDialogEl();
      if (!trigger || !trigger.isConnected) {
        return;
      }
      const active = document.activeElement;
      if (
        active !== trigger &&
        (!active ||
          active === document.body ||
          active === document.documentElement ||
          (dialogEl ? dialogEl.contains(active) : false))
      ) {
        trigger.focus({ preventScroll: true });
      }
    };

    const openSheet = async (): Promise<void> => {
      if (isOpen.value || isOpening) {
        return;
      }
      const dialogEl = getDialogEl();
      if (dialogEl) {
        isOpening = true;
        try {
          await lifecycle.awaitReadyToOpen(dialogEl);
        } finally {
          isOpening = false;
        }
        if (!isMounted || isOpen.value) {
          return;
        }
      }
      isOpen.value = true;
    };

    const closeSheet = (): void => {
      isOpen.value = false;
    };

    const handleNativeClose = (): void => {
      requestAnimationFrame(() => {
        if (!isOpen.value && !isOpening) {
          restoreTriggerFocus();
        }
      });
    };

    const handleHandleRelease = (): void => {
      if (!reducedMotion.matches) {
        return;
      }
      requestAnimationFrame(() => {
        const dialogEl = getDialogEl();
        if (dialogEl) {
          finishAnimations(getActiveTargetAnimations(dialogEl, getDocumentAnimations));
        }
      });
    };

    let attachedDialog: HTMLDialogElement | null = null;
    let handleWrapper: HTMLElement | null = null;
    let panelObserver: ResizeObserver | null = null;
    let initialPanelHeight: number | null = null;

    onMounted(() => {
      const dialogEl = getDialogEl();
      if (!dialogEl) {
        return;
      }
      attachedDialog = dialogEl;
      dialogEl.addEventListener('close', handleNativeClose);
      handleWrapper = dialogEl.querySelector('.swipe-modal-drag-handle-wrapper');
      if (handleWrapper) {
        handleWrapper.addEventListener('pointerup', handleHandleRelease);
        handleWrapper.addEventListener('touchend', handleHandleRelease);
        handleWrapper.addEventListener('mouseup', handleHandleRelease);
      }
      const panelEl = dialogEl.querySelector('.panel');
      if (panelEl && typeof ResizeObserver === 'function') {
        initialPanelHeight = Math.ceil(panelEl.getBoundingClientRect().height);
        panelObserver = new ResizeObserver((entries) => {
          const entry = entries[0];
          if (!entry) {
            return;
          }
          const nextHeight = Math.ceil(entry.target.getBoundingClientRect().height);
          if (nextHeight > 0 && nextHeight !== initialPanelHeight) {
            snapPoint.value = `${nextHeight + 36}px`;
          }
        });
        panelObserver.observe(panelEl);
      }
    });

    onBeforeUnmount(() => {
      isMounted = false;
      attachedDialog?.removeEventListener('close', handleNativeClose);
      if (handleWrapper) {
        handleWrapper.removeEventListener('pointerup', handleHandleRelease);
        handleWrapper.removeEventListener('touchend', handleHandleRelease);
        handleWrapper.removeEventListener('mouseup', handleHandleRelease);
      }
      panelObserver?.disconnect();
      attachedDialog = null;
      handleWrapper = null;
      panelObserver = null;
    });

    watch(
      isOpen,
      (next, prev) => {
        if (prev && !next) {
          lifecycle.onBeforeCloseSync(getDialogEl());
        }
      },
      { flush: 'sync' }
    );

    watch(
      isOpen,
      (next) => {
        lifecycle.onStateFlushed(getDialogEl(), next, reducedMotion.matches);
      },
      { flush: 'post' }
    );

    return () =>
      h('div', { class: 'vsm-demo-root' }, [
        h('div', { class: 'vsm-demo-bar' }, [
          h(
            VueButton,
            {
              ref: triggerRef,
              class: 'vsm-open-btn',
              'aria-haspopup': 'dialog',
              'aria-expanded': isOpen.value ? 'true' : 'false',
              onClick: openSheet,
            },
            () => copy.openLabel
          ),
          h(
            'div',
            {
              class: 'vsm-state-readout',
              role: 'status',
              'aria-live': 'polite',
              'data-vsm-state': isOpen.value ? 'open' : 'closed',
            },
            [
              h('code', { class: 'vsm-state-key' }, copy.modelLabel),
              h('span', { class: 'vsm-state-sep', 'aria-hidden': 'true' }, ':'),
              h(
                'code',
                {
                  class: [
                    'vsm-state-bool',
                    isOpen.value ? 'is-open' : 'is-closed',
                  ],
                  'data-vsm-value': isOpen.value ? 'true' : 'false',
                },
                isOpen.value ? 'true' : 'false'
              ),
              h(
                'span',
                { class: 'vsm-state-label' },
                `(${isOpen.value ? copy.openStateLabel : copy.closedStateLabel})`
              ),
            ]
          ),
        ]),
        h(
          SwipeModal,
          {
            ref: modalRef,
            modelValue: isOpen.value,
            'onUpdate:modelValue': (value: boolean) => {
              isOpen.value = value;
            },
            snapPoint: snapPoint.value,
            class: 'vsm-sheet',
            'aria-labelledby': 'vsm-sheet-title',
          },
          {
            default: () =>
              h('div', { class: 'vsm-sheet-inner' }, [
                h('div', { class: 'vsm-sheet-header' }, [
                  h('h3', { id: 'vsm-sheet-title', class: 'vsm-sheet-title' }, copy.sheetTitle),
                  h(
                    VueButton,
                    {
                      class: 'vsm-close-btn',
                      'aria-label': copy.closeAriaLabel,
                      onClick: closeSheet,
                    },
                    () => copy.closeLabel
                  ),
                ]),
                h('p', { class: 'vsm-sheet-state' }, [
                  `${copy.sheetStatePrefix} `,
                  h('code', null, isOpen.value ? 'true' : 'false'),
                ]),
                h('p', { class: 'vsm-sheet-hint' }, copy.sheetHint),
              ]),
          }
        ),
      ]);
  },
});

const mountEl = document.getElementById('vue-swipe-modal-demo');
if (mountEl) {
  const locale = resolveLocale(mountEl);
  createApp(SwipeModalDemo, { locale }).mount(mountEl);
}
