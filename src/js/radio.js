/* Full Mark: World radio. One big card: the 3D globe (globe.js) with the live stations of every country
   (radio-browser.info, a free and open directory), the current weather of the capitals, the Sun and the Moon in real time;
   on top of the globe the search (stations, genres or a city), the list of stations and the station on air with the time
   and the weather of its town.
   A station plays as a lofi source ("World radio"), so the Pomodoro music button and full screen control it. */
'use strict';
const WR = { counts: null, dots: null, cc: null, list: null, title: '', q: '', tag: '', err: '', here: null, city: null, sug: [], sugI: -1, favs: false };
const WR_TAGS = ['lofi', 'chillout', 'jazz', 'classical', 'ambient', 'piano', 'pop', 'rock', 'news', 'quran'];
const WR_DN = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; } })();
const wrName = cc => { if (!cc) return ''; try { const n = WR_DN && WR_DN.of(String(cc).toUpperCase()); if (n && n !== cc) return n; } catch { /* unknown code */ } return (GLOBE.countries.find(c => c[0] === cc) || [])[1] || cc; };
const enN = n => Number(n).toLocaleString(LOCALE);
const wxLine = w => w ? `${wxIcon(w)} ${Math.round(w.t)}° · ${WX[w.kind]}` : '';
const tzTime = tz => { try { return new Date().toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', timeZone: tz }); } catch { return ''; } };
V.radio = () => `<div class="card wr-one">
  <div class="wr-stage" id="wr-map">
    <div class="globe-host" id="globe-host">${window.THREE ? '' : '<div class="rload"><span class="spin"></span></div>'}</div>
    <div class="wr-head"><h1>World radio</h1><div class="wr-hint">The Earth in real time: ☀️ where it is day, 🌙 where it is night, and the weather right now in every capital. Drag to look from another side, scroll to zoom; click a country or a dot.</div>
      <div class="wr-tools"><div class="search wr-search">${ic('search', 16)}<input id="wr-q" type="text" placeholder="Search a station, a genre or a city…" value="${esc(WR.q)}" autocomplete="off"><div class="wr-sug" id="wr-sug"></div></div>
        <div class="wr-tags">${WR_TAGS.map(t => `<button class="chip-btn ${WR.tag === t ? 'on' : ''}" data-a="wr-tag" data-t="${t}">${t}</button>`).join('')}</div></div></div>
    <div class="wr-panel" id="wr-side"></div>
    <div class="wr-onair" id="wr-onair"></div>
    <div class="wr-tip" id="wr-tip"></div>
    <div class="wr-zoom"><button data-a="wr-zoom" data-z="1.4" title="Zoom in">+</button><button data-a="wr-zoom" data-z="0.71" title="Zoom out">−</button><button data-a="wr-zoom" data-z="0" title="Initial distance">⟲</button></div>
    <div class="wr-legend"><span>☀️ clear</span><span>☁️ clouds</span><span>🌧️ rain</span><span>❄️ snow</span><span>⛈️ storm</span><span class="wr-dotk"><i></i> station</span></div>
  </div></div>`;
// A few seconds after start-up, while nothing else is happening: the directory, the weather, the globe's pictures and
// its shaders are prepared, so the first visit to World radio opens at once.
function wrPrewarm() {
  if (wrPrewarm.done || document.hidden) return; wrPrewarm.done = true;
  window.api.radioCountries().then(c => { WR.counts ||= c; }).catch(() => {});
  window.api.radioSearch({ geo: true, limit: 500 }).then(d => { WR.dots ||= d; }).catch(() => {});
  window.api.radioSearch({ limit: 60 }).catch(() => {});
  const gl = () => { const R = globeInit(); if (!R) return; globeWeather(); try { R.renderer.compile(R.scene, R.camera); } catch { /* compiled on first draw */ } };
  window.THREE ? gl() : window.addEventListener('three-ready', gl, { once: true });
}
setTimeout(() => (window.requestIdleCallback || setTimeout)(wrPrewarm, { timeout: 5000 }), 7000);
AFTER.radio = () => { wrMount(); wrBindQ(); wrSide(); wrOnAir(); wrLoad(); };
function wrMount() {
  const host = $('#globe-host'); if (!host) return;
  if (!window.THREE) return window.addEventListener('three-ready', wrMount, { once: true });
  host.innerHTML = '';
  globeMount(host, 'page');
  if (WR.dots) globeStations(WR.dots, stationGeo());
  globeSelect(WR.cc);
  if (WR.city) globePin(WR.city.lat, WR.city.lon);
  if (!WR.cc) { const g = WR.city || (GLB.cur && GLB.cur.lat != null ? GLB.cur : { lat: 42, lon: 12 }); globeFocus(g.lat, g.lon); }
}
async function wrLoad() {
  try { // the three lists at the same time (they come from the disk cache after the first time)
    await Promise.all([
      WR.counts ? null : window.api.radioCountries().then(c => { WR.counts = c; }),
      WR.dots ? null : window.api.radioSearch({ geo: true, limit: 500 }).then(d => { WR.dots = d; if (window.THREE && GLB.r) globeStations(WR.dots, stationGeo()); }),
      !WR.list && !WR.cc && !WR.q && !WR.tag && !WR.city && !WR.favs ? wrTop() : null,
    ]);
  } catch (e) { WR.err = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); wrSide(); }
}
// Favourite stations (⭐): saved in the settings, shown as a list in the panel.
const wrFavList = () => S.settings.radioFavs || (S.settings.radioFavs = []);
const wrIsFav = id => wrFavList().some(f => f.id === id);
function wrFavToggle(s) {
  if (!s) return; const L = wrFavList(), i = L.findIndex(f => f.id === s.id);
  if (i >= 0) { L.splice(i, 1); toast('☆ Removed from your favourites'); }
  else { L.unshift({ id: s.id, name: s.name, url: s.url, fav: s.fav, cc: s.cc, country: s.country, br: s.br, lat: s.lat, lon: s.lon, state: s.state, tags: s.tags || [] }); SFX.tick(0.6); toast('⭐ Added to your favourites'); }
  save(); if (WR.favs) WR.list = [...L]; wrSide(); wrOnAir();
}
function wrReset() {
  WR.cc = null; WR.q = ''; WR.tag = ''; WR.err = ''; WR.favs = false; WR.city = null; globePin(null);
  if (GLB.r) globeSelect(null);
  document.querySelectorAll('.wr-tags .on').forEach(b => b.classList.remove('on')); const qi = $('#wr-q'); if (qi) qi.value = '';
}
function wrFavs() { wrReset(); WR.favs = true; WR.title = '⭐ My favourites'; WR.list = [...wrFavList()]; wrSide(); }
// ─── Search by city ──────────────────────────────────────────────────────
function wrSug() {
  const el = $('#wr-sug'); if (!el) return;
  const L = WR.sug || [];
  el.classList.toggle('on', L.length > 0);
  el.innerHTML = L.length ? '<div class="wr-sug-h">📍 Cities</div>' + L.map((c, i) => `<button class="wr-sug-i ${i === WR.sugI ? 'on' : ''}" data-a="wr-city" data-i="${i}"><span class="wr-sug-f">${ccFlag(c.cc) || '📍'}</span><span class="ell"><b>${esc(c.name)}</b> <small>${esc([c.admin, wrName(c.cc) || c.country].filter(Boolean).join(', '))}</small></span>${c.pop ? `<small class="faint">${c.pop >= 1e6 ? (c.pop / 1e6).toLocaleString(LOCALE, { maximumFractionDigits: 1 }) + 'M' : enN(c.pop)}</small>` : ''}</button>`).join('') : '';
}
// A city: the stations within 30 km (the most listened first), its local time and its weather right now; if it has no
// station, the panel says so.
async function wrCity(c) {
  if (!c) return;
  WR.sug = []; wrSug(); wrReset(); const qi = $('#wr-q'); if (qi) qi.blur();
  WR.city = { ...c, here: null }; WR.list = null; WR.title = `📍 ${c.name}`;
  if (GLB.r) { globeFocus(c.lat, c.lon); GLB.r.distT = Math.min(GLB.r.distT, 2.4); }
  globePin(c.lat, c.lon);
  wrSide();
  const me = WR.city;
  const [list, here] = await Promise.all([
    window.api.radioSearch({ lat: c.lat, lon: c.lon, km: 30, limit: 80 }).catch(() => null),
    window.api.weatherPoint(c.lat, c.lon).catch(() => null),
  ]);
  if (WR.city !== me) return;
  me.here = here ? { tz: here.tz || c.tz, w: here.w ? { ...here.w, kind: wxKind(here.w.code) } : null } : { tz: c.tz, w: null };
  if (list == null) WR.err = 'Can’t search the stations (are you online?)'; else WR.list = list;
  wrSide();
}
function wrCityCard(c) {
  const h = c.here, w = h && h.w, tz = (h && h.tz) || c.tz;
  return `<div class="wr-wx"><span class="wr-wxi">${w ? wxIcon(w) : '📍'}</span><div><b>${esc(c.name)}</b>${w ? ` · <b>${Math.round(w.t)}°C</b> · ${WX[w.kind]}` : h ? '' : ' <span class="muted small">· loading time and weather…</span>'}
    <div class="small muted">${esc([c.admin, wrName(c.cc) || c.country].filter(Boolean).join(', '))}${tz ? ` · <span class="wr-clock" data-tz="${esc(tz)}" data-plain="1">${tzTime(tz)}</span>` : ''}</div>
    ${w ? `<div class="small muted">min ${Math.round(w.min)}° · max ${Math.round(w.max)}° · 💨 ${Math.round(w.wind)} km/h${w.hum != null ? ` · 💧 ${w.hum}%` : ''}</div>` : ''}</div></div>`;
}
async function wrTop() { wrReset(); WR.title = 'Most listened worldwide'; WR.list = null; wrSide(); try { WR.list = await window.api.radioSearch({ limit: 60 }); } catch { WR.err = 'The radio directory is not reachable (are you online?)'; } wrSide(); }
async function wrCountry(cc) {
  if (!cc || GLOBE_NO.has(cc)) return;
  wrReset(); WR.cc = cc; WR.title = `${ccFlag(cc)} ${wrName(cc)}`; WR.list = null;
  globeSelect(cc);
  wrSide();
  try { WR.list = await window.api.radioSearch({ cc, limit: 80 }); } catch (e) { WR.err = 'Can’t load the stations (are you online?)'; }
  if (WR.cc === cc) wrSide();
}
async function wrSearch() {
  const q = WR.q.trim(), tag = WR.tag;
  WR.cc = null; WR.list = null; WR.err = ''; WR.favs = false; WR.city = null; globePin(null); globeSelect(null);
  if (!q && !tag) return wrTop();
  WR.title = q ? `“${q}”` : `#${tag}`; wrSide();
  try { WR.list = await window.api.radioSearch(q ? { name: q, limit: 80 } : { tag, limit: 80 }); } catch { WR.err = 'Can’t search (are you online?)'; }
  wrSide();
}
// The weather of the chosen country (its capital), on top of the list.
function wrWxCard(cc) {
  const w = globeWxOf(cc); if (!w) return GLB.wxBusy || !GLB.wx ? '<div class="wr-wx muted small">Loading the weather…</div>' : '';
  return `<div class="wr-wx"><span class="wr-wxi">${wxIcon(w)}</span><div><b>${Math.round(w.t)}°C · ${WX[w.kind]}</b><div class="small muted">${esc(w.city)}${w.tz ? ' · ' + tzTime(w.tz) : ''}${w.min != null ? ` · min ${Math.round(w.min)}° max ${Math.round(w.max)}°` : ''}</div>
    <div class="small muted">💨 ${Math.round(w.wind)} km/h${w.hum != null ? ` · 💧 ${w.hum}%` : ''}</div></div></div>`;
}
globeOn('wx', () => { if (view === 'radio' && WR.cc) wrSide(); });
function wrSide() {
  const el = $('#wr-side'); if (!el) return;
  const cur = S.settings.lofi.station && S.settings.lofi.station.id, on = lofiOn && S.settings.lofi.src === 'station';
  const n = WR.cc && WR.counts ? WR.counts[WR.cc] || 0 : null, narrow = WR.cc || WR.q || WR.tag || WR.city, nf = wrFavList().length;
  el.innerHTML = `<div class="row"><h2 style="margin:0" class="ell">${esc(WR.title || 'Stations')}</h2><span class="sp"></span>${WR.favs ? '' : `<button class="btn sm ghost" data-a="wr-favs" title="Your favourite stations">⭐ ${narrow ? (nf || '') : 'Favourites' + (nf ? ' ' + nf : '')}</button>`}${narrow || WR.favs ? '<button class="btn sm ghost" data-a="wr-top">Most listened</button>' : ''}</div>
    ${WR.cc ? wrWxCard(WR.cc) : ''}${WR.city ? wrCityCard(WR.city) : ''}
    ${WR.city && WR.list && WR.list.length ? `<div class="small muted">${enN(WR.list.length)} station${WR.list.length === 1 ? '' : 's'} within 30 km · most listened first</div>` : ''}
    ${n != null ? `<div class="small muted">${enN(n)} stations · most listened first</div>` : ''}
    <div class="wr-list">${WR.err ? `<div class="empty">${esc(WR.err)}</div>` : !WR.list ? '<div class="rload"><span class="spin"></span></div>' : !WR.list.length ? `<div class="empty">${WR.favs ? 'No favourites yet: tap ☆ next to a station to save it here.' : WR.city ? `📻 No stations available in ${esc(WR.city.name)} or within 30 km. Its time and weather are above.` : 'No stations found.'}</div>`
      : WR.list.map((s, i) => `<button class="wr-st ${s.id === cur ? 'on' : ''}" data-a="wr-play" data-i="${i}">
        <span class="wr-fav">${s.fav ? `<img src="${esc(s.fav)}" alt="" loading="lazy" data-fb="${ccFlag(s.cc) || '📻'}">` : ccFlag(s.cc) || '📻'}</span>
        <span class="wr-nm"><b class="ell">${esc(s.name)}</b><small class="ell">${esc([WR.cc ? '' : ccFlag(s.cc) + ' ' + wrName(s.cc), s.state, ...(s.tags || [])].filter(x => x && x.trim()).join(' · '))}</small></span>
        ${s.id === cur && on ? '<span class="eq"><i></i><i></i><i></i><i></i></span>' : `<span class="wr-br">${s.br ? s.br + 'k' : ''}</span>`}<span class="wr-star ${wrIsFav(s.id) ? 'on' : ''}" data-a="wr-fav" data-i="${i}" title="${wrIsFav(s.id) ? 'Remove from favourites' : 'Add to favourites'}">${wrIsFav(s.id) ? '★' : '☆'}</span></button>`).join('')}</div>`;
}
// The station on air: its town (where it really is, not the capital), the local time and the weather right now.
async function wrHere(st) {
  if (!st) { WR.here = null; return wrOnAir(); }
  if (WR.here && WR.here.id === st.id && Date.now() - WR.here.at < 15 * 60e3) return wrOnAir();
  const g = st.lat != null ? st : { ...st, ...globeCap(st.cc) };
  WR.here = { id: st.id, at: Date.now(), busy: true }; wrOnAir();
  if (g.lat == null) { WR.here.busy = false; return wrOnAir(); }
  try { const r = await window.api.weatherPoint(g.lat, g.lon); WR.here = { id: st.id, at: Date.now(), place: r.place || st.state || '', tz: r.tz, w: r.w ? { ...r.w, kind: wxKind(r.w.code) } : null, exact: st.lat != null }; }
  catch { WR.here = { id: st.id, at: Date.now() }; }
  wrOnAir();
}
function wrOnAir() {
  const el = $('#wr-onair'); if (!el) return;
  const st = S.settings.lofi.station, playing = lofiOn && S.settings.lofi.src === 'station';
  if (!st) { el.innerHTML = ''; el.classList.remove('on'); return; }
  const h = WR.here && WR.here.id === st.id ? WR.here : null, w = h && h.w;
  el.classList.add('on');
  el.innerHTML = `<div class="row"><span class="wr-fav">${st.fav ? `<img src="${esc(st.fav)}" alt="" data-fb="${ccFlag(st.cc) || '📻'}">` : ccFlag(st.cc) || '📻'}</span>
    <div style="min-width:0;flex:1"><div class="small muted">${playing ? '<span class="eq"><i></i><i></i><i></i><i></i></span> On air' : 'Last station played'}</div><b class="ell" style="display:block">${esc(st.name)}</b></div>
    <button class="btn sm ghost wr-star ${wrIsFav(st.id) ? 'on' : ''}" data-a="wr-fav-cur" title="${wrIsFav(st.id) ? 'Remove from favourites' : 'Add to favourites'}">${wrIsFav(st.id) ? '★' : '☆'}</button>
    <button class="btn sm" data-a="lofi-toggle">${ic(playing ? 'pause' : 'play', 14)} ${playing ? 'Pause' : 'Play'}</button></div>
    <div class="wr-here">${!h || h.busy ? '<span class="muted small">Looking up the town, the time and the weather…</span>' : `<div class="wr-city">📍 <b>${esc(h.place || wrName(st.cc))}</b>${h.place ? ', ' + esc(wrName(st.cc)) : ''}${h.exact ? '' : ' <span class="faint">(the capital: this station has no location)</span>'}</div>
      <div class="wr-hrow">${h.tz ? `<span class="wr-clock" data-tz="${esc(h.tz)}">🕒 ${tzTime(h.tz)}</span>` : ''}${w ? `<span>${wxIcon(w)} <b>${Math.round(w.t)}°C</b> · ${WX[w.kind]}</span><span class="muted">min ${Math.round(w.min)}° · max ${Math.round(w.max)}° · 💨 ${Math.round(w.wind)} km/h</span>` : ''}</div>`}</div>`;
}
// The station's local time updates by itself.
setInterval(() => document.querySelectorAll('.wr-clock[data-tz]').forEach(c => { c.textContent = (c.dataset.plain ? '' : '🕒 ') + tzTime(c.dataset.tz); }), 20e3);
function wrPlay(s) {
  if (!s) return;
  S.settings.lofi.station = { id: s.id, name: s.name, url: s.url, fav: s.fav, cc: s.cc, country: s.country, br: s.br, lat: s.lat, lon: s.lon, state: s.state };
  const was = S.settings.lofi.src; S.settings.lofi.src = 'station'; save();
  if (was !== 'station') { radioStop(); mediaStop(true); }
  lofiPlay(); window.api.radioClick(s.id);
  if (window.THREE && GLB.r) { globeStations(null, stationGeo()); const g = GLB.cur; if (g && g.lat != null) globeFocus(g.lat, g.lon); }
  wrSide(); wrHere(S.settings.lofi.station);
}
// Another station (the "next" button while a station plays): the next one in the list on screen, or a popular one.
async function wrNext() {
  const list = WR.list && WR.list.length ? WR.list : WR.dots && WR.dots.length ? WR.dots : await window.api.radioSearch({ limit: 60 }).catch(() => []);
  if (!list.length) return;
  const cur = S.settings.lofi.station && S.settings.lofi.station.id, i = list.findIndex(s => s.id === cur);
  wrPlay(list[(i + 1) % list.length]);
  toast('📻 ' + S.settings.lofi.station.name);
}
const wrZoom = f => globeZoom(f);
globeOn('hover', (p, e) => {
  const tip = $('#wr-tip'), box = $('#wr-map'); if (!tip || !box || GLB.mode !== 'page') return;
  let html = '';
  if (p && p.body === 'sun') html = '<b>☀️ The Sun</b><br>It is overhead above this point: the whole lit half of the Earth is in daylight.';
  else if (p && p.body === 'moon') html = '<b>🌙 The Moon</b><br>Where it is right now, with today’s phase.';
  else if (p && p.station) { const s = p.station; html = `<b>${esc(s.name)}</b><br>${ccFlag(s.cc)} ${esc([s.state, wrName(s.cc)].filter(Boolean).join(', '))}${s.tags.length ? ' · ' + esc(s.tags.slice(0, 2).join(', ')) : ''}<br><small>Click to listen</small>`; }
  else if (p && p.cc) { const n = WR.counts ? WR.counts[p.cc] || 0 : null, w = globeWxOf(p.cc); html = `<b>${ccFlag(p.cc)} ${esc(wrName(p.cc))}</b>${w ? `<br>${wxLine(w)} in ${esc(w.city)}${w.tz ? ' · ' + tzTime(w.tz) : ''}` : ''}${n != null ? `<br>${enN(n)} stations` : ''}`; }
  tip.innerHTML = html; tip.classList.toggle('on', !!html);
  if (html && e) { const b = box.getBoundingClientRect(); tip.style.left = Math.min(e.clientX - b.left + 14, b.width - 240) + 'px'; tip.style.top = (e.clientY - b.top + 14) + 'px'; }
});
globeOn('pick', p => { if (GLB.mode !== 'page') return; if (p.station) wrPlay(p.station); else if (p.cc) wrCountry(p.cc); });
function wrBindQ() {
  const q = $('#wr-q'); if (!q) return; let qt = null, ct = null, seq = 0;
  q.addEventListener('input', () => {
    clearTimeout(qt); qt = setTimeout(() => { WR.q = q.value; WR.tag = ''; document.querySelectorAll('.wr-tags .on').forEach(b => b.classList.remove('on')); wrSearch(); }, 450);
    // Cities suggested while typing.
    clearTimeout(ct); const v = q.value.trim();
    if (v.length < 2) { WR.sug = []; return wrSug(); }
    ct = setTimeout(async () => { const my = ++seq; let r = []; try { r = await window.api.geoCity(v); } catch { /* offline */ } if (my === seq && q.value.trim() === v) { WR.sug = r; WR.sugI = -1; wrSug(); } }, 220);
  });
  q.addEventListener('keydown', e => {
    const box = $('#wr-sug'); if (!WR.sug.length || !box || !box.classList.contains('on')) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); WR.sugI = WR.sugI + 1 >= WR.sug.length ? -1 : WR.sugI + 1; wrSug(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); WR.sugI = WR.sugI <= -1 ? WR.sug.length - 1 : WR.sugI - 1; wrSug(); }
    else if (e.key === 'Enter' && WR.sugI >= 0) { e.preventDefault(); wrCity(WR.sug[WR.sugI]); }
    else if (e.key === 'Escape') { WR.sug = []; wrSug(); }
  });
  q.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== q) $('#wr-sug')?.classList.remove('on'); }, 200));
  q.addEventListener('focus', () => { if (WR.sug.length) wrSug(); });
  if (S.settings.lofi.station) wrHere(S.settings.lofi.station);
}
