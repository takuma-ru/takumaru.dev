export interface AnimationLike {
  readonly playState: string;
  readonly effect?: { readonly target?: unknown } | object | null;
  finish(): void;
  cancel(): void;
  addEventListener(type: 'finish' | 'cancel', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'finish' | 'cancel', listener: () => void): void;
}

function getEffectTarget(effect: AnimationLike['effect']): unknown {
  if (effect && typeof effect === 'object' && 'target' in effect) {
    return effect.target;
  }
  return null;
}

export function getActiveTargetAnimations(
  target: unknown,
  getAnimations: () => readonly AnimationLike[]
): AnimationLike[] {
  return getAnimations().filter((anim) => {
    if (anim.playState === 'finished' || anim.playState === 'idle') {
      return false;
    }
    return getEffectTarget(anim.effect) === target;
  });
}

export function trackAnimationsSettlement(
  animations: readonly AnimationLike[],
  timeoutMs = 450
): Promise<void> | null {
  if (animations.length === 0) {
    return null;
  }
  const waiters = animations.map(
    (anim) =>
      new Promise<void>((resolve) => {
        if (anim.playState === 'idle') {
          resolve();
          return;
        }
        let settled = false;
        const done = () => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timer);
          anim.removeEventListener('finish', done);
          anim.removeEventListener('cancel', done);
          resolve();
        };
        const timer = setTimeout(done, timeoutMs);
        anim.addEventListener('finish', done, { once: true });
        anim.addEventListener('cancel', done, { once: true });
      })
  );
  return Promise.all(waiters).then(() => undefined);
}

export function finishAnimations(animations: readonly AnimationLike[]): void {
  for (const anim of animations) {
    if (anim.playState === 'finished' || anim.playState === 'idle') {
      continue;
    }
    try {
      anim.finish();
    } catch {
      anim.cancel();
    }
  }
}

export function cancelAnimations(animations: readonly AnimationLike[]): void {
  for (const anim of animations) {
    if (anim.playState === 'finished' || anim.playState === 'idle') {
      continue;
    }
    try {
      anim.cancel();
    } catch {
      // Ignore already-cancelled animations.
    }
  }
}

export interface DialogLifecycleCoordinator {
  onBeforeCloseSync(dialogEl: unknown): void;
  onStateFlushed(dialogEl: unknown, isOpen: boolean, reducedMotion: boolean): void;
  awaitReadyToOpen(dialogEl: unknown): Promise<void>;
}

/**
 * Coordinates Web Animations created by @takuma-ru/vue-swipe-modal so a
 * queued close `onfinish` callback cannot close or hide a newly reopened dialog.
 */
export function createDialogLifecycleCoordinator(
  getAnimations: () => readonly AnimationLike[]
): DialogLifecycleCoordinator {
  let pendingCloseAnims: AnimationLike[] = [];
  let pendingClosePromise: Promise<void> | null = null;

  return {
    onBeforeCloseSync(dialogEl) {
      if (!dialogEl) {
        return;
      }
      cancelAnimations(getActiveTargetAnimations(dialogEl, getAnimations));
    },

    onStateFlushed(dialogEl, isOpen, reducedMotion) {
      if (!dialogEl) {
        return;
      }
      const activeAnims = getActiveTargetAnimations(dialogEl, getAnimations);
      if (!isOpen) {
        pendingCloseAnims = activeAnims;
        const tracked = trackAnimationsSettlement(activeAnims);
        if (tracked) {
          const current = tracked.finally(() => {
            if (pendingClosePromise === current) {
              pendingClosePromise = null;
              pendingCloseAnims = [];
            }
          });
          pendingClosePromise = current;
        } else {
          pendingCloseAnims = [];
          pendingClosePromise = null;
        }
      }
      if (reducedMotion) {
        finishAnimations(activeAnims);
      }
    },

    async awaitReadyToOpen(dialogEl) {
      if (!dialogEl) {
        return;
      }
      const extraAnims = getActiveTargetAnimations(dialogEl, getAnimations);
      const animsToSettle = Array.from(new Set([...pendingCloseAnims, ...extraAnims]));
      const tracked = pendingClosePromise ?? trackAnimationsSettlement(animsToSettle);
      if (!tracked && animsToSettle.length === 0) {
        return;
      }
      finishAnimations(animsToSettle);
      await Promise.all([tracked, trackAnimationsSettlement(extraAnims)]);
    },
  };
}
