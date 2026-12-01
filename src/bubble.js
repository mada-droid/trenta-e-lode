'use strict';
// The bubble: a glass squircle at the right edge (see dock.js). Orb: timer ring + time. Hover: a glass panel with
// the task, the timer, controls and the next prayer. Drag it anywhere on the screen, click to reopen the app.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const IT = new URLSearchParams(location.search).get('lang') === 'it';
const T = IT
  ? { paused: 'in pausa', none: 'Nessuna attività collegata', today: 'oggi', at: 'alle', in: 'tra', d: 'g', pause: 'Pausa', start: 'Avvia', skip: 'Salta', open: 'Apri l’app' }
  : { paused: 'paused', none: 'No task linked', today: 'today', at: 'at', in: 'in', d: 'd', pause: 'Pause', start: 'Start', skip: 'Skip', open: 'Open the app' };
document.documentElement.lang = IT ? 'it' : 'en';
const orb = document.getElementById('orb'), panel = document.getElementById('panel');
let S = null, restT = null;
const prName = pr => pr && (pr.it || pr.name);
function render() {
  if (!S || !S.pomo) return;
  const p = S.pomo, pr = S.prayer, C = 2 * Math.PI * 44;
  document.getElementById('arc').setAttribute('stroke-dasharray', `${C * (p.running ? p.frac : 1)} ${C}`);
  document.getElementById('arc').style.opacity = p.running ? 1 : 0.45;
  document.getElementById('core').innerHTML = `<b>${esc(p.txt)}</b><small>${esc(p.running ? p.label : T.paused)}</small>`;
  orb.classList.toggle('running', !!p.running);
  panel.innerHTML = `
    <div class="row"><span class="chip"><span class="dot" style="background:${esc(S.subj && S.subj.color)}"></span>${esc(S.subj && S.subj.short)}</span><span class="task">${esc(p.task || T.none)}</span></div>
    <div class="row"><span class="big">${esc(p.txt)}</span><div class="meta"><span class="foot">${esc(p.label)}${p.running ? '' : ' · ' + T.paused} · ${p.today} 🍅 ${T.today}</span><div class="prog"><i style="width:${(1 - p.frac) * 100}%"></i></div></div></div>
    <div class="btns"><button class="pri" data-c="toggle" title="${p.running ? T.pause : T.start}">${p.running ? '❚❚' : '▶'}</button><button data-c="skip" title="${T.skip}">⏭</button>
      <button data-c="lofi" title="Lofi">${S.lofi && S.lofi.on ? '♫' : '♪'}</button><button data-c="open" title="${T.open}">⤢</button></div>
    <div class="row foot">${pr ? `🕌 <b>${esc(prName(pr))}</b>&nbsp;${T.at} ${esc(pr.hhmm)} · ${T.in} ${esc(pr.inTxt)}` : S.exam ? `📅 ${esc(S.exam.t)} ${T.in} <b>&nbsp;${S.exam.days} ${T.d}</b>` : ''}</div>`;
}
function rest() { clearTimeout(restT); orb.classList.remove('rest'); restT = setTimeout(() => orb.classList.add('rest'), 3500); }
ov.on('status', s => { S = s; render(); });
ov.on('dock:tint', t => {
  const r = document.documentElement.style;
  for (const k of ['tint', 'deep', 'light', 'glow']) r.setProperty('--' + k, t[k]);
  document.body.classList.toggle('brightbg', !t.dark);
});
ov.on('dock:theme', t => document.body.classList.toggle('light', t === 'light'));
ov.on('dock:layout', l => {
  const r = document.documentElement.style; r.setProperty('--by', l.by + 'px'); r.setProperty('--py', l.py + 'px');
  document.body.classList.toggle('left', l.side === 'left');
});
ov.on('dock:open', o => { document.body.classList.toggle('open', !!o); if (o) rest(); });
ov.on('pulse', () => { orb.classList.remove('pulse'); void orb.offsetWidth; orb.classList.add('pulse'); rest(); });
let down = null;
orb.addEventListener('pointerdown', e => { if (e.button !== 0) return; orb.setPointerCapture(e.pointerId); down = { x: e.screenX, y: e.screenY, moved: false }; orb.classList.add('grab'); ov.send('dock:down'); });
orb.addEventListener('pointermove', e => { if (down && Math.hypot(e.screenX - down.x, e.screenY - down.y) > 4) down.moved = true; });
orb.addEventListener('pointerup', () => { if (!down) return; orb.classList.remove('grab'); ov.send('dock:up', down.moved); down = null; rest(); });
orb.addEventListener('contextmenu', e => { e.preventDefault(); ov.send('dock:menu'); });
orb.addEventListener('mouseenter', rest);
panel.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) ov.send('dock:cmd', b.dataset.c); });
panel.addEventListener('contextmenu', e => { e.preventDefault(); ov.send('dock:menu'); });
rest();
