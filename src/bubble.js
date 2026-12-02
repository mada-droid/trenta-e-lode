'use strict';
// The bubble: a sphere of aqua glass on the edge of the screen (see dock.js). Orb: the timer as an orbit + time. Hover: a glass panel
// with the task, the timer, the controls, the overlay's own buttons and the next prayer. Drag it anywhere, click to reopen the app.
const orb = document.getElementById('orb'), panel = document.getElementById('panel');
let S = null, restT = null, glass = false;
const prName = pr => pr && (pr.it || pr.name);
function render() {
  if (!S || !S.pomo) return;
  const p = S.pomo, pr = S.prayer, C = 2 * Math.PI * 46, f = p.running ? p.frac : 1, on = S.lofi && S.lofi.on;
  const arc = document.getElementById('arc'), tip = document.getElementById('tip'), a = 2 * Math.PI * f;
  arc.setAttribute('stroke-dasharray', `${C * f} ${C}`); arc.style.opacity = p.running ? 1 : 0.45;
  tip.setAttribute('cx', 50 + 46 * Math.cos(a)); tip.setAttribute('cy', 50 + 46 * Math.sin(a)); tip.style.opacity = p.running ? 1 : 0;
  document.getElementById('core').innerHTML = `<span class="cap">${p.mode === 'focus' ? OVI.cap : OVI.cup}</span><b>${ovEsc(p.txt)}</b><small>${ovEsc(p.running ? p.label : OVT.paused)}</small>`;
  orb.classList.toggle('running', !!p.running);
  panel.innerHTML = `
    <div class="row"><span class="chip"><span class="dot" style="background:${ovEsc(S.subj && S.subj.color)}"></span>${ovEsc(S.subj && S.subj.short)}</span><span class="task">${ovEsc(p.task || OVT.none)}</span>${ovButtons(glass, 'notch')}</div>
    <div class="row"><span class="timer">${OVI.watch}<span class="big">${ovEsc(p.txt)}</span></span><div class="meta"><span class="foot">${ovEsc(p.label)}${p.running ? '' : ' · ' + OVT.paused} · ${p.today} 🍅 ${OVT.today}</span><div class="prog"><i style="width:${(1 - p.frac) * 100}%"></i></div></div></div>
    <div class="btns"><button class="pri" data-c="toggle" title="${p.running ? OVT.pause : OVT.start}">${p.running ? OVI.pause : OVI.play}</button><button data-c="skip" title="${OVT.skip}">${OVI.skip}</button>
      <button class="music" data-c="lofi" title="${OVT.music}${on ? ' · ' + ovEsc(S.lofi.name) : ''}">${on ? OVI.wave : OVI.note}</button><button data-c="open" title="${OVT.open}">${OVI.open}</button></div>
    <div class="row foot">${pr ? `🕌 <b>${ovEsc(prName(pr))}</b>&nbsp;${OVT.at} ${ovEsc(pr.hhmm)} · ${OVT.in} ${ovEsc(pr.inTxt)}` : S.exam ? `📅 ${ovEsc(S.exam.t)} ${OVT.in} <b>&nbsp;${S.exam.days} ${OVT.d}</b>` : on ? `♫ ${ovEsc(S.lofi.name)}` : ''}</div>`;
}
function rest() { clearTimeout(restT); orb.classList.remove('rest'); restT = setTimeout(() => orb.classList.add('rest'), 3500); }
ov.on('status', s => { S = s; render(); });
ov.on('notch:glass', g => { glass = !!g; document.body.classList.toggle('glass', glass); render(); });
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
