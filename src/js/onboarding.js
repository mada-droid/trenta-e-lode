/* Full Mark: first-run setup wizard and the interactive tutorial (coach marks). */
'use strict';

// ─── Setup wizard ────────────────────────────────────────────────────────
const ONB = { step: 0, geo: [], pick: null, dl: '' };
// While the wizard is open its dialogs (Edit subject…) show above it (body.onb); closing it closes them too.
function onbOpen(step = 0) { ONB.step = step; $('#onb').classList.remove('hidden'); document.body.classList.add('onb'); onbRender(); }
function onbClose() { $('#onb').classList.add('hidden'); document.body.classList.remove('onb'); closeModal(); }
function onbRender() {
  const s = S.settings, steps = ['Welcome', 'Subjects', 'Prayer times', 'Ready'];
  const dots = `<div class="onb-steps">${steps.map((t, i) => `<span class="${i === ONB.step ? 'on' : i < ONB.step ? 'done' : ''}"><i>${i < ONB.step ? '✓' : i + 1}</i>${t}</span>`).join('')}</div>`;
  let body = '';
  if (ONB.step === 0) body = `
    <div class="onb-hero"><img src="../build/icon.png" alt=""><div><h1>Welcome to Full Mark</h1><p class="muted">A free study planner: your subjects, a plan built from your own files, Pomodoro with lofi focus, flashcards and mock exams${''} — plus prayer times for your city if you want them.</p></div></div>
    <label class="f">What should we call you? (optional)<input type="text" id="onb-name" value="${esc(s.name)}" placeholder="Your first name"></label>
    <div class="f">Theme<div class="seg big"><button class="${s.theme === 'light' ? 'on' : ''}" data-a="onb-theme" data-t="light">${ic('sun', 16)} Light</button><button class="${s.theme === 'dark' ? 'on' : ''}" data-a="onb-theme" data-t="dark">${ic('moon', 16)} Dark</button></div></div>
    <div class="f">Data folder (your files, AI requests, offline data)<div class="row"><code class="ell" style="flex:1">${esc(OFFL.hub)}</code><button class="btn sm" data-a="hub-change">Change…</button></div></div>`;
  if (ONB.step === 1) {
    const t = today(), up = subjects().filter(x => !x.exam || x.exam >= t), old = subjects().filter(x => x.exam && x.exam < t);
    body = `
    <h2>Which subjects are you studying?</h2><p class="muted">Add them now (you can rename or remove them later). Dates are day/month/year.</p>
    <div class="onb-sec"><h3>📅 Upcoming exams</h3><p class="small muted">The app plans backwards from the exam date, so it must be today or later (or leave it empty).</p>
      <form class="onb-add" data-form="onb-subj"><input type="text" name="name" placeholder="Subject name, e.g. Linear Algebra" required><input type="date" name="exam" min="${t}" title="Exam date (optional)"><button class="btn pri">Add</button></form>
      <div class="onb-list">${up.map(x => `<div class="row"><span class="dot" style="background:${x.color};width:12px;height:12px"></span><b style="flex:1">${esc(x.name)}</b><span class="small muted">${x.exam ? 'exam ' + dmy(x.exam) : 'no exam date'}</span><button class="btn sm ghost" data-a="subj-edit" data-id="${x.id}">Edit</button></div>`).join('') || '<div class="small faint">No subjects yet.</div>'}</div></div>
    <div class="onb-sec"><h3>✓ Exams already passed</h3><p class="small muted">Optional: exams you have already taken, with the grade, so you keep a record of them.</p>
      ${passedForm()}
      <div class="onb-list">${old.map(x => `<div class="row"><span class="dot" style="background:${x.color};width:12px;height:12px"></span><b style="flex:1">${esc(x.name)}</b><span class="small muted">exam was ${dmy(x.exam)}: set the next date</span><button class="btn sm ghost" data-a="subj-edit" data-id="${x.id}">Edit</button></div>`).join('')}${passedRows()}</div></div>`;
  }
  if (ONB.step === 2) body = `
    <h2>Prayer times and Islamic reminders</h2><p class="muted">Prayer times for your city (computed offline), the Hijri calendar, Ramaḍān and ʿĪd styling, and gentle adhkar / Qur’an reminders while you study.</p>
    <div class="seg big"><button class="${islamicOn() ? 'on' : ''}" data-a="onb-islamic" data-v="1">Yes, turn them on</button><button class="${!islamicOn() ? 'on' : ''}" data-a="onb-islamic" data-v="0">No thanks</button></div>
    ${islamicOn() ? `<form class="row" data-form="onb-geo" style="margin-top:14px"><input type="text" name="q" placeholder="Search your city…" style="flex:1" required><button class="btn sm pri">Search</button></form>
      ${geoHereRow()}
      <div class="onb-geo">${ONB.geo.map((g, i) => `<button class="geo-row ${ONB.pick === g ? 'on' : ''}" data-a="onb-geo-pick" data-i="${i}">📍 <b>${esc(g.name)}</b> <span class="muted">${esc(g.region)}</span></button>`).join('')}</div>
      ${s.location ? `<div class="small" style="margin-top:8px">✓ <b>${esc(s.location.name)}</b> · ${esc(METHODS[s.location.method] || s.location.method)} (you can change the method in Prayers)</div>` : ''}
      <div class="row" style="margin-top:14px">${CONTENT_RUN ? '<span class="spin"></span>' : OFFL.adhkar.length ? '' : '<button class="btn sm" data-a="content-dl">Download adhkar, duʿāʾ & Qur’an passages (≈ 10 MB)</button>'}<span id="dl-prog" class="small muted">${esc(ONB.dl || (OFFL.adhkar.length ? '✓ Adhkar, duʿāʾ and Qur’an passages are saved' : ''))}</span></div>` : ''}`;
  if (ONB.step === 3) body = `
    <h2>You are ready${s.name ? ', ' + esc(s.name) : ''}!</h2>
    <ol class="onb-how"><li><b>Materials</b>: upload your files, one folder per topic.</li><li>Press <b>Reload</b>: the app builds your plan, tasks and calendar until the exam.</li><li>Optional: <b>Ask an AI</b> (Claude, ChatGPT or Gemini) for topics, YouTube videos and flashcards.</li><li>Study with the <b>Pomodoro</b>, tick tasks off, and see them in <b>Completed</b>.</li></ol>
    <p class="muted">A short guided tour shows you where everything is. You can replay it any time from the <b>?</b> button.</p>`;
  $('#onb .onb-box').innerHTML = `${dots}<div class="onb-body">${body}</div>
    <div class="row onb-foot">${ONB.step ? '<button class="btn ghost" data-a="onb-back">← Back</button>' : ''}<span class="sp"></span>
      ${ONB.step < 3 ? `<button class="btn pri" data-a="onb-next">${ONB.step === 1 && !hasSubjects() ? 'Skip for now' : 'Next'} →</button>` : '<button class="btn ghost" data-a="onb-finish">Skip the tour</button><button class="btn cta" data-a="onb-finish" data-tour="1">Start the tour</button>'}</div>`;
}
async function onbAction(a, d, el) {
  const nm = $('#onb-name'); if (nm) S.settings.name = nm.value.trim(); // keep the typed name when the theme re-renders the step
  if (a === 'onb-next') { if (ONB.step === 0) { S.settings.name = ($('#onb-name')?.value || '').trim(); save(); } ONB.step++; onbRender(); if (ONB.step === 2) contentAuto(); }
  if (a === 'onb-back') { ONB.step--; onbRender(); }
  if (a === 'onb-theme') { S.settings.theme = d.t; document.body.classList.toggle('light', d.t === 'light'); save(); sendPrefs(); onbRender(); }
  if (a === 'onb-islamic') { S.settings.islamic = d.v === '1'; save(); sendPrefs(); onbRender(); contentAuto(); }
  if (a === 'onb-geo-here') return geoHere(el);
  if (a === 'onb-geo-pick') { const g = ONB.geo[+d.i]; ONB.pick = g; await setLocation(g); onbRender(); }
  if (a === 'onb-finish') { S.onboarded = true; save(); onbClose(); topbar(); go('today'); if (d.tour) setTimeout(() => tourStart(), 300); }
}
// Adhkar, duʿāʾ and Qur’an passages (about 10 MB): downloaded by themselves in the background as soon as the Islamic part
// is on (in the wizard, in Settings, or at start-up if they are still missing). The button stays for downloading again.
let CONTENT_RUN = null;
// "Use my current location" (Prayers, Settings and the wizard): Windows location services, then the prayer times at once.
let GEO_MSG = '';
async function geoHere(el) {
  if (el) el.disabled = true; GEO_MSG = 'Finding where you are…'; const m = $('#geo-msg'); if (m) m.textContent = GEO_MSG;
  const g = await window.api.geoHere().catch(() => ({ error: 'unknown' }));
  GEO_MSG = g.error === 'denied' ? 'Windows location is turned off for apps. Turn on “Location” and “Let desktop apps access your location” in Windows Settings, or search your city.'
    : g.error ? 'Your location could not be found right now: search your city instead.' : '';
  if (!g.error) { await setLocation(g); sub.geo = []; sub.geoPick = null; ONB.geo = []; ONB.pick = null; topbar(); }
  if (!$('#onb').classList.contains('hidden')) onbRender(); else render();
}
const geoHereRow = () => `<div class="row wrap"><button type="button" class="btn sm" data-a="${$('#onb') && !$('#onb').classList.contains('hidden') ? 'onb-geo-here' : 'geo-here'}">📍 Use my current location</button><span class="small muted" id="geo-msg">${esc(GEO_MSG)}</span>${/Windows Settings/.test(GEO_MSG) ? '<button type="button" class="btn sm ghost" data-a="geo-settings">Open Windows location settings</button>' : ''}</div>`;
function contentAuto(force) {
  if (CONTENT_RUN || !islamicOn() || (!force && OFFL.adhkar.length && OFFL.verses.length)) return CONTENT_RUN;
  ONB.dl = 'Downloading adhkar, duʿāʾ and Qur’an passages…'; const pr = $('#dl-prog'); if (pr) pr.textContent = ONB.dl;
  CONTENT_RUN = window.api.contentDownload(['verses', 'adhkar', 'duas']).then(async r => {
    OFFL = { ...OFFL, ...(await window.api.offline()) };
    ONB.dl = r.error ? 'Stopped: ' + r.error : `✓ ${r.adhkar || 0} adhkar, ${r.duas || 0} duʿāʾ and ${r.verses || 0} Qur’an passages saved`;
    return r;
  }).catch(e => { ONB.dl = 'Stopped: ' + (e.message || e); return { error: ONB.dl }; }).finally(() => {
    CONTENT_RUN = null;
    if (!$('#onb').classList.contains('hidden')) onbRender(); else if (['prayers', 'settings'].includes(view)) render();
  });
  if (!$('#onb').classList.contains('hidden')) onbRender(); else if (['prayers', 'settings'].includes(view)) render();
  return CONTENT_RUN;
}
async function setLocation(g, method, madhab) {
  const loc = { name: g.name, region: g.region, lat: g.lat, lon: g.lon, tz: g.tz, cc: g.cc, method: method || g.method, madhab: madhab || g.madhab };
  S.settings.location = loc; save();
  await window.api.prayerSet(loc);
  sendPrefs();
  OFFL = { ...OFFL, ...(await window.api.offline()) };
  applyHoliday();
  toast('📍 Prayer times for ' + g.name + ' ready');
}

// ─── Guided tour ─────────────────────────────────────────────────────────
const TOUR = [
  { sel: '#subj', title: 'Your subjects', text: 'Switch between your subjects here, or add a new one. Each subject has its own plan, topics, flashcards and exams.' },
  { view: 'today', sel: '[data-nav=today]', title: 'Today', text: 'Your dashboard: today’s tasks, the countdown to the exam, your readiness, the week and the next prayer.' },
  { view: 'materials', sel: '#dz', title: '1 · Upload your files', text: 'Write a topic (it becomes a folder), then drop lecture notes, slides or exercises here. Repeat for every topic.' },
  { view: 'materials', sel: '.reload-card', title: '2 · Build the plan', text: 'Press Reload: every file becomes a study or practice task, every topic gets a review, and everything is spread until your exam date.' },
  { view: 'materials', sel: '.ai-card', title: '3 · Ask an AI (optional)', text: 'Claude, ChatGPT or Gemini can read your files and add real topics, objectives, YouTube lectures and flashcards. Pick your own app or your browser: Full Mark does the rest by itself.' },
  { view: 'plan', sel: '.weeks', title: 'Study plan', text: 'The calendar of your plan. Click a day to see its tasks; late tasks can be moved to the lightest day with ⇥.' },
  { view: 'pomodoro', sel: '.pomo', title: 'Pomodoro', text: 'Focus for 25 minutes, then a break. Link a task so the time is counted on its subject and topic.' },
  { view: 'pomodoro', sel: '.zen-card', title: 'Full-screen focus', text: 'Choose an animated scene and go full screen. With a YouTube lofi radio selected, the live stream itself becomes the background.' },
  { view: 'pomodoro', sel: '.lofi-card', title: 'Lofi music', text: 'Offline generated lofi, or Lofi Girl / Chillhop live radios: the app always finds the stream that is live now.' },
  { view: 'done', sel: '[data-nav=done]', title: 'Completed', text: 'Everything you tick off ends up here, grouped by day — including the tasks you caught up on late.' },
  { view: 'prayers', sel: '[data-nav=prayers]', title: 'Prayers', text: 'Prayer times for your city, the Hijri calendar, Ramaḍān and ʿĪd, and the adhkar / Qur’an reminders.', if: () => islamicOn() },
  { sel: '.search', title: 'Search and commands', text: 'Press Ctrl K to jump to any page, topic, to-do or flashcard.' },
  { sel: '[data-a=tour]', title: 'That’s it!', text: 'Replay this tour any time from here. Good luck with your exams!' },
];
let TI = 0;
function tourStart() { closeModal(); TI = 0; tourShow(); }
function tourEnd() { $('#tour').classList.add('hidden'); S.toured = true; save(); }
function tourShow() {
  while (TI < TOUR.length && TOUR[TI].if && !TOUR[TI].if()) TI++;
  if (TI >= TOUR.length) return tourEnd();
  const st = TOUR[TI];
  if (st.view && view !== st.view) go(st.view);
  requestAnimationFrame(() => setTimeout(() => {
    const el = document.querySelector(st.sel), t = $('#tour');
    t.classList.remove('hidden');
    if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2 - 100, top: innerHeight / 2 - 40, width: 200, height: 80 };
    const m = el ? 8 : 0, hole = t.querySelector('.hole'), bub = t.querySelector('.bubble');
    if (!el) Object.assign(r, { left: innerWidth / 2, top: innerHeight / 2 - 90, width: 0, height: 0 }); // not on screen (e.g. no subject yet): all blurred
    hole.style.display = el ? '' : 'none';
    const L = Math.max(0, r.left - m), T = Math.max(0, r.top - m), R = Math.min(innerWidth, r.left + r.width + m), B = Math.min(innerHeight, r.top + r.height + m);
    Object.assign(hole.style, { left: L + 'px', top: T + 'px', width: R - L + 'px', height: B - T + 'px' });
    const sh = t.querySelectorAll('.shade');
    Object.assign(sh[0].style, { left: 0, top: 0, width: '100vw', height: T + 'px' });
    Object.assign(sh[1].style, { left: 0, top: B + 'px', width: '100vw', height: Math.max(0, innerHeight - B) + 'px' });
    Object.assign(sh[2].style, { left: 0, top: T + 'px', width: L + 'px', height: B - T + 'px' });
    Object.assign(sh[3].style, { left: R + 'px', top: T + 'px', width: Math.max(0, innerWidth - R) + 'px', height: B - T + 'px' });
    bub.innerHTML = `<small>${TI + 1} / ${TOUR.length}</small><h3>${esc(st.title)}</h3><p>${esc(st.text)}</p>
      <div class="row">${TI ? '<button class="btn sm ghost" data-a="tour-prev">Back</button>' : ''}<span class="sp"></span><button class="btn sm ghost" data-a="tour-end">Skip</button><button class="btn sm pri" data-a="tour-next">${TI === TOUR.length - 1 ? 'Finish' : 'Next'}</button></div>`;
    const bw = 340, bh = bub.offsetHeight || 170;
    let x = el ? r.left + r.width + 18 : (innerWidth - bw) / 2, y = r.top;
    if (x + bw > innerWidth - 12) x = r.left - bw - 18;
    if (x < 12) { x = Math.min(Math.max(12, r.left), innerWidth - bw - 12); y = r.top + r.height + 18; if (y + bh > innerHeight - 12) y = r.top - bh - 18; }
    y = Math.min(Math.max(12, y), innerHeight - bh - 12);
    Object.assign(bub.style, { left: x + 'px', top: y + 'px' });
  }, 120));
}
window.addEventListener('resize', () => { if (!$('#tour').classList.contains('hidden')) tourShow(); });

// ─── Exams already passed (S.passed): a simple record with the grade ─────
const dmy = d => d ? d.split('-').reverse().join('/') : '';
function passedForm() {
  return `<form class="onb-add" data-form="passed-add"><input type="text" name="name" placeholder="Subject, e.g. Calculus I" required><input type="date" name="date" max="${today()}" title="Exam date"><input type="text" name="grade" placeholder="Grade (e.g. 28, A)" style="max-width:150px"><button class="btn">Add</button></form>`;
}
function passedRows() {
  return (S.passed || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(x => `<div class="row"><span class="dot" style="background:var(--ok);width:12px;height:12px"></span><b style="flex:1">${esc(x.name)}</b><span class="small muted">${x.date ? dmy(x.date) : ''}</span>${x.grade ? `<span class="pill">${esc(x.grade)}</span>` : ''}<button class="btn sm ghost danger" data-a="passed-del" data-id="${x.id}" title="Remove">✕</button></div>`).join('');
}
function passedCard() {
  return `<div class="card grid"><div class="row"><h2 style="margin:0">Exams already passed</h2><span class="sp"></span><span class="small muted">${(S.passed || []).length || ''}</span></div>${passedForm()}<div class="onb-list">${passedRows() || '<div class="small faint">None yet.</div>'}</div></div>`;
}
