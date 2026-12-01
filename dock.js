// dock.js: the "bubble", a glass squircle at the right edge of the screen that can replace the notch
// while the main window is minimised (like the iPhone's AssistiveTouch). Its colour follows the desktop:
// the wallpaper (sampled where the bubble sits, plus its most vivid colour), the system accent colour
// and light/dark mode. Drag it up or down; hover for the controls; click to reopen the app.
const { BrowserWindow, screen, nativeImage, nativeTheme, systemPreferences, app } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

const W = 420, H = 300, B = 76, M = 14;          // window, bubble size, gap from the screen edge
const PW = 300, PH = 188;                         // the panel that opens on hover
const BX = W - M - B / 2, BY = H / 2;             // bubble centre inside the window

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hex = c => '#' + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
function hsl(c) {
  const [r, g, b] = c.map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function fromHsl([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

// ─── Desktop colours ─────────────────────────────────────────────────────
function wallpaperPath() {
  return new Promise(res => {
    if (process.platform !== 'win32') return res(null);
    const cached = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
    execFile('reg', ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'], { windowsHide: true, timeout: 4000 }, (err, out) => {
      const m = !err && String(out).match(/WallPaper\s+REG_SZ\s+(.+)/i), p = m && m[1].trim();
      res(p && fs.existsSync(p) ? p : fs.existsSync(cached) ? cached : null);
    });
  });
}
function loadImage(file) {
  let img = nativeImage.createFromPath(file);
  if (img.isEmpty()) try { img = nativeImage.createFromBuffer(fs.readFileSync(file)); } catch { /* unreadable */ }
  return img.isEmpty() ? null : img;
}
// Average colour of the right-middle strip (behind the bubble) and the most vivid colour family overall.
function sample(img) {
  const s = img.resize({ width: 48, quality: 'good' }), { width: w, height: h } = s.getSize(), px = s.toBitmap(); // BGRA
  const side = [0, 0, 0, 0], all = [0, 0, 0, 0], bins = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, c = [px[i + 2], px[i + 1], px[i]], [hu, sa, li] = hsl(c);
    all[0] += c[0]; all[1] += c[1]; all[2] += c[2]; all[3]++;
    if (x >= w * 0.72 && y >= h * 0.25 && y <= h * 0.75) { side[0] += c[0]; side[1] += c[1]; side[2] += c[2]; side[3]++; }
    const wgt = sa * (1 - Math.abs(li - 0.5) * 1.6); // saturated mid-tones count, greys and near-black/white do not
    if (wgt > 0.08) { const b = bins[Math.floor(hu / 30) % 12]; b[0] += c[0] * wgt; b[1] += c[1] * wgt; b[2] += c[2] * wgt; b[3] += wgt; }
  }
  const avg = a => a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : null;
  const best = bins.reduce((a, b) => (b[3] > a[3] ? b : a));
  return { side: avg(side), all: avg(all), vivid: best[3] > all[3] * 0.02 ? avg(best) : null };
}
async function desktopTint() {
  let accent = null;
  try { const a = systemPreferences.getAccentColor && systemPreferences.getAccentColor(); if (a && /^[0-9a-f]{6}/i.test(a)) accent = [0, 2, 4].map(i => parseInt(a.slice(i, i + 2), 16)); } catch { /* not supported */ }
  let wp = null;
  try { const f = await wallpaperPath(); const img = f && loadImage(f); if (img) wp = sample(img); } catch { /* no wallpaper */ }
  const darkOS = nativeTheme.shouldUseDarkColors;
  // Base hue: the wallpaper's vivid colour, nudged toward the accent colour; fall back to whichever exists.
  let base = wp && wp.vivid ? (accent ? mix(wp.vivid, accent, 0.3) : wp.vivid) : accent || (wp && wp.all) || [110, 120, 150];
  const behind = (wp && (wp.side || wp.all)) || (darkOS ? [30, 30, 36] : [225, 225, 232]);
  const darkBg = lum(behind) < 0.32;
  // Keep the glass rich but readable: limit lightness, lift saturation a little.
  let [h, s, l] = hsl(base);
  s = clamp(s * 1.1 + 0.08, 0.28, 0.85); l = clamp(l, darkBg ? 0.36 : 0.42, darkBg ? 0.58 : 0.62);
  base = fromHsl([h, s, l]);
  const deep = fromHsl([h, clamp(s, 0.25, 0.8), clamp(l - 0.26, 0.1, 0.34)]);
  const light = fromHsl([(h + 18) % 360, clamp(s * 0.9, 0.2, 0.9), clamp(l + 0.2, 0.55, 0.86)]);
  const glow = fromHsl([h, clamp(s + 0.1, 0.3, 1), 0.55]);
  return { tint: hex(base), deep: hex(deep), light: hex(light), glow: hex(glow), behind: hex(behind), dark: darkBg, os: darkOS ? 'dark' : 'light', accent: accent && hex(accent) };
}

// ─── The bubble window ───────────────────────────────────────────────────
module.exports = function createDock({ preload, html, lang = 'en', onCmd, onMenu, onPos, theme = () => 'dark' }) {
  let sentTheme = null;
  const sendTheme = () => { const t = theme() === 'light' ? 'light' : 'dark'; if (t !== sentTheme && w && !w.isDestroyed()) { sentTheme = t; w.webContents.send('dock:theme', t); } };
  let w = null, poll = null, over = false, open = false, drag = null, tint = null, tintAt = 0, status = {};
  const POS = () => path.join(app.getPath('userData'), 'bubble.json');
  const getF = () => { try { return clamp(+JSON.parse(fs.readFileSync(POS(), 'utf8')).f || 0.5, 0, 1); } catch { return 0.5; } };
  const setF = f => { try { fs.writeFileSync(POS(), JSON.stringify({ f })); } catch { /* ignore */ } if (onPos) onPos(f); };
  const area = () => screen.getPrimaryDisplay().workArea;
  function place(f) {
    const wa = area(), lo = wa.y + H / 2, hi = wa.y + wa.height - H / 2;
    const cy = clamp(wa.y + wa.height * f, lo, Math.max(lo, hi));
    w.setBounds({ x: wa.x + wa.width - W, y: Math.round(cy - H / 2), width: W, height: H });
  }
  async function refreshTint(force) {
    if (!force && tint && Date.now() - tintAt < 120e3) return;
    try { tint = await desktopTint(); tintAt = Date.now(); } catch { /* keep the old one */ }
    if (w && !w.isDestroyed() && tint) w.webContents.send('dock:tint', tint);
  }
  function setOver(o) {
    if (o === over) return; over = o;
    if (w && !w.isDestroyed()) w.setIgnoreMouseEvents(!o, { forward: true });
  }
  function setOpen(o) { if (o === open) return; open = o; if (w && !w.isDestroyed()) w.webContents.send('dock:open', o); }
  function track() {
    clearInterval(poll);
    let enterAt = 0;
    poll = setInterval(() => {
      if (!w || w.isDestroyed() || !w.isVisible()) { clearInterval(poll); poll = null; over = false; open = false; return; }
      const p = screen.getCursorScreenPoint(), b = w.getBounds(), x = p.x - b.x, y = p.y - b.y;
      if (drag) { const wa = area(); place((drag.cy0 + (p.y - drag.y0) - wa.y) / wa.height); return; }
      const onBubble = Math.abs(x - BX) <= B / 2 + 3 && Math.abs(y - BY) <= B / 2 + 3;
      const onPanel = open && x >= W - M - B - 14 - PW && x <= W && y >= BY - PH / 2 - 4 && y <= BY + PH / 2 + 4;
      setOver(onBubble || onPanel);
      if (onBubble && !open) { enterAt ||= Date.now(); if (Date.now() - enterAt > 260) setOpen(true); } else if (!onBubble) enterAt = 0;
      if (!onBubble && !onPanel) setOpen(false);
    }, 40);
  }
  function show() {
    if (!w || w.isDestroyed()) {
      w = new BrowserWindow({ width: W, height: H, frame: false, transparent: true, resizable: false, movable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
        hasShadow: false, fullscreenable: false, minimizable: false, maximizable: false,
        webPreferences: { preload, contextIsolation: true, backgroundThrottling: false } });
      w.setAlwaysOnTop(true, 'screen-saver');
      w.setIgnoreMouseEvents(true, { forward: true });
      place(getF());
      sentTheme = null; w.loadFile(html, { query: { lang } });
      w.webContents.once('did-finish-load', async () => { sendTheme(); w.webContents.send('status', status); await refreshTint(true); w.showInactive(); track(); });
    } else { place(getF()); sendTheme(); w.webContents.send('status', status); w.showInactive(); track(); refreshTint(false); }
  }
  function hide() { if (w && !w.isDestroyed()) w.hide(); setOver(false); open = false; drag = null; }
  const visible = () => !!(w && !w.isDestroyed() && w.isVisible());
  const from = e => w && !w.isDestroyed() && e.sender === w.webContents;
  const { ipcMain } = require('electron');
  ipcMain.on('dock:down', e => { if (!from(e)) return; const b = w.getBounds(); drag = { y0: screen.getCursorScreenPoint().y, cy0: b.y + H / 2, moved: false }; setOpen(false); });
  ipcMain.on('dock:up', (e, moved) => {
    if (!from(e) || !drag) return;
    const b = w.getBounds(), wa = area(); drag = null;
    if (moved) setF((b.y + H / 2 - wa.y) / wa.height); else onCmd('open');
  });
  ipcMain.on('dock:cmd', (e, c) => { if (from(e)) onCmd(c); });
  ipcMain.on('dock:menu', e => { if (from(e)) onMenu(w); });
  nativeTheme.on('updated', () => refreshTint(true));
  try { systemPreferences.on('accent-color-changed', () => refreshTint(true)); } catch { /* macOS / Linux */ }
  setInterval(() => { if (visible()) refreshTint(true); }, 5 * 60e3);
  return {
    show, hide, visible,
    status(s) { status = s; if (visible()) { sendTheme(); w.webContents.send('status', s); } },
    pulse() { if (visible()) w.webContents.send('pulse'); },
    win: () => w,
    destroy() { if (w && !w.isDestroyed()) w.destroy(); },
    tint: () => desktopTint(),
  };
};
