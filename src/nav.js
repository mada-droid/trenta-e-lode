// The sidebar switches between its full width and the icon rail.
(() => {
  const KEY = 'tl-nav';
  const nav = document.getElementById('nav');
  if (!nav) return;
  let mini = false;
  try { mini = JSON.parse(localStorage.getItem(KEY) || '{}').mini === true; } catch { /* default */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify({ mini })); } catch { /* ignore */ } };

  const btn = document.createElement('button');
  btn.className = 'nav-toggle'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>';
  nav.append(btn);

  function apply() {
    document.body.classList.toggle('nav-mini', mini);
    btn.title = mini ? 'Expand the menu (Ctrl+B)' : 'Collapse the menu (Ctrl+B)';
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-expanded', String(!mini));
    btn.setAttribute('aria-controls', 'menu');
    titles();
  }
  // Collapsed menu: the labels are hidden, so every item gets its label as a tooltip.
  function titles() {
    nav.querySelectorAll('#menu button').forEach(b => { const l = b.querySelector('.lb'); if (l) b.title = mini ? l.textContent : ''; });
    const s = nav.querySelector('.subj-btn b'); const sb = nav.querySelector('.subj-btn'); if (sb && s) sb.title = mini ? s.textContent : '';
  }
  function toggle() { mini = !mini; store(); apply(); if (typeof SFX !== 'undefined') SFX.tick(mini ? 0.2 : 0.6); }
  btn.addEventListener('click', e => { e.stopPropagation(); toggle(); });
  document.addEventListener('keydown', e => { if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b' && !e.target.closest('input, textarea, select')) { e.preventDefault(); toggle(); } });

  new MutationObserver(titles).observe(nav, { childList: true, subtree: true });
  apply();
})();
