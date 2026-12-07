// Full Mark: Electron main process.
// - App state as JSON in userData.
// - A data folder (default: Documents\Full Mark) holds everything the student owns or downloads:
//     Subjects\<subject>\<topic>\…   files uploaded from the Materials page (+ subject.json written by an AI)
//     Requests\                     requests prepared for Claude / ChatGPT / Gemini
//     Offline\                      prayer table, adhkar and Qur'an passages downloaded once
//     Media\                        full-screen focus backgrounds (120 s loops)
// - Prayer times are computed offline for any city (adhan library), Hijri dates with the Umm al-Qura calendar.
// - Scheduler: prayer popups (never Fajr), an adhkar / Qur'an popup every N minutes, holiday greetings.
// - Minimise → the window hides and a "dynamic notch" appears at the top of the screen, or a glossy bubble at the
//   right edge (dock.js), or nothing (Settings → "When minimised").
// - Close (×) → the window hides and the app keeps running in the notification area (tray icon), unless turned off
//   in Settings. "Quit" in the tray menu really quits.
const { app, BrowserWindow, ipcMain, shell, Notification, session, screen, dialog, clipboard, Menu, Tray, nativeImage, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { execFile, spawn } = require('child_process');
const adhan = require('adhan');
const ISL = require('./src/islamic.js');
const PKG = require('./package.json');
const createDock = require('./dock.js');

app.setAppUserModelId('io.github.trentaelode');
// Internet radios that only stream over http:// are played through this scheme (the page itself may not load http).
protocol.registerSchemesAsPrivileged([{ scheme: 'tlstream', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, bypassCSP: true } }]);
// One copy of the app at a time: opening it again brings the running one back (it may be hidden in the tray).
if (!process.env.TL_SHOT && !app.requestSingleInstanceLock()) app.exit(0);
// Own settings folder (the app was called "Trenta e Lode" before 1.7.0: the folder keeps that name so nothing is lost); TL_USERDATA isolates test runs.
app.setPath('userData', process.env.TL_USERDATA || path.join(app.getPath('appData'), 'trenta-e-lode'));
const STATE = () => path.join(app.getPath('userData'), 'state.json');
const POPSTATE = () => path.join(app.getPath('userData'), 'popup-state.json');
// The default data folder: the one made by the app when it was called "Trenta e Lode" if it is there, else "Full Mark".
const DEFAULT_HUB = () => {
  if (process.env.TL_HUB) return process.env.TL_HUB;
  const old = path.join(app.getPath('documents'), 'Trenta e Lode');
  return fs.existsSync(old) ? old : path.join(app.getPath('documents'), 'Full Mark');
};
// Where the background videos are published (GitHub release assets of this repository).
const REPO = (PKG.repository && PKG.repository.url || '').replace(/^git\+/, '').replace(/\.git$/, '');
const MEDIA_BASE = REPO + '/releases/download/backgrounds-v1/';
let win, notch = null, pop = null;
let hub = null;
const DailySayings = require('./src/data/sayings.js');
let prefs = {
  theme: 'dark', notch: true, notchStyle: 'notch', islamic: true, prayerPopups: true, prayers: { dhuhr: true, asr: true, maghrib: true, isha: true }, prayerSound: true,
  adhkar: true, duas: true, adhkarEvery: 10, verses: true, dndSim: true, hijriOffset: 0, holidayPopups: true, location: null, autostart: false,
  autoUpdate: true, updateNotify: true, closeToTray: false,
};
let quitting = false, tray = null;
let status = {};
const OV_PRELOAD = path.join(__dirname, 'preload-overlay.js');
const ICON = path.join(__dirname, 'build', 'icon.png');

// ─── Window: size, frameless rounded window (Windows), start at login ────
// On Windows the window has no title bar: the page draws its own min/max/close buttons and the window's corners are
// rounded with a window shape. macOS and Linux keep the native frame.
const FRAMELESS = process.platform === 'win32';
// Big screens (3440×1440 ultrawide and up) get a 1730×1100 window, others 1440×900; never larger than the screen.
function sizeFor(d) {
  const sf = d.scaleFactor || 1, wa = d.workArea;
  const wide = Math.round(d.size.width * sf) >= 3440 && Math.round(d.size.height * sf) >= 1440;
  const w = Math.min(wide ? Math.round(1730 / sf) : 1440, wa.width);
  const h = Math.min(wide ? Math.round(1100 / sf) : 900, wa.height);
  return { width: w, height: h, x: Math.round(wa.x + (wa.width - w) / 2), y: Math.round(wa.y + (wa.height - h) / 2) };
}
// The window is opaque, not transparent: Electron's transparent windows on Windows can stop receiving clicks
// (after being hidden and shown again, and in other cases we could not pin down).
const RADIUS = 12;
function roundedShape(w, h, r) {
  const rows = [];
  for (let y = 0; y < r; y++) {
    const dy = r - y - 0.5, inset = Math.round(r - Math.sqrt(r * r - dy * dy));
    rows.push({ x: inset, y, width: w - 2 * inset, height: 1 }, { x: inset, y: h - 1 - y, width: w - 2 * inset, height: 1 });
  }
  rows.push({ x: 0, y: r, width: w, height: h - 2 * r });
  return rows;
}
function applyShape() {
  if (!FRAMELESS || !win || win.isDestroyed()) return;
  const [w, h] = win.getSize();
  win.setShape(win.isMaximized() || win.isFullScreen() || w < 3 * RADIUS || h < 3 * RADIUS ? [] : roundedShape(w, h, RADIUS));
}
let shapeT = null;
const shapeSoon = () => { clearTimeout(shapeT); shapeT = setTimeout(applyShape, 30); };
const winState = () => { if (!win || win.isDestroyed()) return; win.webContents.send('win:state', { frameless: FRAMELESS, max: win.isMaximized() || win.isFullScreen() }); shapeSoon(); };
function toggleMax() { if (win) win.isMaximized() ? win.unmaximize() : win.maximize(); }
function refit() { // a monitor was plugged in or unplugged: resize for the screen the window is now on
  const free = () => win && !win.isMaximized() && !win.isFullScreen() && !saved;
  if (free()) setTimeout(() => { if (free()) win.setBounds(sizeFor(screen.getDisplayMatching(win.getBounds()))); }, 900);
}
ipcMain.on('win', (_e, c) => { if (!win) return; if (c === 'min') win.minimize(); else if (c === 'max') toggleMax(); else if (c === 'close') win.close(); });
// Microsoft Store build (appx): the Store installs updates, and the app cannot add itself to "start at sign-in".
const STORE = !!process.windowsStore;
const CAN_AUTOSTART = !STORE && (process.platform === 'win32' || process.platform === 'darwin');
function setAutostart(on) {
  if (!CAN_AUTOSTART || process.env.TL_SHOT) return;
  const o = { openAtLogin: !!on };
  if (!app.isPackaged && process.platform === 'win32') Object.assign(o, { path: process.execPath, args: [app.getAppPath()] });
  if (app.getLoginItemSettings(o).openAtLogin !== o.openAtLogin) app.setLoginItemSettings(o);
}

// Problems are written to log.txt in the settings folder (kept under ~200 KB).
function logLine(...a) {
  try {
    const f = path.join(app.getPath('userData'), 'log.txt');
    if (fs.existsSync(f) && fs.statSync(f).size > 200e3) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, new Date().toISOString() + ' ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
  } catch { /* ignore */ }
}
process.on('uncaughtException', e => logLine('main uncaughtException', e.stack || String(e)));
app.on('child-process-gone', (_e, d) => logLine('child process gone', d));

// After an update installed when the window was closed, the app starts again hidden in the tray, like before.
function startHidden() {
  const f = path.join(app.getPath('userData'), 'start-hidden.json');
  try { const j = JSON.parse(fs.readFileSync(f, 'utf8')); fs.unlinkSync(f); return Date.now() - j.at < 10 * 60e3; } catch { return false; }
}
function createWindow() {
  const hidden = !process.env.TL_SHOT && startHidden();
  win = new BrowserWindow({
    show: !hidden,
    ...sizeFor(screen.getDisplayNearestPoint(screen.getCursorScreenPoint())), minWidth: 380, minHeight: 300,
    ...(FRAMELESS ? { frame: false } : {}), backgroundColor: '#171614',
    title: 'Full Mark', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.webContents.on('did-finish-load', winState);
  // A crashed page reloads by itself instead of leaving a dead window.
  win.webContents.on('render-process-gone', (_e, d) => { logLine('page process gone', d); if (d.reason !== 'clean-exit') setTimeout(() => win && !win.isDestroyed() && win.reload(), 1000); });
  win.on('unresponsive', () => logLine('window unresponsive'));
  win.on('responsive', () => logLine('window responsive again'));
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, winState);
  win.on('minimize', () => { if (overlayStyle() !== 'off' && !process.env.TL_SHOT) { win.hide(); showOverlay(); } });
  win.on('show', hideNotch);
  win.on('restore', hideNotch);
  win.on('resize', shapeSoon);
  win.on('leave-full-screen', () => win.webContents.send('cmd', 'zen-exit'));
  // × quits the app. With "Keep running in the hidden icons" (Settings) it only hides the window: the reminders and the
  // music keep going, a running Pomodoro is paused, and the tray icon brings the window back.
  win.on('close', e => {
    if (quitting || process.env.TL_SHOT || prefs.closeToTray !== true || process.platform === 'darwin') return;
    e.preventDefault(); win.webContents.send('cmd', 'pause-on-close'); win.hide();
    // An update is ready and no timer is running: install it now (the app comes back in the tray afterwards).
    if (!(status.pomo && status.pomo.running)) {
      if (UPD.status().state === 'ready' && prefs.autoUpdate !== false) {
        try { fs.writeFileSync(path.join(app.getPath('userData'), 'start-hidden.json'), JSON.stringify({ at: Date.now() })); } catch { /* ignore */ }
        if (UPD.installOnClose()) { quitting = true; return; }
      }
    }
  });
  win.on('closed', () => { win = null; [notch, pop].forEach(w => w && !w.isDestroyed() && w.destroy()); dock.destroy(); });
  // Links clicked inside the app open in the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

app.whenReady().then(() => {
  // YouTube embeds refuse to play without a referrer; file:// pages send none.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*'] }, (d, cb) => {
    d.requestHeaders['Referer'] = 'https://trentaelode.local/';
    cb({ requestHeaders: d.requestHeaders });
  });
  protocol.handle('tlstream', req => {
    const u = new URL(req.url).searchParams.get('u') || '';
    if (!/^https?:\/\//i.test(u)) return new Response('', { status: 400 });
    return net.fetch(u, { headers: { 'User-Agent': RB_UA } });
  });
  createWindow();
  makeTray();
  if (!process.env.TL_SHOT && !STORE) UPD.start();
  if (win && !win.isVisible() && !process.env.TL_SHOT && Notification.isSupported()) new Notification({ title: `Full Mark updated to ${PKG.version}`, body: 'It is still running in the hidden icons next to the clock.', icon: ICON }).show();
  screen.on('display-added', refit);
  screen.on('display-removed', refit);
  if (!process.env.TL_SHOT) { setInterval(scheduleReminders, 15000); setTimeout(scheduleReminders, 8000); }
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { quitting = true; });
app.on('second-instance', () => restoreMain());

// ─── Tray icon (notification area) ───────────────────────────────────────
function makeTray() {
  if (tray || process.env.TL_SHOT) return;
  try {
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 32, height: 32, quality: 'best' }));
    tray.setToolTip('Full Mark');
    tray.on('click', restoreMain);
    trayMenu();
  } catch (e) { logLine('tray', String(e)); }
}
let trayRunning = null;
function trayMenu() {
  if (!tray) return;
  const running = !!(status.pomo && status.pomo.running); trayRunning = running;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Full Mark', click: restoreMain },
    { label: running ? 'Pause the timer' : 'Start the timer', click: () => win && win.webContents.send('cmd', 'toggle') },
    { label: 'Music on / off', click: () => win && win.webContents.send('cmd', 'lofi') },
    { type: 'separator' },
    { label: 'Quit Full Mark', click: () => { quitting = true; app.quit(); } },
  ]));
}
function trayStatus() {
  if (!tray || !status.pomo) return;
  const p = status.pomo;
  tray.setToolTip(`Full Mark · ${p.label} ${p.txt}${p.running ? '' : ' (paused)'}${status.lofi && status.lofi.on ? ' · ♫ ' + status.lofi.name : ''}`.slice(0, 127));
  if (trayRunning !== !!p.running) trayMenu();
}

const pad = n => String(n).padStart(2, '0');
const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
function writeJson(f, o) { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o, null, 1)); fs.renameSync(t, f); }
const safe = s => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Misc';
async function getText(url, opts = {}) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), opts.timeout || 15000);
  try { const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) FullMark/' + PKG.version, ...(opts.headers || {}) }, signal: ctl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url); return await r.text(); }
  finally { clearTimeout(to); }
}
const getJson = async (url, opts) => JSON.parse(await getText(url, opts));

// ─── Data folder ─────────────────────────────────────────────────────────
const SUBJECTS_DIR = () => path.join(hub, 'Subjects');
function setHub(h) {
  hub = h || DEFAULT_HUB();
  for (const d of ['Subjects', 'Requests', 'Offline', 'Media']) fs.mkdirSync(path.join(hub, d), { recursive: true });
  const guide = path.join(hub, 'CLAUDE.md');
  try { fs.writeFileSync(guide, fs.readFileSync(path.join(__dirname, 'src', 'data', 'AI-GUIDE.md'), 'utf8')); } catch { /* read-only copy is fine */ }
  loadOffline();
}
ipcMain.handle('hub:init', (_e, h) => { setHub(h && fs.existsSync(path.dirname(h)) ? h : null); return { hub, hubUrl: pathToFileURL(hub).href, def: DEFAULT_HUB() }; });
ipcMain.handle('hub:pick', async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose the data folder', properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; });

// ─── Lofi radio: find the stream that is live *now* ───────────────────────
// Live radios get restarted with new video IDs, so the app stores only a name + channel and searches
// YouTube's "Live" results for it. The result is cached; the renderer reports dead IDs ("bad") and asks again.
const LOFI_CACHE = () => path.join(app.getPath('userData'), 'lofi-cache.json');
const YT_HEAD = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'SOCS=CAI' };
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
async function ytLiveSearch(q) {
  const t = await getText('https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&sp=EgJAAQ%253D%253D', { headers: YT_HEAD, timeout: 9000 });
  const m = t.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!m) return [];
  const out = [];
  const walk = o => { if (!o || typeof o !== 'object') return; if (o.videoRenderer) { const v = o.videoRenderer; out.push({ id: v.videoId, title: (v.title?.runs || []).map(x => x.text).join(''), ch: v.ownerText?.runs?.[0]?.text || '', live: /LIVE/.test(JSON.stringify(v.badges || []) + JSON.stringify(v.thumbnailOverlays || [])) }); } for (const k in o) walk(o[k]); };
  walk(JSON.parse(m[1]));
  return out.filter(v => v.id && v.live);
}
ipcMain.handle('lofi:resolve', async (_e, src, opts = {}) => {
  const cache = readJson(LOFI_CACHE()) || {};
  const c = cache[src.key], bad = new Set([...(c?.bad || []), ...(opts.bad ? [opts.bad] : [])]);
  if (!opts.force && c?.id && !bad.has(c.id) && Date.now() - c.at < 6 * 3600e3) return { ...c, cached: true };
  try {
    const list = (await ytLiveSearch(src.q)).filter(v => !bad.has(v.id));
    const words = (src.words || []).map(norm), want = norm(src.q).split(' ');
    const score = v => { const t = norm(v.title); return (norm(v.ch) === norm(src.ch) ? 10 : 0) + words.filter(w => t.includes(w)).length * 4 + want.filter(w => t.includes(w)).length; };
    const okWords = v => words.every(w => norm(v.title).includes(w));
    const best = list.filter(okWords).sort((a, b) => score(b) - score(a))[0] || list.sort((a, b) => score(b) - score(a))[0];
    if (!best) throw new Error('no live stream found');
    cache[src.key] = { id: best.id, title: best.title, ch: best.ch, at: Date.now(), bad: [...bad].slice(-20) };
  } catch (err) {
    const id = c?.id && !bad.has(c.id) ? c.id : (!bad.has(src.fallback) ? src.fallback : null);
    if (!id) return { error: String(err.message || err) };
    return { id, title: c?.title || '', ch: c?.ch || src.ch, at: 0, offline: true };
  }
  writeJson(LOFI_CACHE(), cache);
  return cache[src.key];
});
// Checks YouTube IDs suggested by an AI (oEmbed answers 200 only for real, embeddable videos).
ipcMain.handle('yt:check', async (_e, ids) => {
  const ok = {};
  for (const id of [...new Set(ids)].slice(0, 200)) {
    try { const j = await getJson('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { timeout: 8000 }); ok[id] = { title: j.title, ch: j.author_name }; } catch { /* invalid or private */ }
  }
  return ok;
});

// ─── State ───────────────────────────────────────────────────────────────
ipcMain.handle('state:load', () => readJson(STATE()));
ipcMain.handle('state:save', (_e, s) => { writeJson(STATE(), s); return true; });
ipcMain.handle('state:backup', (_e, s) => {
  const f = path.join(hub || DEFAULT_HUB(), 'Backups', 'backup-' + new Date().toISOString().slice(0, 10) + '.json');
  writeJson(f, s); shell.showItemInFolder(f); return f;
});

const pdfWins = new Map();
ipcMain.handle('pdf:open', (_e, root, rel, page) => {
  const file = path.resolve(root || SUBJECTS_DIR(), rel);
  if (!file.startsWith(path.resolve(hub))) return 'missing';
  if (!fs.existsSync(file)) return 'missing';
  if (!/\.pdf$/i.test(file)) { shell.openPath(file); return 'ok'; }
  const url = pathToFileURL(file).href + (page ? '#page=' + page : '');
  let w = pdfWins.get(file);
  if (w && !w.isDestroyed()) { w.loadURL(url); w.focus(); return 'ok'; }
  w = new BrowserWindow({ width: 980, height: 1000, title: path.basename(rel), autoHideMenuBar: true, icon: ICON, webPreferences: { plugins: true } });
  pdfWins.set(file, w);
  w.loadURL(url);
  return 'ok';
});
ipcMain.handle('notify', (_e, title, body) => {
  if (Notification.isSupported()) new Notification({ title, body, silent: true, icon: ICON }).show();
  if (win && !win.isFocused()) win.flashFrame(true);
});
let saved = null;
ipcMain.handle('compact', (_e, on) => {
  if (on) {
    saved = win.getBounds();
    win.setAlwaysOnTop(true, 'floating'); win.setMinimumSize(260, 150);
    win.setBounds({ width: 300, height: 190, x: saved.x + saved.width - 320, y: saved.y + 20 });
  } else { win.setAlwaysOnTop(false); win.setMinimumSize(380, 300); if (saved) win.setBounds(saved); }
});
ipcMain.handle('fullscreen', (_e, on) => { win.setFullScreen(!!on); return win.isFullScreen(); });
const OPENABLE = [/^https:\/\/www\.youtube\.com\/watch\?v=/, /^https:\/\/(chatgpt\.com|gemini\.google\.com|claude\.ai)\//, /^https:\/\/(www\.)?duasrevival\.com\//, /^https:\/\/quran\.com\//, /^https:\/\/github\.com\//];
ipcMain.handle('url:open', (_e, url) => { if (OPENABLE.some(r => r.test(url))) shell.openExternal(url); });

// ─── Prayer times for any place (computed offline) ───────────────────────
// The table has the same shape everywhere: days[YYYY-MM-DD] = { fajr, sunrise, dhuhr, asr, maghrib, isha, hijri: [d, m, y] }.
const PRAYER_FILE = () => path.join(hub, 'Offline', 'prayer-times.json');
const METHODS = { MuslimWorldLeague: 'Muslim World League', Egyptian: 'Egyptian General Authority', Karachi: 'University of Islamic Sciences, Karachi', UmmAlQura: 'Umm al-Qura (Makkah)',
  Dubai: 'Dubai', MoonsightingCommittee: 'Moonsighting Committee', NorthAmerica: 'ISNA (North America)', Kuwait: 'Kuwait', Qatar: 'Qatar', Singapore: 'Singapore / Malaysia / Indonesia', Tehran: 'Tehran', Turkey: 'Diyanet (Turkey)' };
const METHOD_BY_COUNTRY = { SA: 'UmmAlQura', YE: 'UmmAlQura', US: 'NorthAmerica', CA: 'NorthAmerica', EG: 'Egyptian', SD: 'Egyptian', LY: 'Egyptian', DZ: 'Egyptian', MA: 'Egyptian', TN: 'Egyptian', SY: 'Egyptian', LB: 'Egyptian', IQ: 'Egyptian', JO: 'Egyptian', PS: 'Egyptian',
  PK: 'Karachi', IN: 'Karachi', BD: 'Karachi', AF: 'Karachi', AE: 'Dubai', OM: 'Dubai', BH: 'Dubai', KW: 'Kuwait', QA: 'Qatar', SG: 'Singapore', MY: 'Singapore', ID: 'Singapore', BN: 'Singapore', TR: 'Turkey', IR: 'Tehran', GB: 'MoonsightingCommittee' };
const HANAFI_COUNTRIES = new Set(['PK', 'IN', 'BD', 'AF', 'TR']);
ipcMain.handle('geo:search', async (_e, q) => {
  const j = await getJson('https://geocoding-api.open-meteo.com/v1/search?count=8&language=en&format=json&name=' + encodeURIComponent(q));
  return (j.results || []).map(r => ({ name: r.name, region: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude, tz: r.timezone, cc: r.country_code,
    method: METHOD_BY_COUNTRY[r.country_code] || 'MuslimWorldLeague', madhab: HANAFI_COUNTRIES.has(r.country_code) ? 'Hanafi' : 'Shafi' }));
});
// "Use my current location": the position from Windows location services (no IP lookup), named with OpenStreetMap.
ipcMain.handle('geo:here', async () => {
  if (process.platform !== 'win32') return { error: 'unsupported' };
  const out = (await runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Add-Type -AssemblyName System.Device; $w = New-Object System.Device.Location.GeoCoordinateWatcher; [void]$w.TryStart($false, [TimeSpan]::FromSeconds(10)); $t = 0; while ($w.Status -ne 'Ready' -and $w.Permission -ne 'Denied' -and $t -lt 120) { Start-Sleep -Milliseconds 100; $t++ }; $c = $w.Position.Location; if ($w.Permission -eq 'Denied') { 'denied' } elseif ($c.IsUnknown) { 'unknown' } else { [string]::Format([Globalization.CultureInfo]::InvariantCulture, '{0} {1}', $c.Latitude, $c.Longitude) }"], 30000)).trim();
  if (/denied/.test(out)) return { error: 'denied' };
  const m = out.match(/^(-?[\d.]+) (-?[\d.]+)/); if (!m) return { error: 'unknown' };
  const lat = +m[1], lon = +m[2];
  let name = '', region = '', cc = '';
  try {
    const j = await net.fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`, { headers: { 'User-Agent': `FullMark/${PKG.version} (desktop study app)`, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(10000) }).then(r => r.json());
    const a = j.address || {}; name = a.city || a.town || a.village || a.municipality || a.county || ''; region = [a.state, a.country].filter(Boolean).join(', '); cc = String(a.country_code || '').toUpperCase();
  } catch { /* offline: the coordinates are enough for the times */ }
  return { name: name || `${lat.toFixed(3)}, ${lon.toFixed(3)}`, region, lat, lon, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, cc,
    method: METHOD_BY_COUNTRY[cc] || 'MuslimWorldLeague', madhab: HANAFI_COUNTRIES.has(cc) ? 'Hanafi' : 'Shafi' };
});
ipcMain.handle('geo:settings', () => { if (process.platform === 'win32') shell.openExternal('ms-settings:privacy-location'); });
ipcMain.handle('app:info', () => ({ methods: METHODS, repo: REPO, version: PKG.version, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, canAutostart: CAN_AUTOSTART, store: STORE }));
function buildPrayerTable(loc) {
  const coords = new adhan.Coordinates(+loc.lat, +loc.lon);
  const params = adhan.CalculationMethod[loc.method in METHODS ? loc.method : 'MuslimWorldLeague']();
  params.madhab = loc.madhab === 'Hanafi' ? adhan.Madhab.Hanafi : adhan.Madhab.Shafi;
  if (Math.abs(+loc.lat) > 48) params.highLatitudeRule = adhan.HighLatitudeRule.recommended(coords);
  const tz = loc.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  const hj = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', day: 'numeric', month: 'numeric', year: 'numeric' });
  const fmt = d => (d && !isNaN(d) ? hm.format(d).replace(/^24/, '00') : '--:--');
  const days = {};
  const start = new Date(); start.setDate(start.getDate() - 60);
  const n = 365 * 3 + 120;
  for (let i = 0; i < n; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const pt = new adhan.PrayerTimes(coords, d, params);
    const parts = Object.fromEntries(hj.formatToParts(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12))).map(p => [p.type, p.value]));
    days[isoDay(d)] = { fajr: fmt(pt.fajr), sunrise: fmt(pt.sunrise), dhuhr: fmt(pt.dhuhr), asr: fmt(pt.asr), maghrib: fmt(pt.maghrib), isha: fmt(pt.isha), hijri: [+parts.day, +parts.month, parseInt(parts.year, 10)] };
  }
  const keys = Object.keys(days);
  return { meta: { city: loc.name, region: loc.region || '', lat: +loc.lat, lon: +loc.lon, tz, method: METHODS[loc.method] || METHODS.MuslimWorldLeague, methodKey: loc.method, madhab: loc.madhab || 'Shafi',
    source: 'Computed offline with the adhan library; Hijri dates: Umm al-Qura calendar', generated: isoDay(new Date()), from: keys[0], to: keys[keys.length - 1] }, days };
}
function ensurePrayerTable(force) {
  const loc = prefs.location;
  if (!loc || !hub) { OFF.prayer = null; return; }
  const cur = readJson(PRAYER_FILE());
  const same = cur && cur.meta && cur.meta.lat === +loc.lat && cur.meta.lon === +loc.lon && cur.meta.methodKey === loc.method && cur.meta.madhab === (loc.madhab || 'Shafi');
  const fresh = cur && cur.meta && cur.meta.to > isoDay(new Date(Date.now() + 300 * 864e5)) && cur.meta.from <= isoDay(new Date(Date.now() - 7 * 864e5));
  if (!force && same && fresh) { OFF.prayer = cur; return; }
  OFF.prayer = buildPrayerTable(loc);
  writeJson(PRAYER_FILE(), OFF.prayer);
}
ipcMain.handle('prayer:set', (_e, loc) => { prefs.location = loc; ensurePrayerTable(true); return OFF.prayer && OFF.prayer.meta; });

// ─── Offline content: adhkar (duasrevival.com) and short Qur'an passages (quran.com) ─────
// Downloaded once into the data folder on the student's own computer (nothing third-party is bundled in the app).
const OFF = { prayer: null, adhkar: [], verses: [] };
function loadOffline() {
  const o = path.join(hub, 'Offline');
  OFF.adhkar = (readJson(path.join(o, 'adhkar.json')) || {}).adhkar || [];
  OFF.verses = (readJson(path.join(o, 'quran-passages.json')) || {}).verses || [];
  ensurePrayerTable(false);
}
ipcMain.handle('offline:load', () => ({ hub, hubUrl: pathToFileURL(hub).href, prayer: OFF.prayer, adhkar: OFF.adhkar, verses: OFF.verses }));
const stripTags = s => String(s || '').replace(/<sup[^>]*>.*?<\/sup>/gs, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&lsquo;/g, '’').replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/\s+/g, ' ').trim();
let dlBusy = false;
// Runs fn over the items with a few requests at a time (one page after another was slow: about 200 pages and images).
async function pool(items, n, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}
ipcMain.handle('content:download', async (e, what = ['adhkar', 'verses']) => {
  if (dlBusy) return { error: 'A download is already running.' };
  dlBusy = true;
  const send = (step, i, n) => { try { e.sender.send('content:progress', { step, i, n }); } catch { /* window closed */ } };
  const res = {};
  try {
    const v = what.includes('verses') ? downloadVerses(send).catch(err => { res.error = String(err.message || err); return 0; }) : null; // at the same time
    if (what.includes('adhkar')) res.adhkar = await downloadAdhkar(send);
    if (what.includes('duas')) res.duas = await downloadDuas(send); // after the adhkar: it skips the cards they already have
    if (v) res.verses = await v;
  } catch (err) { res.error = String(err.message || err); }
  dlBusy = false; loadOffline();
  return res;
});
async function downloadVerses(send) {
  const refs = readJson(path.join(__dirname, 'src', 'data', 'verse-refs.json')) || [];
  const ch = (await getJson('https://api.quran.com/api/v4/chapters?language=en')).chapters;
  let done = 0;
  const out = await pool(refs, 6, async r => {
    const ks = Array.from({ length: r.b - r.a + 1 }, (_, k) => r.a + k);
    const vs = await Promise.all(ks.map(a => getJson(`https://api.quran.com/api/v4/verses/by_key/${r.s}:${a}?fields=text_uthmani&translations=20`)));
    const ar = vs.map(j => j.verse.text_uthmani), en = vs.map(j => stripTags(j.verse.translations?.[0]?.text));
    send('Qur’an passages', ++done, refs.length);
    const c = ch.find(x => x.id === r.s) || {};
    return { ref: `${r.s}:${r.a}${r.b !== r.a ? '-' + r.b : ''}`, s: r.s, a: r.a, b: r.b, tag: r.tag, surah: { ar: c.name_arabic || '', tr: c.name_simple || '', en: c.translated_name?.name || '' }, ar, en };
  });
  writeJson(path.join(hub, 'Offline', 'quran-passages.json'), { meta: { arabic: 'Uthmani script, api.quran.com', translation: 'Saheeh International (api.quran.com, translation 20)', generated: isoDay(new Date()) }, verses: out });
  return out.length;
}
// The everyday duʿāʾ: duasrevival.com's Supplications by theme, plus the short dhikr of its "Instant Spiritual Millionaire".
// Only the cards drawn like the morning and evening adhkar are kept (white card, black Arabic, coloured title): a few pages
// use framed or photographic pictures, and articles without a dhikr to recite are skipped. Added to adhkar.json with when: 'dua'.
const DUA_CATS = ['forgiveness', 'mercy', 'help', 'protection', 'taqwa', 'health', 'wealth', 'marriage', 'dhikr'];
function whiteCard(buf) {
  const img = nativeImage.createFromBuffer(buf); if (img.isEmpty()) return false;
  const s = img.resize({ width: 320, quality: 'good' }), { width: w, height: h } = s.getSize(), px = s.toBitmap(); // BGRA
  let edge = 0, edgeW = 0, all = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, white = Math.min(px[i], px[i + 1], px[i + 2]) > 235 || px[i + 3] < 20;
    if (white) all++;
    if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) { edge++; if (white) edgeW++; }
  }
  return edgeW / edge >= 0.93 && all / (w * h) >= 0.5; // the white frame is what tells the two styles apart
}
async function downloadDuas(send) {
  const base = 'https://www.duasrevival.com', file = path.join(hub, 'Offline', 'adhkar.json');
  const j = readJson(file) || { meta: {}, adhkar: [] };
  if (!j.adhkar.some(a => a.when !== 'dua')) throw new Error('Download the adhkar first.');
  fs.mkdirSync(path.join(hub, 'Offline', 'adhkar'), { recursive: true });
  const have = new Set(j.adhkar.map(a => a.id)), imgs = new Set(j.adhkar.filter(a => a.when !== 'dua').map(a => a.img));
  let added = 0;
  for (const cat of DUA_CATS) {
    const list = cat === 'dhikr' ? '/instant-spiritual-millionaire' : '/supplications/' + cat;
    let links = [];
    try { const html = await getText(base + list); links = [...new Set([...html.matchAll(new RegExp(`href="/?(${list.slice(1)}/[a-z0-9-]+)"`, 'g'))].map(m => '/' + m[1]))]; } catch { continue; }
    let done = 0;
    await pool(links, 6, async (_l, i) => {
      send('Duʿāʾ · ' + cat, ++done, links.length);
      const id = 'dua_' + links[i].split('/').pop();
      if (have.has(id)) return;
      try {
        const p = await getText(base + links[i]);
        const title = stripTags((p.match(/<h1>(.*?)<\/h1>/s) || [])[1]);
        const tag = (p.match(/<img[^>]*id="post-img"[^>]*>/) || [])[0] || '', img = (tag.match(/(?:data-)?src="([^"]+)"/) || [])[1];
        const field = k => stripTags((p.match(new RegExp(`<b>\\s*${k}:?\\s*</b>(.*?)</p>`, 's')) || [])[1]);
        const translit = field('Pronunciation');
        if (!title || !img || !translit || !/\.png$/i.test(img)) return;
        const f = 'adhkar/' + path.basename(img).replace(/[^\w.-]/g, '_');
        if (imgs.has(f)) return; // already among the morning / evening adhkar
        const r = await fetch(new URL(img, base)); if (!r.ok) return;
        const buf = Buffer.from(await r.arrayBuffer());
        if (!whiteCard(buf) || have.has(id) || imgs.has(f)) return;
        fs.writeFileSync(path.join(hub, 'Offline', f), buf);
        j.adhkar.push({ id, when: 'dua', cat, title, img: f, translit, meaning: field('Meaning'), virtue: field('Virtue'), ref: field('Reference'), url: base + links[i] });
        have.add(id); imgs.add(f); added++;
      } catch { /* skip one page */ }
    });
  }
  j.meta = { ...j.meta, source: 'https://www.duasrevival.com (Morning and Evening Azkar, Supplications, Instant Spiritual Millionaire)' };
  writeJson(file, j);
  return j.adhkar.filter(a => a.when === 'dua').length;
}
async function downloadAdhkar(send) {
  const base = 'https://www.duasrevival.com';
  const dir = path.join(hub, 'Offline', 'adhkar'); fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (const [when, list] of [['morning', '/morning-azkar'], ['evening', '/evening-azkar']]) {
    const html = await getText(base + list);
    const links = [...new Set([...html.matchAll(new RegExp(`href="(${list}/[a-z0-9-]+)"`, 'g'))].map(m => m[1]))];
    let done = 0;
    const got = await pool(links, 6, async (_l, i) => {
      try {
        const p = await getText(base + links[i]);
        const title = stripTags((p.match(/<h1>(.*?)<\/h1>/s) || [])[1]);
        const img = (p.match(/id="post-img"[^>]*src="([^"]+)"|src="([^"]+)"[^>]*id="post-img"/) || []).slice(1).find(Boolean);
        const field = k => stripTags((p.match(new RegExp(`<b>\\s*${k}:?\\s*</b>(.*?)</p>`, 's')) || [])[1]);
        let file = null;
        if (img) {
          file = 'adhkar/' + path.basename(img).replace(/[^\w.-]/g, '_');
          const r = await fetch(new URL(img, base)); if (r.ok) fs.writeFileSync(path.join(hub, 'Offline', file), Buffer.from(await r.arrayBuffer())); else file = null;
        }
        if (title && file) return { id: links[i].replace(/^\//, '').replace('/', '_'), when, title, img: file, translit: field('Pronunciation'), meaning: field('Meaning'), virtue: field('Virtue'), ref: field('Reference'), url: base + links[i] };
      } catch { /* skip one page */ } finally { send(when === 'morning' ? 'Morning adhkar' : 'Evening adhkar', ++done, links.length); }
      return null;
    });
    out.push(...got.filter(Boolean));
  }
  if (!out.length) throw new Error('Could not read duasrevival.com right now.');
  writeJson(path.join(hub, 'Offline', 'adhkar.json'), { meta: { source: 'https://www.duasrevival.com (Morning and Evening Azkar)', generated: isoDay(new Date()) }, adhkar: out });
  return out.length;
}

// ─── Focus backgrounds (120 s loops published as release assets) ─────────
ipcMain.handle('bg:status', (_e, files) => Object.fromEntries(files.map(f => [f, fs.existsSync(path.join(hub, 'Media', f))])));
const bgJobs = new Map();
ipcMain.handle('bg:download', async (e, file) => {
  if (bgJobs.has(file)) return bgJobs.get(file);
  const job = (async () => {
    const dest = path.join(hub, 'Media', file), tmp = dest + '.part';
    const r = await fetch(MEDIA_BASE + file);
    if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
    const total = +r.headers.get('content-length') || 0; let got = 0, last = 0;
    const out = fs.createWriteStream(tmp);
    for await (const chunk of r.body) {
      out.write(chunk); got += chunk.length;
      if (Date.now() - last > 300) { last = Date.now(); try { e.sender.send('bg:progress', { file, got, total }); } catch { /* closed */ } }
    }
    await new Promise(res => out.end(res));
    fs.renameSync(tmp, dest);
    try { e.sender.send('bg:progress', { file, got: total, total, done: true }); } catch { /* closed */ }
    return { ok: true };
  })().catch(err => ({ error: String(err.message || err) })).finally(() => bgJobs.delete(file));
  bgJobs.set(file, job);
  return job;
});

ipcMain.on('prefs', (_e, p) => {
  const locChanged = p.location && JSON.stringify(p.location) !== JSON.stringify(prefs.location);
  prefs = { ...prefs, ...p };
  if ('notchGlass' in p) notchGlassSend();
  if ('autostart' in p) setAutostart(p.autostart);
  if (p.hub && p.hub !== hub) setHub(p.hub);
  else if (locChanged && hub) ensurePrayerTable(false);
});
ipcMain.on('status', (_e, s) => { status = s; trayStatus(); if (notch && !notch.isDestroyed() && notch.isVisible()) notch.webContents.send('status', s); dock.status(s); });

// ─── Subjects & uploaded material ────────────────────────────────────────
ipcMain.handle('subjects:read', (_e, folders) => {
  const out = {};
  for (const f of folders) {
    const dir = path.join(SUBJECTS_DIR(), safe(f));
    try { fs.mkdirSync(dir, { recursive: true }); } catch { out[f] = { dir, data: null, files: {} }; continue; }
    const data = readJson(path.join(dir, 'subject.json'));
    const files = {};
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith('.') || d.name.startsWith('_')) continue;
      files[d.name] = fs.readdirSync(path.join(dir, d.name), { withFileTypes: true }).filter(x => x.isFile() && !x.name.startsWith('.') && !x.name.endsWith('.part'))
        .map(x => { const st = fs.statSync(path.join(dir, d.name, x.name)); return { name: x.name, size: st.size, mtime: st.mtimeMs }; });
    }
    out[f] = { dir, data, files };
  }
  return out;
});
ipcMain.handle('subject:folder', (_e, name) => { const f = safe(name); fs.mkdirSync(path.join(SUBJECTS_DIR(), f), { recursive: true }); return f; });
ipcMain.handle('subject:rename', (_e, from, to) => {
  const a = path.join(SUBJECTS_DIR(), safe(from)), b = path.join(SUBJECTS_DIR(), safe(to));
  if (a === b) return safe(to);
  if (fs.existsSync(b)) return null;
  if (fs.existsSync(a)) fs.renameSync(a, b); else fs.mkdirSync(b, { recursive: true });
  return safe(to);
});
ipcMain.handle('subject:remove', async (_e, folder) => {
  const dir = path.join(SUBJECTS_DIR(), safe(folder));
  if (!fs.existsSync(dir)) return true;
  try { await shell.trashItem(dir); } catch { return false; } // to the Recycle Bin, never deleted for good
  return true;
});
// Merge what an AI produced into subject.json. Nothing the student already has is deleted.
ipcMain.handle('subject:merge', (_e, folder, add) => {
  const f = path.join(SUBJECTS_DIR(), safe(folder), 'subject.json');
  const cur = readJson(f) || {};
  // A subject.json that cannot be read (edited by hand or by an AI) is kept aside, never overwritten.
  if (fs.existsSync(f) && !readJson(f)) try { fs.copyFileSync(f, f.replace(/\.json$/, `.unreadable-${Date.now()}.json`)); } catch { /* ignore */ }
  const byId = (a = [], b = [], key = 'id') => { const m = new Map(a.map(x => [x[key], x])); for (const x of b) if (x && x[key] != null) m.set(x[key], { ...(m.get(x[key]) || {}), ...x }); return [...m.values()]; };
  const out = { ...cur };
  out.topics = byId(cur.topics, add.topics);
  out.videos = byId(cur.videos, add.videos);
  out.exams = byId(cur.exams, add.exams);
  out.phases = byId(cur.phases, add.phases);
  out.sims = byId(cur.sims, add.sims);
  out.resources = { ...(cur.resources || {}), ...(add.resources || {}) };
  const seen = new Set((cur.cards || []).map(c => c[1]));
  out.cards = [...(cur.cards || []), ...(add.cards || []).filter(c => Array.isArray(c) && c.length >= 3 && !seen.has(c[1]))];
  out.plan = { ...(cur.plan || {}) };
  for (const [d, v] of Object.entries(add.plan || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !v) continue;
    const old = out.plan[d] || { tasks: [] }, titles = new Set(old.tasks.map(t => t[3]));
    out.plan[d] = { note: old.note || v.note, tasks: [...old.tasks, ...(v.tasks || []).filter(t => Array.isArray(t) && !titles.has(t[3]))] };
  }
  out.processed = [...new Set([...(cur.processed || []), ...(add.processed || [])])];
  // Follow-up questions on the videos: [videoId, question, answer, [wrong options]], without duplicates.
  const fseen = new Set((cur.followups || []).map(x => x[0] + '|' + x[1]));
  out.followups = [...(cur.followups || []), ...(add.followups || []).filter(x => Array.isArray(x) && x.length >= 3 && !fseen.has(x[0] + '|' + x[1]))];
  // The AI's answer to the student's note: the latest one, plus the history.
  if (add.noteReply) { out.noteReply = String(add.noteReply); out.noteReplies = [...(cur.noteReplies || []), { at: new Date().toISOString(), reply: out.noteReply }].slice(-50); }
  writeJson(f, out);
  return { topics: (add.topics || []).length, videos: (add.videos || []).length, cards: (add.cards || []).length, days: Object.keys(add.plan || {}).length, sims: (add.sims || []).length, followups: (add.followups || []).length };
});
ipcMain.handle('files:pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose files to add', properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Study material', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'docx', 'pptx', 'xlsx', 'txt', 'md', 'zip', 'mp4'] }, { name: 'All files', extensions: ['*'] }] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('files:import', (_e, folder, topic, paths) => {
  const dir = path.join(SUBJECTS_DIR(), safe(folder), safe(topic));
  fs.mkdirSync(dir, { recursive: true });
  const done = [];
  for (const p of paths) {
    if (!fs.existsSync(p) || !fs.statSync(p).isFile()) continue;
    const ext = path.extname(p), base = path.basename(p, ext);
    let name = base + ext, i = 2;
    while (fs.existsSync(path.join(dir, name))) name = `${base} (${i++})${ext}`;
    fs.copyFileSync(p, path.join(dir, name));
    done.push(name);
  }
  return { dir, files: done, topic: safe(topic) };
});
const inSubjects = rel => { const f = path.resolve(SUBJECTS_DIR(), rel); return f.startsWith(path.resolve(SUBJECTS_DIR())) ? f : null; };
ipcMain.handle('files:open', (_e, rel) => { const f = inSubjects(rel); if (f) shell.openPath(f); });
ipcMain.handle('files:reveal', (_e, rel) => { const f = inSubjects(rel); if (f) shell.showItemInFolder(f); });
ipcMain.handle('folder:open', (_e, which) => { const f = path.resolve(hub, which || ''); if (!f.startsWith(path.resolve(hub))) return; fs.mkdirSync(f, { recursive: true }); shell.openPath(f); });

// ─── World radio (radio-browser.info: a free, open directory of internet radio stations) ───
const RB = ['https://all.api.radio-browser.info', 'https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://fi1.api.radio-browser.info'];
const RB_UA = `FullMark/${PKG.version}`;
let rbAt = 0, rbCountries = null;
const RADIO_NO = new Set(['IL']); // countries whose stations are not listed
async function rb(q) {
  for (let k = 0; k < RB.length; k++) {
    const i = (rbAt + k) % RB.length;
    try { const r = await net.fetch(RB[i] + q, { headers: { 'User-Agent': RB_UA } }); if (r.ok) { rbAt = i; return await r.json(); } } catch { /* next server */ }
  }
  throw new Error('The radio directory is not reachable (are you online?)');
}
const slimStation = s => ({ state: s.state || '', id: s.stationuuid, name: String(s.name || '').trim().slice(0, 90), url: s.url_resolved || s.url, home: s.homepage, fav: s.favicon, cc: s.countrycode, country: s.country,
  tags: String(s.tags || '').split(',').map(t => t.trim()).filter(Boolean).slice(0, 4), codec: s.codec, br: s.bitrate, lat: s.geo_lat, lon: s.geo_long, votes: s.votes, clicks: s.clickcount });
// The directory's answers that World radio needs when it opens (station counts, the dots, the most listened) are kept on
// disk for a day: the page opens at once with them and they are refreshed in the background.
const RB_CACHE = () => path.join(app.getPath('userData'), 'radio-cache.json');
let rbDisk = null;
function rbCached(key, fetcher) {
  if (!rbDisk) rbDisk = readJson(RB_CACHE()) || {};
  const hit = rbDisk[key], fresh = hit && Date.now() - hit.at < 864e5;
  const load = () => { const p = fetcher().then(v => { rbDisk[key] = { at: Date.now(), v }; writeJson(RB_CACHE(), rbDisk); return v; }); rbCached.busy[key] = p.finally(() => delete rbCached.busy[key]); return p; };
  if (hit) { if (!fresh && !rbCached.busy[key]) load().catch(() => {}); return Promise.resolve(hit.v); }
  return rbCached.busy[key] || load();
}
rbCached.busy = {};
ipcMain.handle('radio:countries', async () => {
  if (!rbCountries) rbCountries = await rbCached('countries', async () => { const list = await rb('/json/countries?hidebroken=true'), o = {}; for (const c of list) if (c.iso_3166_1 && !RADIO_NO.has(c.iso_3166_1.toUpperCase())) o[c.iso_3166_1.toUpperCase()] = (o[c.iso_3166_1.toUpperCase()] || 0) + c.stationcount; return o; });
  return rbCountries;
});
ipcMain.handle('radio:search', async (_e, q = {}) => {
  const keys = Object.keys(q).filter(k => q[k] != null && q[k] !== '').sort().join(',');
  if (keys === 'geo,limit' || keys === 'limit') return rbCached('search:' + JSON.stringify(q), () => radioSearch(q)); // the two lists shown on opening
  return radioSearch(q);
});
async function radioSearch(q) {
  const p = new URLSearchParams({ hidebroken: 'true', order: q.order || 'clickcount', reverse: 'true', limit: String(Math.max(1, Math.min(+q.limit || 60, 600))) });
  if (q.cc) p.set('countrycode', String(q.cc).slice(0, 2));
  if (q.name) p.set('name', String(q.name).slice(0, 80));
  if (q.tag) p.set('tag', String(q.tag).slice(0, 40));
  if (q.geo) p.set('has_geo_info', 'true');
  if (q.lat != null && q.lon != null) { p.set('geo_lat', (+q.lat).toFixed(4)); p.set('geo_long', (+q.lon).toFixed(4)); p.set('geo_distance', String(Math.round(Math.max(2, Math.min(+q.km || 30, 200)) * 1000))); }
  const list = await rb('/json/stations/search?' + p);
  return list.filter(s => (s.url_resolved || s.url) && !RADIO_NO.has(String(s.countrycode || '').toUpperCase())).map(slimStation);
}
// City search while typing (Open-Meteo Geocoding, GeoNames data, free and keyless): the biggest cities first.
const cityCache = new Map();
ipcMain.handle('geo:city', async (_e, name) => {
  const q = String(name || '').trim().slice(0, 60); if (q.length < 2) return [];
  if (cityCache.has(q.toLowerCase())) return cityCache.get(q.toLowerCase());
  const j = await net.fetch('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: q, count: '12', language: 'en', format: 'json' }), { signal: AbortSignal.timeout(8000) }).then(r => r.json());
  const out = (j.results || []).filter(c => c.country_code && !RADIO_NO.has(c.country_code.toUpperCase()))
    .map(c => ({ name: c.name, cc: c.country_code.toUpperCase(), country: c.country || '', admin: c.admin1 || '', lat: c.latitude, lon: c.longitude, tz: c.timezone || '', pop: c.population || 0 }))
    .sort((a, b) => b.pop - a.pop).slice(0, 7);
  cityCache.set(q.toLowerCase(), out); return out;
});
// Weather and place name of a point (a station's town): Open-Meteo for the weather, OpenStreetMap (Nominatim) for the name.
const placeCache = new Map();
ipcMain.handle('weather:point', async (_e, lat, lon) => {
  const q = new URLSearchParams({ latitude: (+lat).toFixed(3), longitude: (+lon).toFixed(3), current: 'temperature_2m,weather_code,wind_speed_10m,is_day,relative_humidity_2m', daily: 'temperature_2m_max,temperature_2m_min', forecast_days: '1', timezone: 'auto' });
  const key = (+lat).toFixed(2) + ',' + (+lon).toFixed(2);
  const [wx, place] = await Promise.all([
    net.fetch('https://api.open-meteo.com/v1/forecast?' + q, { signal: AbortSignal.timeout(12000) }).then(r => r.json()).catch(() => null),
    placeCache.has(key) ? placeCache.get(key) : net.fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${(+lat).toFixed(4)}&lon=${(+lon).toFixed(4)}`, { headers: { 'User-Agent': `FullMark/${PKG.version} (desktop study app)`, 'Accept-Language': 'en' }, signal: AbortSignal.timeout(10000) })
      .then(r => r.json()).then(j => { const a = j.address || {}; const p = a.city || a.town || a.village || a.municipality || a.county || a.state || j.name || ''; placeCache.set(key, p); return p; }).catch(() => ''),
  ]);
  const c = wx && wx.current || {}, d = wx && wx.daily || {};
  return { place, tz: wx && wx.timezone, w: c.weather_code == null ? null : { t: c.temperature_2m, code: c.weather_code, wind: c.wind_speed_10m, day: !!c.is_day, hum: c.relative_humidity_2m, max: (d.temperature_2m_max || [])[0], min: (d.temperature_2m_min || [])[0] } };
});
// Current weather of every capital (Open-Meteo, free and keyless): one request per 80 cities, cached for 30 minutes.
let wxCache = { at: 0, key: '', list: null };
ipcMain.handle('weather:capitals', async (_e, pts) => {
  const key = JSON.stringify(pts).length + ':' + (pts || []).length;
  if (wxCache.list && wxCache.key === key && Date.now() - wxCache.at < 30 * 60e3) return wxCache.list;
  const parts = []; for (let i = 0; i < pts.length; i += 80) parts.push(pts.slice(i, i + 80));
  const outs = await Promise.all(parts.map(async part => { // all the requests at the same time
    const out = [];
    const q = new URLSearchParams({ latitude: part.map(p => (+p[0]).toFixed(2)).join(','), longitude: part.map(p => (+p[1]).toFixed(2)).join(','),
      current: 'temperature_2m,weather_code,wind_speed_10m,is_day,relative_humidity_2m', daily: 'temperature_2m_max,temperature_2m_min', forecast_days: '1', timezone: 'auto' });
    try {
      const r = await net.fetch('https://api.open-meteo.com/v1/forecast?' + q, { signal: AbortSignal.timeout(15000) });
      let j = await r.json(); if (!Array.isArray(j)) j = [j];
      for (const x of j) { const c = x.current || {}, d = x.daily || {}; out.push(c.weather_code == null ? null : { t: c.temperature_2m, code: c.weather_code, wind: c.wind_speed_10m, day: !!c.is_day, hum: c.relative_humidity_2m, max: (d.temperature_2m_max || [])[0], min: (d.temperature_2m_min || [])[0], time: c.time, tz: x.timezone }); }
    } catch (e) { logLine('weather', String(e)); for (let k = 0; k < part.length; k++) out.push(null); }
    return out;
  }));
  const out = outs.flat();
  if (out.some(Boolean)) wxCache = { at: Date.now(), key, list: out };
  return out;
});
ipcMain.handle('radio:click', (_e, id) => rb('/json/url/' + encodeURIComponent(String(id))).then(() => true, () => false)); // counts the listen, as the directory asks

// ─── Subject code lookup: a web search for the course code, then the facts found on the first pages ───
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const htmlText = h => String(h).replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ').replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|li|h\d)[^>]*>/gi, '\n')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&rsquo;/g, "'")
  .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n)).replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*/g, '\n').replace(/\n{2,}/g, '\n').trim();
function courseFacts(text) {
  const t = text.slice(0, 200000), f = {};
  const m1 = t.match(/(\d{1,2}(?:[.,]5)?)\s*(?:CFU|ECTS|credits?|crediti|credit hours)\b/i); if (m1) f.credits = m1[1].replace(',', '.');
  const m2 = t.match(/(?:professor|prof\.|instructor|lecturer|teacher|docente|titolare|taught by)\s*[:\-–]?\s*((?:Prof\.?\s*)?[A-ZÀ-Ý][\p{L}'’.-]+(?:\s+[A-ZÀ-Ý][\p{L}'’.-]+){1,3})/u); if (m2) f.professor = m2[1].trim();
  const m3 = t.match(/\b(?:semester|semestre|term|periodo)\b\s*[:\-–]?\s*([^\n.]{1,40})/i); if (m3) f.semester = m3[1].trim();
  const m4 = t.match(/(?:language of instruction|teaching language|language|lingua(?: di insegnamento)?)\s*[:\-–]\s*([A-Za-zÀ-ÿ]+)/i); if (m4) f.language = m4[1];
  const pick = re => { const m = t.match(re); return m ? m[2].trim().slice(0, 220) : null; };
  f.prerequisites = pick(/(prerequisites?|propedeuticit\S*|prerequisiti|requirements)\s*[:\-–]?\s*\n?([^\n]{8,220})/i);
  f.exam = pick(/(assessment|examination|exam(?:ination)? (?:format|method)|modalit\S* d'esame|modalit\S* di verifica|grading)\s*[:\-–]?\s*\n?([^\n]{8,220})/i);
  f.books = pick(/(textbooks?|required reading|reading list|testi? (?:di riferimento|consigliati|adottati)|bibliograf\S*)\s*[:\-–]?\s*\n?([^\n]{8,220})/i);
  for (const k of Object.keys(f)) if (!f[k]) delete f[k];
  // The syllabus part: lines after "contents / syllabus / programme / learning outcomes", or the start of the page.
  const lines = t.split('\n').map(l => l.trim()).filter(l => l.length > 3);
  const at = lines.findIndex(l => /^(course )?(contents?|syllabus|programm?e?|programma|topics|argomenti|learning outcomes|obiettivi|course description|descrizione)\b/i.test(l));
  const ex = (at >= 0 ? lines.slice(at, at + 40) : lines.slice(0, 40)).join('\n');
  return { facts: f, excerpt: ex.slice(0, 1800) };
}
async function pageText(url, ms = 9000) { // for the code lookup (not getText above: that one returns the text)
  const r = await net.fetch(url, { headers: { 'User-Agent': CHROME_UA, 'Accept-Language': 'en,it;q=0.8' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const type = r.headers.get('content-type') || '';
  if (!/html|text\/plain/i.test(type)) return { skip: type };
  const buf = await r.arrayBuffer();
  return { html: Buffer.from(buf.slice(0, 1.5e6)).toString('utf8') };
}
ipcMain.handle('subject:lookup', async (_e, q = {}) => {
  const code = String(q.code || '').trim().slice(0, 40), uni = String(q.uni || '').trim().slice(0, 80), name = String(q.name || '').trim().slice(0, 80);
  if (!code && !name) return { error: 'Type the subject code first.' };
  // From the most precise query to the loosest, until something is found.
  const spaced = code.replace(/[-_.]+/g, ' ');
  const queries = [...new Set([[code, uni, name].filter(Boolean).join(' '), [spaced, uni].filter(Boolean).join(' '), [spaced, name].filter(Boolean).join(' ')])].filter(Boolean);
  let results = [], query = '';
  for (const qq of queries) {
    query = qq;
    let html;
    try {
      const r = await net.fetch('https://html.duckduckgo.com/html/', { method: 'POST', headers: { 'User-Agent': CHROME_UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'q=' + encodeURIComponent(qq), signal: AbortSignal.timeout(12000) });
      html = await r.text();
    } catch (e) { return { error: 'The search needs an internet connection.' }; }
    // Each result: its link and title, then its snippet (until the next result).
    for (const block of html.split(/<div class="result results_links/).slice(1)) {
      const a = block.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/); if (!a) continue;
      if (/result--ad/.test(block.slice(0, 200))) continue; // ads
      let url = a[1].replace(/&amp;/g, '&');
      const ud = url.match(/[?&]uddg=([^&]+)/); if (ud) url = decodeURIComponent(ud[1]);
      if (url.startsWith('//')) url = 'https:' + url;
      if (!/^https?:\/\//.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue;
      const sn = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
      results.push({ url, title: htmlText(a[2]).replace(/^PDF\s+/, '').slice(0, 140), snippet: htmlText(sn ? sn[1] : '').slice(0, 300) });
      if (results.length >= 8) break;
    }
    if (results.length) break;
  }
  // Read the first pages (web pages only) for the facts.
  await Promise.all(results.slice(0, 4).map(async res => {
    try {
      const g = await pageText(res.url);
      if (g.html) { const txt = htmlText(g.html); Object.assign(res, courseFacts(txt)); const d = g.html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i); if (d) res.description = htmlText(d[1]).slice(0, 300); }
      else if (/pdf/i.test(g.skip || '')) res.pdf = true;
    } catch { /* unreachable page: keep the search result */ }
  }));
  return { query, results };
});

// ─── Your own media: playlist files and full-screen backgrounds (copied into the data folder) ───
const MEDIA_DIRS = { playlist: 'Playlist', bg: 'Custom backgrounds' };
ipcMain.handle('media:add', async (_e, kind) => {
  if (!MEDIA_DIRS[kind]) return [];
  const r = await dialog.showOpenDialog(win, {
    title: kind === 'bg' ? 'Choose a picture or a video for the background' : 'Choose music or videos for your playlist', properties: ['openFile', 'multiSelections'],
    filters: kind === 'bg' ? [{ name: 'Pictures and videos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'mov', 'm4v'] }]
      : [{ name: 'Music and videos', extensions: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'mp4', 'webm', 'mov', 'm4v'] }],
  });
  if (r.canceled) return [];
  const dir = path.join(hub, 'Media', MEDIA_DIRS[kind]); fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (const p of r.filePaths) {
    const ext = path.extname(p), base = path.basename(p, ext);
    let name = base + ext, i = 2;
    while (fs.existsSync(path.join(dir, name))) name = `${base} (${i++})${ext}`;
    try { await fs.promises.copyFile(p, path.join(dir, name)); out.push({ f: name, t: base }); } catch (e) { logLine('media add', String(e)); }
  }
  return out;
});
ipcMain.handle('media:remove', (_e, kind, name) => {
  if (!MEDIA_DIRS[kind]) return false;
  const dir = path.join(hub, 'Media', MEDIA_DIRS[kind]), f = path.resolve(dir, String(name || ''));
  if (!f.startsWith(path.resolve(dir) + path.sep)) return false;
  try { fs.unlinkSync(f); return true; } catch { return false; }
});

// ─── Requests for an AI assistant ────────────────────────────────────────
// Claude Code works directly in the data folder (it reads CLAUDE.md and the files, and edits subject.json).
// ChatGPT, Gemini and Claude: by default the app does everything (aipilot.js): it combines the files by type,
// opens the website in its own window, attaches the files, types the request, sends it and imports the answer.
// By hand (fallback): a self-contained prompt and the files for the website or desktop app. Each request gets its own folder
// "Requests/<name>/" holding the instructions as a file plus the course files (hard links, so no extra space): the
// student drags the whole folder content into the chat. The instructions then travel with the files even if the
// clipboard gets overwritten (copying the files with Ctrl C used to replace the prompt, and the AI got files
// without knowing what to do). The page imports the JSON answer as soon as it is copied.
function hasClaudeCode() { return new Promise(res => execFile(process.platform === 'win32' ? 'where' : 'which', ['claude'], err => res(!err))); }
ipcMain.handle('ai:hasClaude', () => hasClaudeCode());
// Desktop apps of the assistants, if installed. Windows: Start-menu entry (Store or classic install), a shortcut,
// or the app's URL protocol; macOS: the .app bundle.
const AI_APPS = {
  claude: { names: ['claude'], proto: 'claude', mac: 'Claude.app', web: 'https://claude.ai/new' },
  chatgpt: { names: ['chatgpt'], proto: 'chatgpt', mac: 'ChatGPT.app', web: 'https://chatgpt.com/' },
  gemini: { names: ['gemini', 'google gemini'], proto: null, mac: 'Gemini.app', web: 'https://gemini.google.com/app' },
};
const runOut = (cmd, args, ms = 9000) => new Promise(res => execFile(cmd, args, { windowsHide: true, timeout: ms, maxBuffer: 4e6 }, (err, out) => res(err ? '' : String(out))));
function findLnk(names) {
  const roots = [path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'), path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'), app.getPath('desktop')];
  const walk = (dir, depth) => {
    let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
    for (const d of list) {
      if (d.isFile() && /\.lnk$/i.test(d.name) && names.includes(d.name.slice(0, -4).trim().toLowerCase())) return path.join(dir, d.name);
      if (d.isDirectory() && depth > 0) { const f = walk(path.join(dir, d.name), depth - 1); if (f) return f; }
    }
    return null;
  };
  for (const r of roots) { const f = walk(r, 2); if (f) return f; }
  return null;
}
let aiAppsCache = null;
async function detectAiApps() {
  const out = {};
  if (process.platform === 'win32') {
    const start = (await runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ForEach-Object { $_.Name + "|" + $_.AppID }']))
      .split(/\r?\n/).map(l => { const i = l.lastIndexOf('|'); return i > 0 ? { name: l.slice(0, i).trim().toLowerCase(), id: l.slice(i + 1).trim() } : null; }).filter(Boolean);
    for (const [k, a] of Object.entries(AI_APPS)) {
      const hit = start.find(x => a.names.includes(x.name));
      if (hit) { out[k] = { how: 'appid', target: hit.id }; continue; }
      const lnk = findLnk(a.names);
      if (lnk) { out[k] = { how: 'path', target: lnk }; continue; }
      if (a.proto && ((await runOut('reg', ['query', 'HKCU\\Software\\Classes\\' + a.proto, '/v', 'URL Protocol'], 4000)) || (await runOut('reg', ['query', 'HKLM\\Software\\Classes\\' + a.proto, '/v', 'URL Protocol'], 4000))))
        out[k] = { how: 'proto', target: a.proto + '://' };
    }
  } else if (process.platform === 'darwin') {
    for (const [k, a] of Object.entries(AI_APPS)) for (const dir of ['/Applications', path.join(app.getPath('home'), 'Applications')]) {
      const f = path.join(dir, a.mac); if (fs.existsSync(f)) { out[k] = { how: 'path', target: f }; break; }
    }
  }
  return out;
}
ipcMain.handle('ai:apps', async (_e, fresh) => { if (fresh || !aiAppsCache) aiAppsCache = await detectAiApps(); return Object.fromEntries(Object.keys(aiAppsCache).map(k => [k, true])); });
async function openAiApp(k) {
  if (!aiAppsCache) aiAppsCache = await detectAiApps();
  const a = aiAppsCache[k]; if (!a) return false;
  try {
    if (a.how === 'appid') { execFile('explorer.exe', ['shell:AppsFolder\\' + a.target], { windowsHide: true }); return true; }
    if (a.how === 'path') return !(await shell.openPath(a.target));
    await shell.openExternal(a.target); return true;
  } catch (err) { logLine('ai app', k, String(err)); return false; }
}
// The website in a window of its own of the student's default browser (not a tab among theirs, which they may switch
// away from while Full Mark works in it). Chromium browsers and Firefox know --new-window / -new-window.
async function openBrowserWindow(url) {
  if (process.platform !== 'win32') return false;
  try {
    const prog = ((await runOut('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice', '/v', 'ProgId'], 4000)).match(/ProgId\s+REG_SZ\s+(\S+)/) || [])[1];
    if (!prog) return false;
    const cmd = ((await runOut('reg', ['query', `HKCR\\${prog}\\shell\\open\\command`, '/ve'], 4000)).match(/REG_SZ\s+(.+)/) || [])[1] || '';
    const exe = (cmd.match(/^\s*"([^"]+)"/) || cmd.match(/^\s*(\S+\.exe)/i) || [])[1];
    if (!exe || !fs.existsSync(exe) || /launchwinapp|openwith|rundll/i.test(exe)) return false;
    const p = spawn(exe, [/firefox/i.test(exe) ? '-new-window' : '--new-window', url], { detached: true, stdio: 'ignore' }); p.unref();
    return true;
  } catch (err) { logLine('browser window', String(err)); return false; }
}
const INSTR = '00 - Instructions for the AI.md';
const PILOT = require('./aipilot.js');
const pilots = {}, answerWaits = {};
function startPilot(name, ai, prompt, files) {
  const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };
  if (pilots[name]) pilots[name].stop();
  pilots[name] = PILOT.run({
    ai, prompt, files, hidden: !!process.env.TL_PILOT_HIDDEN,
    onStep: (step, detail) => {
      send('ai:progress', { name, step, detail });
      if (step === 'login' || step === 'error') logLine('ai pilot', name, step, detail);
      if (step === 'closed') delete pilots[name];
    },
    // The page imports the answer and says whether it was usable; without a reply in 2 minutes we keep watching.
    onAnswer: text => new Promise(res => {
      answerWaits[name] = res; send('ai:answer', { name, text });
      setTimeout(() => { if (answerWaits[name] === res) { delete answerWaits[name]; res(false); } }, 120e3);
    }),
  });
}
ipcMain.on('ai:answer-ok', (_e, r) => { const f = r && answerWaits[r.name]; if (f) { delete answerWaits[r.name]; f(!!r.ok); } });
// The student's own app or browser, driven by aidrive.js: the steps go to the page; the answer arrives through the
// clipboard (the helper presses the answer's Copy button) and the page's clipboard watcher imports it.
const DRIVE = require('./aidrive.js'), drives = {};
function startDrive(name, ai, prompt, files) {
  for (const k of Object.keys(drives)) { drives[k].stop(); delete drives[k]; } // one at a time: it uses the keyboard
  const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };
  const d = drives[name] = DRIVE.run({ ai, prompt, files, onStep: async (step, detail) => {
    send('ai:progress', { name, step, detail });
    if (['error', 'nocopy', 'closed'].includes(step)) logLine('ai drive', name, step, detail);
    if (step !== 'answer') return;
    // The chat's text, read from the page: the last JSON object in it that is not part of our own request.
    let ok = false;
    try {
      const json = DRIVE.answerJson(fs.readFileSync(detail, 'utf8'), prompt);
      if (json) ok = await new Promise(res => {
        answerWaits[name] = res; send('ai:answer', { name, text: json });
        setTimeout(() => { if (answerWaits[name] === res) { delete answerWaits[name]; res(false); } }, 120e3);
      });
    } catch (err) { logLine('ai drive answer', String(err)); }
    if (ok) { d.stop(); delete drives[name]; }
    else { logLine('ai drive', name, 'no JSON in the page text: trying the Copy buttons'); try { fs.writeFileSync(path.join(path.dirname(detail), 'go-copy'), ''); } catch { /* helper gone */ } }
  } });
  return true;
}
ipcMain.handle('ai:pilot-show', async (_e, name) => { const d = drives[name]; if (d) return d.show(); const p = pilots[name]; if (p && !p.win.isDestroyed()) { p.win.show(); p.win.focus(); return true; } return false; });
ipcMain.handle('ai:pilot-stop', (_e, name) => { const d = drives[name]; if (d) { d.stop(); delete drives[name]; } const p = pilots[name]; if (p) p.stop(); delete pilots[name]; });
ipcMain.handle('ai:request', async (_e, r) => {
  const dir = path.join(hub, 'Requests'); fs.mkdirSync(dir, { recursive: true });
  const n = new Date(), stamp = `${n.getFullYear()}${pad(n.getMonth() + 1)}${pad(n.getDate())}-${pad(n.getHours())}${pad(n.getMinutes())}`;
  const name = `${stamp}_${safe(r.subject).replace(/\s/g, '-')}`;
  const subjDir = path.join(SUBJECTS_DIR(), safe(r.folder));
  const guide = fs.readFileSync(path.join(__dirname, 'src', 'data', 'AI-GUIDE.md'), 'utf8');
  const schema = guide.slice(guide.indexOf('## The subject.json format'));
  const md = [
    `# Request: ${r.subject}`, '', `Created on ${n.toLocaleString('en-GB')} by the Full Mark app.`, '',
    `Subject folder: \`${subjDir}\``, '', `Today: ${isoDay(n)}${r.exam ? ` · exam date: ${r.exam}` : ''} · daily goal across all subjects: ${r.dailyGoal} Pomodoros of ${r.focus} min · preferred video language: ${r.lang}.`, '',
    '## Files to process', ...(r.files.length ? r.files.map(f => `- \`${f}\``) : ['- (no new files)']), '',
    r.note ? '## Notes from the student\n\n' + r.note + '\n' : '',
    r.busy ? '## Days already busy with other subjects (Pomodoros planned)\n\n' + r.busy + '\n' : '',
    r.about ? '## About the course\n\n' + String(r.about).slice(0, 4000) + '\n' : '',
  ].join('\n');
  const mdFile = path.join(dir, name + '.md');
  fs.writeFileSync(mdFile, md, 'utf8');
  let prompt, launcher = null, url = null, via = ['app', 'auto'].includes(r.via) ? r.via : 'web', folder = null, upload = [], drive = false;
  const attached = [];
  if (r.ai === 'claude-code') {
    prompt = `Process the request Requests/${name}.md following CLAUDE.md: topics, verified YouTube videos, flashcards, study plan and calendar for the new files`;
    launcher = path.join(dir, name + ' - open Claude Code.cmd');
    fs.writeFileSync(launcher, `@echo off\r\ncd /d "${hub}"\r\nclaude "${prompt}"\r\n`, 'utf8');
    shell.openPath(launcher);
  } else {
    folder = path.join(dir, name); fs.mkdirSync(folder, { recursive: true });
    const items = [];
    for (const rel of r.files) {
      const src = path.resolve(subjDir, rel); if (!src.startsWith(path.resolve(subjDir)) || !fs.existsSync(src)) continue;
      items.push({ src, rel });
    }
    let lines = [];
    { // combined by type: every PDF in one PDF, every image in one PDF, every text file in one .txt (a few attachments, not dozens)
      const b = await PILOT.bundle(items, folder, r.subject);
      upload = b.files; lines = b.lines; attached.push(...b.files.map(f => path.basename(f)));
    }
    prompt = [
      `I am a university student using the study app "Full Mark". Please turn my course material for the subject "${r.subject}" into study data for the app.`,
      '',
      !lines.length ? 'I have no files for this request: work from my notes below.'
        : 'My course files are attached to this message, combined by type. This is what each attachment contains. In "processed" and in the "f" fields of "resources" use the original paths written here, and give page numbers of the original file (not of the combined one):',
      ...lines.map(l => '- ' + l), '',
      `If you cannot see the attached files, tell me so in one sentence and wait: do not invent their content.${via === 'auto' || r.drive ? '' : ` (These instructions are also attached as "${INSTR}".)`}`, '',
      md.split('\n').slice(6).join('\n'),
      'What to do:',
      '1. Read the attached files and derive the topics, what I must know for each one ("know"), and the kind of exam question to expect ("exam").',
      `2. For each topic suggest 1 main YouTube lecture plus 1–3 alternatives in ${r.lang}. Only use videos you are sure exist; give the 11-character video IDs. The app verifies every ID and drops the wrong ones.`,
      `3. Build a day-by-day plan from ${isoDay(new Date(Date.now() + 864e5))}${r.exam ? ' until the day before the exam ' + r.exam : ''}: about ${r.dailyGoal} Pomodoros per day across all my subjects (see the busy days), lighter on Sundays, with review and practice days.`,
      '4. Add flashcards for definitions, theorems and formulas (LaTeX between $…$).',
      '5. Put every processed file path (the paths on the right above) in "processed".',
      '6. Write 1–2 mock exams in "sims" using "qs": mostly multiple-choice questions (4 options, "answer" = index of the right one) and short answers (a number or a few words, "answer" = the accepted answers), plus 1–3 written exercises ("type": "open") with a full "solution". Give each question its "points", its "topic" id and a one-line "why" that explains the right answer. The app checks the answers itself, so the answers must be exactly right.',
      '7. For each video write 2–3 follow-up questions in "followups": [videoId, question, right answer, [3 plausible wrong answers]].',
      r.note ? '8. IMPORTANT: answer my notes above (my questions or requests) in "noteReply": a clear, direct answer written to me, in the language of my note. Also apply them to the plan where they ask for it.' : '',
      'Answer with ONE JSON object only, in a ```json code block written directly in your reply (not in an artifact, a canvas or a file to download), following exactly this format. The app reads your answer automatically.', '', schema,
    ].join('\n');
    fs.writeFileSync(path.join(folder, INSTR), prompt, 'utf8');
    url = (AI_APPS[r.ai] || AI_APPS.claude).web;
    if (via === 'auto') { if (!process.env.TL_SHOT || process.env.TL_PILOT) startPilot(name, r.ai, prompt, upload); }
    else if (!process.env.TL_SHOT || process.env.TL_DRIVE) { // self-tests do not open apps, websites or folders
      if (via === 'app' && !(await openAiApp(r.ai))) via = 'web';
      if (via === 'web') { const u = process.env.TL_DRIVE_URL || url; if (!(r.drive && DRIVE.supported && await openBrowserWindow(u))) shell.openExternal(u); }
      if (r.drive && DRIVE.supported) drive = startDrive(name, r.ai, prompt, upload);
      else shell.openPath(folder); // so the files and the instructions can be dragged into the chat
    }
  }
  if (via !== 'auto') clipboard.writeText(prompt);
  return { file: mdFile, name, prompt, launcher, url, via, folder, drive, attached: folder ? [INSTR, ...attached] : [] };
});
ipcMain.handle('ai:copy', (_e, text) => { clipboard.writeText(String(text || '')); return true; });
ipcMain.handle('ai:clip', () => clipboard.readText());
// The request's files (not the instructions) on the clipboard as files: one Ctrl V in the chat attaches them all.
ipcMain.handle('ai:copy-files', async (_e, f) => {
  const p = path.resolve(String(f || '')); if (!p.startsWith(path.resolve(hub, 'Requests') + path.sep) || !fs.existsSync(p)) return 0;
  const files = fs.readdirSync(p).filter(n => n !== INSTR).map(n => path.join(p, n)).filter(x => fs.statSync(x).isFile());
  if (!files.length || process.platform !== 'win32') return 0;
  const list = files.map(x => "'" + x.replace(/'/g, "''") + "'").join(',');
  const out = await runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command',
    `Add-Type -AssemblyName System.Windows.Forms; $c = New-Object System.Collections.Specialized.StringCollection; foreach ($p in @(${list})) { [void]$c.Add($p) }; [System.Windows.Forms.Clipboard]::SetFileDropList($c); 'ok ' + $c.Count`], 15000);
  return /^ok /.test(out.trim()) ? files.length : 0;
});
ipcMain.handle('ai:folder', (_e, f) => { const p = path.resolve(String(f || '')); if (p.startsWith(path.resolve(hub, 'Requests') + path.sep)) shell.openPath(p); });

// ─── Notch ───────────────────────────────────────────────────────────────
// The notch window is transparent and larger than the pill (which grows on hover). The pill is docked to an edge of the
// screen (top, bottom, left, right; top centre by default) or floats freely ('free'). notch.json keeps the side and the
// pill's centre (along the edge when docked). Drag the pill to move it: dropped near an edge, it docks to that edge.
const NW = 640, NH = 210, NPILL = { closed: [400, 46], open: [600, 178] }, NSNAP = 60;
let notchPos = null, notchDrag = null;
const NOTCHPOS = () => path.join(app.getPath('userData'), 'notch.json');
const nClamp = (v, a, b) => Math.max(a, Math.min(b, v));
function notchHome() { const wa = screen.getPrimaryDisplay().workArea; return { side: 'top', x: wa.x + wa.width / 2, y: wa.y }; }
function notchLoad() {
  try {
    const j = JSON.parse(fs.readFileSync(NOTCHPOS(), 'utf8'));
    if (['top', 'bottom', 'left', 'right', 'free'].includes(j.side) && Number.isFinite(j.x) && Number.isFinite(j.y)
      && screen.getAllDisplays().some(d => j.x >= d.bounds.x && j.x <= d.bounds.x + d.bounds.width && j.y >= d.bounds.y && j.y <= d.bounds.y + d.bounds.height)) return j;
  } catch { /* first time */ }
  return notchHome();
}
// Where the pill is inside the window (open or closed size).
function notchPillRect(open) {
  const [w, h] = open ? NPILL.open : NPILL.closed, s = notchPos.side;
  return { x: s === 'left' ? 0 : s === 'right' ? NW - w : (NW - w) / 2, y: s === 'top' ? 0 : s === 'bottom' ? NH - h : (NH - h) / 2, w, h };
}
function notchBounds() {
  const p = notchPos, wa = screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).workArea;
  const x = p.side === 'left' ? wa.x : p.side === 'right' ? wa.x + wa.width - NW : p.x - NW / 2;
  const y = p.side === 'top' ? wa.y : p.side === 'bottom' ? wa.y + wa.height - NH : p.y - NH / 2;
  return { x: Math.round(x), y: Math.round(y), width: NW, height: NH };
}
function notchPlace() { if (!notch || notch.isDestroyed()) return; notch.setBounds(notchBounds()); notch.webContents.send('notch:side', notchPos.side); }
// Dropped: dock to the nearest edge if the pill is close to it (or past it), otherwise stay free inside the screen.
function notchDrop() {
  const { x, y } = notchPos, wa = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea, [w, h] = NPILL.closed;
  const dist = { top: y - h / 2 - wa.y, bottom: wa.y + wa.height - y - h / 2, left: x - w / 2 - wa.x, right: wa.x + wa.width - x - w / 2 };
  let side = Object.keys(dist).reduce((a, b) => (dist[a] <= dist[b] ? a : b));
  if (dist[side] > NSNAP) side = 'free';
  const cx = wa.x + wa.width / 2, cy = wa.y + wa.height / 2;
  if (side === 'top' || side === 'bottom') { let nx = nClamp(x, wa.x + NPILL.open[0] / 2, wa.x + wa.width - NPILL.open[0] / 2); if (Math.abs(nx - cx) < 120) nx = cx; notchPos = { side, x: nx, y: side === 'top' ? wa.y : wa.y + wa.height }; }
  else if (side === 'left' || side === 'right') { let ny = nClamp(y, wa.y + NH / 2, wa.y + wa.height - NH / 2); if (Math.abs(ny - cy) < 100) ny = cy; notchPos = { side, x: side === 'left' ? wa.x : wa.x + wa.width, y: ny }; }
  else notchPos = { side, x: nClamp(x, wa.x + w / 2, wa.x + wa.width - w / 2), y: nClamp(y, wa.y + h / 2, wa.y + wa.height - h / 2) };
  try { fs.writeFileSync(NOTCHPOS(), JSON.stringify({ side: notchPos.side, x: Math.round(notchPos.x), y: Math.round(notchPos.y) })); } catch { /* ignore */ }
  notchPlace();
}
ipcMain.on('notch:down', e => {
  if (!notch || notch.isDestroyed() || e.sender !== notch.webContents) return;
  const b = notch.getBounds(), r = notchPillRect(false), c = screen.getCursorScreenPoint();
  notchPos = { side: 'free', x: b.x + r.x + r.w / 2, y: b.y + r.y + r.h / 2 };
  notchDrag = { x0: notchPos.x, y0: notchPos.y, mx: c.x, my: c.y };
  notchPlace(); notchOver = true; notch.setIgnoreMouseEvents(false);
});
ipcMain.on('notch:up', e => { if (!notchDrag || !notch || notch.isDestroyed() || e.sender !== notch.webContents) return; notchDrag = null; notchDrop(); });
function notchReset() { try { fs.unlinkSync(NOTCHPOS()); } catch { /* none saved */ } notchPos = notchHome(); notchPlace(); }
function showNotch() {
  notchPos = notchLoad();
  if (!notch || notch.isDestroyed()) {
    const nb = notchBounds();
    notch = new BrowserWindow({ ...nb, frame: false, transparent: true, resizable: false, movable: false,
      alwaysOnTop: true, skipTaskbar: true, show: false, hasShadow: false, fullscreenable: false, minimizable: false, maximizable: false,
      webPreferences: { preload: OV_PRELOAD, contextIsolation: true, backgroundThrottling: false } });
    notch.setAlwaysOnTop(true, 'screen-saver');
    notch.setIgnoreMouseEvents(true, { forward: true });
    notch.loadFile(path.join(__dirname, 'src', 'notch.html'), { query: { lang: 'en' } });
    notch.webContents.once('did-finish-load', () => { notch.webContents.send('notch:side', notchPos.side); notch.webContents.send('status', status); notchGlassSend(); notch.showInactive(); notchTrack(); });
  } else { notchPlace(); notch.webContents.send('status', status); notch.showInactive(); notchTrack(); }
}
function hideNotch() { notchDrag = null; if (notch && !notch.isDestroyed()) notch.hide(); notchHover(false); dock.hide(); }
// On Windows the forwarded mouse events of a click-through window stop arriving once another app has
// focus, so the notch never "heard" the pointer. Poll the cursor instead and switch click-through on/off.
let notchPoll = null, notchOver = false;
function notchHover(over) {
  if (over === notchOver) return; notchOver = over;
  if (notch && !notch.isDestroyed()) { notch.setIgnoreMouseEvents(!over, { forward: true }); notch.webContents.send('notch:hover', over); }
}
function notchTrack() {
  clearInterval(notchPoll);
  notchPoll = setInterval(() => {
    if (!notch || notch.isDestroyed() || !notch.isVisible()) { clearInterval(notchPoll); notchPoll = null; notchOver = false; return; }
    const p = screen.getCursorScreenPoint();
    if (notchDrag) { notchPos = { side: 'free', x: notchDrag.x0 + p.x - notchDrag.mx, y: notchDrag.y0 + p.y - notchDrag.my }; notch.setBounds(notchBounds()); return; }
    const b = notch.getBounds(), r = notchPillRect(notchOver), m = 3; // the pill (open while the pointer is on it), with a small margin
    notchHover(p.x >= b.x + r.x - m && p.x <= b.x + r.x + r.w + m && p.y >= b.y + r.y - m && p.y <= b.y + r.y + r.h + m);
  }, 50);
}
function restoreMain() { if (!win) return; const was = win.isVisible() && !win.isMinimized(); win.show(); if (win.isMinimized()) win.restore(); win.focus(); hideNotch(); if (!was && !STORE) UPD.onShow(); }
ipcMain.on('notch:mouse', (_e, ignore) => notchHover(!ignore));
const overlayCmd = c => {
  if (c === 'open') return restoreMain();
  // The notch's own buttons: almost transparent on/off, turn into the bubble, hide it (the page saves the choice in Settings).
  if (c === 'glass') { prefs.notchGlass = !prefs.notchGlass; notchGlassSend(); if (win) win.webContents.send('cmd', 'notch-glass:' + (prefs.notchGlass ? 1 : 0)); return; }
  if (c === 'to-bubble') return setOverlayStyle('bubble');
  if (c === 'to-notch') return setOverlayStyle('notch');
  if (c === 'to-hide') return setOverlayStyle('off');
  if (win) win.webContents.send('cmd', c);
};
function notchGlassSend() { if (notch && !notch.isDestroyed()) notch.webContents.send('notch:glass', !!prefs.notchGlass); dock.glass(!!prefs.notchGlass); }
ipcMain.on('notch:cmd', (_e, c) => overlayCmd(c));
// What appears while the window is minimised: 'notch' (top centre), 'bubble' (right edge) or 'off' (taskbar only).
const overlayStyle = () => prefs.notchStyle === 'off' || prefs.notch === false ? 'off' : prefs.notchStyle === 'bubble' ? 'bubble' : 'notch';
function showOverlay() { if (overlayStyle() === 'bubble') { if (notch && !notch.isDestroyed()) notch.hide(); notchHover(false); dock.show(); } else { dock.hide(); showNotch(); } }
function setOverlayStyle(st) {
  prefs.notchStyle = st; prefs.notch = st !== 'off';
  if (win) win.webContents.send('cmd', 'notch-style:' + st); // the page saves it in Settings
  if (st === 'off') { hideNotch(); if (win) { win.show(); win.minimize(); } } else showOverlay();
}
function overlayMenu(w) {
  const st = overlayStyle();
  Menu.buildFromTemplate([{ label: 'Open Full Mark', click: restoreMain }, { label: 'Focus mode (full screen)', click: () => { restoreMain(); win.webContents.send('cmd', 'zen'); } },
    { type: 'separator' },
    { label: 'Dynamic notch at the top', type: 'radio', checked: st === 'notch', click: () => setOverlayStyle('notch') },
    { label: 'Bubble on the right edge', type: 'radio', checked: st === 'bubble', click: () => setOverlayStyle('bubble') },
    { label: 'Hide it (minimise to the taskbar)', click: () => setOverlayStyle('off') },
    ...(st !== 'off' ? [{ label: st === 'notch' ? 'Almost transparent notch' : 'Almost transparent bubble', type: 'checkbox', checked: !!prefs.notchGlass, click: () => overlayCmd('glass') }] : []),
    ...(st === 'notch' ? [{ label: 'Move the notch back to the top centre', click: notchReset }] : []),
    ...(st === 'bubble' ? [{ label: 'Move the bubble back to the right edge', click: () => dock.home() }] : []),
    { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]).popup({ window: w });
}
ipcMain.on('notch:menu', () => overlayMenu(notch));
const dock = createDock({ preload: OV_PRELOAD, html: path.join(__dirname, 'src', 'bubble.html'), lang: 'en', onCmd: overlayCmd, onMenu: overlayMenu, theme: () => prefs.theme });

// ─── Popups ──────────────────────────────────────────────────────────────
let popState = { q: {}, fired: {}, history: [], lastAdhkar: 0, lastHoliday: '', n: 0 };
try { popState = { ...popState, ...JSON.parse(fs.readFileSync(POPSTATE(), 'utf8')) }; } catch { /* first run */ }
const savePop = () => { try { fs.writeFileSync(POPSTATE(), JSON.stringify(popState)); } catch { /* ignore */ } };
function popTitle(m) { return m.type === 'dhikr' ? m.item.title : m.type === 'verse' ? `${m.item.surah.tr} ${m.item.ref}` : m.name; }
function showPopup(m) {
  if (!m) return;
  m = { ...m, theme: prefs.theme, city: prefs.location ? prefs.location.name : '', id: Date.now() };
  popState.history.unshift({ at: Date.now(), type: m.type, title: popTitle(m), ref: m.type === 'dhikr' ? m.item.id : m.type === 'verse' ? m.item.ref : null });
  popState.history = popState.history.slice(0, 40); savePop();
  if (win) win.webContents.send('popup:history', popState.history);
  if (notch && !notch.isDestroyed() && notch.isVisible()) notch.webContents.send('pulse');
  dock.pulse();
  if (!pop || pop.isDestroyed()) {
    pop = new BrowserWindow({ width: 440, height: 300, frame: false, transparent: true, resizable: false, closable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
      hasShadow: false, fullscreenable: false, minimizable: false, maximizable: false, webPreferences: { preload: OV_PRELOAD, contextIsolation: true } });
    pop.setAlwaysOnTop(true, 'screen-saver');
    pop.loadFile(path.join(__dirname, 'src', 'popup.html'));
    pop.webContents.once('did-finish-load', () => pop.webContents.send('pop:show', m));
  } else pop.webContents.send('pop:show', m);
}
ipcMain.on('pop:size', (_e, h) => {
  if (!pop || pop.isDestroyed()) return;
  const wa = screen.getPrimaryDisplay().workArea, W = 440, H = Math.min(h, wa.height - 20);
  pop.setBounds({ x: wa.x + wa.width - W - 6, y: wa.y + wa.height - H - 6, width: W, height: H });
  if (!pop.isVisible()) pop.showInactive();
});
ipcMain.on('pop:close', () => { if (pop && !pop.isDestroyed()) pop.hide(); });
ipcMain.on('pop:snooze', (_e, m) => setTimeout(() => showPopup(m), 5 * 60000));

// ─── Updates (updater.js) ────────────────────────────────────────────────
const UPD = require('./updater.js')({ getPrefs: () => prefs, showPopup: m => showPopup(m), send: (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); }, repo: REPO, log: logLine });
ipcMain.on('pop:act', (_e, a) => UPD.act(a));
ipcMain.handle('update:check', () => UPD.check(true));
ipcMain.handle('update:status', () => UPD.status());
ipcMain.handle('update:act', (_e, a) => UPD.act(a));

// Next item of a shuffled queue: nothing repeats until everything has been shown.
function nextOf(kind, ids) {
  let q = (popState.q[kind] || []).filter(id => ids.includes(id));
  if (!q.length) { q = ids.slice(); for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; } }
  const id = q.shift(); popState.q[kind] = q; savePop(); return id;
}
function makeVerse(now) {
  if (!OFF.verses.length) return null;
  const d = isoDay(now), hol = OFF.prayer ? ISL.today(OFF.prayer, d, prefs.hijriOffset).hol : null;
  let tag = null;
  if (hol && hol.kind === 'ramadan' && Math.random() < 0.35) tag = 'ramadan';
  else if (now.getDay() === 5 && Math.random() < 0.25) tag = 'friday';
  let pool = tag ? OFF.verses.filter(v => v.tag === tag) : OFF.verses; if (!pool.length) pool = OFF.verses;
  const ref = nextOf(tag ? 'verse-' + tag : 'verse', pool.map(v => v.ref));
  return { type: 'verse', item: OFF.verses.find(v => v.ref === ref) };
}
function makeDhikr(now, force) {
  const d = isoDay(now), r = OFF.prayer && OFF.prayer.days[d];
  // Morning adhkar from Fajr until ʿAsr, evening adhkar from ʿAsr until the next Fajr.
  let when = force || (r ? (now >= ISL.at(d, r.fajr) && now < ISL.at(d, r.asr) ? 'morning' : 'evening') : (now.getHours() >= 4 && now.getHours() < 15 ? 'morning' : 'evening'));
  // The everyday duʿāʾ (when: 'dua') take turns with the adhkar of the moment: every other popup.
  if (!force && prefs.duas !== false && OFF.adhkar.some(a => a.when === 'dua') && (popState.n || 0) % 2 === 1) when = 'dua';
  const list = OFF.adhkar.filter(a => a.when === when);
  if (!list.length) return null;
  const id = nextOf('dhikr-' + when, list.map(a => a.id));
  const item = list.find(a => a.id === id);
  return { type: 'dhikr', item, img: pathToFileURL(path.join(hub, 'Offline', item.img)).href };
}
// Two adhkar, then one verse (or only one of the two kinds if the other is turned off).
function dhikrOrVerse(now = new Date()) {
  popState.n = (popState.n || 0) + 1;
  const verseTurn = prefs.verses && OFF.verses.length && (!prefs.adhkar || !OFF.adhkar.length || popState.n % 3 === 0);
  return verseTurn ? makeVerse(now) : prefs.adhkar ? makeDhikr(now) : null;
}
function scheduleReminders() {
  schedTick();
  const now = new Date();
  if (!prefs.sayingReminders || !status.pomo || status.sim || (status.pomo.running && status.pomo.mode === 'focus')) return;
  if (!DailySayings.reminderDue(now) || (pop && !pop.isDestroyed() && pop.isVisible()) || now - (popState.history[0]?.at || 0) < 60000) return;
  const saying = DailySayings.current(now, prefs.islamic);
  if (popState.lastSayingSlot === saying.slot) return;
  popState.lastSayingSlot = saying.slot;
  showPopup({ type: 'saying', ...saying });
}
function schedTick() {
  if (!prefs.islamic || !hub) return;
  const now = new Date(), d = isoDay(now), P = OFF.prayer;
  const busy = prefs.dndSim && status.sim;
  if (P && P.days[d]) {
    const r = P.days[d], today = ISL.today(P, d, prefs.hijriOffset);
    if (!popState.fired[d]) popState.fired = { [d]: [] };
    const fired = popState.fired[d];
    if (prefs.prayerPopups) for (const p of ISL.PRAYERS) {
      if (p.k === 'fajr' || p.k === 'sunrise' || !prefs.prayers[p.k]) continue;
      const t = ISL.at(d, r[p.k]);
      if (now >= t && now - t < 10 * 60000 && !fired.includes(p.k)) {
        fired.push(p.k); savePop();
        const nx = ISL.next(P, new Date(t.getTime() + 60000));
        const jum = p.k === 'dhuhr' && now.getDay() === 5;
        showPopup({ type: 'prayer', key: p.k, name: jum ? 'Jumuʿa' : p.name, ar: jum ? 'الجمعة' : p.ar, hhmm: r[p.k], next: nx && { name: nx.name, hhmm: nx.hhmm },
          hijri: today.text, ramadan: !!(today.hol && today.hol.kind === 'ramadan'), sound: prefs.prayerSound });
        return;
      }
    }
    if (prefs.holidayPopups && today.hol && popState.lastHoliday !== d && now.getHours() >= 7 && !busy) {
      const h = today.hol; popState.lastHoliday = d; savePop();
      const title = h.kind === 'ramadan' ? (h.day === 1 ? 'Ramaḍān mubārak!' : `Ramaḍān · day ${h.day}${h.last10 ? ' · the last ten nights' : ''}`) : h.kind === 'eid' ? 'ʿĪd mubārak!' : 'A special day';
      showPopup({ type: 'holiday', kind: h.kind, name: h.name, title, hijri: today.text, blurb: ISL.BLURB[h.id] + (h.kind === 'ramadan' ? ` Suḥūr until ${r.fajr}, ifṭār at ${r.maghrib}.` : '') });
      return;
    }
  }
  const every = Math.max(1, prefs.adhkarEvery || 10) * 60000;
  if ((prefs.adhkar || prefs.verses) && (OFF.adhkar.length || OFF.verses.length) && !busy) {
    if (!popState.lastAdhkar || popState.lastAdhkar > Date.now()) popState.lastAdhkar = Date.now() - every + 2 * 60000; // first one ~2 min after start
    if (Date.now() - popState.lastAdhkar >= every) { popState.lastAdhkar = Date.now(); savePop(); showPopup(dhikrOrVerse(now)); }
  }
}
function testPopup(kind, now = new Date()) {
  if (kind === 'keep') return; // self-test: capture the popup that is already showing
  const P = OFF.prayer;
  if (kind === 'prayer') {
    const n = (P && ISL.next(P, now)) || { k: 'asr', name: 'ʿAsr', ar: 'العصر', hhmm: '14:22' };
    const nx = P && ISL.next(P, new Date((n.at || now).getTime() + 60000));
    showPopup({ type: 'prayer', key: n.k, name: n.name, ar: n.ar, hhmm: n.hhmm, next: nx && { name: nx.name, hhmm: nx.hhmm }, hijri: P ? ISL.today(P, isoDay(now), prefs.hijriOffset).text : '', sound: prefs.prayerSound });
  } else if (kind === 'verse') showPopup(makeVerse(now));
  else if (kind === 'morning' || kind === 'evening' || kind === 'dua') showPopup(makeDhikr(now, kind));
  else if (kind === 'dhikr') showPopup(makeDhikr(now));
  else if (kind === 'eid') showPopup({ type: 'holiday', kind: 'eid', name: 'ʿĪd al-Fiṭr', title: 'ʿĪd mubārak!', hijri: '1 Shawwāl 1448 AH', blurb: ISL.BLURB.fitr });
  else showPopup({ type: 'holiday', kind: 'ramadan', name: 'Ramaḍān', title: 'Ramaḍān mubārak!', hijri: '1 Ramaḍān 1448 AH', blurb: ISL.BLURB.ramadan + ' Suḥūr until 05:49, ifṭār at 17:36.' });
}
ipcMain.handle('popup:test', (_e, kind) => testPopup(kind));
ipcMain.handle('popup:history', () => popState.history);

// ─── Self-test: TL_SHOT=<dir> electron . → screenshots, then quit ────────
// TL_VIEWS=name[=urlencoded js],… ; "@wait-<ms>", "@notch…[=js]" captures the notch, "@pop-<kind>[=theme]" a popup.
if (process.env.TL_SHOT) app.whenReady().then(async () => {
  const dir = process.env.TL_SHOT; fs.mkdirSync(dir, { recursive: true });
  win.setBounds({ width: 1440, height: 900 });
  win.webContents.on('console-message', (e, lvl, msg, line, src) => { if (lvl >= 2) console.log('[renderer]', msg, src + ':' + line); });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(3500);
  for (const v of (process.env.TL_VIEWS || 'today').split(',')) {
    const [name, js] = v.split('=');
    if (name.startsWith('@wait-')) { await wait(+name.slice(6)); continue; }
    if (name.startsWith('@notch')) {
      showNotch(); await wait(1200);
      if (js) await notch.webContents.executeJavaScript(decodeURIComponent(js));
      await wait(1000);
      fs.writeFileSync(path.join(dir, name.slice(1) + '.png'), (await notch.webContents.capturePage()).toPNG()); hideNotch(); continue;
    }
    if (name.startsWith('@bubble')) {
      dock.show(); await wait(2000);
      if (js) await dock.win().webContents.executeJavaScript(decodeURIComponent(js));
      await wait(900);
      fs.writeFileSync(path.join(dir, name.slice(1) + '.png'), (await dock.win().webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(dir, name.slice(1) + '-tint.json'), JSON.stringify(await dock.tint(), null, 1)); dock.hide(); continue;
    }
    if (name.startsWith('@pop')) {
      if (js) prefs.theme = decodeURIComponent(js);
      testPopup(name.split('-')[1]);
      await wait(2200);
      fs.writeFileSync(path.join(dir, name.slice(1) + '.png'), (await pop.webContents.capturePage()).toPNG()); pop.hide(); continue;
    }
    try { await win.webContents.executeJavaScript(js ? decodeURIComponent(js) : `go('${name}')`); } catch (err) { console.log('[shot]', name, err.message); }
    await wait(1600);
    fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG());
  }
  app.quit();
});
