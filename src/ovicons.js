'use strict';
// Icons and words shared by the notch and the bubble (both apps: ?lang=it for Trenta e Lode, English otherwise).
const OV_IT = new URLSearchParams(location.search).get('lang') === 'it';
document.documentElement.lang = OV_IT ? 'it' : 'en';
const OVT = OV_IT
  ? { paused: 'in pausa', none: 'Nessuna attività collegata', today: 'oggi', at: 'alle', in: 'tra', d: 'g', pause: 'Pausa', start: 'Avvia', skip: 'Salta', open: 'Apri l’app',
      glass: 'Quasi trasparente', toBubble: 'Trasforma in bolla', toNotch: 'Trasforma in notch', hide: 'Nascondi (riduci nella barra delle applicazioni)', music: 'Musica: avvia o ferma', focus: 'Studio', brk: 'Pausa' }
  : { paused: 'paused', none: 'No task linked', today: 'today', at: 'at', in: 'in', d: 'd', pause: 'Pause', start: 'Start', skip: 'Skip', open: 'Open the app',
      glass: 'Almost transparent', toBubble: 'Turn into the bubble', toNotch: 'Turn into the notch', hide: 'Hide it (minimise to the taskbar)', music: 'Music: play or stop', focus: 'Study', brk: 'Break' };
const ovEsc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ovSvg = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const OVI = {
  glass: ovSvg('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none"/>'),
  bubble: ovSvg('<rect x="2.5" y="4" width="19" height="15" rx="3"/><circle cx="16.6" cy="11.5" r="2.8" fill="currentColor" stroke="none"/>'),
  notch: ovSvg('<rect x="2.5" y="4" width="19" height="15" rx="3"/><path d="M7.5 4h9v1.8a2.2 2.2 0 0 1-2.2 2.2H9.7a2.2 2.2 0 0 1-2.2-2.2z" fill="currentColor" stroke="none"/>'),
  hide: ovSvg('<path d="M3.5 3.5l17 17"/><path d="M10.6 5.1Q11.3 5 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3 3.8M6.6 6.6C4 8.4 2.5 12 2.5 12s3.5 7 9.5 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
  play: ovSvg('<path d="M8.5 5.5v13l10.5-6.5z" fill="currentColor"/>'),
  pause: ovSvg('<rect x="6.8" y="5.5" width="3.6" height="13" rx="1.3" fill="currentColor" stroke="none"/><rect x="13.6" y="5.5" width="3.6" height="13" rx="1.3" fill="currentColor" stroke="none"/>'),
  skip: ovSvg('<path d="M6 6l9 6-9 6z" fill="currentColor"/><path d="M18.5 6v12"/>'),
  open: ovSvg('<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>'),
  radio: ovSvg('<rect x="3" y="9" width="18" height="11.5" rx="3"/><path d="M7.5 9l9-4.6"/><circle cx="17.6" cy="4" r="1.1" fill="currentColor"/><path d="M13.5 17v-1.5M16 17v-3.5M18.5 17v-5.5"/>', 'stroke-width="1.6"'),
  book: ovSvg('<path d="M12 6.8C10 5.2 7 4.7 3.5 5.2v13c3.5-.5 6.5 0 8.5 1.6 2-1.6 5-2.1 8.5-1.6v-13C17 4.7 14 5.2 12 6.8zM12 6.8v13"/>'),
  cup: ovSvg('<path d="M4 9h13v4.5a5.5 5.5 0 0 1-5.5 5.5h-2A5.5 5.5 0 0 1 4 13.5zM17 10.5h1.2a2.6 2.6 0 0 1 0 5.2H17M8 3.5v2.5M12 3.5v2.5"/>'),
  wave: ovSvg('<path d="M3 11v2M6 9v6M9 6v12M12 9v6M15 7v10M18 10v4M21 11v2"/>'),
  note: ovSvg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
  chev: ovSvg('<path d="M7 10l5 5 5-5"/>'),
  watch: ovSvg('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V10M10 2.5h4M18.6 6.2l1.4-1.4"/>'),
  cap: ovSvg('<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.3c3 2.2 8 2.2 11 0v-4.3M21.5 9.5v4.5"/>'),
};
// The three buttons every overlay carries; `other` is the shape it can turn into.
const ovButtons = (glassOn, other) => `<span class="ovl"><button data-c="glass" class="${glassOn ? 'on' : ''}" title="${OVT.glass}">${OVI.glass}</button>${other === 'bubble'
  ? `<button data-c="to-bubble" title="${OVT.toBubble}">${OVI.bubble}</button>` : `<button data-c="to-notch" title="${OVT.toNotch}">${OVI.notch}</button>`}<button data-c="to-hide" title="${OVT.hide}">${OVI.hide}</button></span>`;
