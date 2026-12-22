const messages = document.documentElement.lang === 'ja'
  ? { success: 'コピーしました', failure: 'コピーできませんでした。コードを選択してコピーしてください。' }
  : { success: 'Copied', failure: 'Copy failed. Select the code and copy it manually.' };

const copyTemplate = document.getElementById('code-copy-template');
const templateButton = copyTemplate instanceof HTMLTemplateElement
  ? copyTemplate.content.firstElementChild
  : null;

if (typeof navigator.clipboard?.writeText === 'function' && templateButton instanceof HTMLButtonElement) {
  for (const pre of document.querySelectorAll('.work-detail pre')) {
    const code = pre.querySelector(':scope > code') ?? pre;
    const controls = document.createElement('div');
    controls.className = 'code-copy-surface';
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const button = templateButton.cloneNode(true);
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
