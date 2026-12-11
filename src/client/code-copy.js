const messages = document.documentElement.lang === 'ja'
  ? { copy: 'コードをコピー', success: 'コピーしました', failure: 'コピーできませんでした。コードを選択してコピーしてください。' }
  : { copy: 'Copy code', success: 'Copied', failure: 'Copy failed. Select the code and copy it manually.' };

if (typeof navigator.clipboard?.writeText === 'function') {
  for (const pre of document.querySelectorAll('.work-detail pre')) {
    const code = pre.querySelector(':scope > code') ?? pre;
    const controls = document.createElement('div');
    controls.className = 'code-copy-controls';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = messages.copy;
    controls.append(status, button);
    pre.before(controls);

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
