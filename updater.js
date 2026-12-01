// updater.js — keeps Trenta e Lode up to date from the GitHub releases.
// • "Install updates automatically": a newer version is downloaded in the background and installed
//   when the app closes (installer builds; the portable .exe cannot update itself, so it gets a link).
// • "Tell me when a new version is available": a popup offers to update now (or says the update is
//   ready and offers to restart). It comes back every time the app is opened until the user updates.
// • Settings and a banner at the top of the app always offer the update too, so a missed popup is
//   never a dead end. Without internet the check fails silently and is retried a few minutes later.
// • The app keeps running in the tray when its window is closed, so it may never restart: the check also runs
//   when the window is opened again (onShow), and a downloaded update is installed when the window is closed
//   (installOnClose) instead of waiting for a real quit. If the download fails, the popup offers the download page.
// • Every step is written to log.txt in the app's settings folder (opts.log), to find out what went wrong.
const { app, net, shell } = require('electron');

module.exports = function createUpdater({ getPrefs, showPopup, send, repo, log = () => {} }) {
  let au = null;
  try { au = require('electron-updater').autoUpdater; } catch { /* running without the dependency */ }
  const repoPath = (repo || '').replace(/^https:\/\/github\.com\//, '');
  const PORTABLE = !!process.env.PORTABLE_EXECUTABLE_DIR;
  const canInstall = () => !!au && app.isPackaged && !PORTABLE && (process.platform === 'win32' || (process.platform === 'linux' && !!process.env.APPIMAGE));
  const current = process.env.TL_FAKE_VERSION || app.getVersion(); // TL_FAKE_VERSION: self-tests
  const st = { state: 'idle', current, latest: null, url: null, notes: '', progress: 0, error: '', checked: 0, canInstall: canInstall() };
  const push = () => send('update:status', { ...st });
  const newer = (a, b) => { const x = String(a).split('.').map(n => parseInt(n, 10) || 0), y = String(b).split('.').map(n => parseInt(n, 10) || 0); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  const plain = md => String(md || '').replace(/```[\s\S]*?```/g, '').replace(/[#*_`>]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, 260);
  let lastPopup = 0, restartWhenReady = false;
  let retry = null;
  // The popup about a version: at most every 30 minutes (and always when asked from Settings or the banner).
  function popup(kind, force) {
    if (!force && (getPrefs().updateNotify === false || Date.now() - lastPopup < 30 * 60e3)) return;
    lastPopup = Date.now();
    showPopup({ type: 'update', kind, name: `Trenta e Lode ${st.latest}`, version: st.latest, current, notes: st.notes, canInstall: canInstall() && st.state !== 'error' });
  }

  if (au) {
    au.autoDownload = false; au.autoInstallOnAppQuit = true; au.logger = null;
    au.on('download-progress', p => { st.state = 'downloading'; st.progress = Math.round(p.percent || 0); push(); });
    au.on('update-downloaded', () => {
      st.state = 'ready'; st.progress = 100; push(); log('update downloaded', st.latest);
      if (restartWhenReady) return setImmediate(() => au.quitAndInstall(false, true));
      lastPopup = 0; popup('ready');
    });
    au.on('error', e => { fail(e); });
  }

  async function latestRelease() {
    const r = await net.fetch(`https://api.github.com/repos/${repoPath}/releases/latest`, { headers: { 'User-Agent': 'Trenta-e-Lode-updater', Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    return { version: String(j.tag_name || '').replace(/^v/, ''), url: j.html_url, notes: plain(j.body) };
  }
  // The download failed: say so, and offer the download page instead.
  function fail(e) {
    st.state = 'error'; st.error = String((e && e.message) || e).slice(0, 200); push();
    log('update error', st.latest, st.error);
    if (st.latest) { lastPopup = 0; popup('available'); }
  }
  async function check(manual = false) {
    const p = getPrefs();
    if (!manual && !app.isPackaged && !process.env.TL_FAKE_VERSION) return { ...st }; // not from a source checkout
    if (st.state === 'downloading') return { ...st };
    if (st.state === 'ready') { popup('ready', manual); return { ...st }; }
    st.state = 'checking'; push();
    try {
      const r = await latestRelease();
      Object.assign(st, { checked: Date.now(), latest: r.version, url: r.url, notes: r.notes, error: '' });
      if (!r.version || !newer(r.version, current)) { st.state = 'uptodate'; push(); return { ...st }; }
      st.state = 'available'; push(); log('update available', current, '→', r.version, 'canInstall', canInstall());
      // Say it at once, also while it downloads in the background ("Update now" restarts as soon as it is ready).
      popup('available', manual);
      if (p.autoUpdate !== false && canInstall()) download();
    } catch (e) { clearTimeout(retry); retry = setTimeout(() => check(false), 5 * 60e3); st.state = 'offline'; st.error = String((e && e.message) || e).slice(0, 200); push(); log('update check failed', st.error); }
    return { ...st };
  }
  function download() {
    if (!canInstall()) { shell.openExternal(st.url || `${repo}/releases/latest`); return; }
    if (st.state === 'downloading') return;
    st.state = 'downloading'; st.progress = 0; push();
    au.checkForUpdates().then(() => au.downloadUpdate()).catch(fail);
  }
  function act(a) {
    if (a === 'install') {
      if (st.state === 'ready') return act('restart');
      if (st.state === 'error' || !canInstall()) { shell.openExternal(st.url || `${repo}/releases/latest`); return { ...st }; }
      restartWhenReady = true; download(); // "Update now": restart as soon as the download is done
    }
    else if (a === 'restart' && st.state === 'ready') setImmediate(() => au.quitAndInstall(false, true));
    else if (a === 'notes') shell.openExternal(st.url || `${repo}/releases`);
    return { ...st };
  }
  function start() { setTimeout(() => check(false), 6000); setInterval(() => check(false), 4 * 3600 * 1000); }
  // The window was opened again from the tray: check again if the last check is old, and remind.
  function onShow() {
    if (!app.isPackaged && !process.env.TL_FAKE_VERSION) return;
    if (st.state === 'ready' || st.state === 'available' || st.state === 'error') popup(st.state === 'ready' ? 'ready' : 'available');
    else if (Date.now() - st.checked > 15 * 60e3 && st.state !== 'checking' && st.state !== 'downloading') check(false);
  }
  // The window is being closed to the tray: a downloaded update is installed now (returns true if it is).
  function installOnClose() {
    if (st.state !== 'ready' || !au || getPrefs().autoUpdate === false) return false;
    log('installing on close', st.latest);
    setImmediate(() => au.quitAndInstall(true, true));
    return true;
  }
  return { check, act, start, onShow, installOnClose, status: () => ({ ...st }) };
};
