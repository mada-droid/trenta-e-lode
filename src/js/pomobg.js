/* Full Mark: the timer background follows the music you picked (like full screen does).
   Offline lofi or audio files → the chosen scene · World radio → the globe, turned towards the station's country ·
   YouTube live radio → the live stream itself · a video from your playlist → that video.
   On the Pomodoro page the small player under the menu disappears (the music keeps playing) and comes back elsewhere. */
'use strict';
function pomoBgKind() {
  const L = S.settings.lofi;
  if (lofiOnline()) return 'yt';
  if (L.src === 'station') return 'globe';
  if (L.src === 'mine' && MEDIA.lofi && (MEDIA.kind === 'video' || MEDIA.kind === 'yt')) return 'media';
  return 'scene';
}
function pomoBgHtml() {
  const k = pomoBgKind();
  if (k === 'globe') return `<div class="pomo-bg pomo-globe" data-k="globe"><div class="globe-host" id="pomo-globe"></div></div>`;
  if (k === 'yt' || k === 'media') return `<div class="pomo-bg pomo-slot" id="pomo-slot" data-k="${k}"><div class="slot-poster" id="slot-poster"></div></div>`;
  return `<div class="pomo-bg" data-k="scene">${bgMedia(bgOf(S.settings.zenBg))}</div>`;
}
// The station playing, with its position (or its country's capital).
const stationGeo = () => { const st = S.settings.lofi.station; if (!st) return null; const d = (WR.dots || []).find(x => x.id === st.id); return d ? { ...st, lat: d.lat, lon: d.lon } : st; };
function globeForStation(host, mode) {
  if (!host) return;
  if (!window.THREE) return window.addEventListener('three-ready', () => globeForStation(host, mode), { once: true });
  host.innerHTML = '';
  const st = stationGeo();
  if (!globeMount(host, mode)) return;
  globeStations(WR.dots || [], st);
  if (st) { globeSelect(st.cc); const g = GLB.cur; if (g && g.lat != null) globeFocus(g.lat, g.lon); }
}
// YouTube streams and videos as a background: the player has no controls (controls=0), and until the video is actually
// playing (loading, paused, ended, or the first seconds while YouTube shows its title) its thumbnail covers it, so the
// title, the play button and YouTube's bars never show.
function ytHold(el, yt) {
  if (!el) return;
  const id = yt ? RADIO.id : MEDIA.kind === 'yt' ? (($('#media-yt') || {}).src || '').match(/embed\/([\w-]{11})/)?.[1] : null;
  const playing = yt ? RADIO.state === 1 && Date.now() - (RADIO.since || 0) > 3800 : MEDIA.kind !== 'yt' || (MEDIA.ytState === 1 && Date.now() - (MEDIA.ytSince || 0) > 3800);
  if (id && el.dataset.id !== id) { el.dataset.id = id; el.style.backgroundImage = `url(https://i.ytimg.com/vi/${id}/maxresdefault_live.jpg), url(https://i.ytimg.com/vi/${id}/maxresdefault.jpg), url(https://i.ytimg.com/vi/${id}/hqdefault.jpg)`; }
  el.classList.toggle('on', !!id && !playing);
}
// Covers a w×h box with a 16:9 frame (like object-fit: cover).
function coverBox(el, w, h) { if (!el) return; const k = Math.max(w / 16, h / 9); Object.assign(el.style, { position: 'absolute', width: 16 * k + 'px', height: 9 * k + 'px', left: (w - 16 * k) / 2 + 'px', top: (h - 9 * k) / 2 + 'px' }); }
// The live player (#radio) or the playlist player (#media) is laid exactly over the timer card while the Pomodoro page is open.
let slotRaf = 0;
function pomoSlotStart() { if (!slotRaf) slotRaf = requestAnimationFrame(pomoSlotTick); }
function pomoSlotClear() {
  document.body.classList.remove('slot-yt', 'slot-media');
  for (const el of [$('#radio'), $('#media')]) if (el) ['left', 'top', 'width', 'height', 'clipPath', 'bottom'].forEach(p => el.style[p] = '');
  const mb = $('#media .mbody iframe'); if (mb) mb.removeAttribute('style');
  radioCover();
}
function pomoSlotTick() {
  slotRaf = 0;
  const slot = $('#pomo-slot'), card = slot && slot.closest('.card');
  if (view !== 'pomodoro' || zen || !slot || !card) { pomoSlotClear(); return; }
  if (slot.dataset.k !== pomoBgKind()) { const y = $('#view').scrollTop; render(); $('#view').scrollTop = y; return; }
  const yt = slot.dataset.k === 'yt', el = yt ? $('#radio') : $('#media');
  document.body.classList.toggle('slot-yt', yt); document.body.classList.toggle('slot-media', !yt);
  const r = card.getBoundingClientRect(), v = $('#view').getBoundingClientRect();
  Object.assign(el.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', bottom: 'auto',
    clipPath: `inset(${Math.max(0, v.top - r.top)}px 0 ${Math.max(0, r.bottom - v.bottom)}px 0 round ${getComputedStyle(card).borderRadius})` });
  if (yt) coverBox($('#radio .rframe'), r.width, r.height); else coverBox($('#media .mbody iframe'), r.width, r.height);
  ytHold($('#slot-poster'), yt);
  slotRaf = requestAnimationFrame(pomoSlotTick);
}
function pomoBgAfter() {
  const k = pomoBgKind();
  if (k === 'globe') globeForStation($('#pomo-globe'), 'bg');
  if (k === 'yt') { if (!RADIO.key) radioEnsure(S.settings.lofi.src, false); pomoSlotStart(); }
  if (k === 'media') pomoSlotStart();
  if (k === 'scene') { const y = $('#pomo-slot'); if (!y) pomoSlotClear(); }
}
