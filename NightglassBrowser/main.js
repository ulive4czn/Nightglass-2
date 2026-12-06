const { app, BrowserWindow, WebContentsView, ipcMain, session, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let win;
let browserSession;
let tabs = [];
let activeTabId = null;
let nextTabId = 1;
let profile = { history: [], bookmarks: [], lastTabs: [], settings: { homePage: 'https://duckduckgo.com/' } };
let profileFile;
let saveTimer;

function readProfile() {
  profileFile = path.join(app.getPath('userData'), 'nightglass-profile.json');
  try {
    const saved = JSON.parse(fs.readFileSync(profileFile, 'utf8'));
    profile = {
      history: Array.isArray(saved.history) ? saved.history : [],
      bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : [],
      lastTabs: Array.isArray(saved.lastTabs) ? saved.lastTabs : [],
      settings: { homePage: 'https://duckduckgo.com/', ...(saved.settings || {}) }
    };
  } catch {}
}
function saveProfile() {
  if (!profileFile) return;
  const snapshot = {
    ...profile,
    lastTabs: tabs.map(t => t.view.webContents.getURL()).filter(Boolean).slice(0, 30),
    activeUrl: tabs.find(t => t.id === activeTabId)?.view.webContents.getURL() || ''
  };
  try {
    fs.mkdirSync(path.dirname(profileFile), { recursive: true });
    fs.writeFileSync(profileFile, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch (error) { console.error('Could not save Nightglass profile:', error); }
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveProfile, 350);
}
function normalizeAddress(input) {
  const value = String(input || '').trim();
  if (!value) return profile.settings.homePage;
  if (/^(javascript|data|file|vbscript):/i.test(value)) return profile.settings.homePage;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?([/?#].*)?$/i.test(value)) return 'http://' + value;
  if (/^[^\s]+\.[^\s]+$/.test(value) && !value.includes(' ')) return 'https://' + value;
  return 'https://duckduckgo.com/?q=' + encodeURIComponent(value);
}
function publicState() {
  const current = tabs.find(t => t.id === activeTabId);
  return {
    tabs: tabs.map(t => ({
      id: t.id,
      title: t.view.webContents.getTitle() || 'New tab',
      url: t.view.webContents.getURL() || '',
      loading: t.view.webContents.isLoading(),
      canGoBack: t.view.webContents.navigationHistory.canGoBack(),
      canGoForward: t.view.webContents.navigationHistory.canGoForward()
    })),
    activeTabId,
    current: current ? {
      title: current.view.webContents.getTitle() || 'New tab',
      url: current.view.webContents.getURL() || '',
      loading: current.view.webContents.isLoading(),
      canGoBack: current.view.webContents.navigationHistory.canGoBack(),
      canGoForward: current.view.webContents.navigationHistory.canGoForward()
    } : null,
    bookmarks: profile.bookmarks.slice(0, 40)
  };
}
function sendState() {
  if (win && !win.isDestroyed()) win.webContents.send('browser:state', publicState());
}
function setViewBounds() {
  if (!win) return;
  const [width, height] = win.getContentSize();
  const active = tabs.find(t => t.id === activeTabId);
  if (active) active.view.setBounds({ x: 0, y: 130, width, height: Math.max(0, height - 130) });
}
function rememberVisit(url, title) {
  if (!/^https?:\/\//i.test(url)) return;
  const entry = { url, title: title || url, visitedAt: Date.now() };
  profile.history.unshift(entry);
  profile.history = profile.history.slice(0, 1500);
  scheduleSave();
}
function attachTabEvents(tab) {
  const wc = tab.view.webContents;
  wc.setWindowOpenHandler(({ url }) => { createTab(url); return { action: 'deny' }; });
  wc.on('will-navigate', (event, url) => {
    if (!/^https?:\/\//i.test(url)) event.preventDefault();
  });
  wc.on('did-navigate', (_event, url) => {
    rememberVisit(url, wc.getTitle());
    scheduleSave();
    sendState();
  });
  wc.on('did-navigate-in-page', scheduleSave);
  wc.on('did-stop-loading', () => { scheduleSave(); sendState(); });
  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    console.error('Nightglass navigation failed:', errorCode, errorDescription, validatedURL);
    if (win && !win.isDestroyed()) {
      dialog.showMessageBox(win, {
        type: 'warning', buttons: ['OK'], title: 'Page could not load',
        message: 'Nightglass could not open this page.',
        detail: `${errorDescription} (${errorCode})\n${validatedURL}`
      }).catch(() => {});
    }
  });
  wc.on('did-start-loading', sendState);
  wc.on('page-title-updated', sendState);
  wc.on('render-process-gone', sendState);
}
function createTab(address) {
  const id = nextTabId++;
  const view = new WebContentsView({
    webPreferences: {
      session: browserSession, sandbox: true, contextIsolation: true,
      nodeIntegration: false, webSecurity: true, allowRunningInsecureContent: false
    }
  });
  const tab = { id, view };
  tabs.push(tab);
  attachTabEvents(tab);
  activateTab(id);
  view.webContents.loadURL(normalizeAddress(address || profile.settings.homePage)).catch(() => {});
  sendState();
  return id;
}
function activateTab(id) {
  const next = tabs.find(t => t.id === id);
  if (!next || !win) return;
  const previous = tabs.find(t => t.id === activeTabId);
  if (previous && previous !== next) win.contentView.removeChildView(previous.view);
  activeTabId = id;
  if (!win.contentView.getChildViews().includes(next.view)) win.contentView.addChildView(next.view);
  next.view.setVisible(true);
  setViewBounds();
  scheduleSave();
  sendState();
}
function closeTab(id) {
  const index = tabs.findIndex(t => t.id === id);
  if (index < 0) return;
  const [tab] = tabs.splice(index, 1);
  if (win && !win.isDestroyed() && win.contentView.getChildViews().includes(tab.view)) win.contentView.removeChildView(tab.view);
  tab.view.webContents.close();
  if (!tabs.length) createTab();
  else if (activeTabId === id) activateTab(tabs[Math.max(0, index - 1)].id);
  scheduleSave();
  sendState();
}
function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 900, minWidth: 850, minHeight: 600,
    backgroundColor: '#dff5fb', title: 'Nightglass', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.once('did-finish-load', () => {
    const restored = profile.lastTabs.filter(url => /^https?:\/\//i.test(url)).slice(0, 12);
    if (restored.length) {
      restored.forEach(url => createTab(url));
      const activeUrl = profile.activeUrl;
      const active = tabs.find(t => t.view.webContents.getURL() === activeUrl);
      if (active) activateTab(active.id);
    } else createTab();
    setViewBounds();
  });
  win.on('resize', setViewBounds);
  win.on('close', saveProfile);
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}
app.whenReady().then(() => {
  readProfile();
  browserSession = session.fromPartition('persist:nightglass-profile');
  const downloadDir = path.join(app.getPath('downloads'), 'Nightglass');
  fs.mkdirSync(downloadDir, { recursive: true });
  browserSession.on('will-download', (_event, item) => {
    const safeName = path.basename(item.getFilename());
    item.setSavePath(path.join(downloadDir, safeName));
    item.once('done', (_e, state) => {
      if (state === 'completed') {
        profile.history.unshift({ url: item.getURL(), title: 'Downloaded: ' + safeName, visitedAt: Date.now(), kind: 'download' });
        scheduleSave();
      }
    });
  });
  browserSession.setPermissionRequestHandler((_wc, permission, callback) => {
    dialog.showMessageBox(win, {
      type: 'question', buttons: ['Allow', 'Block'], defaultId: 1, cancelId: 1,
      title: 'Website permission', message: 'A website is requesting permission.',
      detail: 'Permission requested: ' + permission
    }).then(result => callback(result.response === 0)).catch(() => callback(false));
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) { createWindow(); createTab(); }
  });
});
ipcMain.handle('browser:new-tab', (_e, url) => createTab(url));
ipcMain.handle('browser:activate-tab', (_e, id) => activateTab(Number(id)));
ipcMain.handle('browser:close-tab', (_e, id) => closeTab(Number(id)));
ipcMain.handle('browser:navigate', (_e, input) => {
  const tab = tabs.find(t => t.id === activeTabId);
  if (tab) return tab.view.webContents.loadURL(normalizeAddress(input)).catch(() => {});
});
ipcMain.handle('browser:back', () => { const t = tabs.find(t => t.id === activeTabId); if (t && t.view.webContents.navigationHistory.canGoBack()) t.view.webContents.navigationHistory.goBack(); });
ipcMain.handle('browser:forward', () => { const t = tabs.find(t => t.id === activeTabId); if (t && t.view.webContents.navigationHistory.canGoForward()) t.view.webContents.navigationHistory.goForward(); });
ipcMain.handle('browser:reload', () => { const t = tabs.find(t => t.id === activeTabId); if (t) t.view.webContents.isLoading() ? t.view.webContents.stop() : t.view.webContents.reload(); });
ipcMain.handle('browser:home', () => { const t = tabs.find(t => t.id === activeTabId); if (t) t.view.webContents.loadURL(profile.settings.homePage).catch(() => {}); });
ipcMain.handle('browser:bookmark', () => {
  const t = tabs.find(t => t.id === activeTabId);
  if (!t) return false;
  const url = t.view.webContents.getURL();
  if (!/^https?:\/\//i.test(url)) return false;
  const existing = profile.bookmarks.findIndex(b => b.url === url);
  if (existing >= 0) profile.bookmarks.splice(existing, 1);
  else profile.bookmarks.unshift({ url, title: t.view.webContents.getTitle() || url });
  profile.bookmarks = profile.bookmarks.slice(0, 300);
  saveProfile(); sendState(); return true;
});
ipcMain.handle('browser:open-bookmark', (_e, url) => {
  const t = tabs.find(t => t.id === activeTabId);
  if (t) t.view.webContents.loadURL(normalizeAddress(url)).catch(() => {});
});
ipcMain.handle('browser:get-history', () => profile.history.slice(0, 250));
ipcMain.handle('browser:clear-history', () => { profile.history = []; saveProfile(); return true; });
ipcMain.handle('browser:open-external', (_e, url) => { if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url); });
ipcMain.handle('browser:clear-data', async () => {
  await browserSession.clearStorageData();
  await browserSession.clearCache();
  profile.history = []; profile.bookmarks = []; profile.lastTabs = [];
  saveProfile(); sendState(); return true;
});
app.on('before-quit', () => { saveProfile(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
