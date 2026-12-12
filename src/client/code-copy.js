const messages = document.documentElement.lang === 'ja'
  ? { copy: 'コードをコピー', success: 'コピーしました', failure: 'コピーできませんでした。コードを選択してコピーしてください。' }
  : { copy: 'Copy code', success: 'Copied', failure: 'Copy failed. Select the code and copy it manually.' };

if (typeof navigator.clipboard?.writeText === 'function') {
  for (const pre of document.querySelectorAll('.work-detail pre')) {
    const code = pre.querySelector(':scope > code') ?? pre;
    const controls = document.createElement('div');
    controls.className = 'code-copy-surface';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button button-icon button-compact';
    button.setAttribute('aria-label', messages.copy);
    button.title = messages.copy;
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>';
    pre.before(controls);
    controls.append(button, status, pre);

    let resetTimer;
    button.addEventListener('click', async () => {
      clearTimeout(resetTimer);
      status.textContent = '';
      try {
        await navigator.clipboard.writeText(code.textContent);
        status.textContent = messages.success;
      } catch {
        status.textContent = messages.failure;
      }
      resetTimer = setTimeout(() => { status.textContent = ''; }, 5000);
    });
  }
}
