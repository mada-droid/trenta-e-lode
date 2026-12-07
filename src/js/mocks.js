/* Full Mark: mock exams you answer in the app, "Needs repetition", and the history of the notes sent to an AI.
   Mock exams: multiple choice and short answers are checked by the app when you hand in; written exercises are
   graded by you against the model solution. Every question you get wrong goes to the Mistakes log by itself.
   Besides the AI's mocks there are quick quizzes built from your flashcards, from the follow-up questions of the
   videos you watched, and from everything that needs repetition. */
'use strict';
const plain = s => String(s || '').replace(/\$([^$]*)\$/g, '$1').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// ─── Questions: the AI's mocks (new "qs" format or the older "parts") ────
function simNorm(s) {
  const qs = Array.isArray(s.qs) && s.qs.length ? s.qs.filter(q => q && q.q).map(q => {
    const opts = Array.isArray(q.options) && q.options.length >= 2 ? q.options.map(String) : null;
    const type = opts ? 'mc' : q.type === 'open' || (q.answer == null && q.accept == null) ? 'open' : 'short';
    return { q: String(q.q), type, options: opts, answer: opts ? Math.max(0, Math.min(opts.length - 1, Number.isInteger(+q.answer) ? +q.answer : opts.indexOf(String(q.answer)))) : null,
      accept: type === 'short' ? [].concat(q.accept ?? q.answer ?? []).map(String).filter(Boolean) : [], solution: String(q.solution || ''), why: String(q.why || ''),
      points: Math.max(0.5, +q.points || (type === 'open' ? 4 : 1)), topic: q.topic || '' };
  }) : (s.parts || []).map(p => ({ q: p[2] ? `**${p[0]}**\n\n${p[2]}` : String(p[0]), type: 'open', solution: String(p[3] || ''), why: '', points: +p[1] || 1, topic: '' }));
  return { id: s.id, t: s.t || 'Mock exam', minutes: +s.minutes || 30, pdf: s.pdf, sol: s.sol, qs };
}
// A multiple-choice question from a question/answer pair, with wrong options from the other answers (same topic first).
function mcFrom(q, a, topic, pool, extra) {
  const same = shuffle(pool.filter(x => x.a !== a && x.topic === topic)), rest = shuffle(pool.filter(x => x.a !== a && x.topic !== topic));
  const wrong = [...new Set([...(extra || []), ...same.map(x => x.a), ...rest.map(x => x.a)])].filter(x => x && x !== a).slice(0, 3);
  if (wrong.length < 2) return { q, type: 'short', accept: [a], solution: a, why: '', points: 1, topic };
  const options = shuffle([a, ...wrong]);
  return { q, type: 'mc', options, answer: options.indexOf(a), solution: '', why: '', points: 1, topic };
}
const cardPool = () => CARDS.map((c, i) => ({ q: c[1], a: c[2], topic: c[0], i }));
function followDue(all) { return (FOLLOW || []).filter(f => S.videos[f.vid]?.watched && (all || !S.follow[f.key]?.ok)); }
function repCards() { return CARDS.map((c, i) => i).filter(i => { const s = S.cards[i]; return s && (s.last != null ? s.last <= 1 : s.reps === 0); }); }
// Quick quizzes, generated when started.
const QUICK = {
  'q-cards': { t: 'Quick quiz · your flashcards', minutes: 15, can: () => CARDS.length >= 4, n: () => Math.min(10, CARDS.length),
    make: () => { const pool = cardPool(); return shuffle(pool).slice(0, 10).map(c => ({ ...mcFrom(c.q, c.a, c.topic, pool), card: c.i })); } },
  'q-videos': { t: 'Quick quiz · the videos you watched', minutes: 15, can: () => followDue(true).length >= 2, n: () => Math.min(10, followDue(true).length),
    make: () => { const pool = followDue(true).map(f => ({ q: f.q, a: f.a, topic: f.vid })); return shuffle(followDue(true)).slice(0, 10).map(f => ({ ...(f.opts ? mcFrom(f.q, f.a, f.vid, [], f.opts) : mcFrom(f.q, f.a, f.vid, pool)), follow: f.key })); } },
  'q-rep': { t: 'Quiz · what needs repetition', minutes: 15, can: () => repCards().length + followDue(false).length >= 2, n: () => Math.min(12, repCards().length + followDue(false).length),
    make: () => { const pool = cardPool(); return shuffle([...repCards().map(i => ({ ...mcFrom(CARDS[i][1], CARDS[i][2], CARDS[i][0], pool), card: i })), ...followDue(false).map(f => ({ ...(f.opts ? mcFrom(f.q, f.a, f.vid, [], f.opts) : mcFrom(f.q, f.a, f.vid, followDue(true).map(x => ({ q: x.q, a: x.a, topic: x.vid })))), follow: f.key }))]).slice(0, 12); } },
};
function simStart(id) {
  let s;
  if (QUICK[id]) s = { id, t: QUICK[id].t, minutes: QUICK[id].minutes, qs: QUICK[id].make() };
  else { const raw = SIMS.find(x => x.id === id); if (!raw) return; s = simNorm(raw); }
  if (!s.qs.length) return toast('This mock exam has no questions.');
  sub = { run: { id, sim: s, start: Date.now(), end: Date.now() + s.minutes * 60000, ans: {} } }; render();
}

// ─── Checking the answers ────────────────────────────────────────────────
const normAns = s => plain(s).toLowerCase().replace(/[\s.,;:!?'"()[\]{}\\]/g, '');
const numOf = s => { const t = plain(s).replace(/\s/g, '').replace(',', '.'); return /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(t) ? parseFloat(t) : null; };
function shortOk(a, acc) {
  if (!a || !String(a).trim()) return false;
  const na = normAns(a), va = numOf(a);
  return acc.some(x => { if (normAns(x) === na) return true; const vx = numOf(x); return va != null && vx != null && Math.abs(va - vx) <= 1e-9 + 0.01 * Math.abs(vx); });
}
function simEvaluate() {
  const r = sub.run; r.used = (Date.now() - r.start) / 60000;
  r.score = r.sim.qs.map((q, i) => { const a = r.ans[i]; if (q.type === 'mc') return +a === q.answer && a !== '' && a != null ? q.points : 0; if (q.type === 'short') return shortOk(a, q.accept) ? q.points : 0; return null; });
  if (r.score.some(x => x === null)) { r.phase = 'grade'; render(); } else simSave();
}
function ansText(q, a) { if (a == null || a === '') return ''; return q.type === 'mc' ? q.options[+a] ?? '' : String(a); }
function rightText(q) { return q.type === 'mc' ? q.options[q.answer] : q.type === 'short' ? q.accept[0] || '' : q.solution; }
// Saves the result and puts every wrong answer in the Mistakes log.
function simSave() {
  const r = sub.run, s = r.sim;
  const total = r.score.reduce((a, b) => a + (b || 0), 0), max = s.qs.reduce((a, q) => a + q.points, 0);
  const h = { id: 'h' + uid(), sim: s.id, t: s.t, date: today(), scores: r.score, total, max, minutes: Math.round(r.used), n: s.qs.length, right: r.score.filter((x, i) => x >= s.qs[i].points).length };
  S.sims.push(h);
  let added = 0;
  s.qs.forEach((q, i) => {
    const ok = r.score[i] >= q.points;
    if (q.follow) S.follow[q.follow] = { ok, at: Date.now(), tries: ((S.follow[q.follow] || {}).tries || 0) + 1 };
    if (q.card != null) grade(q.card, ok ? 2 : 0);
    if (ok) return;
    added++;
    S.errors.push({ id: uid(), subj: CUR, date: today(), topic: topicById[q.topic] ? q.topic : '', cause: q.type === 'open' ? 'Method' : 'Theory', resolved: false,
      what: `${s.t} · Q${i + 1}: ${plain(q.q).slice(0, 160)}`, src: `${s.t}, question ${i + 1}`, mock: h.id, qi: i,
      given: ansText(q, r.ans[i]).slice(0, 400) || '(no answer)', correct: plain(rightText(q)).slice(0, 400), rule: q.why || '' });
  });
  save(); r.phase = 'done'; r.hist = h.id; r.added = added;
  toast(`Mock exam handed in: ${total}/${max}${added ? ` · ${plural(added, 'mistake')} added to your Mistakes log` : ' · no mistakes 🎉'}`);
  render();
}
// "I was right": an automatic check that was too strict.
function simFix(i) {
  const r = sub.run, q = r.sim.qs[i], h = S.sims.find(x => x.id === r.hist); if (!h) return;
  r.score[i] = q.points; h.scores[i] = q.points; h.total = h.scores.reduce((a, b) => a + (b || 0), 0); h.right++;
  S.errors = S.errors.filter(e => !(e.mock === h.id && e.qi === i)); r.added--;
  if (q.follow) S.follow[q.follow] = { ok: true, at: Date.now() };
  save(); render();
}

// ─── The pages of a mock exam: answering, grading the written parts, the result ───
function simRun() {
  const r = sub.run, s = r.sim;
  if (r.phase === 'grade') return simGradeView(r, s);
  if (r.phase === 'done') return simDoneView(r, s);
  const left = Math.max(0, r.end - Date.now()), n = Object.values(r.ans).filter(x => x !== '' && x != null).length;
  return `<div class="row"><h1>${esc(s.t)}</h1><span class="sp"></span><div class="big" id="sim-clock" style="color:${left < 600000 ? 'var(--bad)' : 'inherit'}">${clock(left)}</div></div>
  <p class="sub">Answer every question: multiple choice and short answers are checked when you hand in; written exercises are graded with the solution. No notes.</p>
  ${s.pdf ? `<button class="btn" data-pdf="${s.pdf}" style="margin-bottom:12px">📄 Open the exam paper</button>` : ''}
  <div class="mq-list">${s.qs.map((q, i) => `<div class="card mq"><div class="row"><b>Question ${i + 1}</b><span class="muted small">${q.points} ${q.points === 1 ? 'point' : 'points'}</span>${topicById[q.topic] ? `<span class="pill"><span class="dot" style="background:${topicById[q.topic].color}"></span>${esc(topicById[q.topic].t)}</span>` : ''}<span class="sp"></span><span class="small faint">${q.type === 'mc' ? 'Choose one' : q.type === 'short' ? 'Short answer' : 'Written answer'}</span></div>
    <div class="statement">${md(q.q)}</div>
    ${q.type === 'mc' ? `<div class="mopts">${q.options.map((o, k) => `<label class="mopt"><input type="radio" name="mq${i}" value="${k}" data-q="${i}" ${String(r.ans[i]) === String(k) ? 'checked' : ''}><span>${md(o)}</span></label>`).join('')}</div>`
      : q.type === 'short' ? `<input type="text" class="mshort" data-q="${i}" value="${esc(r.ans[i] || '')}" placeholder="Your answer">`
      : `<textarea class="mopen" data-q="${i}" rows="6" placeholder="Write your solution, step by step">${esc(r.ans[i] || '')}</textarea>`}</div>`).join('')}</div>
  <div class="row mq-foot"><span class="small muted" id="mq-prog">${n} of ${s.qs.length} answered</span><span class="sp"></span><button class="btn ghost" data-a="sim-cancel">Cancel the mock</button><button class="btn pri" data-a="sim-end">Hand in</button></div>`;
}
function simGradeView(r, s) {
  return `<h1>${esc(s.t)} · your written answers</h1><p class="sub">The app checked ${plural(r.score.filter(x => x !== null).length, 'question')} by itself. Compare each written answer with the solution and give yourself points honestly: an unjustified step is worth less.</p>
  ${s.sol ? `<button class="btn" data-pdf="${s.sol}">📄 Open the solutions</button>` : ''}
  <form data-form="sim-grade" class="grid" style="margin-top:14px">${s.qs.map((q, i) => r.score[i] !== null ? '' : `<div class="card"><div class="row"><b>Question ${i + 1}</b><span class="sp"></span><label class="row small">Points <input type="number" name="s${i}" min="0" max="${q.points}" step="0.5" value="0" style="width:80px"> / ${q.points}</label></div>
    <div class="statement">${md(q.q)}</div>
    <div class="grid g2" style="margin-top:8px"><div><div class="small muted">Your answer</div><div class="myans">${esc(r.ans[i] || '') || '<span class="faint">(no answer)</span>'}</div></div>
    <div><div class="small muted">Solution</div><div class="sol">${q.solution ? md(q.solution) : '<span class="faint">No solution given: use the solutions file.</span>'}</div></div></div></div>`).join('')}
    <div class="row"><button class="btn pri">See the result</button></div></form>`;
}
function simDoneView(r, s) {
  const h = S.sims.find(x => x.id === r.hist) || {}, pct = h.max ? h.total / h.max : 0;
  return `<div class="row"><h1>${esc(s.t)} · result</h1><span class="sp"></span><button class="btn" data-a="sim-cancel">Back to mock exams</button></div>
  <div class="card mres"><div class="big" style="color:${pct >= .85 ? 'var(--ok)' : pct >= .6 ? 'var(--warn)' : 'var(--bad)'}">${h.total}/${h.max}</div><div><b>${h.right} of ${h.n} questions right</b> · ${Math.round(r.used)} min<div class="small muted">${r.added ? `${plural(r.added, 'mistake')} went to your <a href="#" data-go="mistakes">Mistakes log</a>: redo them until they become rules.` : 'No mistakes. Well done!'}</div></div></div>
  <div class="mq-list">${s.qs.map((q, i) => { const ok = r.score[i] >= q.points, auto = q.type !== 'open'; return `<div class="card mq ${ok ? 'ok' : 'bad'}"><div class="row"><b>${ok ? '✓' : '✗'} Question ${i + 1}</b><span class="muted small">${r.score[i]}/${q.points}</span><span class="sp"></span>${!ok && auto ? `<button class="btn sm ghost" data-a="sim-right" data-i="${i}" title="The automatic check was too strict">I was right</button>` : ''}</div>
    <div class="statement">${md(q.q)}</div>
    <div class="small" style="margin-top:6px"><span class="muted">Your answer:</span> ${ansText(q, r.ans[i]) ? (q.type === 'mc' ? md(ansText(q, r.ans[i])) : esc(ansText(q, r.ans[i]))) : '<span class="faint">(no answer)</span>'}</div>
    ${!ok || q.type === 'open' ? `<div class="sol small"><span class="muted">${q.type === 'open' ? 'Solution' : 'Correct answer'}:</span> ${md(rightText(q) || '—')}${q.why ? `<div style="margin-top:4px">${md(q.why)}</div>` : ''}</div>` : ''}</div>`; }).join('')}</div>`;
}
// Answers are kept while you write (the page is not redrawn).
function mqInput(e) {
  const i = e.target.dataset && e.target.dataset.q; if (i == null || !sub.run || sub.run.phase) return;
  sub.run.ans[i] = e.target.value;
  const p = $('#mq-prog'); if (p) p.textContent = `${Object.values(sub.run.ans).filter(x => x !== '' && x != null).length} of ${sub.run.sim.qs.length} answered`;
}
document.addEventListener('input', mqInput);
document.addEventListener('change', mqInput);

// ─── Mistakes log → Needs repetition ─────────────────────────────────────
function repView() {
  const cards = repCards(), fol = followDue(false), locked = (FOLLOW || []).filter(f => !S.videos[f.vid]?.watched).length;
  const mockErr = S.errors.filter(e => e.subj === CUR && e.mock && !e.resolved).length;
  const vt = id => (VIDEOS.find(v => v.id === id) || {}).t || 'Video';
  return `<div class="card rep-head"><div><b>${plural(cards.length, 'flashcard')}</b> you got wrong · <b>${plural(fol.length, 'follow-up question')}</b> on the videos you watched${mockErr ? ` · <b>${mockErr}</b> from mock exams (in “To redo”)` : ''}</div><span class="sp"></span>${QUICK['q-rep'].can() ? '<button class="btn sm pri" data-a="sim-start" data-id="q-rep">Practise them as a quiz</button>' : ''}</div>
  <div class="card"><h2>Flashcards to repeat</h2>${cards.length ? cards.slice(0, 40).map(i => { const c = CARDS[i], t = topicById[c[0]]; return `<div class="rep-it"><div class="statement">${md(c[1])}</div>
    <details><summary class="small">Show the answer</summary><div class="sol">${md(c[2])}</div></details>
    <div class="row small">${t ? `<span class="pill"><span class="dot" style="background:${t.color}"></span>${esc(t.t)}</span>` : ''}<span class="sp"></span><button class="btn sm" data-a="rep-card" data-i="${i}" data-q="0">Still wrong</button><button class="btn sm pri" data-a="rep-card" data-i="${i}" data-q="2">I know it now</button></div></div>`; }).join('') : '<div class="empty small">Nothing to repeat: the flashcards you mark “Again” or “Hard” show up here.</div>'}</div>
  <div class="card"><h2>Follow-up questions on the videos you watched</h2>${fol.length ? fol.slice(0, 40).map(f => `<div class="rep-it"><div class="small faint">▶ ${esc(vt(f.vid))}</div><div class="statement">${md(f.q)}</div>
    ${f.opts ? `<div class="mopts">${shuffle([f.a, ...f.opts]).map(o => `<button class="mopt btn" data-a="rep-fopt" data-k="${esc(f.key)}" data-ok="${o === f.a ? 1 : 0}">${md(o)}</button>`).join('')}</div>`
      : `<details><summary class="small">Show the answer</summary><div class="sol">${md(f.a)}</div></details><div class="row small"><span class="sp"></span><button class="btn sm" data-a="rep-follow" data-k="${esc(f.key)}" data-ok="0">Repeat later</button><button class="btn sm pri" data-a="rep-follow" data-k="${esc(f.key)}" data-ok="1">I knew it</button></div>`}</div>`).join('')
    : `<div class="empty small">${FOLLOW && FOLLOW.length ? 'All answered. ' : 'When an AI processes your files it also writes 2–3 questions for each video; '}They show up here after you mark a video as watched.</div>`}
    ${locked ? `<div class="small muted" style="margin-top:8px">${plural(locked, 'more question')} unlock when you watch their videos.</div>` : ''}</div>`;
}

// ─── AI notes: what you asked the AI with each request, and its answer ───
V.ainotes = () => {
  const all = sub.all, reqs = S.requests.filter(r => all || r.subj === CUR).slice().reverse();
  const nm = k => (AIS.find(x => x[0] === k) || ['', 'AI'])[1];
  const add = a => a ? [['topics', 'topic'], ['videos', 'video'], ['cards', 'flashcard'], ['days', 'day of plan', 'days of plan'], ['sims', 'mock exam'], ['followups', 'follow-up question']].filter(([k]) => a[k]).map(([k, s, p]) => `<span class="pill">${plural(a[k], s, p)}</span>`).join('') : '';
  return `<div class="row"><div><h1>AI notes</h1><p class="sub">Every request sent to an AI: the note you wrote, how the AI answered it, and what it added to your plan.</p></div><span class="sp"></span>
    <div class="tabs"><button class="${all ? '' : 'on'}" data-a="ainotes-all" data-v="0">${esc(short(SUBJ.def))}</button><button class="${all ? 'on' : ''}" data-a="ainotes-all" data-v="1">All subjects</button></div></div>
  ${hasSubjects() ? `<div class="card"><h2>Ask the AI about ${esc(short(SUBJ.def))}</h2><form data-form="ainote-ask" class="grid"><textarea name="note" rows="3" data-draft="ainote" placeholder="e.g. “Which topics are most likely in the written exam?”, “Explain the difference between…”, “Make the plan lighter on weekends”">${esc(DRAFT.ainote || '')}</textarea>
    <div class="row"><select name="ai">${AIS.filter(([k]) => k !== 'claude-code' || HAS_CLAUDE).map(([k, l]) => `<option value="${k}" ${k === (sub.ai || 'chatgpt') ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="btn pri">${ic('spark', 15)} Ask</button><span class="small muted">The answer appears here; new files of the subject go with it.</span></div></form></div>` : ''}
  ${reqs.length ? reqs.map(r => { const sd = subjDef(r.subj), waiting = !r.done; return `<div class="card ainote">
    <div class="row small"><span class="dot" style="background:${sd.color}"></span><b>${esc(sd.name)}</b><span class="faint">· ${nm(r.ai)} · ${new Date(r.at).toLocaleString(LOCALE, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${plural((r.files || []).length, 'file')}</span><span class="sp"></span>
      <span class="pill ${waiting ? '' : 'st-ok'}">${waiting ? (AIWAIT && AIWAIT.name === r.name ? 'working…' : 'waiting for the answer') : 'answered'}</span></div>
    <div class="ainote-q"><div class="small muted">Your note</div>${r.note ? `<div>${esc(r.note)}</div>` : '<div class="faint">No note: files only.</div>'}</div>
    ${r.note ? `<div class="ainote-a"><div class="small muted">${esc(nm(r.ai))}’s answer</div>${r.reply ? `<div class="md">${md(r.reply)}</div>` : waiting ? '<div class="faint">Not answered yet.</div>'
      : `<div class="faint">This request was answered with study data only: the AI did not write a separate reply to your note${r.v ? '' : ' (older versions of the app did not ask for one)'}.</div><div class="row" style="margin-top:6px"><button class="btn sm" data-a="ainote-again" data-id="${r.id}">Ask this note again</button></div>`}</div>` : ''}
    ${add(r.added) ? `<div class="row wrap small" style="margin-top:8px"><span class="muted">Added:</span>${add(r.added)}</div>` : ''}
    ${(r.files || []).length ? `<details class="small" style="margin-top:6px"><summary>Files sent</summary>${r.files.map(f => `<div class="faint ell">${esc(f)}</div>`).join('')}</details>` : ''}</div>`; }).join('')
    : '<div class="card"><div class="empty">No requests yet. Ask an AI from Materials (with a note if you want) or right here.</div></div>'}`;
};
// The request an AI answer belongs to: the one being worked on, or the latest unanswered one of that subject.
function aiReqFor(sel) {
  if (AIWAIT && AIWAIT.subj === sel.id) { const r = S.requests.find(x => x.name === AIWAIT.name); if (r) return r; }
  return S.requests.slice().reverse().find(r => r.subj === sel.id && !r.done) || null;
}
// Claude Code writes its reply to the note into subject.json ("noteReply"): attach it when the subject is reloaded.
function syncNoteReplies() {
  for (const s of subjects()) {
    const d = (SDATA[s.folder] || {}).data; if (!d || !d.noteReply) continue;
    const reply = String(d.noteReply);
    if (S.requests.some(r => r.subj === s.id && r.reply === reply)) continue;
    const r = S.requests.slice().reverse().find(x => x.subj === s.id && !x.reply && x.note);
    if (r) { r.reply = reply; r.done ||= Date.now(); save(); }
  }
}
const hashStr = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) | 0; return (h >>> 0).toString(36); };
