const isJa = document.documentElement.lang === 'ja';
const messages = isJa
  ? {
      copied: 'リンクをコピーしました',
      copyFailed: 'リンクをコピーできませんでした',
      shareFailed: '共有できませんでした',
    }
  : {
      copied: 'Link copied',
      copyFailed: 'Could not copy link',
      shareFailed: 'Could not share link',
    };

for (const container of document.querySelectorAll('[data-share-actions]')) {
  if (!(container instanceof HTMLElement)) {
    continue;
  }

  const shareUrl = container.dataset.shareUrl ?? '';
  const shareTitle = container.dataset.shareTitle ?? '';
  const copyButton = container.querySelector('[data-share-copy]');
  const nativeButton = container.querySelector('[data-share-native]');
  const statusEl = container.querySelector('[role="status"]');

  let copyIconTimer;
  let statusTimer;

  function announce(message) {
    if (!statusEl) {
      return;
    }
    clearTimeout(statusTimer);
    statusEl.textContent = '';
    const copied = message === messages.copied;
    statusEl.style.height = copied ? '0' : '';
    statusEl.style.overflow = copied ? 'hidden' : '';
    statusEl.textContent = message;
    statusTimer = setTimeout(() => {
      statusEl.textContent = '';
    }, 2500);
  }

  if (copyButton instanceof HTMLButtonElement) {
    copyButton.addEventListener('click', async () => {
      clearTimeout(copyIconTimer);
      if (!shareUrl || typeof navigator.clipboard?.writeText !== 'function') {
        delete copyButton.dataset.copied;
        announce(messages.copyFailed);
        return;
      }

      try {
        await navigator.clipboard.writeText(shareUrl);
        copyButton.dataset.copied = 'true';
        announce(messages.copied);
        copyIconTimer = setTimeout(() => {
          delete copyButton.dataset.copied;
        }, 2000);
      } catch {
        delete copyButton.dataset.copied;
        announce(messages.copyFailed);
      }
    });
  }

  if (nativeButton instanceof HTMLButtonElement && shareUrl) {
    const shareData = shareTitle ? { title: shareTitle, url: shareUrl } : { url: shareUrl };
    let supported = typeof navigator.share === 'function';
    if (supported && typeof navigator.canShare === 'function') {
      try {
        supported = navigator.canShare(shareData);
      } catch {
        supported = false;
      }
    }

    if (supported) {
      nativeButton.hidden = false;
      nativeButton.addEventListener('click', async () => {
        try {
          await navigator.share(shareData);
        } catch (error) {
          if (error && error.name === 'AbortError') {
            return;
          }
          announce(messages.shareFailed);
        }
      });
    }
  }
}
