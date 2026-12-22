const dialog = document.querySelector('.site-search');
const entries = document.querySelectorAll('.search-entry');
const retryTemplate = document.getElementById('search-retry-template');
const input = dialog.querySelector('input');
const list = dialog.querySelector('ul');
const status = dialog.querySelector('[role="status"]');
const ja = document.documentElement.lang === 'ja';
const labels = ja
  ? { work: '作品', note: 'ノート', tag: 'タグ' }
  : { work: 'Work', note: 'Notes', tag: 'Tags' };
const kinds = ['work', 'note', 'tag'];
const normalize = value => value.normalize('NFKC').toLocaleLowerCase();
let opener;
let index;
let loading;

function showEmptyState(message) {
  const item = document.createElement('li');
  item.className = 'search-empty';
  item.textContent = message;
  list.replaceChildren(item);
}

function render() {
  if (!index || !dialog.open) return;

  const query = input.value.trim();
  if (!query) {
    list.replaceChildren();
    status.textContent = ja ? 'キーワードを入力して検索します。' : 'Type to search the site.';
    return;
  }

  const words = normalize(query).split(/\s+/);
  const matches = index.filter(item => words.every(word => item.text.includes(word)));
  list.replaceChildren(...kinds.flatMap(kind => {
    const items = matches.filter(item => item.kind === kind);
    if (!items.length) return [];

    const group = document.createElement('li');
    group.className = 'search-group';
    const heading = document.createElement('h3');
    const groupList = document.createElement('ul');
    heading.textContent = labels[kind];
    groupList.append(...items.map(({ href, title }) => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = href;
      link.textContent = title;
      item.append(link);
      return item;
    }));
    group.append(heading, groupList);
    return [group];
  }));

  if (!matches.length) {
    showEmptyState(ja
      ? '見つかりません。キーワードを変えてお試しください。'
      : 'No results found. Try a different search term.');
  }
  status.textContent = ja
    ? `${matches.length} 件の検索結果`
    : `${matches.length} ${matches.length === 1 ? 'result' : 'results'}`;
}

async function loadIndex() {
  status.textContent = ja ? '検索データを読み込み中…' : 'Loading search…';
  try {
    loading ??= fetch(ja ? '/ja/search-index.json' : '/search-index.json').then(response => {
      if (!response.ok) throw new Error('Search index request failed');
      return response.json();
    });
    index = (await loading).map(item => ({
      ...item,
      text: normalize([item.title, labels[item.kind], item.keywords].join(' ')),
    }));
    render();
  } catch {
    loading = undefined;
    status.replaceChildren(document.createTextNode(ja
      ? '検索データを読み込めませんでした。'
      : 'Search could not load.'));
    const retry = retryTemplate instanceof HTMLTemplateElement
      ? retryTemplate.content.firstElementChild?.cloneNode(true)
      : null;
    if (retry instanceof HTMLButtonElement) {
      retry.addEventListener('click', loadIndex, { once: true });
      status.append(' ', retry);
    }
  }
}

async function openSearch(invoker = document.activeElement) {
  if (document.querySelector('dialog[open]')) return;
  opener = invoker;
  input.value = '';
  input.placeholder = ja ? '検索…' : 'Search…';
  list.replaceChildren();
  dialog.showModal();
  input.focus({ preventScroll: true });
  if (index) render();
  else await loadIndex();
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
  if (dialog.open) return;
  const target = opener instanceof HTMLElement && opener !== document.body && opener.isConnected ? opener : entries[0];
  target.focus({ preventScroll: true });
});

list.addEventListener('click', event => {
  if (event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) dialog.close();
});
