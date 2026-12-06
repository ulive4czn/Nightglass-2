const $ = id => document.getElementById(id);
let state = { tabs: [], activeTabId: null, current: null, bookmarks: [] };

function render() {
  const tabs = $('tabs');
  tabs.innerHTML = '';
  state.tabs.forEach(tab => {
    const item = document.createElement('div');
    item.className = 'tab' + (tab.id === state.activeTabId ? ' active' : '');
    item.title = tab.url || tab.title;
    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.loading ? '◌ ' + tab.title : tab.title;
    title.addEventListener('click', () => window.nightglass.activateTab(tab.id));
    const close = document.createElement('span');
    close.className = 'tab-close';
    close.textContent = '×';
    close.addEventListener('click', event => { event.stopPropagation(); window.nightglass.closeTab(tab.id); });
    item.append(title, close);
    item.addEventListener('click', () => window.nightglass.activateTab(tab.id));
    tabs.append(item);
  });
  $('address').value = state.current?.url || '';
  $('back').disabled = !state.current?.canGoBack;
  $('forward').disabled = !state.current?.canGoForward;
  $('bookmark').textContent = state.bookmarks.some(b => b.url === state.current?.url) ? '★' : '☆';
  const bar = $('bookmarks');
  bar.innerHTML = '';
  state.bookmarks.forEach(bookmark => {
    const button = document.createElement('button');
    button.className = 'bookmark-item';
    button.textContent = bookmark.title || bookmark.url;
    button.title = bookmark.url;
    button.addEventListener('click', () => window.nightglass.openBookmark(bookmark.url));
    bar.append(button);
  });
}
function showHistory() {
  window.nightglass.getHistory().then(entries => {
    const list = $('historyList');
    list.innerHTML = '';
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'history-entry';
      empty.textContent = 'No browsing history yet.';
      list.append(empty);
    }
    entries.forEach(entry => {
      const button = document.createElement('button');
      button.className = 'history-entry';
      const title = document.createElement('strong');
      title.textContent = entry.title || entry.url;
      const detail = document.createElement('span');
      detail.textContent = (entry.url || '') + ' · ' + new Date(entry.visitedAt).toLocaleString();
      button.append(title, detail);
      button.addEventListener('click', () => {
        window.nightglass.navigate(entry.url);
        $('historyPanel').hidden = true;
      });
      list.append(button);
    });
    $('historyPanel').hidden = false;
  });
}
$('newTab').addEventListener('click', () => window.nightglass.newTab());
$('back').addEventListener('click', () => window.nightglass.back());
$('forward').addEventListener('click', () => window.nightglass.forward());
$('reload').addEventListener('click', () => window.nightglass.reload());
$('home').addEventListener('click', () => window.nightglass.home());
$('bookmark').addEventListener('click', () => window.nightglass.bookmark());
$('historyBtn').addEventListener('click', showHistory);
$('closeHistory').addEventListener('click', () => { $('historyPanel').hidden = true; });
$('clearHistory').addEventListener('click', async () => { await window.nightglass.clearHistory(); showHistory(); });
$('addressForm').addEventListener('submit', event => {
  event.preventDefault();
  window.nightglass.navigate($('address').value);
  $('address').blur();
});
$('address').addEventListener('keydown', event => {
  if (event.key === 'Escape') { $('address').value = state.current?.url || ''; $('address').blur(); }
});
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') {
    event.preventDefault(); $('address').focus(); $('address').select();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 't') {
    event.preventDefault(); window.nightglass.newTab();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') {
    event.preventDefault(); if (state.activeTabId) window.nightglass.closeTab(state.activeTabId);
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'h') {
    event.preventDefault(); showHistory();
  }
});
window.nightglass.onState(next => { state = next; render(); });
