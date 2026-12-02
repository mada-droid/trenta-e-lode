/* Full Mark: the small player under the menu (the same place as the YouTube lofi radio).
   It plays, one thing at a time:
   - the offline lofi (track name and a live visualiser),
   - "My playlist": your own music / video files and YouTube links (Pomodoro → Lofi music),
   - a station picked on the World radio map,
   - audio and video files uploaded to Materials (played here instead of in another app).
   The first three are lofi sources: the Pomodoro music button, auto start/stop and full screen control them. */
'use strict';
const MEDIA = { kind: null, lofi: false, title: '', pi: 0, raf: 0, big: false };
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i, VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv)$/i;
const isMediaFile = name => AUDIO_EXT.test(name) || VIDEO_EXT.test(name);
const urlIn = (...parts) => OFFL.hubUrl + '/' + parts.flatMap(p => String(p).split(/[\\/]+/)).filter(Boolean).map(encodeURIComponent).join('/');
const plList = () => (S.settings.playlist ||= []);
const ytIdOf = s => { const m = String(s || '').trim().match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/) || String(s).trim().match(/^([\w-]{11})$/); return m ? m[1] : null; };

function mediaHead(title, sub) {
  return `<div class="rhd">${ic('music', 14)}<span title="${esc(title)}"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
    ${MEDIA.kind === 'video' || MEDIA.kind === 'yt' ? `<button data-a="media-big" title="${MEDIA.big ? 'Smaller' : 'Bigger'}">${ic('expand', 13)}</button>` : ''}<button data-a="media-close" title="Stop">${ic('x', 14)}</button></div>`;
}
function mediaShow(kind, body, title, sub) {
  const m = $('#media'); cancelAnimationFrame(MEDIA.raf);
  MEDIA.kind = kind; MEDIA.title = title;
  m.className = 'on k-' + kind + (MEDIA.big ? ' big' : '');
  m.innerHTML = mediaHead(title, sub) + body;
}
// Stops and hides the player. lofiOnly: only if it is playing a lofi source (so Materials playback is left alone).
function mediaStop(lofiOnly) {
  if (lofiOnly && !MEDIA.lofi) return;
  const m = $('#media'); cancelAnimationFrame(MEDIA.raf);
  m.querySelectorAll('audio,video').forEach(x => { x.pause(); x.removeAttribute('src'); x.load(); });
  m.className = ''; m.innerHTML = ''; MEDIA.kind = null; MEDIA.lofi = false;
}
const mediaEl = () => $('#media audio, #media video');

// ─── Offline lofi: the generated music, with its visualiser ──────────────
function mediaGen() {
  MEDIA.lofi = true;
  mediaShow('gen', `<canvas id="m-vis" width="420" height="96"></canvas><div class="mctl"><button class="btn sm" data-a="lofi-toggle">${ic('pause', 14)}</button><button class="btn sm" data-a="lofi-next" title="Next">${ic('skip', 14)}</button><input type="range" min="0" max="1" step="0.05" value="${S.settings.lofi.vol}" data-a="lofi-vol"></div>`, 'Offline lofi', Lofi.name);
  syncLofiUI();
  const cv = $('#m-vis'), g = cv.getContext('2d'), an = Lofi.analyser && Lofi.analyser();
  const data = an ? new Uint8Array(an.frequencyBinCount) : null;
  const css = getComputedStyle(document.body), c1 = css.getPropertyValue('--accent').trim() || '#8fb3a2', c2 = css.getPropertyValue('--peach').trim() || '#e8b49a';
  const draw = () => {
    if (MEDIA.kind !== 'gen') return;
    g.clearRect(0, 0, cv.width, cv.height);
    const n = 32, w = cv.width / n;
    if (data) an.getByteFrequencyData(data);
    const grad = g.createLinearGradient(0, cv.height, 0, 0); grad.addColorStop(0, c1); grad.addColorStop(1, c2); g.fillStyle = grad;
    for (let i = 0; i < n; i++) {
      const v = data ? data[Math.floor(Math.pow(i / n, 1.6) * data.length * 0.7)] / 255 : 0.2 + 0.15 * Math.sin(Date.now() / 300 + i);
      const h = Math.max(4, v * cv.height * 0.95);
      g.beginPath(); g.roundRect(i * w + 2, cv.height - h, w - 4, h, 3); g.fill();
    }
    MEDIA.raf = requestAnimationFrame(draw);
  };
  draw();
}

// ─── Files (Materials or playlist) and YouTube videos ────────────────────
function mediaFile(url, title, sub, { video, lofi, onEnd } = {}) {
  MEDIA.lofi = !!lofi;
  const tag = video ? `<video id="m-el" src="${esc(url)}" controls autoplay playsinline></video>` : `<audio id="m-el" src="${esc(url)}" controls autoplay></audio>`;
  mediaShow(video ? 'video' : 'audio', `<div class="mbody">${tag}</div>${lofi ? mediaPlCtl() : ''}`, title, sub);
  const el = $('#m-el');
  if (lofi) el.volume = S.settings.lofi.vol;
  el.addEventListener('ended', () => onEnd && onEnd());
  el.addEventListener('error', () => { toast('Cannot play “' + title + '” (format not supported, or the file was moved).'); if (onEnd) setTimeout(onEnd, 1500); });
}
function mediaYt(id, title, sub, { lofi, onEnd } = {}) {
  MEDIA.lofi = !!lofi; MEDIA.ytEnd = onEnd || null;
  mediaShow('yt', `<div class="mbody"><iframe id="media-yt" src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&enablejsapi=1&rel=0&modestbranding=1&playsinline=1&iv_load_policy=3&controls=0&disablekb=1&fs=0" allow="autoplay; encrypted-media; fullscreen"></iframe></div>${lofi ? mediaPlCtl() : ''}`, title, sub);
  const f = $('#media-yt');
  f.addEventListener('load', () => { const hi = () => f.contentWindow && f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 2, channel: 'widget' }), '*'); hi(); setTimeout(hi, 800); setTimeout(hi, 2500); });
}
window.addEventListener('message', e => {
  const f = $('#media-yt'); if (!f || e.source !== f.contentWindow) return;
  let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
  const st = d && (d.event === 'onStateChange' ? d.info : d.event === 'infoDelivery' && d.info ? d.info.playerState : null);
  if (d && d.event === 'onReady' && MEDIA.lofi) f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [Math.round(S.settings.lofi.vol * 100)], id: 2, channel: 'widget' }), '*');
  if (st != null) { if (st === 1 && MEDIA.ytState !== 1) MEDIA.ytSince = Date.now(); MEDIA.ytState = st; }
  if (st === 0 && MEDIA.ytEnd) { const fn = MEDIA.ytEnd; MEDIA.ytEnd = null; fn(); }
  if (d && d.event === 'onError' && MEDIA.ytEnd) { toast('This YouTube video cannot be played here: skipping it.'); const fn = MEDIA.ytEnd; MEDIA.ytEnd = null; setTimeout(fn, 1200); }
});
function mediaVolume(v) {
  if (!MEDIA.lofi) return;
  const el = mediaEl(); if (el) el.volume = v;
  const f = $('#media-yt'); if (f) f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [Math.round(v * 100)], id: 2, channel: 'widget' }), '*');
}
// Materials: play an audio or video file of a subject.
function mediaMaterial(rel) {
  if (lofiOn) lofiPause();
  const name = rel.split('/').pop();
  mediaFile(urlIn('Subjects', rel), name.replace(/\.[^.]+$/, ''), rel.split('/').slice(1, -1).join(' · '), { video: VIDEO_EXT.test(name) });
}

// ─── My playlist ─────────────────────────────────────────────────────────
function mediaPlCtl() {
  const L = plList();
  return `<div class="mctl"><button class="btn sm" data-a="pl-prev" title="Previous">⏮</button><button class="btn sm" data-a="lofi-toggle">${ic('pause', 14)}</button><button class="btn sm" data-a="pl-next" title="Next">${ic('skip', 14)}</button>
    <button class="btn sm ${S.settings.plShuffle ? 'on' : ''}" data-a="pl-shuffle" title="Shuffle">🔀</button><span class="small faint">${L.length ? (MEDIA.pi + 1) + '/' + L.length : ''}</span></div>`;
}
function plPlay(i = MEDIA.pi) {
  const L = plList();
  if (!L.length) { toast('Your playlist is empty: add music in Pomodoro → Lofi music → My playlist.'); return false; }
  MEDIA.pi = ((i % L.length) + L.length) % L.length;
  const it = L[MEDIA.pi], next = () => { if (lofiOn && S.settings.lofi.src === 'mine') plNext(1); };
  if (it.yt) mediaYt(it.yt, it.t || 'YouTube', 'My playlist', { lofi: true, onEnd: next });
  else mediaFile(urlIn('Media', 'Playlist', it.f), it.t || it.f, 'My playlist', { video: VIDEO_EXT.test(it.f), lofi: true, onEnd: next });
  return true;
}
function plNext(d) {
  const L = plList(); if (!L.length) return;
  let i = MEDIA.pi + d;
  if (S.settings.plShuffle && L.length > 1) { do { i = Math.floor(Math.random() * L.length); } while (i === MEDIA.pi); }
  plPlay(i);
}

// ─── A world radio station ───────────────────────────────────────────────
// http:// streams go through the app's own tlstream: scheme (main.js), as the page may not load http.
const stationUrl = u => /^http:\/\//i.test(u) ? 'tlstream://s/?u=' + encodeURIComponent(u) : u;
function mediaStation(st) {
  MEDIA.lofi = true;
  const flag = ccFlag(st.cc);
  mediaShow('station', `<div class="mstation">${st.fav ? `<img src="${esc(st.fav)}" alt="" data-fb="${ccFlag(st.cc) || '📻'}">` : `<span class="mflag">${flag || '📻'}</span>`}
      <div><span class="eq"><i></i><i></i><i></i><i></i></span><small>${esc([flag, st.country].filter(Boolean).join(' '))}${st.br ? ' · ' + st.br + ' kbps' : ''}</small></div></div>
    <audio id="m-el" src="${esc(stationUrl(st.url))}" autoplay></audio>
    <div class="mctl"><button class="btn sm" data-a="lofi-toggle">${ic('pause', 14)}</button><button class="btn sm" data-a="lofi-next" title="Another station">${ic('skip', 14)}</button><input type="range" min="0" max="1" step="0.05" value="${S.settings.lofi.vol}" data-a="lofi-vol"><button class="btn sm" data-go="radio" title="World map">🌍</button></div>`, st.name, 'World radio');
  const el = $('#m-el'); el.volume = S.settings.lofi.vol;
  el.addEventListener('error', () => { if (MEDIA.kind === 'station') toast('📻 ' + st.name + ' is not answering right now: try another station.'); });
  el.addEventListener('playing', () => $('#media .eq')?.classList.remove('off'));
  el.addEventListener('waiting', () => $('#media .eq')?.classList.add('off'));
}
// Station logos that fail to load are replaced by the country flag (inline onerror is not allowed by the page's CSP).
document.addEventListener('error', e => { const t = e.target; if (t && t.tagName === 'IMG' && t.dataset && t.dataset.fb != null) t.replaceWith(document.createTextNode(t.dataset.fb)); }, true);
const ccFlag = cc => /^[A-Z]{2}$/i.test(cc || '') ? String.fromCodePoint(...[...cc.toUpperCase()].map(c => 0x1F1A5 + c.charCodeAt(0))) : '';
