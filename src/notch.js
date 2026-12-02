'use strict';
// Dynamic notch: a liquid-glass pill docked to an edge of the screen (top centre by default) while the main window is minimised.
// Collapsed: timer ring + time + next prayer. Hover: task, timer, controls, music and the overlay's own buttons.
// Drag it anywhere: dropped near an edge it docks to that edge, otherwise it floats where you leave it.
const pill = document.getElementById('pill');
let S = null, glass = false;
const prName = pr => pr && (pr.it || pr.name);
function ring(frac, col) {
  const C = 2 * Math.PI * 9;
  return `<svg class="ring" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="3"/><circle cx="12" cy="12" r="9" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${C * frac} ${C}"/></svg>`;
}
function render() {
  if (!S || !S.pomo) return;
  const p = S.pomo, pr = S.prayer, on = S.lofi && S.lofi.on;
  const col = p.mode === 'focus' ? '#ffe3a6' : '#8ff0dc';
  const eq = on ? '<span class="bars"><i></i><i></i><i></i><i></i></span>' : '';
  document.getElementById('mini').innerHTML = `${ring(p.running ? p.frac : 1, col)}<span class="t">${ovEsc(p.txt)}</span><span class="lbl">${p.running ? ovEsc(p.label) : ovEsc(S.subj && S.subj.short) + ' · ' + OVT.paused}</span>${eq}<span class="sp"></span>
    ${pr ? `<span class="pr">${ovEsc(prName(pr))} ${ovEsc(pr.hhmm)}</span>` : ''}`;
  document.getElementById('full').innerHTML = `
    <div class="row"><span class="chip"><span class="dot" style="background:${ovEsc(S.subj && S.subj.color)}"></span>${ovEsc(S.subj && S.subj.short)}</span><span class="task">${ovEsc(p.task || OVT.none)}</span>
      <span class="foot ${S.hol && S.hol.kind === 'ramadan' ? 'ram' : ''}">${ovEsc(S.hol ? S.hol.name + ' · ' : '')}${ovEsc(S.hijri || '')}</span>${ovButtons(glass, 'bubble')}</div>
    <div class="row main"><span class="radio">${OVI.radio}</span><span class="vsep"></span>
      <div class="clock"><span class="mode">${p.mode === 'focus' ? OVI.book : OVI.cup}${ovEsc(p.label || (p.mode === 'focus' ? OVT.focus : OVT.brk))}${p.running ? '' : ' · ' + OVT.paused}</span>
        <span class="big">${ovEsc(p.txt)}</span><div class="prog"><i style="width:${(1 - p.frac) * 100}%"></i></div></div>
      <button class="play" data-c="toggle" title="${p.running ? OVT.pause : OVT.start}">${p.running ? OVI.pause : OVI.play}</button>
      <button class="gl" data-c="skip" title="${OVT.skip}">${OVI.skip}</button>
      <button class="music" data-c="lofi" title="${OVT.music}">${on ? OVI.wave : OVI.note}<span>${ovEsc(on ? S.lofi.name : 'Lofi')}</span>${OVI.chev}</button>
      <button class="gl" data-c="open" title="${OVT.open}">${OVI.open}</button></div>
    <div class="row foot">${pr ? `🕌 <b>${ovEsc(prName(pr))}</b>&nbsp;${OVT.at} ${ovEsc(pr.hhmm)} · ${OVT.in} ${ovEsc(pr.inTxt)}` : ''}<span class="sp"></span>${p.today} 🍅 ${OVT.today}${S.exam ? ' · ' : ''}${S.exam ? `📅 ${ovEsc(S.exam.t)} ${OVT.in} <b>&nbsp;${S.exam.days} ${OVT.d}</b>` : ''}</div>`;
}
ov.on('status', s => { S = s; render(); });
ov.on('notch:glass', g => { glass = !!g; document.body.classList.toggle('glass', glass); render(); });
ov.on('notch:side', side => { document.body.className = document.body.className.replace(/\bside-\w+/g, '').trim() + ' side-' + side; });
ov.on('pulse', () => { pill.classList.remove('pulse'); void pill.offsetWidth; pill.classList.add('pulse'); });
// Open/close comes from the main process, which polls the cursor (works even when another app has focus).
ov.on('notch:hover', over => pill.classList.toggle('open', !!over && !pill.classList.contains('drag')));
pill.addEventListener('mouseenter', () => ov.send('notch:mouse', false));
// Drag: the main process moves the window with the cursor and docks it when it is dropped.
let down = null, dragged = false;
pill.addEventListener('pointerdown', e => {
  if (e.button !== 0 || e.target.closest('[data-c]')) return;
  pill.setPointerCapture(e.pointerId); down = { x: e.screenX, y: e.screenY, moved: false };
});
pill.addEventListener('pointermove', e => {
  if (!down || down.moved || Math.hypot(e.screenX - down.x, e.screenY - down.y) <= 5) return;
  down.moved = true; pill.classList.add('drag'); pill.classList.remove('open'); ov.send('notch:down');
});
pill.addEventListener('pointerup', () => {
  if (!down) return;
  dragged = down.moved; if (dragged) { pill.classList.remove('drag'); ov.send('notch:up'); }
  down = null;
});
pill.addEventListener('click', e => {
  if (dragged) { dragged = false; return; }
  const b = e.target.closest('[data-c]');
  if (b) ov.send('notch:cmd', b.dataset.c); else if (!pill.classList.contains('open')) ov.send('notch:cmd', 'open');
});
pill.addEventListener('dblclick', e => { if (!e.target.closest('[data-c]')) ov.send('notch:cmd', 'open'); });
pill.addEventListener('contextmenu', e => { e.preventDefault(); ov.send('notch:menu'); });
