// aipilot.js: asks Claude, ChatGPT or Gemini for the student, with nothing to do by hand.
// 1. bundle(): the course files are combined by type so the chat gets a few attachments instead of dozens:
//    every PDF in one PDF (split in parts above ~25 MB, the upload limit of some sites), every image in one PDF
//    (one page each), every text file in one .txt. Other files (Word, PowerPoint…) are attached as they are.
//    The page ranges are written in the prompt, so the AI can still name the original file and its pages.
// 2. run(): the website opens in a Full Mark window with its own saved sign-in (the student signs in the
//    first time only). The app attaches the files, types the request, presses Send, waits for the answer and
//    hands the JSON to the page, which imports it. Uses the Chrome DevTools protocol of the window
//    (DOM.setFileInputFiles / Input.dispatchDragEvent for the files, Input.insertText for the text), so the
//    sites see real input. Each site has a few selectors with generic fallbacks, as their pages change often.
const { BrowserWindow, session, app } = require('electron');
const fs = require('fs');
const path = require('path');

const SITES = {
  claude: { name: 'Claude', url: 'https://claude.ai/new', host: /(^|\.)claude\.ai$/,
    composer: ['div.ProseMirror[contenteditable="true"]', '[data-testid="chat-input"] [contenteditable="true"]', 'fieldset [contenteditable="true"]'],
    send: ['button[aria-label="Send message"]', 'button[aria-label="Send Message"]', 'fieldset button[type="submit"]'],
    guest: ['a[href="/login"]'] }, // signed out, claude.ai shows its sign-in page (no chat box)
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/', host: /(^|\.)chatgpt\.com$/,
    composer: ['#prompt-textarea[contenteditable="true"]', '#prompt-textarea', 'form div.ProseMirror[contenteditable="true"]'],
    send: ['button[data-testid="send-button"]', '#composer-submit-button'],
    guest: ['button[data-testid="login-button"]', 'button[data-testid="signup-button"]'] }, // signed out: chat works, files do not
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app', host: /(^|\.)gemini\.google\.com$/,
    composer: ['rich-textarea .ql-editor[contenteditable="true"]', 'div.ql-editor[contenteditable="true"]', 'div[contenteditable="true"][role="textbox"]'],
    send: ['button.send-button', 'button[aria-label="Send message"]'],
    guest: ['a[href*="ServiceLogin"]', 'a[href*="accounts.google.com"][aria-label]'] },
};
const SEND_RE = /^(send|invia|envoyer|enviar|senden|verzenden|enviar mensagem)/i, STOP_RE = /^(stop|interrompi|arrêter|arreter|detener|anhalten|stoppen)/i;

// ─── 1. Combining the files ──────────────────────────────────────────────
const TEXT = /\.(txt|md|markdown|csv|tsv|tex|json|xml|html?|py|java|c|cpp|h|js|ts|sql|r|m|log)$/i, IMG = /\.(jpe?g|png)$/i, PDF = /\.pdf$/i;
const MAX_PART = 25 * 1024 * 1024;
/** items: [{ src, rel }] → { files: [absolute paths to attach], lines: ["what each attachment contains", …] } */
async function bundle(items, outDir, title) {
  const { PDFDocument } = require('pdf-lib');
  fs.mkdirSync(outDir, { recursive: true });
  const files = [], lines = [], other = [];
  const base = String(title || 'Course').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim() || 'Course';
  // PDFs: merged in order, in parts of at most ~25 MB.
  let doc = null, size = 0, part = 0, ranges = [], split = false;
  const flush = async () => {
    if (!doc) return;
    part++;
    const f = path.join(outDir, `${base} - all PDFs${split ? ` (part ${part})` : ''}.pdf`);
    fs.writeFileSync(f, await doc.save());
    files.push(f); lines.push(`"${path.basename(f)}" contains: ` + ranges.map(r => `pages ${r.a}–${r.b} = ${r.rel}`).join('; '));
    doc = null; size = 0; ranges = [];
  };
  const pdfs = items.filter(x => PDF.test(x.src));
  for (const it of pdfs) {
    const bytes = fs.readFileSync(it.src);
    let src;
    try { src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }); } catch { other.push(it); continue; } // unreadable: attach it as it is
    if (doc && size + bytes.length > MAX_PART) { split = true; await flush(); }
    if (!doc) doc = await PDFDocument.create();
    try {
      const pages = await doc.copyPages(src, src.getPageIndices());
      const a = doc.getPageCount() + 1; pages.forEach(p => doc.addPage(p));
      ranges.push({ a, b: doc.getPageCount(), rel: it.rel }); size += bytes.length;
    } catch { other.push(it); }
  }
  await flush();
  // Images: one page each, in one PDF.
  const imgs = items.filter(x => IMG.test(x.src));
  if (imgs.length) {
    const d = await PDFDocument.create(), list = [];
    for (const it of imgs) {
      try {
        const b = fs.readFileSync(it.src), im = /\.png$/i.test(it.src) ? await d.embedPng(b) : await d.embedJpg(b);
        const s = Math.min(1, 1600 / Math.max(im.width, im.height)), pg = d.addPage([im.width * s, im.height * s]);
        pg.drawImage(im, { x: 0, y: 0, width: im.width * s, height: im.height * s }); list.push(`page ${d.getPageCount()} = ${it.rel}`);
      } catch { other.push(it); }
    }
    if (list.length) { const f = path.join(outDir, `${base} - all images.pdf`); fs.writeFileSync(f, await d.save()); files.push(f); lines.push(`"${path.basename(f)}" contains the images, one per page: ${list.join('; ')}`); }
  }
  // Text files: one .txt with a header before each file.
  const txts = items.filter(x => TEXT.test(x.src));
  if (txts.length) {
    const f = path.join(outDir, `${base} - all text files.txt`);
    fs.writeFileSync(f, txts.map(it => `===== FILE: ${it.rel} =====\n${fs.readFileSync(it.src, 'utf8')}\n`).join('\n'), 'utf8');
    files.push(f); lines.push(`"${path.basename(f)}" contains these files, each after a "===== FILE: <path> =====" line: ${txts.map(x => x.rel).join('; ')}`);
  }
  // Everything else as it is.
  for (const it of items.filter(x => !PDF.test(x.src) && !IMG.test(x.src) && !TEXT.test(x.src)).concat(other)) {
    const f = path.join(outDir, String(it.rel).replace(/[\\/]+/g, ' - ').replace(/[<>:"|?*\x00-\x1f]/g, ''));
    try { fs.linkSync(it.src, f); } catch { try { fs.copyFileSync(it.src, f); } catch { continue; } }
    files.push(f); lines.push(`"${path.basename(f)}" = ${it.rel}`);
  }
  return { files, lines };
}

// ─── 2. Driving the website ──────────────────────────────────────────────
// Runs inside the page: finds the composer, the send/stop buttons and the code blocks of the answer.
const PAGE = (site) => `(() => {
  if (window.__tl) return true;
  const vis = e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const first = sels => { for (const s of sels) { for (const e of document.querySelectorAll(s)) if (vis(e)) return e; } return null; };
  const label = b => (b.getAttribute('aria-label') || b.getAttribute('title') || b.getAttribute('data-testid') || '').trim();
  const SITE = ${JSON.stringify({ composer: site.composer, send: site.send, guest: site.guest || [] })};
  window.__tl = {
    composer: () => first(SITE.composer) || first(['div[contenteditable="true"]', 'textarea']),
    send: () => first(SITE.send) || [...document.querySelectorAll('button')].find(b => vis(b) && ${SEND_RE}.test(label(b))) || null,
    stop: () => [...document.querySelectorAll('button')].find(b => vis(b) && (${STOP_RE}.test(label(b)) || /stop/i.test(b.getAttribute('data-testid') || ''))) || null,
    state() {
      const c = this.composer(), s = this.send();
      return { composer: !!c, sendReady: !!s && !s.disabled && s.getAttribute('aria-disabled') !== 'true', generating: !!this.stop(),
        text: c ? (c.innerText || c.value || '').trim().length : 0, guest: !!first(SITE.guest) || this.wall() || this.loginBtn() };
    },
    // A visible "Log in" / "Sign in" button: the site is open but signed out.
    loginBtn: () => [...document.querySelectorAll('button, a')].some(e => vis(e) && /^(log ?in|sign ?in|accedi|iniciar sesión|se connecter|anmelden)$/i.test((e.innerText || '').trim())),
    // A sign-in box over the page (for example "log in to upload files").
    wall: () => [...document.querySelectorAll('[role=dialog], dialog[open]')].some(d => vis(d) && /log ?in|sign ?in|sign ?up|accedi|registrati|connexion|iniciar/i.test(d.innerText || '')),
    focus() {
      const c = this.composer(); if (!c) return null;
      c.scrollIntoView({ block: 'center' }); c.focus();
      if (c.isContentEditable) { const r = document.createRange(); r.selectNodeContents(c); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      const b = c.getBoundingClientRect(), x = b.x + Math.min(40, b.width / 2), y = b.y + b.height / 2, h = document.elementFromPoint(x, y);
      return { x, y, hit: !!h && (h === c || c.contains(h) || h.contains(c)) }; // hit: nothing covers the chat box there
    },
    clickSend() { const s = this.send(); if (s && !s.disabled) { s.click(); return true; } return false; },
    // The best file input: one that takes any file or PDFs (not the "images only" one).
    fileInput() {
      const ins = [...document.querySelectorAll('input[type=file]')];
      const ok = ins.map((e, i) => ({ i, acc: (e.accept || '').toLowerCase(), multi: e.multiple })).filter(x => !x.acc || x.acc.includes('pdf') || x.acc.includes('*/*') || x.acc.includes('.txt'));
      ok.sort((a, b) => (b.multi - a.multi) || (!a.acc ? -1 : 1));
      return ok.length ? ok[0] : null;
    },
    blocks() { return [...document.querySelectorAll('pre, code')].filter(e => !e.closest('pre') || e.tagName === 'PRE').map(e => e.innerText).filter(t => t && t.includes('{')); },
  };
  return true;
})()`;

const wait = ms => new Promise(r => setTimeout(r, ms));
/**
 * opts: { ai, prompt, files, title, onStep(step, detail), onAnswer(text) → Promise<boolean> (true = imported) }
 * Returns a handle with stop().
 */
function run(opts) {
  const site = SITES[opts.ai] || SITES.claude;
  const ses = session.fromPartition('persist:ai-chat');
  // A plain Chrome user agent: some sign-in pages refuse "Electron".
  ses.setUserAgent((app.userAgentFallback || '').replace(/\s?(Electron|trenta-e-lode|Full[ -]?Mark)\/\S+/gi, ''));
  const w = new BrowserWindow({ width: 1180, height: 860, title: `${site.name} · Full Mark`, autoHideMenuBar: true, show: true,
    ...(opts.hidden ? { x: -4000, y: 0 } : {}), // self-tests: off screen
    webPreferences: { session: ses, contextIsolation: true, sandbox: true, backgroundThrottling: false } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'allow' })); // sign-in popups (Apple, Microsoft, Google)
  let stopped = false;
  const step = (s, d) => { if (!stopped) try { opts.onStep(s, d || ''); } catch { /* page gone */ } };
  // Google does not let anyone sign in inside another app's window ("This browser or app may not be secure"), so
  // "Continue with Google" cannot work here: tell the page, which offers email sign-in or the AI's app / the browser.
  let googleSaid = false;
  const onNav = u => { if (!googleSaid && /^https:\/\/accounts\.google\.com\//.test(u || '')) { googleSaid = true; step('google', site.name); } };
  w.webContents.on('did-navigate', (_e, u) => onNav(u));
  w.webContents.on('did-create-window', (cw, d) => { onNav(d && d.url); cw.webContents.on('did-navigate', (_e, u) => onNav(u)); });
  w.on('closed', () => { if (!stopped) { stopped = true; try { opts.onStep('closed', ''); } catch { /* ignore */ } } });
  const alive = () => !stopped && !w.isDestroyed();
  const js = async code => { if (!alive()) throw new Error('closed'); return w.webContents.executeJavaScript(code, true); };
  // Every call re-injects the helpers first: the sites re-render and navigate, which drops them.
  const tl = expr => js(PAGE(site) + ' && (' + expr + ')');
  const dbg = w.webContents.debugger;
  const cmd = (m, p) => dbg.sendCommand(m, p || {});

  let restarts = 0;
  const run2 = () => { if (restarts++ < 2) return main(); step('error', `Could not attach the files in ${site.name}: are you signed in?`); };
  const main = async () => {
    try {
      step('open', site.name);
      await w.loadURL(site.url).catch(() => { /* redirects to sign-in are fine */ });
      try { if (!dbg.isAttached()) dbg.attach('1.3'); } catch { /* already attached */ }
      // Wait for the chat box: if the student has to sign in first, we wait for that (up to 20 minutes).
      let st = null, asked = false;
      for (let t = Date.now(); Date.now() - t < 20 * 60e3;) {
        if (!alive()) return;
        try { st = await tl('__tl.state()'); } catch { st = null; }
        if (st && st.composer && (!st.guest || opts.allowGuest)) break;
        if (!asked && (Date.now() - t > 6000 || (st && st.guest))) { asked = true; step('login', site.name); w.show(); w.focus(); }
        await wait(1500);
      }
      if (!st || !st.composer) return step('error', `The ${site.name} chat box did not appear.`);
      if (asked) step('open', site.name); // signed in: carry on
      await wait(1500); // let the page settle (it sometimes re-renders right after loading)

      // Files: a real file input when there is one, otherwise a real drag-and-drop onto the chat box.
      if (opts.files.length) {
        step('attach', opts.files.length);
        const fi = await tl('__tl.fileInput()');
        let done = false;
        if (fi) {
          try {
            const { root } = await cmd('DOM.getDocument', { depth: 0 });
            const { nodeIds } = await cmd('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'input[type=file]' });
            const id = nodeIds[fi.i];
            if (id) {
              if (fi.multi) await cmd('DOM.setFileInputFiles', { nodeId: id, files: opts.files });
              else for (const f of opts.files) { await cmd('DOM.setFileInputFiles', { nodeId: id, files: [f] }); await wait(1200); }
              done = true;
            }
          } catch { done = false; }
        }
        if (!done) {
          const p = await tl('__tl.focus()');
          if (p && p.hit) {
            const data = { items: [], files: opts.files, dragOperationsMask: 1 };
            for (const type of ['dragEnter', 'dragOver', 'drop']) { await cmd('Input.dispatchDragEvent', { type, x: p.x, y: p.y, data }); await wait(type === 'drop' ? 300 : 400); }
          }
        }
        await wait(2500);
        // A sign-in box instead of the upload: ask the student to sign in, then start again from the top.
        if ((await tl('__tl.state()')).guest && !opts.allowGuest) {
          step('login', site.name); w.show(); w.focus();
          for (let t = Date.now(); Date.now() - t < 20 * 60e3 && alive(); await wait(2000)) { const s2 = await tl('__tl.state()').catch(() => null); if (s2 && s2.composer && !s2.guest) break; }
          if (!alive()) return;
          return run2();
        }
      }

      // The request: typed into the chat box as real text input.
      step('write');
      if (!(await tl('__tl.focus()'))) return step('error', 'The chat box disappeared.');
      await cmd('Input.insertText', { text: opts.prompt });
      await wait(800);
      const typed = await tl('__tl.state()');
      if (!typed.text) { // some editors ignore insertText until clicked: click and try once more
        const p = await tl('__tl.focus()');
        if (p && p.hit) { await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 }); await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 }); }
        await cmd('Input.insertText', { text: opts.prompt }); await wait(800);
      }

      // Send, once the uploads have finished (the send button is disabled until then).
      step('upload');
      let sent = false;
      for (let t = Date.now(); Date.now() - t < 5 * 60e3 && alive();) {
        const s = await tl('__tl.state()');
        if (s.sendReady) { await wait(600); sent = await tl('__tl.clickSend()'); if (sent) break; }
        await wait(1000);
      }
      if (!sent) { // last resort: Enter
        await tl('__tl.focus()');
        for (const type of ['keyDown', 'keyUp']) await cmd('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      }
      const before = new Set(await tl('__tl.blocks()')); // code blocks already on the page (the request itself) are not answers
      step('sent', site.name);

      // The answer: a JSON code block, read once the AI has stopped writing and the block no longer changes.
      let last = '', same = 0, tried = new Set();
      for (let t = Date.now(); Date.now() - t < 30 * 60e3 && alive();) {
        await wait(2500);
        let s, blocks;
        try { s = await tl('__tl.state()'); blocks = await tl('__tl.blocks()'); } catch { continue; }
        const cand = blocks.filter(b => !before.has(b) && !opts.prompt.includes(b.trim())).sort((a, b) => b.length - a.length)[0] || '';
        if (!cand) continue;
        if (cand === last && !s.generating) same++; else { same = 0; last = cand; }
        if (same < 2 || tried.has(cand)) continue;
        tried.add(cand);
        step('import');
        if (await opts.onAnswer(cand)) { step('done', site.name); try { dbg.detach(); } catch { /* ignore */ } return; }
        step('sent', site.name); // not valid JSON (yet): keep watching
      }
      if (alive()) step('error', `No usable answer from ${site.name} yet. You can copy it from the window yourself.`);
    } catch (e) {
      if (alive()) step('error', String((e && e.message) || e).slice(0, 200));
    }
  };
  main();
  return { stop() { stopped = true; if (!w.isDestroyed()) w.close(); }, win: w };
}

module.exports = { bundle, run, SITES };
