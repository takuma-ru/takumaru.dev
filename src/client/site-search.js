const dialog = document.querySelector('.site-search');
const entries = document.querySelectorAll('.search-entry');
const input = dialog.querySelector('input');
const list = dialog.querySelector('ul');
const status = dialog.querySelector('[role="status"]');
const ja = document.documentElement.lang === 'ja';
const labels = ja ? { work: '作品', note: 'ノート', tag: 'タグ' } : { work: 'Work', note: 'Note', tag: 'Tag' };
const normalize = value => value.normalize('NFKC').toLocaleLowerCase();
let opener;
let index;
let loading;

function render() {
  if (!index) return;
  const words = normalize(input.value).trim().split(/\s+/);
  const matches = index.filter(item => words.every(word => item.text.includes(word)));
  list.replaceChildren(...matches.map(({ href, title, kind }) => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    const category = document.createElement('small');
    link.href = href;
    category.textContent = labels[kind];
    link.append(title, category);
    li.append(link);
    return li;
  }));
  status.textContent = ja ? `${matches.length} 件` : `${matches.length} results`;
}

async function openSearch(invoker = document.activeElement) {
  if (document.querySelector('dialog[open]')) return;
  opener = invoker;
  input.value = '';
  dialog.showModal();
  input.focus({ preventScroll: true });
  if (!index) {
    status.textContent = ja ? '読み込み中…' : 'Loading…';
    try {
      loading ??= fetch(ja ? '/ja/search-index.json' : '/search-index.json').then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      });
      index = (await loading).map(item => ({
        ...item, text: normalize([item.title, labels[item.kind], item.keywords].join(' ')),
      }));
    } catch {
      loading = undefined;
      status.textContent = ja ? '検索データを読み込めませんでした。' : 'Search could not load.';
      return;
    }
  }
  render();
}

const platform = navigator.userAgentData?.platform || navigator.platform;
const shortcut = /mac|iphone|ipad|ipod/i.test(platform) ? '⌘ K' : 'Ctrl K';
for (const entry of entries) {
  const hint = entry.querySelector('kbd');
  if (hint) hint.textContent = shortcut;
  entry.addEventListener('click', () => openSearch(entry));
  entry.hidden = false;
}
input.addEventListener('input', render);
document.addEventListener('keydown', event => {
  if (event.isComposing || event.defaultPrevented || event.altKey || event.shiftKey) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    if (!dialog.open && document.querySelector('dialog[open]')) return;
    event.preventDefault();
    if (dialog.open) input.focus();
    else openSearch();
  }
});
dialog.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    dialog.close();
    return;
  }
  const links = Array.from(list.querySelectorAll('a'));
  const pos = links.indexOf(document.activeElement);
  if (event.key === 'Enter' && document.activeElement === input) {
    event.preventDefault();
    links[0]?.click();
  } else if (['ArrowDown', 'ArrowUp'].includes(event.key) && links.length) {
    event.preventDefault();
    const offset = event.key === 'ArrowDown' ? 1 : -1;
    const start = pos < 0 && offset < 0 ? 0 : pos;
    links[(start + offset + links.length) % links.length].focus();
  }
});
dialog.addEventListener('close', () => {
  const target = opener instanceof HTMLElement && opener !== document.body && opener.isConnected ? opener : entries[0];
  target.focus({ preventScroll: true });
});
list.addEventListener('click', event => {
  if (event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) dialog.close();
});
