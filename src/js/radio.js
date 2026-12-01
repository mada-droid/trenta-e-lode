/* Trenta e Lode: World radio. An interactive map of the live radio stations of every country (radio-browser.info,
   a free and open directory). Countries are shaded by how many stations they have; the dots are the most listened
   stations with a known location. Click a country for its stations, a dot to listen, scroll to zoom, drag to move.
   A station plays as a lofi source ("World radio"), so the Pomodoro music button and full screen control it. */
'use strict';
const WR = { counts: null, dots: null, cc: null, list: null, title: '', q: '', tag: '', busy: false, err: '', vb: [0, 0, WORLD.w, WORLD.h], hover: null };
const WR_TAGS = ['lofi', 'chillout', 'jazz', 'classical', 'ambient', 'piano', 'pop', 'rock', 'news', 'quran'];
const wrName = cc => (WORLD.countries.find(c => c[0] === cc) || [])[1] || cc;
// Same projection as the pre-drawn map (Natural Earth I, see data/world-map.js).
function wrProject(lon, lat) {
  const l = lon * Math.PI / 180, p = lat * Math.PI / 180, p2 = p * p, p4 = p2 * p2;
  const x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  const S = WORLD.w / 2 / (Math.PI * 0.8707);
  return [WORLD.w / 2 + S * x, WORLD.h / 2 - S * y];
}
V.radio = () => {
  const st = S.settings.lofi.station, playing = lofiOn && S.settings.lofi.src === 'station';
  return `<h1>World radio</h1><p class="sub">Live radio from every country. Click a country to see its stations, or a dot to listen to one of the most popular. Scroll to zoom, drag to move around. The station you pick becomes your Pomodoro music.</p>
  <div class="wr">
    <div class="card wr-mapcard">
      <div class="wr-tools"><div class="search wr-search">${ic('search', 16)}<input id="wr-q" type="text" placeholder="Search a station or a genre…" value="${esc(WR.q)}"></div>
        <div class="wr-tags">${WR_TAGS.map(t => `<button class="chip-btn ${WR.tag === t ? 'on' : ''}" data-a="wr-tag" data-t="${t}">${t}</button>`).join('')}</div></div>
      <div class="wr-map" id="wr-map">
        <svg id="wr-svg" viewBox="${WR.vb.join(' ')}" preserveAspectRatio="xMidYMid meet">
          <rect x="-2000" y="-2000" width="5000" height="5000" class="wr-sea"/>
          <g id="wr-c">${WORLD.countries.map(c => `<path d="${c[2]}" data-cc="${c[0]}" class="${c[0] && c[0] === WR.cc ? 'on' : ''}"/>`).join('')}</g>
          <g id="wr-dots"></g>
        </svg>
        <div class="wr-tip" id="wr-tip"></div>
        <div class="wr-zoom"><button data-a="wr-zoom" data-z="1.6">+</button><button data-a="wr-zoom" data-z="0.625">−</button><button data-a="wr-zoom" data-z="0" title="Whole world">⟲</button></div>
        <div class="wr-legend"><span>fewer</span><i></i><span>more stations</span></div>
      </div>
      ${playing && st ? `<div class="wr-now"><span class="eq"><i></i><i></i><i></i><i></i></span> Now playing: <b>${esc(st.name)}</b> ${ccFlag(st.cc)} <button class="btn sm" data-a="lofi-toggle">${ic('pause', 14)} Pause</button></div>` : ''}
    </div>
    <div class="card wr-side" id="wr-side"></div>
  </div>`;
};
AFTER.radio = () => { wrBind(); wrSide(); wrLoad(); };

async function wrLoad() {
  try {
    if (!WR.counts) { WR.counts = await window.api.radioCountries(); wrShade(); }
    if (!WR.dots) { WR.dots = await window.api.radioSearch({ geo: true, limit: 500 }); wrDots(); }
    if (!WR.list && !WR.cc && !WR.q && !WR.tag) await wrTop();
  } catch (e) { WR.err = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); wrSide(); }
  wrShade(); wrDots();
}
function wrShade() {
  if (!WR.counts || !$('#wr-c')) return;
  const max = Math.log(1 + Math.max(...Object.values(WR.counts)));
  document.querySelectorAll('#wr-c path').forEach(p => {
    const n = WR.counts[p.dataset.cc] || 0, t = n ? Math.log(1 + n) / max : 0;
    p.style.fill = n ? `color-mix(in srgb, var(--accent) ${Math.round(18 + 72 * t)}%, var(--panel2))` : '';
  });
}
function wrDots() {
  const g = $('#wr-dots'); if (!g || !WR.dots) return;
  const k = WR.vb[2] / WORLD.w, cur = S.settings.lofi.station && S.settings.lofi.station.id;
  g.innerHTML = WR.dots.filter(s => s.lat != null && s.lon != null).map((s, i) => {
    const [x, y] = wrProject(s.lon, s.lat);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(s.id === cur ? 4.2 : 2.4) * Math.max(0.25, k)}" data-i="${i}" class="${s.id === cur ? 'on' : ''}"/>`;
  }).join('');
}
async function wrTop() { WR.title = 'Most listened worldwide'; WR.list = null; wrSide(); WR.list = await window.api.radioSearch({ limit: 60 }); wrSide(); }
async function wrCountry(cc) {
  if (!cc) return;
  WR.cc = cc; WR.q = ''; WR.tag = ''; WR.title = `${ccFlag(cc)} ${wrName(cc)}`; WR.list = null; WR.err = '';
  document.querySelectorAll('#wr-c path').forEach(p => p.classList.toggle('on', p.dataset.cc === cc));
  document.querySelectorAll('.wr-tags .on').forEach(b => b.classList.remove('on')); const qi = $('#wr-q'); if (qi) qi.value = '';
  wrSide();
  try { WR.list = await window.api.radioSearch({ cc, limit: 80 }); } catch (e) { WR.err = 'Could not load the stations (are you online?)'; }
  if (WR.cc === cc) wrSide();
}
async function wrSearch() {
  const q = WR.q.trim(), tag = WR.tag;
  WR.cc = null; WR.list = null; WR.err = ''; document.querySelectorAll('#wr-c path.on').forEach(p => p.classList.remove('on'));
  if (!q && !tag) return wrTop();
  WR.title = q ? `“${q}”` : `#${tag}`; wrSide();
  try { WR.list = await window.api.radioSearch(q ? { name: q, limit: 80 } : { tag, limit: 80 }); } catch { WR.err = 'Could not search (are you online?)'; }
  wrSide();
}
function wrSide() {
  const el = $('#wr-side'); if (!el) return;
  const cur = S.settings.lofi.station && S.settings.lofi.station.id, on = lofiOn && S.settings.lofi.src === 'station';
  const n = WR.cc && WR.counts ? WR.counts[WR.cc] || 0 : null;
  el.innerHTML = `<div class="row"><h2 style="margin:0" class="ell">${esc(WR.title || 'Stations')}</h2><span class="sp"></span>${WR.cc || WR.q || WR.tag ? '<button class="btn sm ghost" data-a="wr-top">Top worldwide</button>' : ''}</div>
    ${n != null ? `<div class="small muted">${n.toLocaleString(LOCALE)} stations · the most listened first</div>` : ''}
    <div class="wr-list">${WR.err ? `<div class="empty">${esc(WR.err)}</div>` : !WR.list ? '<div class="rload"><span class="spin"></span></div>' : !WR.list.length ? '<div class="empty">No stations found.</div>'
      : WR.list.map((s, i) => `<button class="wr-st ${s.id === cur ? 'on' : ''}" data-a="wr-play" data-i="${i}">
        <span class="wr-fav">${s.fav ? `<img src="${esc(s.fav)}" alt="" loading="lazy" data-fb="${ccFlag(s.cc) || '📻'}">` : ccFlag(s.cc) || '📻'}</span>
        <span class="wr-nm"><b class="ell">${esc(s.name)}</b><small class="ell">${esc([WR.cc ? '' : ccFlag(s.cc) + ' ' + (s.country || ''), ...s.tags].filter(x => x && x.trim()).join(' · '))}</small></span>
        ${s.id === cur && on ? '<span class="eq"><i></i><i></i><i></i><i></i></span>' : `<span class="wr-br">${s.br ? s.br + 'k' : ''}</span>`}</button>`).join('')}</div>`;
}
function wrPlay(s) {
  if (!s) return;
  S.settings.lofi.station = { id: s.id, name: s.name, url: s.url, fav: s.fav, cc: s.cc, country: s.country, br: s.br };
  const was = S.settings.lofi.src; S.settings.lofi.src = 'station'; save();
  if (was !== 'station') { radioStop(); mediaStop(true); }
  lofiPlay(); window.api.radioClick(s.id);
  wrSide(); wrDots();
  const now = document.querySelector('.wr-now'); if (now) now.remove();
  $('.wr-mapcard')?.insertAdjacentHTML('beforeend', `<div class="wr-now"><span class="eq"><i></i><i></i><i></i><i></i></span> Now playing: <b>${esc(s.name)}</b> ${ccFlag(s.cc)} <button class="btn sm" data-a="lofi-toggle">${ic('pause', 14)} Pause</button></div>`);
}
// Another station (the music "next" button while a station plays): the next one in the list on screen, or a popular one.
async function wrNext() {
  const list = WR.list && WR.list.length ? WR.list : WR.dots && WR.dots.length ? WR.dots : await window.api.radioSearch({ limit: 60 }).catch(() => []);
  if (!list.length) return;
  const cur = S.settings.lofi.station && S.settings.lofi.station.id, i = list.findIndex(s => s.id === cur);
  wrPlay(list[(i + 1) % list.length]);
  toast('📻 ' + S.settings.lofi.station.name);
}

// Zoom (wheel, buttons) and pan (drag) by changing the viewBox.
function wrSetVb(vb) {
  const minW = WORLD.w / 14;
  let [x, y, w, h] = vb; if (w < minW) { const s = minW / w; w *= s; h *= s; } if (w > WORLD.w * 1.2) { const s = WORLD.w * 1.2 / w; w *= s; h *= s; }
  x = Math.max(-w * 0.3, Math.min(WORLD.w - w * 0.7, x)); y = Math.max(-h * 0.3, Math.min(WORLD.h - h * 0.7, y));
  WR.vb = [x, y, w, h]; const svg = $('#wr-svg'); if (svg) svg.setAttribute('viewBox', WR.vb.map(v => v.toFixed(1)).join(' '));
  wrDots();
}
function wrZoom(f, cx, cy) {
  const [x, y, w, h] = WR.vb;
  if (!f) return wrSetVb([0, 0, WORLD.w, WORLD.h]);
  cx ??= x + w / 2; cy ??= y + h / 2;
  wrSetVb([cx - (cx - x) / f, cy - (cy - y) / f, w / f, h / f]);
}
function wrPoint(svg, e) { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
function wrBind() {
  const svg = $('#wr-svg'), tip = $('#wr-tip'), box = $('#wr-map'); if (!svg) return;
  svg.addEventListener('wheel', e => { e.preventDefault(); const p = wrPoint(svg, e); wrZoom(e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y); }, { passive: false });
  let drag = null;
  svg.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, vb: [...WR.vb], moved: false }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', e => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (drag.moved) { const r = svg.getBoundingClientRect(), k = Math.max(drag.vb[2] / r.width, drag.vb[3] / r.height); wrSetVb([drag.vb[0] - dx * k, drag.vb[1] - dy * k, drag.vb[2], drag.vb[3]]); tip.classList.remove('on'); return; }
    }
    const t = e.target, b = box.getBoundingClientRect();
    let html = '';
    if (t.tagName === 'circle') { const s = WR.dots[+t.dataset.i]; if (s) html = `<b>${esc(s.name)}</b><br>${ccFlag(s.cc)} ${esc(s.country || '')}${s.tags.length ? ' · ' + esc(s.tags.slice(0, 2).join(', ')) : ''}<br><small>Click to listen</small>`; }
    else if (t.tagName === 'path' && t.dataset.cc) { const n = WR.counts ? WR.counts[t.dataset.cc] || 0 : null; html = `<b>${ccFlag(t.dataset.cc)} ${esc(wrName(t.dataset.cc))}</b>${n != null ? `<br>${n.toLocaleString(LOCALE)} stations` : ''}`; }
    tip.innerHTML = html; tip.classList.toggle('on', !!html);
    if (html) { tip.style.left = Math.min(e.clientX - b.left + 14, b.width - 220) + 'px'; tip.style.top = (e.clientY - b.top + 14) + 'px'; }
  });
  svg.addEventListener('pointerleave', () => tip.classList.remove('on'));
  svg.addEventListener('pointerup', e => {
    const d = drag; drag = null; if (!d || d.moved) return;
    const t = document.elementFromPoint(e.clientX, e.clientY);
    if (t && t.tagName === 'circle') wrPlay(WR.dots[+t.dataset.i]);
    else if (t && t.tagName === 'path' && t.dataset.cc) wrCountry(t.dataset.cc);
  });
  svg.addEventListener('dblclick', e => { const p = wrPoint(svg, e); wrZoom(2, p.x, p.y); });
  const q = $('#wr-q'); let qt = null;
  q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { WR.q = q.value; WR.tag = ''; document.querySelectorAll('.wr-tags .on').forEach(b => b.classList.remove('on')); wrSearch(); }, 450); });
  wrShade(); wrDots();
}
