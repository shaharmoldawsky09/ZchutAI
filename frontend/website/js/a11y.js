// Accessibility layer shared by every page: skip link, decorative icons, a link to the
// accessibility statement, and a small preferences menu. Preferences stay on this device.

const KEY = 'zchutai-a11y';
export const SIZES = [1, 1.15, 1.3, 1.5];
const SITE = [['index.html', 'דף הבית'], ['check.html', 'בדיקת זכאות'], ['benefits.html', 'הטבות מחברות'],
  ['apply.html', 'הפקת טפסים'], ['students.html', 'לסטודנטים'], ['accessibility.html', 'הצהרת נגישות']];
const TOGGLES = { contrast: 'ניגודיות גבוהה', links: 'הדגשת קישורים', motion: 'עצירת אנימציות' };

// Anything unreadable or out of range falls back to the defaults.
export function parsePrefs(raw) {
  let p = {};
  try { p = JSON.parse(raw) || {}; } catch { /* keep defaults */ }
  return { size: Number.isInteger(p.size) && SIZES[p.size] ? p.size : 0,
    contrast: p.contrast === true, links: p.links === true, motion: p.motion === true };
}

export function reduceMotion() {
  return document.documentElement.classList.contains('a11y-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const STILL = '{ animation: none !important; transition: none !important; scroll-behavior: auto !important; }';
const HC = 'html.a11y-contrast';
const CSS = `
@media (prefers-reduced-motion: reduce) { *, *::before, *::after ${STILL} }
html.a11y-motion, html.a11y-motion *, html.a11y-motion *::before, html.a11y-motion *::after ${STILL}
html.a11y-links a { text-decoration: underline !important; text-underline-offset: 3px; }
${HC} body, ${HC} .bg-canvas, ${HC} .bg-fill { background: #fff !important; color: #000 !important; }
${HC} :is(.text-ink, .text-ink-2, .text-ink-muted, .text-ink-faint) { color: #000 !important; }
${HC} .text-brand { color: #0B2472 !important; }
${HC} :is(.text-money, .text-money-strong, .text-money-text) { color: #033B2A !important; }
${HC} .text-warn-text { color: #4A2203 !important; }
${HC} .bg-brand { background-color: #0B2472 !important; }
${HC} .bg-money-strong { background-color: #033B2A !important; }
${HC} :is(.border, .border-t, .border-b, .border-y, .border-2, .field, .btn-ghost) { border-color: #000 !important; }
${HC} :focus-visible { outline: 3px solid #000 !important; outline-offset: 2px; }
/* Enlarged text does not move the layout breakpoints, so switch the wide menu to the compact one. */
html.a11y-big #mainNav { display: none !important; }
html.a11y-big #menuBtn { display: grid !important; }
html.a11y-big #mobileNav:not(.hidden) { display: block !important; }
html.a11y-big header img { min-width: 0; max-width: 50%; object-fit: contain; }
.a11y-skip { position: fixed; top: -100px; right: 12px; z-index: 80; background: #fff; color: #1E40AF; padding: 8px 16px; border-radius: 12px; font-weight: 600; box-shadow: 0 8px 24px rgba(15,23,42,.2); }
.a11y-skip:focus { top: 12px; }
.a11y-foot { text-align: center; padding: 16px; font-size: 14px; }
.a11y-foot nav { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 16px; }
.a11y-foot a { color: #1E40AF; text-decoration: underline; }
.a11y-box { position: fixed; left: 16px; bottom: 16px; z-index: 70; font-size: 15px; color: #0F172A; }
.a11y-box button { font: inherit; cursor: pointer; }
.a11y-open { width: 52px; height: 52px; border-radius: 50%; border: 2px solid #fff; background: #1E40AF; color: #fff; display: grid; place-items: center; box-shadow: 0 8px 24px rgba(15,23,42,.3); }
.a11y-box :focus-visible { outline: 3px solid #000; outline-offset: 2px; }
.a11y-panel { position: absolute; left: 0; bottom: 62px; width: min(17rem, calc(100vw - 32px)); max-height: 70vh; overflow: auto; background: #fff; border: 2px solid #1E40AF; border-radius: 16px; padding: 14px; box-shadow: 0 12px 32px rgba(15,23,42,.25); }
.a11y-panel[hidden] { display: none; }
.a11y-panel h2 { font-size: 17px; font-weight: 700; margin: 0 0 8px; }
.a11y-panel button { width: 100%; min-height: 44px; margin-top: 6px; border-radius: 10px; border: 1.5px solid #64748B; background: #fff; color: #0F172A; }
.a11y-panel button[aria-pressed="true"] { background: #1E40AF; border-color: #1E40AF; color: #fff; }
.a11y-panel button[aria-pressed="true"]::before { content: '✓ '; }
.a11y-row { display: flex; gap: 6px; }
.a11y-panel a { display: block; margin-top: 10px; color: #1E40AF; text-decoration: underline; }
@media print { .a11y-box, .a11y-skip { display: none; } }
`;

const ICON = '<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4" r="2"/><path d="M4 7.500l6 1v5l-2 7.500h2.200L12 15.500l1.800 5.500H16l-2-7.500v-5l6-1-.400-2L12 6.800 4.400 5.500z"/></svg>';

// Icon fonts are read aloud as their English names, so hide every one, including ones added later.
function hideIcons(root) {
  root.querySelectorAll?.('.ms').forEach((e) => e.setAttribute('aria-hidden', 'true'));
}

function setup() {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  hideIcons(document);
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((n) => {
    if (n.nodeType === 1) { if (n.matches('.ms')) n.setAttribute('aria-hidden', 'true'); hideIcons(n); }
  }))).observe(document.body, { childList: true, subtree: true });

  const main = document.querySelector('main');
  if (main) {
    main.id ||= 'main';
    main.tabIndex = -1;
    main.style.outline = 'none';
    if (!document.querySelector(`a[href="#${main.id}"]`)) {
      document.body.insertAdjacentHTML('afterbegin', `<a class="a11y-skip" href="#${main.id}">דלגו לתוכן</a>`);
    }
    // A list of all pages at the bottom. The home page has its own.
    if (!document.querySelector('footer a[href="accessibility.html"]')) {
      const here = location.pathname.split('/').pop();
      const links = SITE.map(([href, text]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${text}</a>`);
      main.insertAdjacentHTML('afterend', `<div class="a11y-foot"><nav aria-label="כל העמודים">${links.join(' ')}</nav></div>`);
    }
  }
  // Everything that is page content gets resized; the menu itself does not.
  const content = [...document.body.children].filter((e) => !['SCRIPT', 'STYLE'].includes(e.tagName));

  document.body.insertAdjacentHTML('beforeend', `
    <div class="a11y-box">
      <div class="a11y-panel" id="a11yPanel" role="group" aria-labelledby="a11yTitle" hidden>
        <h2 id="a11yTitle">הגדרות נגישות</h2>
        <p role="status" id="a11ySize"></p>
        <div class="a11y-row"><button type="button" data-size="1">הגדלת טקסט</button><button type="button" data-size="-1">הקטנת טקסט</button></div>
        ${Object.entries(TOGGLES).map(([k, label]) => `<button type="button" data-toggle="${k}" aria-pressed="false">${label}</button>`).join('')}
        <button type="button" data-reset>איפוס</button>
        <a href="accessibility.html">הצהרת נגישות</a>
      </div>
      <button type="button" class="a11y-open" aria-label="הגדרות נגישות" aria-expanded="false" aria-controls="a11yPanel">${ICON}</button>
    </div>`);

  const box = document.body.lastElementChild;
  const panel = box.querySelector('.a11y-panel');
  const open = box.querySelector('.a11y-open');
  let stored = null;
  try { stored = localStorage.getItem(KEY); } catch { /* storage blocked: preferences last for this visit */ }
  let prefs = parsePrefs(stored);

  function apply() {
    for (const k of Object.keys(TOGGLES)) {
      document.documentElement.classList.toggle('a11y-' + k, prefs[k]);
      box.querySelector(`[data-toggle="${k}"]`).setAttribute('aria-pressed', String(prefs[k]));
    }
    document.documentElement.classList.toggle('a11y-big', prefs.size > 0);
    content.forEach((e) => { e.style.zoom = prefs.size ? SIZES[prefs.size] : ''; });
    box.querySelector('#a11ySize').textContent = `גודל טקסט: ${Math.round(SIZES[prefs.size] * 100)}%`;
  }

  function save() {
    apply();
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* see above */ }
  }

  function show(on) {
    panel.hidden = !on;
    open.setAttribute('aria-expanded', String(on));
  }

  // The menu button comes after the panel in the page, so move into the panel when it opens.
  open.addEventListener('click', () => { show(panel.hidden); if (!panel.hidden) panel.querySelector('button').focus(); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { show(false); open.focus(); } });
  document.addEventListener('click', (e) => { if (!box.contains(e.target)) show(false); });
  box.addEventListener('focusout', (e) => { if (e.relatedTarget && !box.contains(e.relatedTarget)) show(false); });

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.size) prefs.size = Math.min(SIZES.length - 1, Math.max(0, prefs.size + Number(b.dataset.size)));
    else if (b.dataset.toggle) prefs[b.dataset.toggle] = !prefs[b.dataset.toggle];
    else prefs = parsePrefs(null);
    save();
  });

  // Keep the button above a footer that is fixed to the bottom of the screen.
  const lift = () => {
    const fixed = [...document.querySelectorAll('body > footer')].find((f) => getComputedStyle(f).position === 'fixed');
    const foot = document.querySelector('.a11y-foot');
    if (foot) foot.style.paddingBottom = fixed ? `${fixed.getBoundingClientRect().height + 16}px` : '';
    box.style.bottom = `${(fixed ? fixed.getBoundingClientRect().height : 0) + 16}px`;
  };
  addEventListener('resize', lift);
  addEventListener('load', () => { apply(); lift(); });
  apply();
  lift();
  setTimeout(lift, 1000); // the styling library sizes the footer after load
}

// The tests page is left alone.
if (document.documentElement.dir === 'rtl') setup();
