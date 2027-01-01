// Rediacc theme styles: live preview injector, review draft v4.
// Model: one Theme list in the user menu (VS Code style): System, Light, Dark, then dark and light styles.
// Three token layers: theme primitives -> semantic vars (--background, --primary...) -> domain vars (--run-*).
// Run objects always carry color + shape + label, so meaning survives any style (incl. monochrome).
(() => {
  const P = {
    watcher:          { label: 'Watcher',          mode: 'dark',  bg: '#0c0d0e', card: '#141617', muted: '#1c1f21', fg: '#ececec', mfg: '#a3a8ab', primary: '#f5c400', pfg: '#111111', border: '#34393c', danger: '#ff3b30', success: '#9be28a', warning: '#f5c400', info: '#ffffff', font: 'mono', radius: '0rem',     run: ['#2dd4bf', '#c084fc', '#f5c400', '#ff3b30', '#8a9196'] },
    'watcher-red':    { label: 'Watcher · Red',    mode: 'dark',  bg: '#000000', card: '#0b0b0b', muted: '#161616', fg: '#f2f2f2', mfg: '#9a9a9a', primary: '#e1061b', pfg: '#ffffff', border: '#2a2a2a', danger: '#ff2a3d', success: '#d9d9d9', warning: '#ff7a7a', info: '#ffffff', font: 'sans', radius: '0rem',     run: ['#2dd4bf', '#c084fc', '#fbbf24', '#ff2a3d', '#8a8a8a'] },
    phosphor:         { label: 'Phosphor',         mode: 'dark',  bg: '#030803', card: '#061006', muted: '#0a1a0a', fg: '#39ff6a', mfg: '#1fae48', primary: '#39ff6a', pfg: '#021004', border: '#0f4a1e', danger: '#ff6b4a', success: '#39ff6a', warning: '#e8ff5a', info: '#7dffb0', font: 'mono', radius: '0rem',     run: ['#39ff6a', '#39ff6a', '#b8ff5a', '#ff6b4a', '#1fae48'], monochrome: true },
    'phosphor-amber': { label: 'Phosphor · Amber', mode: 'dark',  bg: '#0a0600', card: '#120b00', muted: '#1d1200', fg: '#ffb000', mfg: '#b87d00', primary: '#ffb000', pfg: '#1a0f00', border: '#4a3000', danger: '#ff5a3c', success: '#ffd36b', warning: '#ffcc33', info: '#ffdd88', font: 'mono', radius: '0rem',     run: ['#ffb000', '#ffb000', '#ffd36b', '#ff5a3c', '#b87d00'], monochrome: true },
    grid:             { label: 'Grid',             mode: 'dark',  bg: '#03070b', card: '#071019', muted: '#0c1a26', fg: '#d9f7ff', mfg: '#7fb2c4', primary: '#6ee2ff', pfg: '#00141c', border: '#12455a', danger: '#ff410d', success: '#95cc5e', warning: '#f7c530', info: '#6ee2ff', font: 'sans', radius: '0.25rem',  run: ['#6ee2ff', '#b58cff', '#f7c530', '#ff410d', '#7fa0ad'] },
    skytower:         { label: 'Skytower',         mode: 'light', bg: '#f3f6f8', card: '#ffffff', muted: '#e9eef2', fg: '#17242d', mfg: '#5b6b77', primary: '#1f6f9e', pfg: '#ffffff', border: '#cfd8df', danger: '#c2362b', success: '#2f7d4f', warning: '#a86b00', info: '#1f6f9e', font: 'sans', radius: '0.125rem', run: ['#0f766e', '#7e22ce', '#b45309', '#c2362b', '#6b7280'] },
    macrodata:        { label: 'Macrodata',        mode: 'dark',  bg: '#071826', card: '#0b2233', muted: '#10304a', fg: '#c6f3f7', mfg: '#7fb6c2', primary: '#8fe3ec', pfg: '#062030', border: '#1d4a63', danger: '#ef5a4f', success: '#4fa36f', warning: '#e2c55a', info: '#8fe3ec', font: 'mono', radius: '0.75rem',  run: ['#5eead4', '#c4a5ff', '#e2c55a', '#ef5a4f', '#8aa4b0'] },
    haze:             { label: 'Haze',             mode: 'dark',  bg: '#140a04', card: '#1d0f06', muted: '#2a1709', fg: '#ffdcb0', mfg: '#c08d5c', primary: '#ff8a1f', pfg: '#1a0b00', border: '#4a2a12', danger: '#ff4a3a', success: '#9fd48b', warning: '#ffc04a', info: '#00aacc', font: 'sans', radius: '0.25rem',  run: ['#2dd4bf', '#c9a0ff', '#ffc04a', '#ff4a3a', '#a08670'] },
    warmth:           { label: 'Warmth',           mode: 'light', bg: '#faf8f1', card: '#fffdf8', muted: '#f6ece2', fg: '#2e3440', mfg: '#4d6875', primary: '#c8443d', pfg: '#ffffff', border: '#ead8cc', danger: '#b3261e', success: '#3f7a5a', warning: '#9a6400', info: '#4d6875', font: 'sans', radius: '1rem',     run: ['#0f766e', '#7e22ce', '#9a6400', '#b3261e', '#6b7280'] },
  };
  // Default style keeps the app palette; only the domain layer is defined (light and dark).
  const DEFAULT_RUN = { light: ['#0f766e', '#7e22ce', '#b45309', '#b91c1c', '#6b7280'], dark: ['#2dd4bf', '#c084fc', '#fbbf24', '#f87171', '#9ca3af'] };
  const RUN_KEYS = ['original', 'fork', 'partial', 'failed', 'cancelled'];
  const FONTS = { mono: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace', sans: '"Geist Sans", ui-sans-serif, system-ui, sans-serif' };

  const FX = {
    watcher: `
      html[data-style="watcher"] table, html[data-style="watcher"] main .rounded-lg.border {
        background-image: ${Array(8).fill('linear-gradient(#f5c400,#f5c400)').join(',')};
        background-repeat: no-repeat;
        background-size: 12px 2px, 2px 12px, 12px 2px, 2px 12px, 12px 2px, 2px 12px, 12px 2px, 2px 12px;
        background-position: 0 0, 0 0, 100% 0, 100% 0, 0 100%, 0 100%, 100% 100%, 100% 100%; }
      html[data-style="watcher"] th { text-transform: uppercase; letter-spacing: .08em; font-size: .7rem; }`,
    'watcher-red': `
      html[data-style="watcher-red"] h1, html[data-style="watcher-red"] th { text-transform: uppercase; letter-spacing: .14em; font-weight: 300; }
      html[data-style="watcher-red"] main .rounded-lg.border { border-left: 2px solid #e1061b; }`,
    phosphor: `
      html[data-style="phosphor"] body { text-shadow: 0 0 4px rgba(57,255,106,.45); }
      html[data-style="phosphor"] body::after { content:""; position:fixed; inset:0; pointer-events:none; z-index:9998; background: repeating-linear-gradient(0deg, rgba(0,0,0,.18) 0 1px, transparent 1px 3px); }`,
    'phosphor-amber': `
      html[data-style="phosphor-amber"] body { text-shadow: 0 0 4px rgba(255,176,0,.4); }
      html[data-style="phosphor-amber"] body::after { content:""; position:fixed; inset:0; pointer-events:none; z-index:9998; background: repeating-linear-gradient(0deg, rgba(0,0,0,.2) 0 1px, transparent 1px 3px); }`,
    grid: `
      html[data-style="grid"] main { background-image: linear-gradient(rgba(110,226,255,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(110,226,255,.06) 1px, transparent 1px); background-size: 32px 32px; }
      html[data-style="grid"] main .rounded-lg.border, html[data-style="grid"] table { box-shadow: 0 0 0 1px rgba(110,226,255,.35), 0 0 12px rgba(110,226,255,.18); }
      html[data-style="grid"] button[class*="bg-primary"] { box-shadow: 0 0 10px rgba(110,226,255,.6); }`,
    skytower: `
      html[data-style="skytower"] main { background-image: radial-gradient(rgba(31,111,158,.18) 1px, transparent 1px); background-size: 16px 16px; }
      html[data-style="skytower"] h1, html[data-style="skytower"] th { text-transform: uppercase; letter-spacing: .12em; font-weight: 400; }`,
    macrodata: `
      html[data-style="macrodata"] td { font-variant-numeric: tabular-nums; }
      html[data-style="macrodata"] main .rounded-lg.border { box-shadow: inset 0 0 24px rgba(143,227,236,.08); }`,
    haze: `
      html[data-style="haze"] main { background-image: radial-gradient(ellipse at 50% 0%, rgba(255,138,31,.14), transparent 60%); }`,
    warmth: `
      html[data-style="warmth"] main .rounded-lg.border { box-shadow: 0 6px 24px rgba(200,68,61,.08); }`,
  };

  const runVars = (cols) => RUN_KEYS.map((k, i) => `--run-${k}:${cols[i]};`).join('');
  const vars = (t) => `
    --background:${t.bg};--foreground:${t.fg};--card:${t.card};--card-foreground:${t.fg};--popover:${t.card};--popover-foreground:${t.fg};
    --primary:${t.primary};--primary-foreground:${t.pfg};--secondary:${t.muted};--secondary-foreground:${t.fg};--muted:${t.muted};--muted-foreground:${t.mfg};
    --accent:${t.muted};--accent-foreground:${t.fg};--destructive:${t.danger};--destructive-foreground:${t.mode === 'dark' ? t.bg : '#ffffff'};
    --border:${t.border};--input:${t.border};--ring:${t.primary};
    --sidebar:${t.mode === 'dark' ? t.bg : t.muted};--sidebar-foreground:${t.fg};--sidebar-primary:${t.primary};--sidebar-primary-foreground:${t.pfg};
    --sidebar-accent:${t.card};--sidebar-accent-foreground:${t.fg};--sidebar-border:${t.border};--sidebar-ring:${t.primary};
    --success:${t.success};--success-foreground:${t.bg};--warning:${t.warning};--warning-foreground:${t.bg};--info:${t.info};--info-foreground:${t.bg};
    ${runVars(t.run)}--radius:${t.radius};`;

  let css = `:root{${runVars(DEFAULT_RUN.light)}} [data-theme="dark"]{${runVars(DEFAULT_RUN.dark)}}\n`;
  for (const [id, t] of Object.entries(P)) {
    css += `html[data-style="${id}"], html[data-style="${id}"][data-theme] {${vars(t)}}
      html[data-style="${id}"] body { font-family: ${FONTS[t.font]}; }
      ${FX[id] || ''}\n`;
  }
  // Run-object encoding: color + shape + label, the same in every style.
  css += `
    tr[data-run-kind] > td:first-child { border-left: 3px solid var(--run-original); padding-left: 8px; }
    tr[data-run-kind="fork"] > td:first-child { border-left-style: dashed; border-left-color: var(--run-fork); }
    tr[data-run-kind="fork"] > td:first-child::before { content: "⑂ "; color: var(--run-fork); font-weight: 700; }
    /* State colors never come from the accent: a red-accented style must not paint success red.
       Preview patch for the step list (the real fix: StepList uses --success / a neutral token, not bg-primary). */
    html[data-style] main span.size-5.rounded-full.bg-primary { background: var(--success) !important; color: var(--success-foreground) !important; }
    html[data-style] main span.block.h-full.rounded-full.bg-primary { background: var(--muted-foreground) !important; }
    #rdc-theme-sub { position: fixed; z-index: 60; pointer-events: auto; min-width: 210px; padding: 4px; }
    #rdc-theme-sub .ms-item { display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:4px; font-size:14px; cursor:default; user-select:none; outline:none; color: var(--popover-foreground); text-shadow:none; }
    #rdc-theme-sub .ms-item:hover, #rdc-theme-sub .ms-item:focus { background: var(--accent); color: var(--accent-foreground); }
    #rdc-theme-sub .ms-item[aria-checked="true"] { font-weight:600; }
    #rdc-theme-sub .ms-check { width:14px; flex:none; text-align:center; }
    #rdc-theme-sub .sw { width:16px; height:16px; flex:none; border-radius:4px; border:1px solid var(--border); }
    #rdc-theme-sub .ms-mode { margin-left:auto; font-size:11px; color: var(--muted-foreground); }
    #rdc-theme-sub .ms-sep { height:1px; background: var(--border); margin:4px -4px; }
    #rdc-theme-sub .ms-caption { padding:4px 8px 2px; font-size:11px; color: var(--muted-foreground); }
    #rdc-theme-row[data-state="open"] { background: var(--accent); color: var(--accent-foreground); }
    /* The floating "Install app" prompt moves into the user menu. */
    div.fixed:has(> button + button[aria-label="Dismiss"]) { display: none !important; }
    /* Org config: one "● v1321" chip with a small menu replaces the lock label + "Lock config" button. */
    [data-rdc-cfg-hide] { display: none !important; }
    .rdc-cfg { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 14px; font-size: 12px; color: var(--muted-foreground); font-variant-numeric: tabular-nums; }
    .rdc-cfg:hover, .rdc-cfg[aria-expanded="true"], .rdc-cfg:focus-visible { background: var(--accent); color: var(--accent-foreground); outline: none; }
    .rdc-cfg .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--success); }
    .rdc-cfg[data-locked="true"] .dot { background: transparent; border: 1.5px solid var(--muted-foreground); }
    #rdc-cfg-menu { position: fixed; z-index: 70; min-width: 240px; padding: 8px; font-size: 13px; }
    #rdc-cfg-menu .t { font-weight: 600; margin-bottom: 2px; }
    #rdc-cfg-menu .s { color: var(--muted-foreground); font-size: 12px; margin-bottom: 8px; }
    #rdc-cfg-menu button { all: unset; cursor: pointer; display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 4px; }
    #rdc-cfg-menu button:hover, #rdc-cfg-menu button:focus-visible { background: var(--accent); color: var(--accent-foreground); outline: none; }
    @media (prefers-reduced-motion: reduce){ html[data-style] *{transition:none!important;animation:none!important} }`;

  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const prev = window.__rdcThemes;
  prev?.observer?.disconnect(); prev?.widenObserver?.disconnect(); prev?.closeSub?.(false);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((s) => s !== prev?.sheet), sheet];
  document.getElementById('rdc-theme-switcher')?.remove();
  document.getElementById('rdc-theme-row')?.remove();
  document.getElementById('rdc-theme-sub')?.remove();

  const root = document.documentElement;
  const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); Object.assign(n, props); n.append(...kids); return n; };

  // Tag real run objects on the page: repository rows become "original" or "fork".
  const tagRows = () => {
    for (const table of document.querySelectorAll('table')) {
      const heads = [...table.querySelectorAll('thead th, tr:first-child th')].map((th) => th.textContent.trim().toLowerCase());
      const forkCol = heads.indexOf('fork');
      if (heads[0] !== 'repo' || forkCol < 0) continue;
      for (const tr of table.querySelectorAll('tbody tr')) {
        const cell = tr.cells[forkCol];
        if (cell) tr.dataset.runKind = cell.textContent.trim() === 'fork' ? 'fork' : 'original';
      }
    }
  };

  // --- One Theme list, like VS Code: System / Light / Dark, then the styles -----------------
  // The app's own Light/Dark/System toggle stays the source of truth for the base mode; it is
  // hidden and driven from this list, so there is only one switch for the user.
  const BASE = { system: ['System', 'linear-gradient(135deg,#fafaf7 0 50%,#1b1d1a 50% 100%)', 'auto', 'Follows your operating system'], light: ['Light', 'linear-gradient(135deg,#fafaf7 0 50%,#55791f 50% 100%)', '', ''], dark: ['Dark', 'linear-gradient(135deg,#1b1d1a 0 50%,#8db04f 50% 100%)', '', ''] };
  const group = () => document.querySelector('[role="menu"] [data-slot="toggle-group"]');
  const appMode = () => { const on = group()?.querySelector('button[data-state="on"]'); return on ? on.textContent.trim().toLowerCase() : (localStorage.getItem('rdc-app-mode') || 'system'); };
  const clickMode = (mode) => { const b = [...(group()?.querySelectorAll('button') || [])].find((x) => x.textContent.trim().toLowerCase() === mode); if (b && b.dataset.state !== 'on') b.click(); localStorage.setItem('rdc-app-mode', mode); };
  const current = () => root.dataset.style || appMode();
  const labelOf = (id) => (P[id] ? P[id].label : (BASE[id] || BASE.system)[0]);

  const apply = (id) => {
    if (BASE[id]) { delete root.dataset.style; clickMode(id); localStorage.removeItem('rdc-style'); }
    else if (P[id]) { clickMode(P[id].mode); root.dataset.style = id; root.dataset.theme = P[id].mode; localStorage.setItem('rdc-style', id); }
    requestAnimationFrame(() => { refreshRow(); refreshSub(); });
  };

  const swatch = (bg) => { const s = el('span', { className: 'sw' }); s.style.background = bg; return s; };
  const paletteIcon = () => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'lucide lucide-palette' })) svg.setAttribute(k, v);
    const add = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); svg.append(n); };
    add('path', { d: 'M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.83-.44-1.12-.29-.29-.44-.65-.44-1.12a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2z' });
    for (const [cx, cy] of [[13.5, 6.5], [17.5, 10.5], [8.5, 7.5], [6.5, 12.5]]) add('circle', { cx, cy, r: '.5', fill: 'currentColor' });
    return svg;
  };

  let sub = null;
  const row = () => document.getElementById('rdc-theme-row');
  const refreshRow = () => { const v = row()?.querySelector('.ms-value'); if (v) v.textContent = labelOf(current()); };
  const refreshSub = () => {
    if (!sub) return;
    const cur = current();
    for (const it of sub.querySelectorAll('.ms-item')) { const on = it.dataset.id === cur; it.setAttribute('aria-checked', String(on)); it.querySelector('.ms-check').textContent = on ? '✓' : ''; }
  };
  const closeSub = (focusRow) => { sub?.remove(); sub = null; const r = row(); if (r) { r.dataset.state = 'closed'; r.setAttribute('aria-expanded', 'false'); if (focusRow) r.focus(); } };

  const item = (id, label, bg, meta, title) => {
    const it = el('div', { className: 'ms-item', tabIndex: -1 }, el('span', { className: 'ms-check' }), swatch(bg), el('span', { textContent: label }), el('span', { className: 'ms-mode', textContent: meta }));
    it.dataset.id = id; it.setAttribute('role', 'menuitemradio'); it.setAttribute('aria-label', label); if (title) it.setAttribute('aria-description', title);
    it.addEventListener('click', () => apply(id));
    it.addEventListener('pointermove', () => it.focus());
    return it;
  };
  const caption = (t) => el('div', { className: 'ms-caption', textContent: t });
  const styleItem = (id, t) => item(id, t.label, `linear-gradient(135deg, ${t.bg} 0 50%, ${t.primary} 50% 100%)`, '', `${t.mode === 'dark' ? 'Dark' : 'Light'} style`);

  const openSub = (focusFirst) => {
    const r = row(); if (!r) return;
    if (!sub) {
      sub = el('div', { id: 'rdc-theme-sub', role: 'menu', className: 'bg-popover text-popover-foreground rounded-md border shadow-lg' });
      sub.setAttribute('aria-label', 'Theme');
      for (const [id, b] of Object.entries(BASE)) sub.append(item(id, b[0], b[1], b[2], b[3]));
      sub.append(el('div', { className: 'ms-sep' }), caption('Dark styles'));
      for (const [id, t] of Object.entries(P)) if (t.mode === 'dark') sub.append(styleItem(id, t));
      sub.append(el('div', { className: 'ms-sep' }), caption('Light styles'));
      for (const [id, t] of Object.entries(P)) if (t.mode === 'light') sub.append(styleItem(id, t));
      // Keep Radix from treating clicks and focus here as "outside" the menu.
      for (const ev of ['pointerdown', 'mousedown', 'focusin', 'focusout']) sub.addEventListener(ev, (e) => e.stopPropagation());
      sub.addEventListener('keydown', (e) => {
        const items = [...sub.querySelectorAll('.ms-item')]; const i = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') items[(i + 1) % items.length].focus();
        else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length].focus();
        else if (e.key === 'Enter' || e.key === ' ') { if (i >= 0) apply(items[i].dataset.id); }
        else if (e.key === 'ArrowLeft' || e.key === 'Escape') closeSub(true);
        else return;
        e.preventDefault(); e.stopPropagation();
      });
      document.body.append(sub);
      refreshSub();
    }
    // Placed like Radix places the Language submenu: right of the row, kept inside the viewport.
    const rr = r.getBoundingClientRect(); const sh = sub.offsetHeight;
    sub.style.left = `${Math.round(rr.right + 4)}px`;
    sub.style.top = `${Math.round(Math.max(8, Math.min(rr.top - 4, innerHeight - sh - 8)))}px`;
    r.dataset.state = 'open'; r.setAttribute('aria-expanded', 'true');
    if (focusFirst) (sub.querySelector('.ms-item[aria-checked="true"]') || sub.querySelector('.ms-item')).focus();
  };

  const injectMenu = () => {
    const menu = document.querySelector('[role="menu"]:not(#rdc-theme-sub)');
    if (!menu) { if (sub) closeSub(false); return; }
    const g = menu.querySelector('[data-slot="toggle-group"]');
    if (!g) return;
    g.parentElement.style.display = 'none'; // the old Light/Dark/System block, now driven by the Theme list
    if (row()) return;
    const lang = [...menu.querySelectorAll('[data-slot="dropdown-menu-sub-trigger"]')].find((n) => /Language/.test(n.textContent));
    if (!lang) return;
    const r = el('div', { id: 'rdc-theme-row', className: lang.className, tabIndex: -1 },
      paletteIcon(), el('span', { className: 'flex-1', textContent: 'Theme' }), el('span', { className: 'ms-value text-xs text-muted-foreground', textContent: labelOf(current()) }));
    r.setAttribute('role', 'menuitem'); r.setAttribute('aria-haspopup', 'menu'); r.setAttribute('aria-expanded', 'false');
    r.dataset.slot = 'dropdown-menu-sub-trigger'; r.dataset.state = 'closed';
    r.addEventListener('pointerenter', () => openSub(false));
    r.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openSub(true); });
    r.addEventListener('keydown', (e) => { if (['ArrowRight', 'Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); openSub(true); } });
    lang.before(r);
    // Any other item in the main menu closes the Theme flyout, as Radix does for its submenus.
    menu.addEventListener('pointermove', (e) => { const it = e.target.closest('[role="menuitem"]'); if (it && it !== r && sub) closeSub(false); });
  };

  // "Install app": the floating prompt is hidden; the user menu gets an item while installing is possible.
  const installButton = () => [...document.querySelectorAll('div.fixed > button')].find((b) => b.textContent.trim() === 'Install app');
  const downloadIcon = () => {
    const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'lucide lucide-download' })) svg.setAttribute(k, v);
    for (const d of ['M12 15V3', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5']) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.append(p); }
    return svg;
  };
  const injectInstall = () => {
    const menu = document.querySelector('[role="menu"]:not(#rdc-theme-sub)');
    if (!menu || menu.querySelector('#rdc-install-item') || !installButton()) return;
    const settings = [...menu.querySelectorAll('[role="menuitem"]')].find((n) => n.textContent.trim() === 'Settings');
    const signOut = [...menu.querySelectorAll('[role="menuitem"]')].find((n) => /Sign out/.test(n.textContent));
    if (!settings || !signOut) return;
    const it = el('div', { id: 'rdc-install-item', className: settings.className, tabIndex: -1 }, downloadIcon(), el('span', { textContent: 'Install app' }));
    it.setAttribute('role', 'menuitem'); it.dataset.slot = 'dropdown-menu-item';
    // Same user gesture: the app's own button calls the browser's install prompt.
    it.addEventListener('click', () => installButton()?.click());
    it.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); installButton()?.click(); } });
    signOut.before(it);
  };

  // Org config chip: "● v1321" (filled dot = unlocked, hollow = locked); its menu holds the status and "Lock now".
  let cfgMenu = null;
  const closeCfg = (focus) => { cfgMenu?.remove(); cfgMenu = null; const c = document.querySelector('.rdc-cfg'); c?.setAttribute('aria-expanded', 'false'); if (focus) c?.focus(); };
  const cfgParts = () => {
    const label = [...document.querySelectorAll('span.truncate')].find((e) => /Org config/.test(e.textContent));
    const lockBtn = [...document.querySelectorAll('button')].find((b) => /^(Lock|Unlock) config$/i.test(b.getAttribute('aria-label') || b.textContent.trim()));
    return { label, lockBtn, holder: label?.parentElement };
  };
  const injectConfigChip = () => {
    const { label, lockBtn, holder } = cfgParts(); if (!holder || !lockBtn) return;
    const version = (label.textContent.match(/v\d+/) || [''])[0];
    const locked = /^Unlock/i.test(lockBtn.getAttribute('aria-label') || lockBtn.textContent.trim());
    holder.dataset.rdcCfgHide = '1'; lockBtn.dataset.rdcCfgHide = '1';
    let chip = document.querySelector('.rdc-cfg');
    if (!chip) {
      chip = el('button', { type: 'button', className: 'rdc-cfg' }, el('span', { className: 'dot' }), el('span', { className: 'v' }));
      chip.setAttribute('aria-haspopup', 'menu');
      chip.addEventListener('click', () => (cfgMenu ? closeCfg(false) : openCfg(chip)));
      lockBtn.after(chip);
    }
    chip.dataset.locked = String(locked);
    chip.querySelector('.v').textContent = version;
    chip.setAttribute('aria-label', `Org config ${version}, ${locked ? 'locked' : 'unlocked'}`);
  };
  const openCfg = (chip) => {
    const { label, lockBtn } = cfgParts(); if (!lockBtn) return;
    const version = (label?.textContent.match(/v\d+/) || [''])[0];
    const locked = chip.dataset.locked === 'true';
    cfgMenu = el('div', { id: 'rdc-cfg-menu', className: 'bg-popover text-popover-foreground rounded-md border shadow-lg' });
    cfgMenu.setAttribute('role', 'dialog'); cfgMenu.setAttribute('aria-label', 'Org config');
    const act = el('button', { type: 'button', textContent: locked ? 'Unlock config…' : 'Lock now' });
    act.addEventListener('click', () => { closeCfg(true); lockBtn.click(); });
    cfgMenu.append(el('div', { className: 't', textContent: `Org config ${version}` }),
      el('div', { className: 's', textContent: locked ? 'Locked' : `Unlocked · ${lockBtn.title || 'locks after a while without activity'}` }), act);
    cfgMenu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeCfg(true); } });
    document.body.append(cfgMenu);
    const r = chip.getBoundingClientRect();
    cfgMenu.style.top = `${Math.round(r.bottom + 6)}px`;
    cfgMenu.style.left = `${Math.round(Math.max(8, r.right - cfgMenu.offsetWidth))}px`;
    chip.setAttribute('aria-expanded', 'true');
    act.focus();
  };
  document.addEventListener('pointerdown', (e) => { if (cfgMenu && !cfgMenu.contains(e.target) && !e.target.closest('.rdc-cfg')) closeCfg(false); }, true);

  // Sidebar menu triggers: one chevron-down instead of chevrons-up-down.
  const fixChevrons = () => {
    for (const svg of document.querySelectorAll('svg.lucide-chevrons-up-down')) {
      if (!svg.closest('button[aria-label="Open user menu"], button[aria-label="Open workspace menu"]')) continue;
      svg.replaceChildren();
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', 'm6 9 6 6 6-6');
      svg.append(p);
      svg.classList.replace('lucide-chevrons-up-down', 'lucide-chevron-down');
    }
  };

  // Sidebar width: 288px, as on claude.ai (was 256px). Only replaces the default, never a user resize.
  const widenSidebar = () => { const w = document.querySelector('[data-slot="sidebar-wrapper"]'); if (w && w.style.getPropertyValue('--sidebar-width').trim() === '256px') w.style.setProperty('--sidebar-width', '288px'); };

  let queued = false;
  const observer = new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; injectMenu(); injectInstall(); injectConfigChip(); tagRows(); fixChevrons(); widenSidebar(); }); });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  injectMenu(); injectInstall(); injectConfigChip(); tagRows(); fixChevrons(); widenSidebar();
  // Restore the saved style (preview only; the real build stores it as a user preference).
  const saved = root.dataset.style || localStorage.getItem('rdc-style');
  if (saved && P[saved]) { root.dataset.style = saved; root.dataset.theme = P[saved].mode; }

  window.__rdcThemes = { sheet, observer, apply, closeSub, themes: Object.keys(P) };
  return 'rdc themes ready';
})();
