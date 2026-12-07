/* Full Mark: modal, quick add, catch-up plan, search, every click/change/submit handler, and boot. */
'use strict';

// ─── Modal ───────────────────────────────────────────────────────────────
function modal(html) { const m = $('#modal'); m.querySelector('.modal-box').innerHTML = html; m.classList.remove('hidden'); math(m); const i = m.querySelector('input:not([type=radio]):not([type=checkbox])'); i && i.focus(); }
function closeModal() { $('#modal').classList.add('hidden'); }

// ─── Natural-language quick add ──────────────────────────────────────────
// "redo exercise 7 tomorrow !! #limits 2🍅" → due tomorrow, high priority, topic "limits", estimate 2.
function parseQuick(q) {
  let title = q, due = null, prio = 1, topic = '', est = 1;
  const t = today(), wd = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  title = title.replace(/(!{1,3})(?=\s|$)/, m => { prio = Math.min(3, m.length + 1); return ''; });
  title = title.replace(/#(\S+)/, (_, k) => { const f = TOPICS.find(x => x.id.startsWith(k.toLowerCase()) || x.t.toLowerCase().includes(k.toLowerCase())); if (f) topic = f.id; return ''; });
  title = title.replace(/(\d+)\s*🍅/, (_, n) => { est = +n; return ''; });
  title = title.replace(/\b(\d{4}-\d{2}-\d{2})\b/, (_, d) => { due = d; return ''; });
  title = title.replace(/\bin (\d+) days?\b/i, (_, n) => { due = addDays(t, +n); return ''; });
  title = title.replace(/\b(today|tomorrow|day after tomorrow)\b/i, m => { due = addDays(t, { today: 0, tomorrow: 1, 'day after tomorrow': 2 }[m.toLowerCase()]); return ''; });
  title = title.replace(/\b(?:on |next )?(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i, (m, k) => { const i = wd.indexOf(k.toLowerCase()); const cur = new Date().getDay(); due = addDays(t, ((i - cur + 7) % 7) || 7); return ''; });
  title = title.replace(/\b(\d{1,2})\/(\d{1,2})\b/, (_, d, m) => { const now = new Date(); const y = +m < now.getMonth() + 1 - 2 ? now.getFullYear() + 1 : now.getFullYear(); due = `${y}-${pad(m)}-${pad(d)}`; return ''; });
  return { title: title.replace(/\s+/g, ' ').trim(), due, prio, topic, est };
}

// ─── Catch-up plan for the next exam ─────────────────────────────────────
function recoveryPlan() {
  const t = today();
  const target = S.exams.find(e => e.date > t && S.outcome[e.id] !== 'passed');
  if (!target) return toast('No upcoming exam.');
  const from = addDays(t, 1), to = addDays(target.date, -1);
  const weak = TOPICS.filter(x => x.id !== 'oral').map(x => [x, (S.mastery[x.id] || 0) / 5 * 0.5 + topicProgress(x.id).all * 0.5]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
  if (!weak.length) return toast('The subject needs topics first: upload files and press Reload.');
  const simsLeft = SIMS.map(s => s.id);
  const n = daysBetween(from, to) + 1;
  if (n < 2) return toast('Too little time for a plan: light review and flashcards!');
  const misc = weak[0].id;
  for (let i = 0; i < n; i++) {
    const d = addDays(from, i), list = [];
    if (i === n - 1) list.push(['cards', misc, 2, 'Eve of the exam: light flashcards and the formula sheet. Early night.']);
    else if (i % 4 === 3) { const s = simsLeft.shift(); list.push(['mock', misc, 6, s ? `Timed mock exam: ${SIMS.find(x => x.id === s).t}` : 'Timed mock exam: past paper or mixed exercises']); list.push(['review', misc, 1, 'Self-grading and Mistakes log']); }
    else {
      const a = weak[(i * 2) % weak.length], b = weak[(i * 2 + 1) % weak.length];
      const ex = x => (x.es[0] ? [x.es[0].r] : x.lez[0] ? [x.lez[0]] : []);
      list.push(['practice', a.id, 3, `Strengthen: ${a.t}`, ex(a)]);
      list.push(['practice', b.id, 2, `Strengthen: ${b.t}`, ex(b)]);
      list.push(['review', misc, 1, 'Mistakes log: redo 2 open mistakes']);
      list.push(['cards', misc, 1, 'Today’s flashcards']);
    }
    S.extra[d] = (S.extra[d] || []).filter(x => !x.auto).concat(list.map(task => ({ id: uid(), auto: true, task })));
  }
  save(); toast(`Catch-up plan created until ${fmtDay(to)} (${target.t})`); render();
}

// ─── Search / command palette ────────────────────────────────────────────
function searchResults(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const out = [];
  for (const [id, t] of Object.entries(VIEW_TITLE())) if (t.toLowerCase().includes(q)) out.push({ ic: id, t, s: 'Go to page', run: () => go(id) });
  for (const s of subjects()) if ((s.name + ' ' + s.code).toLowerCase().includes(q)) out.push({ ic: 'topics', t: s.name, s: 'Switch subject', run: () => switchSubject(s.id) });
  for (const t of TOPICS) if (t.t.toLowerCase().includes(q)) out.push({ ic: 'topics', t: t.t, s: 'Topic', run: () => go('topics', { topic: t.id }) });
  for (const x of S.todos.filter(y => !y.done)) if (x.title.toLowerCase().includes(q)) out.push({ ic: 'todo', t: x.title, s: 'To-do', run: () => go('todo') });
  if ('focus lofi zen full screen'.includes(q)) out.push({ ic: 'lofi', t: 'Full-screen focus mode', s: 'Command', run: zenOn });
  if ('tutorial tour help'.includes(q)) out.push({ ic: 'spark', t: 'Replay the tutorial', s: 'Command', run: tourStart });
  if ('add subject new subject'.includes(q)) out.push({ ic: 'plus', t: 'Add a subject', s: 'Command', run: () => subjectModal() });
  if (CARDS.some(c => (c[1] + c[2]).toLowerCase().includes(q))) out.push({ ic: 'formulas', t: `Search “${q}” in the formula sheet`, s: 'Formula sheet', run: () => go('formulas', { q }) });
  return out.slice(0, 8);
}
let SR = [];
function showSearch() {
  const q = $('#q').value, box = $('#q-res');
  SR = searchResults(q);
  box.innerHTML = SR.map((r, i) => `<button data-a="sr" data-i="${i}">${ic(r.ic, 16)}<span><b>${esc(r.t)}</b><small>${esc(r.s)}</small></span></button>`).join('') || (q ? '<div class="small muted" style="padding:10px">No results</div>' : '');
  box.classList.toggle('on', !!q);
}
function switchSubject(id) { bindSubject(id); sub_menu = false; save(); go(view, {}); toast('Subject: ' + SUBJ.def.name); }

// ─── AI answers ──────────────────────────────────────────────────────────
const KIND_ALIAS = { teoria: 'theory', esercizi: 'practice', exercise: 'practice', exercises: 'practice', sim: 'mock', simulation: 'mock', ripasso: 'review', flash: 'cards', flashcards: 'cards', orale: 'oral', riposo: 'rest', study: 'theory', reading: 'theory', lecture: 'theory' };
function parseAiJson(txt) {
  txt = String(txt || '').trim();
  const m = txt.match(/```(?:json)?\s*([\s\S]*?)```/); if (m) txt = m[1];
  try { return JSON.parse(txt); } catch { /* try the outermost braces */ }
  const a = txt.indexOf('{'), b = txt.lastIndexOf('}');
  if (a >= 0 && b > a) try { return JSON.parse(txt.slice(a, b + 1)); } catch { /* invalid */ }
  return null;
}
const looksLikeAnswer = d => !!d && typeof d === 'object' && !Array.isArray(d) && ['topics', 'plan', 'cards', 'videos'].some(k => d[k] && typeof d[k] === 'object');
async function importAi(sel, raw, quiet) {
  const data = parseAiJson(raw);
  if (quiet && !looksLikeAnswer(data)) return false; // automatic mode: some other code block, keep waiting
  if (!data || typeof data !== 'object' || Array.isArray(data)) { toast('That does not look like the JSON the AI was asked for. Copy its whole answer, or the ```json block.'); return false; }
  const clean = {};
  for (const k of ['topics', 'videos', 'cards', 'exams', 'phases', 'sims', 'processed', 'followups']) if (Array.isArray(data[k])) clean[k] = data[k];
  if (data.noteReply) clean.noteReply = String(data.noteReply).slice(0, 20000);
  if (data.resources && typeof data.resources === 'object') clean.resources = data.resources;
  if (data.plan && typeof data.plan === 'object') {
    clean.plan = {};
    for (const [d, v] of Object.entries(data.plan)) if (v && Array.isArray(v.tasks)) clean.plan[d] = { note: v.note || '', tasks: v.tasks.filter(Array.isArray).map(t => { const x = t.slice(0, 6); x[0] = KIND[x[0]] ? x[0] : KIND_ALIAS[String(x[0]).toLowerCase()] || 'theory'; x[2] = Math.max(0, Math.min(10, +x[2] || 1)); x[3] = String(x[3] || 'Study'); x[4] = Array.isArray(x[4]) ? x[4] : []; return x; }) };
  }
  let dropped = 0, kept = 0;
  if (clean.videos) {
    toast('Checking the videos on YouTube…');
    const ids = clean.videos.flatMap(v => (v.yt || []).map(y => Array.isArray(y) ? y[0] : y)).filter(x => /^[\w-]{11}$/.test(x));
    const ok = await window.api.ytCheck(ids);
    clean.videos = clean.videos.map(v => {
      const yt = (v.yt || []).map(y => Array.isArray(y) ? y : [y]).filter(y => { const good = ok[y[0]]; if (!good) dropped++; return good; })
        .map(y => [y[0], y[1] || ok[y[0]].title, y[2] || ok[y[0]].ch, y[3] || '']);
      kept += yt.length; return { ...v, yt };
    }).filter(v => v.yt.length && v.id);
  }
  const r = await window.api.subjectMerge(sel.folder, clean);
  // The request this answer belongs to keeps the reply to the note and what was added (see "AI notes").
  const req = aiReqFor(sel);
  if (req) { req.done = Date.now(); if (clean.noteReply) req.reply = clean.noteReply; req.added = { ...r, videos: clean.videos ? clean.videos.length : 0 }; save(); }
  await loadSubjects(); generatePlan(sel.id); bindSubject(CUR); render();
  if (clean.noteReply && req && req.note) setTimeout(() => toast('💬 The AI answered your note: see AI notes'), 4500);
  toast(`Imported: ${plural(r.topics, 'topic')}, ${plural(kept, 'video')}${dropped ? ` (${dropped} not found on YouTube, skipped)` : ''}, ${plural(r.cards, 'flashcard')}, ${plural(r.days, 'day')} of plan`);
  return true;
}

// ─── Asking an AI: app or browser, a 3-step guide, the answer imported from the clipboard ───
const AI_WEB = { claude: 'claude.ai', chatgpt: 'chatgpt.com', gemini: 'gemini.google.com' };
let AI_FOUND = null, AIWAIT = null;
const aiName = k => (AIS.find(x => x[0] === k) || ['', 'the AI'])[1];
function aiNewFiles(sel) {
  const sd = SDATA[sel.folder] || { files: {} }, proc = new Set(sd.data?.processed || []);
  return Object.entries(sd.files || {}).flatMap(([a, xs]) => xs.map(x => a + '/' + x.name)).filter(r => !proc.has(r));
}
// Every "Ask" goes through here: Claude Code works in the data folder. For ChatGPT, Claude and Gemini the student first
// picks their own desktop app or their browser (where they are already signed in: never a window inside Full Mark, where
// Google refuses to sign in); then Full Mark does the rest by itself in that window (aidrive.js).
async function aiAppsKnown() { if (AI_FOUND === null) AI_FOUND = await window.api.aiApps().catch(() => ({})); return AI_FOUND || {}; }
async function aiAsk(sel, ai, note) {
  if (ai === 'claude-code') return askAi(sel, ai, note, 'cli');
  return aiWhere(sel, ai, note);
}
async function aiWhere(sel, ai, note) {
  sub.aiPending = { sel: sel.id, ai, note };
  const n = esc(aiName(ai));
  const draw = () => {
    const found = AI_FOUND && AI_FOUND[ai];
    modal(`<h2>Where do you use ${n}?</h2>
      <p class="small muted">Pick where you are signed in to ${n}. Full Mark then opens it, attaches your files, sends the request and imports the answer by itself.</p>
      <div class="ai-where">
        <button data-a="ai-go" data-via="app" class="${found ? 'found' : ''}"><span class="big">🖥️</span><b>The ${n} app</b><small>${AI_FOUND === null ? 'Looking for it on this computer…' : found ? 'Installed on this computer ✓' : 'Not found here. If it does not open, your browser is used instead.'}</small></button>
        <button data-a="ai-go" data-via="web"><span class="big">🌐</span><b>In the browser</b><small>${AI_WEB[ai] || ''} in your usual browser, where you may already be signed in</small></button>
      </div>
      <div class="row" style="margin-top:10px"><span class="sp"></span><button class="btn" data-a="ai-where-cancel">Cancel</button></div>
`);
  };
  draw();
  if (AI_FOUND === null) { AI_FOUND = await window.api.aiApps().catch(() => ({})); if (sub.aiPending && $('.ai-where')) draw(); }
}
async function askAi(sel, ai, note, via) {
  for (const k in DRAFT) if (String(DRAFT[k]).trim() === String(note || '').trim()) delete DRAFT[k]; // sent: the box starts empty again
  const files = aiNewFiles(sel);
  const r = await window.api.aiRequest({ ai, via, drive: via === 'app' || via === 'web', subject: sel.name, folder: sel.folder, files, note, exam: sel.exam, dailyGoal: S.settings.dailyGoal, focus: S.settings.focus, lang: S.settings.videoLang, busy: busyDays(sel.id), about: subjAbout(sel) });
  for (const x of files) S.files[sel.id + '|' + x] = { req: r.name, at: Date.now() };
  S.requests.push({ id: uid(), subj: sel.id, ai, via: r.via, at: Date.now(), name: r.name, files, note: note || '', v: 2 });
  save();
  if (ai === 'claude-code') { render(); return toast('Claude Code is opening in your data folder. Press Reload when it has finished.'); }
  if (r.via === 'auto') {
    AIWAIT = { subj: sel.id, ai, via: 'auto', name: r.name, n: files.length, att: r.attached.length, note, at: Date.now(), step: 'files', detail: '' };
    render(); return aiAuto();
  }
  if (via === 'app' && r.via !== 'app') toast(`The ${aiName(ai)} app was not found: it opened in your browser instead.`);
  aiWatch.last = r.prompt;
  if (r.drive) { // Full Mark works in the student's own app or browser (aidrive.js) and reports each step
    AIWAIT = { subj: sel.id, ai, via: 'auto', drive: r.via, prompt: r.prompt, folder: r.folder, name: r.name, n: files.length, att: Math.max(0, r.attached.length - 1), note, at: Date.now(), step: 'files', detail: '' };
    render(); return aiAuto();
  }
  AIWAIT = { subj: sel.id, ai, via: r.via, prompt: r.prompt, folder: r.folder, name: r.name, n: r.attached.length, at: Date.now() };
  render(); aiSteps();
}
const aiListenHtml = () => AIWAIT && AIWAIT.via === 'auto' ? `<span class="ai-dot"></span> ${esc(aiAutoLine())}` : '<span class="ai-dot"></span> Waiting for the AI’s answer: copy it and the plan updates by itself.';

// ─── Automatic mode: the app asks the AI by itself (aipilot.js) and reports each step here ───
const AI_STEPS = [['files', 'Combine your files by type'], ['open', 'Open {n}'], ['attach', 'Attach the files'], ['write', 'Write the request'], ['upload', 'Wait for the upload and send'], ['sent', 'Wait for {n} to answer'], ['import', 'Check the videos and import the answer']];
function aiAutoLine() {
  const w = AIWAIT; if (!w) return '';
  const n = aiName(w.ai);
  if (w.drive) return { files: 'Preparing your files…', open: `Opening ${aiWhereName(w)}…`, login: `Sign in to ${n} in ${aiWhereName(w)}: Full Mark carries on by itself.`, focus: `Click the ${n} window once: Full Mark is waiting to paste into it.`, tab: `Go back to the ${n} tab: Full Mark is waiting for it.`,
    attach: 'Attaching your files…', write: 'Writing the request…', upload: 'Uploading and sending…', sent: `Sent. ${n} is answering: this can take a few minutes.`, copy: 'Reading the answer…', answer: 'Importing the answer…', copied: 'Importing the answer…', import: 'Importing the answer…',
    nocopy: `${n} has answered. If the plan does not update, press the Copy button under its answer.`, check: `${n} answered, but not with the study data. Look at its answer: if it shows the JSON block, press its Copy button.`,
    done: 'Done ✓ Your plan is updated.', closed: `The ${n} window was closed.`, error: 'Stopped: ' + (w.detail || 'something went wrong') }[w.step] || '';
  return { files: 'Preparing your files…', open: `Opening ${n}…`, login: `Sign in to ${n} in its window: the app carries on by itself.`, google: `Google does not allow signing in inside another app.`, attach: 'Attaching your files…', write: 'Writing the request…', upload: 'Uploading and sending…',
    sent: `Sent. ${n} is answering: this can take a few minutes.`, import: 'Importing the answer…', done: 'Done ✓ Your plan is updated.', closed: `The ${n} window was closed.`, error: 'Stopped: ' + (w.detail || 'something went wrong') }[w.step] || '';
}
const aiWhereName = w => w.drive === 'app' ? `your ${aiName(w.ai)} app` : `${aiName(w.ai)} in your browser`;
const AI_DSTEP = { login: 'open', copy: 'import', answer: 'import', copied: 'import', nocopy: 'import', check: 'import' };
function aiAuto() {
  const w = AIWAIT; if (!w || w.via !== 'auto') return;
  if (w.drive) return aiDrive();
  const n = esc(aiName(w.ai)), order = AI_STEPS.map(x => x[0]), cur = w.step === 'login' || w.step === 'google' ? order.indexOf('open') : w.step === 'done' ? order.length : order.indexOf(w.step);
  const bad = ['closed', 'error'].includes(w.step);
  modal(`<div class="ai-auto"><h2>Asking ${n} for you</h2>
    <p class="small muted">${w.n ? `${plural(w.n, 'file')} went into ${plural(w.att, 'attachment')} (all PDFs in one PDF, all images in one PDF, all text files in one file).` : 'No new files: only your note is sent.'} You can keep studying: everything happens in the ${n} window, and the plan updates by itself.</p>
    <ol class="ai-run">${AI_STEPS.map(([k, t], i) => `<li class="${i < cur || w.step === 'done' ? 'ok' : i === cur && !bad ? 'now' : ''}">${esc(t.replace('{n}', aiName(w.ai)))}</li>`).join('')}</ol>
    ${w.step === 'login' ? `<div class="ai-note">🔑 <b>Sign in to ${n}</b> in the window that opened. You only need to do this once: then the app attaches the files and sends the request by itself.</div>` : ''}
    ${w.step === 'google' ? `<div class="ai-note">🔑 <b>Google does not allow signing in inside another app</b>, so <i>Continue with Google</i> cannot work in this window. ${w.ai === 'gemini' ? '' : `If you can, sign in to ${n} with your email address instead: the app then carries on by itself. `}Or use ${n} in its own app or in your browser, where you are already signed in: the files and the instructions are prepared for you.
      <div class="row" style="margin-top:8px"><button class="btn sm pri" data-a="ai-manual">Use the ${n} app or my browser</button></div></div>` : ''}
    ${bad ? `<div class="ai-note bad">${esc(aiAutoLine())}</div>` : w.step === 'done' ? `<div class="ai-note ok">${esc(aiAutoLine())}</div>` : w.step === 'login' || w.step === 'google' ? '' : `<div class="ai-listen"><span class="ai-dot"></span> ${esc(aiAutoLine())}</div>`}
    <div class="row" style="margin-top:12px">${w.step !== 'done' && w.step !== 'closed' ? `<button class="btn sm" data-a="ai-show">Show the ${n} window</button>` : ''}${bad ? `<button class="btn sm pri" data-a="ai-retry">Try again</button>` : ''}
      ${w.step !== 'done' ? `<a href="#" class="small" data-a="ai-manual">Do it by hand instead</a>` : ''}<span class="sp"></span><button class="btn" data-a="ai-stop">${w.step === 'done' ? 'Close' : 'Hide'}</button></div></div>`);
}
// The student's own app or browser, driven by Full Mark (aidrive.js).
function aiDrive() {
  const w = AIWAIT, n = esc(aiName(w.ai)), order = AI_STEPS.map(x => x[0]), alert = ['tab', 'focus'].includes(w.step), st = alert ? AI_DSTEP[w.last] || w.last || 'attach' : AI_DSTEP[w.step] || w.step; // an alert keeps the step reached
  const cur = w.step === 'done' ? order.length : order.indexOf(st), bad = ['closed', 'error'].includes(w.step), hint = ['nocopy', 'check'].includes(w.step);
  modal(`<div class="ai-auto"><h2>Asking ${n} for you</h2>
    <p class="small muted">${w.n ? `${plural(w.n, 'file')} went into ${plural(w.att, 'attachment')} (all PDFs in one PDF, all images in one PDF, all text files in one file).` : 'No new files: only your note is sent.'} Full Mark works in ${esc(aiWhereName(w))}, where you are signed in. <b>Please don’t type or click in it</b> until the request is sent; then you can keep studying.</p>
    <ol class="ai-run">${AI_STEPS.map(([k, t], i) => `<li class="${i < cur || w.step === 'done' ? 'ok' : i === cur && !bad && !hint && !alert ? 'now' : ''}">${esc((k === 'open' ? 'Open ' + aiWhereName(w) : t).replace('{n}', aiName(w.ai)))}</li>`).join('')}</ol>
    ${w.step === 'login' ? `<div class="ai-note">🔑 <b>Sign in to ${n}</b> in ${esc(aiWhereName(w))} (as you always do, Google accounts included). Then Full Mark attaches the files and sends the request by itself.</div>` : ''}
    ${w.step === 'focus' ? `<div class="ai-note">👆 <b>Click the ${n} window once</b>: Windows only lets Full Mark paste into it when it is in front.</div>` : ''}
    ${w.step === 'tab' ? `<div class="ai-note">👆 <b>Go back to the ${n} tab</b> in that window: Full Mark carries on as soon as it is in front again.</div>` : ''}
    ${hint ? `<div class="ai-note">${esc(aiAutoLine())}<div class="ai-listen" style="margin-top:6px"><span class="ai-dot"></span> Listening: the answer is imported as soon as it is copied.</div></div>` : ''}
    ${bad ? `<div class="ai-note bad">${esc(aiAutoLine())}</div>` : w.step === 'done' ? `<div class="ai-note ok">${esc(aiAutoLine())}</div>` : ['login', 'focus', 'tab'].includes(w.step) || hint ? '' : `<div class="ai-listen"><span class="ai-dot"></span> ${esc(aiAutoLine())}</div>`}
    <div class="row" style="margin-top:12px">${w.step !== 'done' && w.step !== 'closed' ? `<button class="btn sm" data-a="ai-show">Show the ${n} window</button>` : ''}${bad ? `<button class="btn sm pri" data-a="ai-retry">Try again</button>` : ''}
      ${w.step !== 'done' ? `<a href="#" class="small" data-a="ai-manual">Do it by hand instead</a>` : ''}<span class="sp"></span><button class="btn" data-a="ai-stop">${w.step === 'done' ? 'Close' : 'Hide'}</button></div></div>`);
}
const aiAutoOpen = () => !$('#modal').classList.contains('hidden') && !!$('.ai-auto');
window.api.on('ai:progress', p => {
  if (!AIWAIT || AIWAIT.name !== p.name) return;
  if (AIWAIT.step === 'done') return;
  AIWAIT.step = p.step; AIWAIT.detail = p.detail || ''; if (!['tab', 'focus'].includes(p.step)) AIWAIT.last = p.step;
  if (p.step === 'copied') { aiWatch.last = ''; aiWatch(); setTimeout(() => { if (AIWAIT && AIWAIT.name === p.name && AIWAIT.step === 'copied') { AIWAIT.step = 'check'; if (aiAutoOpen()) aiAuto(); } }, 6000); }
  if (AIWAIT.drive && ['login', 'focus', 'tab', 'closed', 'error'].includes(p.step) && !aiAutoOpen()) aiAuto();
  if (aiAutoOpen()) aiAuto(); else if (p.step === 'login' || p.step === 'google') { aiAuto(); } else { const l = $('#ai-listen-card'); if (l) l.innerHTML = aiListenHtml(); }
  if (p.step === 'error') window.api.notify('Full Mark', aiAutoLine());
});
window.api.on('ai:answer', async a => {
  if (!AIWAIT || AIWAIT.name !== a.name) return window.api.aiAnswerOk(a.name, false);
  const sel = subjDef(AIWAIT.subj);
  const ok = await importAi(sel, a.text, true).catch(() => false);
  window.api.aiAnswerOk(a.name, ok);
  if (ok) {
    AIWAIT.step = 'done'; if (aiAutoOpen()) aiAuto();
    window.api.notify('Full Mark', `${sel.name}: ${aiName(AIWAIT.ai)} answered and your plan is updated.`);
  }
});
function aiSteps() {
  const w = AIWAIT; if (!w) return;
  const n = esc(aiName(w.ai)), where = w.via === 'app' ? `Your ${n} app` : `${n} (${AI_WEB[w.ai]}) in your browser`, nf = Math.max(0, w.n - 1);
  modal(`<h2>Ask ${n} in ${nf ? 4 : 3} steps</h2>
    <p class="small muted">${where} just opened, where you are already signed in. ${nf ? `Your files are combined into ${plural(nf, 'attachment')}.` : 'No new files: only the instructions and your note.'}</p>
    <ol class="ai-steps">
      <li><b>Paste the instructions.</b> Click the ${n} chat box and press <kbd>Ctrl</kbd> <kbd>V</kbd>: they are already copied.
        <div class="row"><button class="btn sm ghost" data-a="ai-copy">Copy the instructions again</button></div></li>
      ${nf ? `<li><b>Attach the files.</b> Press <button class="btn sm pri" data-a="ai-copy-files">Copy the files</button> then <kbd>Ctrl</kbd> <kbd>V</kbd> in the chat box again (or drag them from the folder that opened).
        <div class="row"><button class="btn sm ghost" data-a="ai-folder">${ic('folder', 14)} Open the folder again</button></div></li>` : ''}
      <li><b>Send</b> with <kbd>Enter</kbd> once the files have uploaded.</li>
      <li><b>Bring the answer back.</b> When ${n} has finished, press its <i>Copy</i> button (under the answer, or on the JSON block). Full Mark reads it and updates your topics, videos, flashcards and plan.
        <div class="ai-listen" id="ai-listen">${aiListenHtml()}</div>
        <details><summary class="small">Or paste the answer here yourself</summary><form data-form="ai-import" class="grid" style="margin-top:8px"><textarea name="json" placeholder="The JSON the AI wrote (with or without the \`\`\`json fences)"></textarea><div class="row"><button class="btn pri">Import</button></div></form></details></li>
    </ol>
    <div class="row"><span class="sp"></span><button class="btn" data-a="ai-stop">Close</button></div>`);
}
// While a request is open, the clipboard is checked every 1.5 s: an AI answer (JSON with topics, plan, cards or
// videos, not our own prompt) is imported straight away.
async function aiWatch() {
  if (!AIWAIT || (AIWAIT.via === 'auto' && !AIWAIT.drive) || AIWAIT.step === 'done' || aiWatch.busy) return;
  if (Date.now() - AIWAIT.at > 4 * 3600e3) { AIWAIT = null; return; }
  aiWatch.busy = true;
  try {
    const t = await window.api.aiClip();
    if (!t || t === aiWatch.last || t.length < 20 || /using the study app "(Full Mark|Trenta e Lode)"/.test(t)) return;
    aiWatch.last = t;
    const d = parseAiJson(t);
    if (!d || typeof d !== 'object' || Array.isArray(d) || !['topics', 'plan', 'cards', 'videos'].some(k => d[k] && typeof d[k] === 'object')) return;
    const el = $('#ai-listen'); if (el) el.innerHTML = '✓ Answer found: importing…';
    const sel = subjDef(AIWAIT.subj);
    if (await importAi(sel, t)) {
      if (AIWAIT?.drive) { window.api.aiPilotStop(AIWAIT.name); AIWAIT.step = 'done'; if (aiAutoOpen()) aiAuto(); else AIWAIT = null; render(); }
      else AIWAIT = null;
      if (!$('#modal').classList.contains('hidden') && $('.ai-steps')) closeModal();
      window.api.notify('Full Mark', `${sel.name}: the AI’s answer was imported and your plan is updated.`);
    }
  } finally { aiWatch.busy = false; }
}
setInterval(aiWatch, 1500);
window.addEventListener('focus', aiWatch);

function busyDays(exceptId) {
  const out = [];
  for (let i = 1; i <= 60; i++) { const d = addDays(today(), i), n = autoLoad(exceptId, d); if (n) out.push(`${d}: ${n}`); }
  return out.join(', ');
}

// ─── Events ──────────────────────────────────────────────────────────────
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a],[data-go],[data-pdf]');
  if (!e.target.closest('.drop,.subj-list,[data-a=bell],[data-a=subj-menu],.search')) { document.querySelectorAll('.drop.on').forEach(d => d.classList.remove('on')); if (sub_menu && !e.target.closest('#subj')) { sub_menu = false; menu(); } }
  if (!el) { if (e.target.id === 'modal') closeModal(); return; }
  if (el.dataset.pdf) {
    const R = RES[el.dataset.pdf];
    if (!R) return;
    const r = await window.api.openPdf(R.root, R.f, el.dataset.page ? +el.dataset.page : null);
    if (r === 'missing') toast('File not found: was it moved or renamed?');
    return;
  }
  if (el.dataset.go && !el.dataset.a) { e.preventDefault(); return go(el.dataset.go, el.dataset.vid ? { vid: el.dataset.vid } : {}); }
  const a = el.dataset.a, d = el.dataset;
  if (a && a.startsWith('onb-')) return onbAction(a, d, el);
  switch (a) {
    case 'plan-toggle': planToggle(d.k); break;
    case 'plan-move': { const to = reschedule(d.k); toast('Moved to ' + fmtDay(to)); render(); break; }
    case 'resched-all': { const od = overdue(); od.forEach(t => reschedule(t.key)); toast(`${plural(od.length, 'task')} rescheduled over the next days`); render(); break; }
    case 'focus-task': { const t = findPlanTask(d.k, d.date); P.task = { ...t, subj: CUR }; if (P.mode !== 'focus') pSet('focus'); pStart(); go('pomodoro'); break; }
    case 'focus-todo': { const x = S.todos.find(y => y.id === d.id); P.task = { key: 'todo:' + x.id, title: x.title, topic: x.topic, subj: x.subj }; if (P.mode !== 'focus') pSet('focus'); pStart(); go('pomodoro'); break; }
    case 'start-next': { const t = planTasks(today()).find(x => !x.done && x.p) || overdue()[0]; P.task = t ? { ...t, subj: CUR } : null; if (P.mode !== 'focus') pSet('focus'); pStart(); go('pomodoro'); break; }
    case 'sel-day': sub.day = d.d; render(); break;
    case 'recovery': recoveryPlan(); break;
    case 'todo-filter': sub.f = d.f; render(); break;
    case 'todo-sf': sub.sf = d.f; render(); break;
    case 'done-filter': sub[d.k] = d.v; render(); break;
    case 'todo-toggle': { const x = S.todos.find(y => y.id === d.id); x.done = !x.done; x.doneAt = x.done ? Date.now() : null; x.done ? SFX.tick(0.5) : SFX.untick(); save(); render(); break; }
    case 'todo-del': S.todos = S.todos.filter(y => y.id !== d.id); save(); render(); break;
    case 'sub-toggle': { const x = S.todos.find(y => y.id === d.id); x.subs[+d.i].done = el.checked; save(); break; }
    case 'todo-edit': {
      const x = S.todos.find(y => y.id === d.id);
      modal(`<h2>Edit task</h2><form data-form="todo-save" data-id="${x.id}" class="grid">
        <label class="f">Title<input type="text" name="title" value="${esc(x.title)}"></label>
        <div class="grid g4"><label class="f">Subject<select name="subj"><option value="">—</option>${subjects().map(s => `<option value="${s.id}" ${x.subj === s.id ? 'selected' : ''}>${esc(short(s))}</option>`).join('')}</select></label><label class="f">Due<input type="date" name="due" value="${x.due || ''}"></label><label class="f">Priority<select name="prio">${[[1, 'Normal'], [2, 'High'], [3, 'Urgent']].map(([v, l]) => `<option value="${v}" ${x.prio === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="f">Estimate 🍅<input type="number" name="est" value="${x.est || 0}"></label></div>
        <label class="f">Topic<select name="topic"><option value="">—</option>${TOPICS.map(t => `<option value="${t.id}" ${x.topic === t.id ? 'selected' : ''}>${esc(t.t)}</option>`).join('')}</select></label>
        <label class="f">Subtasks (one per line)<textarea name="subs">${esc((x.subs || []).map(s => s.t).join('\n'))}</textarea></label>
        <label class="f">Notes<textarea name="notes">${esc(x.notes || '')}</textarea></label>
        <div class="row"><button class="btn pri">Save</button><button type="button" class="btn ghost" data-a="modal-close">Cancel</button></div></form>`);
      break;
    }
    case 'quick-add': modal(`<h2>New task</h2><p class="small muted" style="margin-top:-6px">Type naturally: <i>“redo exercise 7 tomorrow !! #limits 2🍅”</i></p>${todoForm()}`); break;
    case 'modal-close': closeModal(); break;
    case 'pomo-toggle': P.running ? pPause() : pStart(); break;
    case 'pomo-reset': pReset(); break;
    case 'pomo-skip': pSkip(); break;
    case 'pomo-mode': pSet(d.m); render(); break;
    case 'noise': toggleNoise(); render(); break;
    case 'lofi-toggle': case 'lofi-toggle-z': lofiToggle(); if (view === 'pomodoro' && !zen) render(); break;
    case 'lofi-stop': lofiPause(); break;
    case 'lofi-next': {
      const src = S.settings.lofi.src;
      if (src === 'gen') { Lofi.next(); toast('♫ ' + Lofi.name); }
      else if (src === 'mine') plNext(1);
      else if (src === 'station') wrNext();
      else { const yts = LOFI_SRC.filter(x => x[3]), i = yts.findIndex(x => x[0] === src); lofiSetSrc(yts[(i + 1) % yts.length][0]); }
      break;
    }
    // The player under the menu, your playlist, the world radio, your backgrounds.
    case 'media-close': if (MEDIA.lofi) lofiPause(); mediaStop(); break;
    case 'media-big': MEDIA.big = !MEDIA.big; $('#media').classList.toggle('big', MEDIA.big); break;
    case 'fplay': mediaMaterial(d.rel); break;
    case 'pl-prev': plNext(-1); break;
    case 'pl-next': plNext(1); break;
    case 'pl-play': { if (S.settings.lofi.src !== 'mine') { S.settings.lofi.src = 'mine'; save(); radioStop(); } mediaStop(true); MEDIA.pi = +d.i; lofiPlay(); render(); break; }
    case 'pl-add': {
      const add = await window.api.mediaAdd('playlist'); if (!add.length) break;
      plList().push(...add); save(); toast(`${plural(add.length, 'file')} added to your playlist`); render(); break;
    }
    case 'pl-del': {
      const L = plList(), it = L[+d.i]; if (!it) break;
      L.splice(+d.i, 1); if (it.f) window.api.mediaRemove('playlist', it.f);
      if (MEDIA.pi >= L.length) MEDIA.pi = 0; save(); render(); break;
    }
    case 'pl-shuffle': S.settings.plShuffle = !S.settings.plShuffle; save(); el.classList.toggle('on', S.settings.plShuffle); break;
    case 'wr-tag': WR.tag = WR.tag === d.t ? '' : d.t; WR.q = ''; { const qi = $('#wr-q'); if (qi) qi.value = ''; } document.querySelectorAll('.wr-tags button').forEach(b => b.classList.toggle('on', b.dataset.t === WR.tag)); wrSearch(); break;
    case 'wr-top': wrTop(); break;
    case 'wr-fav': wrFavToggle(WR.list && WR.list[+d.i]); break;
    case 'wr-fav-cur': wrFavToggle(S.settings.lofi.station); break;
    case 'wr-favs': wrFavs(); break;
    case 'wr-city': wrCity(WR.sug[+d.i]); break;
    case 'wr-zoom': wrZoom(+d.z); break;
    case 'wr-play': wrPlay(WR.list && WR.list[+d.i]); break;
    case 'bg-add': {
      const add = await window.api.mediaAdd('bg'); if (!add.length) break;
      const list = (S.settings.customBgs ||= []);
      for (const a of add) list.push({ id: 'c' + uid(), t: a.t, f: a.f, kind: /\.(mp4|webm|mov|m4v)$/i.test(a.f) ? 'video' : 'image' });
      S.settings.zenBg = list[list.length - 1].id; save(); toast('🖼 Your background is ready: it shows behind the timer and in full screen'); render(); break;
    }
    case 'bg-del': {
      const list = S.settings.customBgs || [], c = list.find(x => x.id === d.k); if (!c) break;
      S.settings.customBgs = list.filter(x => x.id !== d.k); window.api.mediaRemove('bg', c.f);
      if (S.settings.zenBg === d.k) S.settings.zenBg = 'collina'; save(); render(); break;
    }
    case 'pomo-preset': {
      Object.assign(S.settings, { focus: +d.f, short: +d.s, long: +d.l });
      if (!P.running) P.left = modeLen(P.mode); save(); sendPrefs(); tick(); render(); toast(`⏱ ${d.f} min focus · ${d.s} min break · ${d.l} min long break`); break;
    }
    case 'pomo-len-edit': sub.lenEdit = !sub.lenEdit; render(); break;
    case 'subj-lookup': {
      const f = el.closest('form'), fd = Object.fromEntries(new FormData(f));
      if (!(fd.code || '').trim() && !(fd.name || '').trim()) { toast('Type the subject code first'); break; }
      SUBJ_INFO = null; SUBJ_LOOK = 'busy'; $('#subj-look').innerHTML = subjInfoHtml();
      SUBJ_LOOK = await window.api.subjectLookup({ code: fd.code, uni: fd.uni, name: fd.name }).catch(() => ({ error: 'The search needs an internet connection.' }));
      const box = $('#subj-look'); if (box) box.innerHTML = subjInfoHtml(); break;
    }
    case 'subj-use': {
      const r = SUBJ_LOOK && SUBJ_LOOK.results && SUBJ_LOOK.results[+d.i]; if (!r) break;
      const f = el.closest('form');
      SUBJ_INFO = { url: r.url, title: r.title, description: r.description || r.snippet || '', facts: r.facts || {}, excerpt: r.excerpt || '', at: today() };
      const set = (n, v) => { const i = f.elements[n]; if (i && !i.value.trim() && v) i.value = v; };
      set('name', r.title.split(/\s[|–—-]\s/)[0].replace(new RegExp(String(f.elements.code.value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').replace(/^[\s:·-]+|[\s:·-]+$/g, ''));
      set('prof', SUBJ_INFO.facts.professor); set('credits', SUBJ_INFO.facts.credits);
      $('#subj-look').innerHTML = subjInfoHtml(); break;
    }
    case 'subj-info-clear': SUBJ_INFO = null; $('#subj-look').innerHTML = subjInfoHtml(); break;
    case 'zen': zenOn(); break;
    case 'zen-pick': S.settings.zenBg = d.k; save(); if (ZBG[d.k] && BGSTATE[ZBG[d.k].f] !== true) bgDownload(ZBG[d.k].f); render(); break;
    case 'zen-bg': { const k = bgKeys(); S.settings.zenBg = k[(k.indexOf(S.settings.zenBg) + 1) % k.length]; save(); zenBuild(); toast('🎞 ' + bgOf(S.settings.zenBg).t); break; }
    case 'zen-off': zenOff(); break;
    case 'compact-on': document.body.classList.add('compact'); await window.api.compact(true); tick(); break;
    case 'compact-off': document.body.classList.remove('compact'); await window.api.compact(false); render(); break;
    case 'open-topic': go('topics', { topic: d.id }); break;
    case 'mastery': S.mastery[d.id] = (S.mastery[d.id] === +d.v ? +d.v - 1 : +d.v); save(); render(); break;
    case 'know': S.know[d.k] = el.checked; save(); el.closest('.know').classList.toggle('on', el.checked); break;
    case 'vid-watched': { const v = (S.videos[d.id] ||= {}); v.watched = !v.watched; save(); render(); const n = FOLLOW.filter(f => f.vid === d.id && !S.follow[f.key]?.ok).length; if (v.watched && n) toast(`❓ ${plural(n, 'follow-up question')} on this video: Mistakes log → Needs repetition`); break; }
    case 'vid-note-del': S.videos[d.id].notes = S.videos[d.id].notes.filter(n => String(n.at) !== d.at); save(); render(); break;
    case 'yt-pick': sub.yi = +d.i; render(); break;
    case 'yt-ext': window.api.openUrl('https://www.youtube.com/watch?v=' + d.y); break;
    case 'ext': e.preventDefault(); window.api.openUrl(d.u); break;
    case 'seek': ytCmd('seekTo', [+d.t, true]); ytCmd('playVideo'); break;
    case 'flip': sub.show = true; render(); break;
    case 'grade': grade(+d.i, +d.q); sub.show = false; render(); break;
    case 'sim-start': if (view !== 'mocks') { view = 'mocks'; } simStart(d.id); break;
    case 'sim-end': {
      const r = sub.run, left = r.sim.qs.length - Object.values(r.ans).filter(x => x !== '' && x != null).length;
      if (left && Date.now() < r.end && !d.sure) { modal(`<h2>Hand in now?</h2><p>${plural(left, 'question is', 'questions are')} still unanswered: they will count as wrong.</p><div class="row"><button class="btn pri" data-a="sim-end" data-sure="1">Hand in</button><button class="btn ghost" data-a="modal-close">Keep answering</button></div>`); break; }
      closeModal(); simEvaluate(); break;
    }
    case 'sim-right': simFix(+d.i); break;
    case 'sim-cancel': sub = {}; render(); break;
    case 'rep-card': grade(+d.i, +d.q); toast(+d.q ? '✓ Moved out of “Needs repetition”' : '↺ It stays here, and comes back in Flashcards today'); render(); break;
    case 'rep-follow': S.follow[d.k] = { ok: d.ok === '1', at: Date.now(), tries: ((S.follow[d.k] || {}).tries || 0) + 1 }; save(); render(); break;
    case 'rep-fopt': { const ok = d.ok === '1'; S.follow[d.k] = { ok, at: Date.now(), tries: ((S.follow[d.k] || {}).tries || 0) + 1 }; save(); toast(ok ? '✓ Right!' : '✗ Not quite: it stays here for next time'); el.classList.add(ok ? 'right' : 'wrong'); setTimeout(render, ok ? 600 : 1400); break; }
    case 'follow-go': e.preventDefault(); go('mistakes', { f: 'rep' }); break;
    case 'ainotes-all': sub.all = d.v === '1'; render(); break;
    case 'ainote-again': { const r = S.requests.find(x => x.id === d.id); if (!r) break; const sel = subjDef(r.subj); if (r.ai === 'claude-code') askAi(sel, r.ai, r.note, 'cli'); else aiAsk(sel, r.ai, r.note); break; }
    case 'err-new': errModal(d.topic); break;
    case 'err-filter': sub.f = d.f; render(); break;
    case 'err-toggle': { const x = S.errors.find(y => y.id === d.id); x.resolved = !x.resolved; save(); render(); break; }
    case 'err-del': S.errors = S.errors.filter(y => y.id !== d.id); save(); render(); break;
    case 'backup': { await window.api.backup(S); toast('Backup saved'); break; }
    // subjects
    case 'subj-menu': sub_menu = !sub_menu; menu(); break;
    case 'subj-pick': switchSubject(d.id); break;
    case 'subj-add': sub_menu = false; subjectModal(); break;
    case 'subj-edit': subjectModal(subjects().find(x => x.id === d.id)); break;
    case 'passed-del': S.passed = (S.passed || []).filter(x => x.id !== d.id); save(); if (!$('#onb').classList.contains('hidden')) onbRender(); else render(); break;
    case 'subj-del': { const s = subjects().find(x => x.id === d.id);
      modal(`<h2>Remove “${esc(s.name)}”?</h2><p>Its folder (with the files you uploaded) is moved to the Recycle Bin, so you can still restore it from there. Its plan, flashcard progress and mistakes are removed from the app.</p>
        <div class="row"><button class="btn danger-fill" data-a="subj-del-yes" data-id="${s.id}">Remove the subject</button><button class="btn ghost" data-a="modal-close">Cancel</button></div>`); break; }
    case 'subj-del-yes': {
      sub_menu = false;
      const s = subjects().find(x => x.id === d.id); if (!s) break;
      const ok = await window.api.subjectRemove(s.folder);
      S.subjects = S.subjects.filter(x => x.id !== s.id); delete S.sub[s.id];
      S.errors = S.errors.filter(x => x.subj !== s.id);
      if (CUR === s.id) bindSubject(subjects()[0]?.id || ''); else bindSubject(CUR);
      save(); closeModal(); await loadSubjects(); bindSubject(CUR); topbar(); render();
      toast(ok ? `${s.name} removed (its folder is in the Recycle Bin)` : `${s.name} removed from the app; the folder could not be moved`); break;
    }
    case 'theme': S.settings.theme = d.t; document.body.classList.toggle('light', d.t === 'light'); save(); sendPrefs(); topbar(); render(); break;
    case 'bell': {
      const h = S.popHist || [];
      if ($('#bell')?.classList.contains('on')) { $('#bell').classList.remove('on'); break; } // a second click closes it
      S.unseen = 0; topbar(); const nb = $('#bell');
      nb.innerHTML = `<div class="row" style="padding:10px 12px 6px"><b>Reminders</b><span class="sp"></span><button class="btn sm ghost" data-a="pop-test" data-k="dhikr">Dhikr now</button><button class="btn sm ghost" data-a="pop-test" data-k="verse">Verse</button></div>
        ${h.slice(0, 10).map(x => `<div class="nrow"><span class="ni">${x.type === 'saying' ? '✦' : x.type === 'prayer' ? '🕌' : x.type === 'verse' ? '۞' : x.type === 'dhikr' ? '☾' : '☪'}</span><span class="ell" style="flex:1"><b>${esc(x.title)}</b><small>${{ saying: 'Daily saying', prayer: 'Prayer', verse: 'Verse', dhikr: 'Dhikr', holiday: 'Special day' }[x.type]}</small></span><span class="faint small">${new Date(x.at).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })}</span></div>`).join('') || '<div class="small muted" style="padding:10px 12px 14px">No reminders yet: the first one arrives a couple of minutes after the app starts.</div>'}`;
      nb.classList.add('on'); break;
    }
    case 'sr': { const r = SR[+d.i]; $('#q').value = ''; $('#q-res').classList.remove('on'); r && r.run(); break; }
    // prayers
    case 'pr-notif': S.settings.prayers[d.k] = !S.settings.prayers[d.k]; save(); sendPrefs(); render(); break;
    case 'pop-test': window.api.testPopup(d.k); break;
    case 'pm': { const [y, m] = (sub.month || today().slice(0, 7)).split('-').map(Number); sub.month = +d.d === 0 ? today().slice(0, 7) : iso(new Date(y, m - 1 + +d.d, 1)).slice(0, 7); render(); break; }
    case 'atab': sub.atab = d.k; render(); break;
    case 'acat': sub.acat = d.k; render(); break;
    case 'dua-dl': {
      el.disabled = true; const pr = () => $('#dl-prog'); if (pr()) pr().textContent = 'Starting…';
      const r = await window.api.contentDownload(['duas']);
      OFFL = { ...OFFL, ...(await window.api.offline()) };
      toast(r.error ? 'Stopped: ' + r.error : `✓ ${r.duas || 0} duʿāʾ saved`); render(); break;
    }
    case 'dhikr-open': { const x = OFFL.adhkar.find(y => y.id === d.id); modal(`<h2>${esc(x.title)}</h2><div class="dhikr-img"><img src="${OFFL.hubUrl}/Offline/${x.img}" alt=""></div>${x.translit ? `<p class="small"><b>Pronunciation:</b> ${esc(x.translit)}</p>` : ''}${x.meaning ? `<p class="small"><b>Meaning:</b> ${esc(x.meaning)}</p>` : ''}${x.virtue ? `<p class="small muted"><b>Virtue:</b> ${esc(x.virtue)}</p>` : ''}<p class="small faint">${esc(x.ref || '')} · duasrevival.com</p><div class="row"><button class="btn pri" data-a="modal-close">Close</button></div>`); break; }
    case 'geo-pick': sub.geoPick = sub.geo[+d.i]; render(); break;
    case 'geo-here': geoHere(el); break;
    case 'geo-settings': window.api.geoSettings(); break;
    case 'geo-save': { const g = sub.geoPick; await setLocation(g, $('#geo-method').value, $('#geo-madhab').value); sub.geo = []; sub.geoPick = null; topbar(); render(); break; }
    case 'islamic': S.settings.islamic = el.checked; save(); sendPrefs(); applyHoliday(); topbar(); render(); contentAuto(); break;
    case 'islamic-on': S.settings.islamic = true; save(); sendPrefs(); topbar(); render(); contentAuto(); break;
    case 'content-dl': { el.disabled = true; const r = await contentAuto(true); if (r) toast(ONB.dl); break; }
    // materials
    case 'ms': sub.ms = d.id; sub.picked = []; render(); break;
    case 'pick': { const p = await window.api.pickFiles(); if (p.length) { sub.picked = [...(sub.picked || []), ...p]; sub.arg = document.querySelector('[name=arg]').value; render(); } break; }
    case 'fopen': window.api.openFile(d.rel); break;
    case 'open-folder': window.api.openFolder(d.k); break;
    case 'ai-pick': sub.ai = d.k; render(); break;
    case 'ai-go': {
      const p = sub.aiPending; if (!p) break;
      if ($('#ai-remember')?.checked) { (S.settings.aiVia ||= {})[p.ai] = d.via; save(); }
      sub.aiPending = null; closeModal(); await askAi(subjDef(p.sel), p.ai, p.note, d.via); break;
    }
    case 'ai-where-cancel': sub.aiPending = null; closeModal(); break;
    case 'ai-via-reset': e.preventDefault(); delete (S.settings.aiVia || {})[d.k]; save(); render(); toast('Next time you will be asked again: app or browser.'); break;
    case 'ai-steps': e.preventDefault(); if (AIWAIT && AIWAIT.via === 'auto') aiAuto(); else aiSteps(); break;
    case 'ai-show': if (AIWAIT?.name && !(await window.api.aiPilotShow(AIWAIT.name))) toast('That window is closed: press Try again.'); break;
    case 'ai-retry': if (AIWAIT) { const w = AIWAIT; window.api.aiPilotStop(w.name); AIWAIT = null; closeModal(); await aiAsk(subjDef(w.subj), w.ai, w.note || ''); } break;
    case 'ai-manual': e.preventDefault(); if (AIWAIT?.drive) { // same request, by hand: the files folder opens and the instructions are copied
      const w = AIWAIT; window.api.aiPilotStop(w.name); AIWAIT = { subj: w.subj, ai: w.ai, via: w.drive, prompt: w.prompt, folder: w.folder, name: w.name, n: w.att + 1, at: Date.now() };
      aiWatch.last = w.prompt; await window.api.aiCopy(w.prompt); window.api.aiFolder(w.folder); aiSteps(); break;
    } else if (AIWAIT) { const w = AIWAIT; window.api.aiPilotStop(w.name); AIWAIT = null; closeModal(); aiWhere(subjDef(w.subj), w.ai, w.note || ''); } break;
    case 'ai-copy-files': if (AIWAIT?.folder) { const k = await window.api.aiCopyFiles(AIWAIT.folder); toast(k ? `${plural(k, 'file')} copied: click the chat box and press Ctrl V.` : 'Drag the files from the folder instead.'); if (!k) window.api.aiFolder(AIWAIT.folder); } break;
    case 'ai-via': (S.settings.aiVia ||= {})[d.k] = d.via; save(); render(); break;
    case 'ai-copy': if (AIWAIT) { await window.api.aiCopy(AIWAIT.prompt); toast('Instructions copied: click the chat box and press Ctrl V.'); } break;
    case 'ai-folder': if (AIWAIT?.folder) window.api.aiFolder(AIWAIT.folder); break;
    case 'ai-stop': closeModal(); if (AIWAIT && AIWAIT.via === 'auto') { if (AIWAIT.step === 'done' || AIWAIT.step === 'closed' || AIWAIT.step === 'error') { AIWAIT = null; render(); } else toast('Still working in the background: the plan updates by itself.'); } else if (AIWAIT) toast('Still listening: copy the AI’s answer whenever it is ready.'); break;
    case 'reload-plan': {
      await loadSubjects(); const id = sub.ms || CUR, r = generatePlan(id); bindSubject(CUR); render();
      toast(r && r.tasks ? `Plan ready for ${subjDef(id).name}: ${plural(r.tasks, 'task')} over ${plural(r.topics, 'topic')}, ${fmtDay(r.from, { day: 'numeric', month: 'short' })} → ${fmtDay(r.to, { day: 'numeric', month: 'short' })}` : 'No files to plan yet: upload some first.'); break;
    }
    case 'hub-change': {
      const p = await window.api.pickHub(); if (!p) break;
      const h = await window.api.hubInit(p); S.settings.hub = h.hub; OFFL.hub = h.hub; OFFL.hubUrl = h.hubUrl; save(); sendPrefs();
      OFFL = { ...OFFL, ...(await window.api.offline()) }; await loadSubjects(); await refreshBgState(); bindSubject(CUR);
      toast('Data folder: ' + h.hub + ' (files in the old folder were not moved)'); if (!$('#onb').classList.contains('hidden')) onbRender(); else render(); break;
    }
    case 'tour': closeModal(); tourStart(); break;
    case 'update-check': { const el2 = $('#upd-status'); if (el2) el2.textContent = 'Checking…'; UPDST = await window.api.updateCheck(); updRefresh(); if (UPDST.state === 'uptodate') toast('You have the latest version'); break; }
    case 'update-install': UPDST = await window.api.updateAct('install'); updRefresh(); if (!UPDST.canInstall) toast('The download page is open in your browser'); break;
    case 'update-restart': window.api.updateAct('restart'); break;
    case 'update-notes': window.api.updateAct('notes'); break;
    case 'update-hide': UPD_HIDE = true; updRefresh(); break;
    case 'tour-next': TI++; tourShow(); break;
    case 'tour-prev': TI = Math.max(0, TI - 1); tourShow(); break;
    case 'tour-end': tourEnd(); break;
    case 'onboarding': onbOpen(0); break;
  }
});
document.addEventListener('change', e => {
  const el = e.target, a = el.dataset.a;
  if (a === 'pomo-task') {
    const [k, id, date] = el.value.split('|');
    P.task = !k ? null : k === 'plan' ? { ...findPlanTask(id, date), subj: CUR } : (() => { const x = S.todos.find(y => y.id === id); return { key: 'todo:' + x.id, title: x.title, topic: x.topic, subj: x.subj }; })();
    tick();
  }
  if (a === 'lofi-src' || a === 'lofi-src-sel') lofiSetSrc(el.value);
  if (a === 'lofi-auto') { S.settings.lofi.auto = el.checked; save(); }
  if (a === 'pref') { S.settings[el.dataset.k] = el.checked; save(); sendPrefs(); if (el.dataset.k === 'timerBg' && view === 'pomodoro') render(); }
  if (a === 'pref-num') {
    if (el.value === '' || !el.checkValidity()) return;
    S.settings[el.dataset.k] = +el.value; save(); sendPrefs();
    if (el.dataset.k === 'hijriOffset') { applyHoliday(); render(); }
    if (['focus', 'short', 'long', 'longEvery'].includes(el.dataset.k)) { if (!P.running) P.left = modeLen(P.mode); tick(); const sb = $('#view .sub'); if (sb && view === 'pomodoro') sb.textContent = `${S.settings.focus} minutes of focus, ${S.settings.short} of break, a long break of ${S.settings.long} every ${S.settings.longEvery}. Phone in another room.`; }
  }
});
document.addEventListener('input', e => {
  const a = e.target.dataset.a;
  if (a === 'formula-q') { sub.q = e.target.value; sub.focusQ = true; render(); }
  if (a === 'lofi-vol') { S.settings.lofi.vol = +e.target.value; Lofi.volume(+e.target.value); radioCmd('setVolume', [Math.round(+e.target.value * 100)]); mediaVolume(+e.target.value); save(); }
  if (e.target.id === 'q') showSearch();
});
// ─── Settings apply by themselves ────────────────────────────────────────
// Checkboxes and menus apply at once; typed fields shortly after you stop typing (none: when you leave the field).
let setT = null;
function settingsAuto(e) {
  const el = e.target, f = el && el.closest && el.closest('form[data-form="settings"]');
  if (!f || !el.name) return;
  if (e.type === 'input' && (!/^(text|number)$/.test(el.type) || [].includes(el.name))) return;
  clearTimeout(setT); setT = setTimeout(() => f.requestSubmit(), e.type === 'input' ? 700 : 0);
}
document.addEventListener('change', settingsAuto);
document.addEventListener('input', settingsAuto);
// Puts choices changed from outside back into the Settings form (if it is open), without redrawing the page.
function settingsSync() {
  const f = document.querySelector('form[data-form="settings"]'); if (!f) return;
  if (f.elements.notchStyle) f.elements.notchStyle.value = S.settings.notchStyle;
  if (f.elements.notchGlass) f.elements.notchGlass.checked = !!S.settings.notchGlass;
}
function settingsSaved() {
  const ok = $('#set-saved'); if (!ok) return;
  ok.textContent = "Saved ✓"; ok.classList.add('on'); clearTimeout(ok._t);
  ok._t = setTimeout(() => { ok.textContent = "Changes are saved automatically"; ok.classList.remove('on'); }, 1600);
}
// A number is taken only when it is complete and within the field's limits (not while it is half typed).
const numOk = (f, k) => { const el = f.elements[k]; return el && el.value !== '' && el.checkValidity(); };
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, fd = Object.fromEntries(new FormData(f)), kind = f.dataset.form;
  if (kind === 'quick-todo') { if (!fd.q.trim()) return; const p = parseQuick(fd.q); S.todos.push({ id: uid(), created: Date.now(), done: false, subj: CUR, ...p }); save(); toast('Added to your To-do'); render(); }
  if (kind === 'todo-add' && fd.subj === GEN.KEY) { const p = parseQuick(fd.title); GEN.add({ title: p.title, date: fd.due || p.due || today(), repeat: fd.rep || '' }); closeModal(); render(); return; }
  if (kind === 'todo-add') {
    const p = parseQuick(fd.title);
    S.todos.push({ id: uid(), created: Date.now(), done: false, subj: fd.subj || CUR, title: p.title, due: fd.due || p.due, prio: Math.max(+fd.prio, p.prio), topic: fd.topic || p.topic, est: +fd.est || p.est });
    save(); closeModal(); toast('Task added'); render();
  }
  if (kind === 'todo-save') {
    const x = S.todos.find(y => y.id === f.dataset.id);
    const old = Object.fromEntries((x.subs || []).map(s => [s.t, s.done]));
    Object.assign(x, { title: fd.title, subj: fd.subj, due: fd.due || null, prio: +fd.prio, est: +fd.est, topic: fd.topic, notes: fd.notes, subs: fd.subs.split('\n').map(s => s.trim()).filter(Boolean).map(t => ({ t, done: !!old[t] })) });
    save(); closeModal(); render();
  }
  if (kind === 'vid-note') { const v = (S.videos[f.dataset.id] ||= {}); (v.notes ||= []).push({ t: Math.floor(ytTime), y: f.dataset.y, at: Date.now(), text: fd.text }); v.notes.sort((a, b) => a.t - b.t); save(); render(); }
  if (kind === 'err-add') { S.errors.push({ id: uid(), date: today(), resolved: false, subj: CUR, ...fd }); save(); closeModal(); toast('Mistake logged: now it is a rule'); render(); }
  if (kind === 'sim-grade') {
    const r = sub.run;
    r.sim.qs.forEach((q, i) => { if (r.score[i] === null) r.score[i] = Math.min(q.points, Math.max(0, +fd['s' + i] || 0)); });
    simSave();
  }
  if (kind === 'ainote-ask') {
    const note = (fd.note || '').trim(); if (!note) return toast('Write your question for the AI first');
    const sel = subjDef(CUR), ai = fd.ai || 'chatgpt'; sub.ai = ai;
    aiAsk(sel, ai, note);
  }
  if (kind === 'upload') {
    const sel = subjDef(sub.ms || CUR), arg = fd.arg.trim();
    if (!arg || !sub.picked?.length) return;
    const r = await window.api.importFiles(sel.folder, arg, sub.picked);
    toast(`${plural(r.files.length, 'file')} added to ${short(sel)} · ${r.topic}. Press Reload to plan them.`);
    sub.picked = []; sub.arg = arg; await loadSubjects(); bindSubject(CUR); render();
  }
  if (kind === 'ai') {
    const sel = subjDef(sub.ms || CUR), note = fd.note.trim();
    if (!aiNewFiles(sel).length && !note) return toast('No new files: upload something, or write a note for the AI.');
    const ai = sub.ai || (HAS_CLAUDE ? 'claude-code' : 'chatgpt');
    aiAsk(sel, ai, note); // the student picks their own app or the browser
  }
  if (kind === 'pl-yt') {
    const id = ytIdOf(fd.u); if (!id) return toast('That is not a YouTube video link');
    let t = 'YouTube video'; try { const ok = await window.api.ytCheck([id]); if (!ok[id]) return toast('That YouTube video was not found'); t = ok[id].title || t; } catch { /* offline: keep it anyway */ }
    plList().push({ yt: id, t }); save(); toast('♪ Added: ' + t); render();
  }
  if (kind === 'ai-import') {
    const sel = subjDef(AIWAIT && f.closest('#modal') ? AIWAIT.subj : (sub.ms || CUR));
    if (await importAi(sel, fd.json)) { if (AIWAIT && AIWAIT.subj === sel.id) AIWAIT = null; if (f.closest('#modal')) closeModal(); render(); }
  }
  if (kind === 'settings') {
    const s = S.settings;
    for (const k of ['focus', 'short', 'long', 'longEvery', 'dailyGoal', 'newCardsPerDay']) if (numOk(f, k)) s[k] = +fd[k];
    for (const k of ['autoBreak', 'autoFocus', 'sound', 'uiSound', 'sayingReminders', 'autostart', 'autoUpdate', 'updateNotify', 'closeToTray', 'notchGlass']) s[k] = !!fd[k];
    s.notchStyle = ['notch', 'bubble', 'off'].includes(fd.notchStyle) ? fd.notchStyle : 'notch'; s.notch = s.notchStyle !== 'off';
    s.name = (fd.name || '').trim(); s.videoLang = (fd.videoLang || 'English').trim() || 'English';
    s.theme = fd.theme; document.body.classList.toggle('light', s.theme === 'light');
    if (!P.running) P.left = modeLen(P.mode);
    save(); sendPrefs(); topbar(); if (typeof tick === 'function') tick(); settingsSaved(); // no re-render: the page keeps its scroll and focus
  }
  if (kind === 'passed-add') {
    const name = (fd.name || '').trim(); if (!name) return;
    if (fd.date && fd.date > today()) return toast('A passed exam cannot be in the future: add it as a subject instead.');
    (S.passed ||= []).push({ id: 'p' + uid(), name, date: fd.date || '', grade: (fd.grade || '').trim() });
    save(); SFX.tick(0.8); toast(name + ' added to the passed exams');
    if (!$('#onb').classList.contains('hidden')) onbRender(); else render();
  }
  if (kind === 'subj-save' || kind === 'onb-subj') {
    const id = f.dataset.id, name = (fd.name || '').trim(); if (!name) return;
    const prev = id && subjects().find(x => x.id === id);
    if (fd.exam && fd.exam < today() && (!prev || prev.exam !== fd.exam)) return toast('Pick today or a later date: past exams go in “Exams already passed”.');
    let s = id && subjects().find(x => x.id === id);
    const before = s ? s.exam + '|' + s.start : '';
    if (s) {
      if (name !== s.name) { const nf = await window.api.subjectRename(s.folder, name); if (!nf) return toast('A subject folder with that name already exists.'); s.folder = nf; }
      Object.assign(s, { name, code: (fd.code || '').trim(), exam: fd.exam || '', start: fd.start || '', color: fd.color || s.color });
      if (kind === 'subj-save') Object.assign(s, { uni: (fd.uni || '').trim(), prof: (fd.prof || '').trim(), credits: (fd.credits || '').trim(), notes: (fd.notes || '').trim(), info: SUBJ_INFO || null });
    } else {
      if (subjects().some(x => x.name.toLowerCase() === name.toLowerCase())) return toast('You already have a subject with that name.');
      const folder = await window.api.subjectFolder(name);
      s = { id: 's' + uid(), name, code: (fd.code || '').trim(), exam: fd.exam || '', start: fd.start || '', color: fd.color || SUBJ_COLORS[subjects().length % SUBJ_COLORS.length], folder, created: today() };
      if (kind === 'subj-save') Object.assign(s, { uni: (fd.uni || '').trim(), prof: (fd.prof || '').trim(), credits: (fd.credits || '').trim(), notes: (fd.notes || '').trim(), info: SUBJ_INFO || null });
      S.subjects.push(s); CUR = s.id;
    }
    await loadSubjects();
    if (s && before && before !== s.exam + '|' + s.start && S.sub[s.id]?.auto) generatePlan(s.id);
    bindSubject(CUR); save(); closeModal(); topbar();
    if (!$('#onb').classList.contains('hidden')) onbRender(); else { render(); if (!id) toast(`${name} added. Next: upload its files here in Materials.`); if (!id && view !== 'materials') go('materials', { ms: s.id }); }
  }
  if (kind === 'geo' || kind === 'onb-geo') {
    const q = (fd.q || '').trim(); if (!q) return;
    let res = []; try { res = await window.api.geoSearch(q); } catch { return toast('City search needs an internet connection.'); }
    if (!res.length) return toast('No place found with that name.');
    if (kind === 'geo') { sub.geoQ = q; sub.geo = res; sub.geoPick = null; render(); }
    else { ONB.geo = res; ONB.pick = res[0]; onbRender(); await setLocation(res[0]); onbRender(); } // the first city at once (prayer times ready); another one can be picked
  }
});
document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.draft; if (k) DRAFT[k] = e.target.value; });
document.addEventListener('keydown', e => {
  if (!$('#tour').classList.contains('hidden')) { if (e.key === 'Escape') tourEnd(); if (e.key === 'ArrowRight' || e.key === 'Enter') { TI++; tourShow(); } if (e.key === 'ArrowLeft') { TI = Math.max(0, TI - 1); tourShow(); } return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#q').focus(); return; }
  if (e.key === 'Escape') { if (zen) return zenOff(); closeModal(); closeDrops(); return; }
  if (e.target.id === 'q' && e.key === 'Enter') { const r = SR[0]; if (r) { e.target.value = ''; $('#q-res').classList.remove('on'); r.run(); } return; }
  if (e.target.matches('input,textarea,select')) return;
  if (zen && e.code === 'Space') { e.preventDefault(); P.running ? pPause() : pStart(); return; }
  if (view === 'review') {
    if (e.code === 'Space') { e.preventDefault(); if (!sub.show) { sub.show = true; render(); } }
    const due = dueCards(); if (sub.show && due.length && ['1', '2', '3', '4'].includes(e.key)) { grade(due[0], +e.key - 1); sub.show = false; render(); }
  }
  if (view === 'pomodoro' && e.code === 'Space') { e.preventDefault(); P.running ? pPause() : pStart(); }
});
window.addEventListener('beforeunload', () => { if (!S) return; if (P.running && P.mode === 'focus') logSession(false); const o = { ...S }; for (const k of [...SUBKEYS, 'popHist', 'unseen']) delete o[k]; window.api.save(o); });
// Commands from the notch / main process
window.api.on('cmd', c => {
  if (c === 'toggle') P.running ? pPause() : pStart();
  if (c === 'skip') pSkip();
  if (c === 'lofi') lofiToggle();
  if (c === 'zen') zenOn();
  if (c === 'pause-on-close' && P.running) { pPause(); toast('Pomodoro paused'); }
  // Choices made from the notch's or the bubble's own buttons: Settings follow at once (even while the window is hidden).
  if (String(c).startsWith('notch-glass:')) { S.settings.notchGlass = c.endsWith('1'); save(); settingsSync(); }
  if (String(c).startsWith('notch-style:')) { S.settings.notchStyle = c.slice(12); S.settings.notch = S.settings.notchStyle !== 'off'; save(); sendPrefs(); settingsSync(); }
  if (c === 'zen-exit' && zen) { zen = false; document.body.classList.remove('zen', 'zen-yt'); $('#zen').innerHTML = ''; radioCover(); render(); }
  statusNow();
});
// The notch and the bubble redraw from the status: send it straight away (and once more when the music has started).
function statusNow() { lastStatus = 0; tick(); setTimeout(() => { lastStatus = 0; tick(); }, 350); }
// Frameless window (Windows): our own buttons, drag by the top bar, double-click to maximise.
document.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) window.api.win(b.dataset.w); });
let rClick = { d: null, t: 0 };
document.addEventListener('contextmenu', e => {
  const c = e.target.closest('.day[data-d]'); if (!c) return;
  e.preventDefault();
  const d = c.dataset.d, now = Date.now();
  if (rClick.d === d && now - rClick.t < 500) { rClick = { d: null, t: 0 }; toggleCross(d); } else rClick = { d, t: now };
});
document.addEventListener('dblclick', e => { if (document.body.classList.contains('frameless') && e.target.closest('#top') && !e.target.closest('button, input, select, .search, .seg, .drop')) window.api.win('max'); });
window.api.on('win:state', s => { document.body.classList.toggle('frameless', !!s.frameless); document.body.classList.toggle('maxed', !!s.max); });
// Keeps the update banner and the Settings box current without re-rendering the whole view.
function updRefresh() {
  const box = $('#upd-box'); if (box) box.innerHTML = updBox();
  const old = $('#upd-banner'), html = updBanner();
  if (old) { if (html) old.outerHTML = html; else old.remove(); } else if (html) { const v = $('#view'); if (v) v.insertAdjacentHTML('afterbegin', html); }
}
window.api.on('update:status', u => { UPDST = u; updRefresh(); });
window.api.on('popup:history', h => { S.popHist = h; S.unseen = (S.unseen || 0) + 1; topbar(); if (view === 'prayers') render(); });
window.api.on('content:progress', p => { const t = `${p.step}: ${p.i} / ${p.n}`; ONB.dl = t; const el = $('#dl-prog'); if (el) el.textContent = t; });

// ─── Boot ────────────────────────────────────────────────────────────────
(async () => {
  const loaded = await window.api.load();
  S = Object.assign(DEFAULT(), loaded || {});
  const D0 = DEFAULT().settings;
  S.settings = Object.assign(D0, S.settings);
  S.settings.lofi = Object.assign(DEFAULT().settings.lofi, S.settings.lofi);
  S.settings.prayers = Object.assign(DEFAULT().settings.prayers, S.settings.prayers);
  if (!['notch', 'bubble', 'off'].includes(S.settings.notchStyle) || (loaded && loaded.settings && !loaded.settings.notchStyle)) S.settings.notchStyle = S.settings.notch === false ? 'off' : 'notch';
  if (!LOFI_SRC.some(x => x[0] === S.settings.lofi.src)) S.settings.lofi.src = 'gen';
  if (!ZBG[S.settings.zenBg] && !bgCustom().some(c => c.id === S.settings.zenBg)) S.settings.zenBg = 'collina';
  // From 1.8.0 the × button quits the app (before, it kept running in the hidden icons); it can be turned back on in Settings.
  if (!S.settings.closeX2) { S.settings.closeX2 = 1; S.settings.closeToTray = false; }
  for (const k of SUBKEYS) delete S[k];
  const h = await window.api.hubInit(S.settings.hub || null);
  S.settings.hub = h.hub; OFFL.hub = h.hub; OFFL.hubUrl = h.hubUrl;
  const info = await window.api.info(); APPINFO = info; METHODS = info.methods; REPO_URL = info.repo || REPO_URL;
  document.body.classList.toggle('light', S.settings.theme === 'light');
  sendPrefs();
  try { OFFL = { ...OFFL, ...(await window.api.offline()) }; } catch (e) { console.warn(e); }
  S.popHist = await window.api.popupHistory(); S.unseen = 0;
  await loadSubjects();
  bindSubject(S.settings.subject);
  applyHoliday();
  await refreshBgState();
  P.left = modeLen('focus');
  save();
  topbar();
  render();
  if (lofiOnline()) setTimeout(() => !RADIO.key && radioEnsure(S.settings.lofi.src, false), 1500); // warm player
  if (!S.onboarded && !window.TL_NO_ONBOARDING) onbOpen(0);
  else if (islamicOn() && !window.TL_NO_ONBOARDING) setTimeout(() => contentAuto(), 6000); // still missing (e.g. skipped in the wizard)
  // Refresh "today" views when the date changes (app left open overnight).
  let day = today(); setInterval(() => { if (today() !== day) { day = today(); applyHoliday(); render(); } }, 60000);
  setInterval(() => { if ((view === 'today' || view === 'prayers') && !zen && !document.activeElement.matches('input,textarea,select') && $('#modal').classList.contains('hidden') && $('#tour').classList.contains('hidden')) { const y = $('#view').scrollTop; render(); $('#view').scrollTop = y; } }, 60000);
})();
