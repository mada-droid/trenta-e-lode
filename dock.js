// dock.js: the "bubble", a glass squircle at the right edge of the screen that can replace the notch
// while the main window is minimised (like the iPhone's AssistiveTouch). Its colour follows the desktop:
// the wallpaper (sampled where the bubble sits, plus its most vivid colour), the system accent colour
// and light/dark mode. Drag it anywhere on the screen; hover for the controls; click to reopen the app.
const { BrowserWindow, screen, nativeImage, nativeTheme, systemPreferences, app } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

const W = 460, H = 320, B = 88, M = 14;          // window, bubble size, gap from the screen edge
const PW = 322, PH = 222;                         // the panel that opens on hover (it sits 16 px from the bubble)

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
// Average colour of the area around the bubble (fx, fy: its place on the screen, 0–1) and the most vivid colour family overall.
function sample(img, pos) {
  const fx = pos ? pos.fx : 0.94, fy = pos ? pos.fy : 0.5;
  const s = img.resize({ width: 48, quality: 'good' }), { width: w, height: h } = s.getSize(), px = s.toBitmap(); // BGRA
  const side = [0, 0, 0, 0], all = [0, 0, 0, 0], bins = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, c = [px[i + 2], px[i + 1], px[i]], [hu, sa, li] = hsl(c);
    all[0] += c[0]; all[1] += c[1]; all[2] += c[2]; all[3]++;
    if (Math.abs(x / w - fx) <= 0.14 && Math.abs(y / h - fy) <= 0.2) { side[0] += c[0]; side[1] += c[1]; side[2] += c[2]; side[3]++; }
    const wgt = sa * (1 - Math.abs(li - 0.5) * 1.6); // saturated mid-tones count, greys and near-black/white do not
    if (wgt > 0.08) { const b = bins[Math.floor(hu / 30) % 12]; b[0] += c[0] * wgt; b[1] += c[1] * wgt; b[2] += c[2] * wgt; b[3] += wgt; }
  }
  const avg = a => a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : null;
  const best = bins.reduce((a, b) => (b[3] > a[3] ? b : a));
  return { side: avg(side), all: avg(all), vivid: best[3] > all[3] * 0.02 ? avg(best) : null };
}
async function desktopTint(pos) {
  let accent = null;
  try { const a = systemPreferences.getAccentColor && systemPreferences.getAccentColor(); if (a && /^[0-9a-f]{6}/i.test(a)) accent = [0, 2, 4].map(i => parseInt(a.slice(i, i + 2), 16)); } catch { /* not supported */ }
  let wp = null;
  try { const f = await wallpaperPath(); const img = f && loadImage(f); if (img) wp = sample(img, pos); } catch { /* no wallpaper */ }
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
// The bubble can sit anywhere on any screen. The window around it is placed so the panel opens toward the
// middle of the screen: to the left of the bubble on the right half, to the right of it on the left half.
// bubble.json keeps the bubble's centre in screen pixels.
module.exports = function createDock({ preload, html, lang = 'en', onCmd, onMenu, onPos, theme = () => 'dark' }) {
  let sentTheme = null;
  const sendTheme = () => { const t = theme() === 'light' ? 'light' : 'dark'; if (t !== sentTheme && w && !w.isDestroyed()) { sentTheme = t; w.webContents.send('dock:theme', t); } };
  let w = null, poll = null, over = false, open = false, drag = null, tint = null, tintAt = 0, status = {}, glassOn = false;
  let side = 'right', bx = W - M - B / 2, by = H / 2, py = (H - PH) / 2, sentLay = ''; // bubble centre and panel top inside the window
  let cx = null, cy = null;                                                              // bubble centre on the screen
  const POS = () => path.join(app.getPath('userData'), 'bubble.json');
  const home = () => { const wa = screen.getPrimaryDisplay().workArea; return { x: wa.x + wa.width - M - B / 2, y: wa.y + wa.height / 2 }; };
  const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
  function getPos() {
    try {
      const j = JSON.parse(fs.readFileSync(POS(), 'utf8'));
      if (Number.isFinite(j.x) && Number.isFinite(j.y) && screen.getAllDisplays().some(d => inside(j, d.workArea))) return { x: j.x, y: j.y };
      if (Number.isFinite(+j.f)) { const h = home(), wa = screen.getPrimaryDisplay().workArea; return { x: h.x, y: wa.y + wa.height * clamp(+j.f, 0, 1) }; } // older versions: right edge only
    } catch { /* first time */ }
    return home();
  }
  const setPos = () => { try { fs.writeFileSync(POS(), JSON.stringify({ x: Math.round(cx), y: Math.round(cy) })); } catch { /* ignore */ } if (onPos) onPos({ x: cx, y: cy }); };
  function sendLayout() {
    const k = `${side}|${Math.round(by)}|${Math.round(py)}`;
    if (k === sentLay || !w || w.isDestroyed()) return; sentLay = k;
    w.webContents.send('dock:layout', { side, by: Math.round(by), py: Math.round(py) });
  }
  // Put the bubble's centre at (x, y), kept on the screen. While dragging, the window just follows the cursor;
  // when the bubble is dropped (or shown) the panel side is chosen again and the window is kept on the screen.
  function place(x, y, dragging) {
    const wa = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea, r = B / 2 + 4;
    cx = clamp(x, wa.x + r, wa.x + wa.width - r); cy = clamp(y, wa.y + r, wa.y + wa.height - r);
    if (!dragging) {
      side = cx < wa.x + wa.width / 2 ? 'left' : 'right';
      bx = side === 'right' ? W - M - B / 2 : M + B / 2;
      const wy = clamp(cy - H / 2, wa.y, Math.max(wa.y, wa.y + wa.height - H));
      by = cy - wy; py = clamp(by - PH / 2, 6, H - PH - 6);
    }
    w.setBounds({ x: Math.round(cx - bx), y: Math.round(cy - by), width: W, height: H });
    sendLayout();
  }
  // Where the bubble sits, as a fraction of the primary screen: the wallpaper is sampled around that point.
  const at = () => { const d = screen.getPrimaryDisplay().bounds; return cx == null ? null : { fx: clamp((cx - d.x) / d.width, 0, 1), fy: clamp((cy - d.y) / d.height, 0, 1) }; };
  async function refreshTint(force) {
    if (!force && tint && Date.now() - tintAt < 120e3) return;
    try { tint = await desktopTint(at()); tintAt = Date.now(); } catch { /* keep the old one */ }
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
      if (drag) { place(drag.cx0 + p.x - drag.x0, drag.cy0 + p.y - drag.y0, true); return; }
      const onBubble = Math.abs(x - bx) <= B / 2 + 3 && Math.abs(y - by) <= B / 2 + 3;
      const px0 = side === 'right' ? W - M - B - 16 - PW : 0, px1 = side === 'right' ? W : M + B + 16 + PW;
      const onPanel = open && x >= px0 && x <= px1 && y >= py - 4 && y <= py + PH + 4;
      setOver(onBubble || onPanel);
      if (onBubble && !open) { enterAt ||= Date.now(); if (Date.now() - enterAt > 260) setOpen(true); } else if (!onBubble) enterAt = 0;
      if (!onBubble && !onPanel) setOpen(false);
    }, 40);
  }
  function show() {
    const p = getPos();
    if (!w || w.isDestroyed()) {
      w = new BrowserWindow({ width: W, height: H, frame: false, transparent: true, resizable: false, movable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
        hasShadow: false, fullscreenable: false, minimizable: false, maximizable: false,
        webPreferences: { preload, contextIsolation: true, backgroundThrottling: false } });
      w.setAlwaysOnTop(true, 'screen-saver');
      w.setIgnoreMouseEvents(true, { forward: true });
      sentTheme = null; sentLay = '';
      place(p.x, p.y);
      w.loadFile(html, { query: { lang } });
      w.webContents.once('did-finish-load', async () => { sentLay = ''; sendLayout(); sendTheme(); w.webContents.send('notch:glass', glassOn); w.webContents.send('status', status); await refreshTint(true); w.showInactive(); track(); });
    } else { open = false; w.webContents.send('dock:open', false); place(p.x, p.y); sendTheme(); w.webContents.send('status', status); w.showInactive(); track(); refreshTint(false); }
  }
  // Hiding closes the panel on the page too: otherwise, shown again, the page still drew the panel open while this side
  // thought it closed, and the window let clicks on the panel fall through to the desktop (its buttons did nothing).
  function hide() { setOpen(false); if (w && !w.isDestroyed()) w.hide(); setOver(false); drag = null; }
  const visible = () => !!(w && !w.isDestroyed() && w.isVisible());
  const from = e => w && !w.isDestroyed() && e.sender === w.webContents;
  const { ipcMain } = require('electron');
  ipcMain.on('dock:down', e => { if (!from(e)) return; const c = screen.getCursorScreenPoint(); drag = { x0: c.x, y0: c.y, cx0: cx, cy0: cy }; setOpen(false); });
  ipcMain.on('dock:up', (e, moved) => {
    if (!from(e) || !drag) return;
    drag = null;
    if (moved) { place(cx, cy); setPos(); refreshTint(true); } else onCmd('open');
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
    // Almost transparent (the same choice as the notch's).
    glass(on) { glassOn = !!on; if (w && !w.isDestroyed()) w.webContents.send('notch:glass', glassOn); },
    // Back to the middle of the right edge (from the right-click menu, if the bubble ends up somewhere awkward).
    home() { try { fs.unlinkSync(POS()); } catch { /* none saved */ } if (visible()) { const h = home(); place(h.x, h.y); refreshTint(true); } },
    win: () => w,
    destroy() { if (w && !w.isDestroyed()) w.destroy(); },
    tint: () => desktopTint(at()),
  };
};
