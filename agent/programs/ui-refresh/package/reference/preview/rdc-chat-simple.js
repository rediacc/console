// Rediacc chat: "simple by default, advanced one click away" — live preview injector (review draft).
// Decisions applied (owner, 2026-12-06):
//  1. Run card: compact (command, status, result); the duplicated question + "Ask" badge are removed.
//  2. Details: always-visible tabs Result (default) · Steps · 9.9s · Output, plus a Breakdown button for the timings dialog.
//     The always-on timing bar and colour legend are gone.
//  3. "Used in this session" panel: removed (owner, 09:23). Each card's Breakdown opens the Step timings dialog.
//  4. Approvals: asked in the chat at approval time; a chip in the input appears only when "always" is in effect.
//     Spec (not previewable here, no data): chip reads "Auto-approve: N commands" and opens a list with ✕ per command.
//  5. Input footer: Profile + Model selects become ONE square settings button with a sectioned menu.
//  6. Result tables: merged columns (Repo · State · Used), all rows.
//  7. Prose after tables: interpret only — an assistant-instruction change, not shown in this preview.
// Preview limitation: after a reload the app keeps only an 8 KB output tail, so this preview draws the
// table from rows captured from the live run. The real build must keep (or re-fetch) the structured result.
(() => {
  const CAPTURED = {
    'rdc machine status hostinger --repositories': [
      ['mautic', '', 1, 1, 4, '5.9', 51, 12], ['nextcloud', '', 1, 1, 9, '22.9', 73, 32], ['mail', '', 1, 1, 2, '4.2', 72, 6],
      ['marketing', '', 1, 1, 7, '7.5', 48, 16], ['observability', '', 1, 1, 7, '8.2', 52, 16], ['erpnext', '', 1, 1, 11, '12.4', 63, 20],
      ['gitlab', '', 1, 1, 1, '15.0', 59, 26], ['demo-stackoverflow', '', 1, 1, 2, '20.3', 16, 128], ['ops', '', 1, 1, 0, '0.0004', 0, 1],
      ['hermes', '', 1, 1, 0, '6.3', 20, 32], ['miscellaneous', '', 1, 1, 0, '26.1', 55, 48], ['demo-heartbeat', '', 0, 0, 0, null, null, 2],
      ['nextcloud:pre-cve-20261120', 'fork', 0, 0, 0, null, null, 32], ['mail:pre-cve-20261120', 'fork', 0, 0, 0, null, null, 6],
      ['mautic:pre-cve-20261120', 'fork', 0, 0, 0, null, null, 8], ['erpnext:pre-cve-20261120', 'fork', 0, 0, 0, null, null, 20],
      ['mail:test', 'fork', 0, 0, 0, null, null, 6], ['mail:test2', 'fork', 0, 0, 0, null, null, 6], ['mail:falcon', 'fork', 0, 0, 0, null, null, 6],
    ],
  };
  const NEAR_FULL = 70; // percent; "near full" threshold shown with the warning colour

  const css = `
    article[data-rdc-simple] > header { display: none !important; }
    li[data-rdc-run] > div.flex > button[aria-label$="output"] { display: none; }
    li[data-rdc-run] > div.mt-1, li[data-rdc-run] > div.mt-2, li[data-rdc-run] > pre { display: none; } /* mt-1: the collapsed card's summary bar + legend */
    li[data-rdc-run][data-rdc-tab="steps"] > div.mt-2 { display: block; }
    li[data-rdc-run][data-rdc-tab="output"] > pre { display: block; }
    li[data-rdc-run]:not([data-rdc-tab="result"]) > .rdc-result { display: none; }
    li[data-rdc-run] > div.mt-2 > .space-y-2 > button[aria-label*="step timings" i],
    li[data-rdc-run] > div.mt-2 > .space-y-2 > ul { display: none !important; }
    .rdc-tabs { display: flex; gap: 2px; margin: 8px 0 4px; border-bottom: 1px solid var(--border); }
    .rdc-tabs[hidden] { display: none; }
    .rdc-tab { all: unset; cursor: pointer; padding: 4px 10px; font-size: 12px; color: var(--muted-foreground); border-bottom: 2px solid transparent; margin-bottom: -1px; }
    .rdc-tab[aria-selected="true"] { color: var(--foreground); border-bottom-color: var(--foreground); font-weight: 600; }
    .rdc-tab:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
    .rdc-breakdown { all: unset; cursor: pointer; margin-left: auto; display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; font-size: 12px; color: var(--muted-foreground); }
    .rdc-breakdown:hover, .rdc-breakdown:focus-visible { background: var(--accent); color: var(--accent-foreground); outline: none; }
    .rdc-breakdown svg { width: 14px; height: 14px; }
    .rdc-copy { all: unset; cursor: pointer; display: none; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; font-size: 12px; color: var(--muted-foreground); }
    li[data-rdc-tab="output"] .rdc-copy { display: inline-flex; margin-left: auto; }
    li[data-rdc-tab="output"] .rdc-breakdown { margin-left: 0; }
    .rdc-copy:hover, .rdc-copy:focus-visible { background: var(--accent); color: var(--accent-foreground); outline: none; }
    .rdc-copy svg { width: 14px; height: 14px; }
    .rdc-result { margin-top: 8px; width: 100%; border-collapse: collapse; font-size: 13px; }
    .rdc-result th { text-align: left; font-weight: 500; color: var(--muted-foreground); font-size: 12px; padding: 4px 6px; border-bottom: 1px solid var(--border); }
    .rdc-result td { padding: 5px 6px; border-bottom: 1px solid color-mix(in srgb, var(--border) 60%, transparent); vertical-align: middle; }
    .rdc-result tr:last-child td { border-bottom: 0; }
    .rdc-result .repo { font-weight: 500; overflow-wrap: anywhere; }
    .rdc-result .fork { color: var(--run-fork); font-weight: 700; margin-right: 4px; }
    .rdc-result .st { white-space: nowrap; color: var(--muted-foreground); }
    .rdc-result .st b { color: var(--foreground); font-weight: 500; }
    .rdc-result .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
    .rdc-result .used { white-space: nowrap; font-variant-numeric: tabular-nums; }
    .rdc-result .bar { display: inline-block; width: 56px; height: 6px; border-radius: 3px; background: var(--muted); margin-right: 8px; vertical-align: middle; overflow: hidden; }
    .rdc-result .bar > span { display: block; height: 100%; background: var(--muted-foreground); }
    .rdc-result .near .bar > span { background: var(--warning); }
    .rdc-result .near .pct { color: var(--warning); font-weight: 600; }
    [data-rdc-hide] { display: none !important; }
    /* "Used in this session" panel removed: every card has Breakdown; approvals live in the input chip. */
    button[aria-label="Used in this session"] { display: none !important; }
    .rdc-chip { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 12px; font-size: 12px; border: 1px solid var(--border); color: var(--foreground); }
    .rdc-chip button { all: unset; cursor: pointer; opacity: .7; } .rdc-chip button:hover { opacity: 1; }
    .rdc-gear { all: unset; box-sizing: border-box; position: relative; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center;
      border-radius: 8px; cursor: pointer; color: var(--muted-foreground); }
    .rdc-gear:hover, .rdc-gear[aria-expanded="true"], .rdc-gear:focus-visible { background: var(--accent); color: var(--accent-foreground); outline: none; }
    .rdc-gear svg { width: 18px; height: 18px; }
    .rdc-gear .badge { position: absolute; top: 5px; right: 5px; width: 6px; height: 6px; border-radius: 50%; background: var(--primary); }
    #rdc-gear-menu, #rdc-gear-sub { position: fixed; z-index: 70; padding: 4px; }
    #rdc-gear-menu { min-width: 220px; }
    #rdc-gear-sub { min-width: 190px; max-height: 70vh; overflow: auto; z-index: 71; }
    #rdc-gear-menu .val, #rdc-gear-sub .val { margin-left: auto; font-size: 12px; color: var(--muted-foreground); }
    #rdc-gear-menu .chev { width: 12px; text-align: right; color: var(--muted-foreground); }
    #rdc-gear-menu .it.open { background: var(--accent); color: var(--accent-foreground); }
    #rdc-gear-menu .cap { padding: 6px 8px 2px; font-size: 11px; color: var(--muted-foreground); }
    #rdc-gear-menu .it, #rdc-gear-sub .it { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 4px; font-size: 14px; cursor: default; outline: none; }
    #rdc-gear-menu .it:hover, #rdc-gear-menu .it:focus, #rdc-gear-sub .it:hover, #rdc-gear-sub .it:focus { background: var(--accent); color: var(--accent-foreground); }
    #rdc-gear-sub .ck { width: 14px; text-align: center; flex: none; }
    #rdc-gear-menu .sep, #rdc-gear-sub .sep { height: 1px; background: var(--border); margin: 4px -4px; }
    #rdc-gear-menu .note { padding: 4px 8px 6px; font-size: 12px; color: var(--muted-foreground); }`;

  const sheet = new CSSStyleSheet(); sheet.replaceSync(css);
  const prev = window.__rdcChatSimple;
  prev?.observer?.disconnect(); prev?.closeMenu?.();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((s) => s !== prev?.sheet), sheet];
  document.querySelectorAll('.rdc-ran, .rdc-tabs, .rdc-result, .rdc-gear, .rdc-chip').forEach((n) => n.remove());

  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); Object.assign(n, props); n.append(...kids); return n; };
  const icon = (paths) => { const s = document.createElementNS(NS, 'svg'); for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    for (const d of paths) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); } return s; };
  const copyIcon = () => icon(['M8 8h12v12H8z', 'M4 16V4h12']);
  const pieIcon = () => icon(['M21 12A9 9 0 1 1 12 3v9z', 'M21 12a9 9 0 0 0-9-9v9z']);
  const slidersIcon = () => icon(['M20 7h-9', 'M14 17H5', 'M17 17a3 3 0 1 0 0-.01', 'M7 7a3 3 0 1 0 0-.01']);

  // ---------- 1, 2, 6: run cards ----------
  const enhanceRun = (li) => {
    const row = li.firstElementChild; if (!row || !row.matches('div.flex')) return;
    const code = row.querySelector('code'); if (!code) return;
    const cmd = code.textContent.trim();
    li.dataset.rdcRun = '1';
    li.closest('article')?.setAttribute('data-rdc-simple', '1');
    // After a reload the app shows the card collapsed: its steps, timing bar and output exist only once expanded.
    const ensureExpanded = (then) => {
      if (li.querySelector(':scope > div.mt-2, :scope > pre')) { then(); return; }
      row.querySelector('button[aria-label="Show output"]')?.click();
      requestAnimationFrame(() => requestAnimationFrame(() => { refreshStepsLabel(); then(); }));
    };
    const refreshStepsLabel = () => {
      const t = li.querySelector('[aria-label*="in total" i]')?.getAttribute('aria-label').match(/([\d.]+\s*m?s)/)?.[1];
      const tab = li.querySelector('.rdc-tab[data-key="steps"]'); if (t && tab) tab.textContent = `Steps · ${t}`;
    };
    if (!li.querySelector(':scope > .rdc-tabs')) {
      // Always-visible tabs: Result (default) · Steps · Output. The run time sits on the Steps tab.
      const total = li.querySelector('[aria-label*="in total" i]')?.getAttribute('aria-label').match(/([\d.]+\s*m?s)/)?.[1] || '';
      const tabs = el('div', { className: 'rdc-tabs' }); tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Run details');
      const keys = ['result', 'steps', 'output'];
      const labels = { result: 'Result', steps: total ? `Steps · ${total}` : 'Steps', output: 'Output' };
      const btns = keys.map((key) => { const t = el('button', { type: 'button', className: 'rdc-tab', textContent: labels[key] }); t.setAttribute('role', 'tab'); t.dataset.key = key; t.addEventListener('click', () => select(key)); return t; });
      tabs.append(...btns);
      // One click to the app's own "Step timings" dialog (Timeline · By place · Steps), opened by its timing bar.
      const bd = el('button', { type: 'button', className: 'rdc-breakdown' }, pieIcon(), el('span', { textContent: 'Breakdown' }));
      bd.setAttribute('aria-label', 'Open step timings: timeline and time by place'); bd.setAttribute('aria-haspopup', 'dialog');
      const timingBar = () => li.querySelector('button:has(> span[role="img"][aria-label*="timings" i])'); // collapsed (mt-1) or expanded (mt-2)
      bd.addEventListener('click', () => { const b = timingBar(); if (b) b.click(); else ensureExpanded(() => timingBar()?.click()); });
      tabs.append(bd);
      // Copy for the Output tab. A cut-off output (the app keeps an 8 KB tail after reload) says so instead of passing as JSON.
      const cp = el('button', { type: 'button', className: 'rdc-copy' }, copyIcon(), el('span', { textContent: 'Copy' }));
      const setCopyLabel = () => {
        const text = li.querySelector(':scope > pre')?.textContent || '';
        let whole = true; try { JSON.parse(text); } catch { whole = false; }
        cp.lastChild.textContent = whole ? 'Copy' : 'Copy (partial)';
        cp.setAttribute('aria-label', whole ? 'Copy output' : 'Copy output: only the last part was kept, not complete JSON');
        cp.title = whole ? '' : 'Only the last 8 KB of this output was kept, so this is not complete JSON';
      };
      cp.addEventListener('click', async () => {
        const text = li.querySelector(':scope > pre')?.textContent || '';
        try { await navigator.clipboard.writeText(text); cp.lastChild.textContent = 'Copied'; }
        catch { cp.lastChild.textContent = 'Copy failed'; }
        setTimeout(setCopyLabel, 1500);
      });
      tabs.insertBefore(cp, bd);
      li._rdcCopyLabel = setCopyLabel;
      tabs.addEventListener('keydown', (e) => {
        const i = keys.indexOf(li.dataset.rdcTab); let j = i;
        if (e.key === 'ArrowRight') j = (i + 1) % keys.length; else if (e.key === 'ArrowLeft') j = (i + keys.length - 1) % keys.length;
        else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = keys.length - 1; else return;
        e.preventDefault(); select(keys[j]); btns[j].focus();
      });
      const select = (key) => {
        li.dataset.rdcTab = key;
        btns.forEach((t) => { const on = t.dataset.key === key; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
        // Use the app's own toggles so its content is rendered.
        if (key === 'steps') ensureExpanded(() => { if (!li.querySelector(':scope > div.mt-2 ol')) li.querySelector('button[aria-label*="step timings" i]')?.click(); });
        if (key === 'output') ensureExpanded(() => li._rdcCopyLabel?.());
      };
      row.after(tabs);
      select('result');
    }
    const rows = CAPTURED[cmd];
    if (rows && !li.querySelector(':scope > .rdc-result')) li.append(resultTable(rows));
  };

  const resultTable = (rows) => {
    const t = el('table', { className: 'rdc-result' });
    t.append(el('thead', {}, el('tr', {}, ...['Repo', 'State', 'Used'].map((h) => el('th', { textContent: h, scope: 'col' })))));
    const tb = el('tbody');
    for (const [name, fork, mounted, docker, containers, used, pct, size] of rows) {
      const repo = el('td', { className: 'repo' }); if (fork) repo.append(el('span', { className: 'fork', textContent: '⑂', title: 'Fork' })); repo.append(name);
      let state, dot;
      if (containers > 0) { state = [el('b', { textContent: 'Running' }), ` · ${containers} container${containers > 1 ? 's' : ''}`]; dot = 'var(--success)'; }
      else if (mounted && docker) { state = ['Mounted · idle']; dot = 'var(--muted-foreground)'; }
      else { state = [fork ? 'Fork · not mounted' : 'Not mounted']; dot = 'transparent'; }
      const d = el('span', { className: 'dot' }); d.style.background = dot; if (dot === 'transparent') d.style.border = '1px solid var(--muted-foreground)';
      const st = el('td', { className: 'st' }, d, ...state);
      const u = el('td', { className: 'used' });
      if (used !== null) {
        const bar = el('span', { className: 'bar' }, el('span')); bar.firstChild.style.width = `${Math.min(100, pct)}%`;
        const amount = Number(used) < 0.01 ? '<0.1' : used;
        u.append(bar, `${amount} / ${size} GB · `, el('span', { className: 'pct', textContent: `${pct}%` }));
        if (pct >= NEAR_FULL) u.classList.add('near');
      } else u.append(el('span', { className: 'bar' }), `— / ${size} GB`);
      tb.append(el('tr', {}, repo, st, u));
    }
    t.append(tb);
    return t;
  };

  // ---------- 3 + 4: side panel removed, approvals row ----------
  const tidy = () => {
    // Panel removed: close it through the app (so the layout gives the space back), then its toggle stays hidden.
    const toggle = document.querySelector('button[aria-label="Used in this session"]');
    if (toggle?.getAttribute('aria-expanded') === 'true') toggle.click();
    for (const n of document.querySelectorAll('main div, main label')) {
      if (n.dataset.rdcHide || n.children.length > 4) continue;
      if (/^Remember approvals of this command/.test(n.textContent.trim()) && n.textContent.length < 160) {
        n.dataset.rdcHide = '1';
        const sel = n.querySelector('select');
        const always = sel && sel.selectedIndex > 0;
        syncApprovalChip(always ? sel.options[sel.selectedIndex].textContent.trim() : null, sel);
      }
    }
  };
  const syncApprovalChip = (label, sel) => {
    const anchor = document.querySelector('.rdc-gear'); if (!anchor) return;
    anchor.parentElement.querySelector('.rdc-chip')?.remove();
    if (!label) return;
    const undo = el('button', { type: 'button', textContent: '✕', title: 'Ask again each time' }); undo.setAttribute('aria-label', 'Stop auto-approving');
    undo.addEventListener('click', () => { if (sel) { setSelect(sel, sel.options[0].value); } undo.parentElement.remove(); });
    anchor.before(el('span', { className: 'rdc-chip' }, el('span', { textContent: `Auto-approve: ${label}` }), undo));
  };

  // ---------- 5: one settings button for Profile + Model ----------
  const setSelect = (sel, value) => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, value); sel.dispatchEvent(new Event('change', { bubbles: true })); };
  let menu = null;
  const closeMenu = (focusBtn) => { sub?.remove(); sub = null; menu?.remove(); menu = null; const g = document.querySelector('.rdc-gear'); g?.setAttribute('aria-expanded', 'false'); if (focusBtn) g?.focus(); };
  const describe = (sels) => sels.map((s) => s.options[s.selectedIndex]?.textContent.trim()).join(' · ');
  const buildGear = () => {
    const ta = document.querySelector('textarea'); if (!ta) return;
    let form = ta.parentElement; while (form && form !== document.body && form.querySelectorAll('select').length < 2) form = form.parentElement;
    const sels = [...(form?.querySelectorAll('select') || [])];
    const profile = sels.find((s) => [...s.options].some((o) => o.value === 'low'));
    const model = sels.find((s) => [...s.options].some((o) => o.value.includes('claude-')));
    if (!profile || !model) return;
    for (const s of [profile, model]) s.parentElement.dataset.rdcHide = '1';
    if (form.querySelector('.rdc-gear')) { refreshGear(form, profile, model); return; }
    const g = el('button', { type: 'button', className: 'rdc-gear' }, slidersIcon(), el('span', { className: 'badge', hidden: true }));
    g.setAttribute('aria-haspopup', 'menu'); g.setAttribute('aria-expanded', 'false');
    g.addEventListener('click', () => (menu ? closeMenu(false) : openMenu(g, profile, model)));
    model.parentElement.after(g);
    refreshGear(form, profile, model);
  };
  const refreshGear = (form, profile, model) => {
    const g = form.querySelector('.rdc-gear'); if (!g) return;
    const text = `Chat settings: ${describe([profile, model])}`;
    g.setAttribute('aria-label', text); g.title = text;
    g.querySelector('.badge').hidden = !(profile.selectedIndex > 0 || model.selectedIndex > 0);
  };
  // Settings menu: two short rows (Profile ›, Model ›) whose lists open as side submenus, like Language.
  let sub = null;
  const closeSub = () => { sub?.remove(); sub = null; menu?.querySelectorAll('[aria-haspopup="menu"]').forEach((r) => { r.setAttribute('aria-expanded', 'false'); r.classList.remove('open'); }); };
  const short = (t) => t.replace('Profile default', 'Default').replace(/Claude /g, '');
  const isCurrent = (o) => o.index === 0 || /-5-5$|-5-2$/.test(o.value);
  const navKeys = (box, onLeft) => (e) => {
    const items = [...box.querySelectorAll('.it')]; const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') items[(i + 1) % items.length].focus();
    else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length].focus();
    else if (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowRight' && document.activeElement?.getAttribute('aria-haspopup'))) { if (i >= 0) items[i].click(); }
    else if (e.key === 'ArrowLeft' && onLeft) onLeft();
    else if (e.key === 'Escape') { if (onLeft) onLeft(); else closeMenu(true); }
    else if (e.key === 'Tab') closeMenu(true);
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  const option = (sel, o) => {
    const on = o.index === sel.selectedIndex;
    const it = el('div', { className: 'it', tabIndex: -1 }, el('span', { className: 'ck', textContent: on ? '✓' : '' }), el('span', { textContent: short(o.textContent.trim()) }));
    it.setAttribute('role', 'menuitemradio'); it.setAttribute('aria-checked', String(on));
    it.addEventListener('click', () => { setSelect(sel, o.value); closeMenu(true); requestAnimationFrame(buildGear); });
    it.addEventListener('pointermove', () => it.focus());
    return it;
  };
  const openSub = (rowEl, title, sel, split, focusFirst) => {
    closeSub();
    sub = el('div', { id: 'rdc-gear-sub', className: 'bg-popover text-popover-foreground rounded-md border shadow-lg' });
    sub.setAttribute('role', 'menu'); sub.setAttribute('aria-label', title);
    const older = [];
    for (const o of sel.options) { if (split && !isCurrent(o) && o.index !== sel.selectedIndex) older.push(o); else sub.append(option(sel, o)); }
    if (older.length) {
      const more = el('div', { className: 'it', tabIndex: -1 }, el('span', { className: 'ck' }), el('span', { textContent: `Older models (${older.length})` }), el('span', { className: 'val', textContent: '⌄' }));
      more.setAttribute('role', 'menuitem');
      more.addEventListener('pointermove', () => more.focus());
      more.addEventListener('click', () => { const items = older.map((o) => option(sel, o)); more.replaceWith(...items); items[0].focus(); place(); });
      sub.append(el('div', { className: 'sep' }), more);
    }
    sub.addEventListener('keydown', navKeys(sub, () => { closeSub(); rowEl.focus(); }));
    document.body.append(sub);
    const place = () => {
      const m = menu.getBoundingClientRect(), r = rowEl.getBoundingClientRect();
      const w = sub.offsetWidth, h = sub.offsetHeight;
      const left = m.left - w - 4 >= 8 ? m.left - w - 4 : Math.min(m.right + 4, innerWidth - w - 8); // open away from the screen edge
      sub.style.left = `${Math.round(left)}px`;
      sub.style.top = `${Math.round(Math.max(8, Math.min(r.top - 4, innerHeight - h - 8)))}px`;
    };
    place();
    rowEl.setAttribute('aria-expanded', 'true'); rowEl.classList.add('open');
    if (focusFirst) (sub.querySelector('.it[aria-checked="true"]') || sub.querySelector('.it')).focus();
  };
  const openMenu = (g, profile, model) => {
    menu = el('div', { id: 'rdc-gear-menu', className: 'bg-popover text-popover-foreground rounded-md border shadow-lg' }); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Chat settings');
    const subRow = (title, sel, split) => {
      const r = el('div', { className: 'it', tabIndex: -1 }, el('span', { textContent: title }), el('span', { className: 'val', textContent: short(sel.options[sel.selectedIndex].textContent.trim()) }), el('span', { className: 'chev', textContent: '›' }));
      r.setAttribute('role', 'menuitem'); r.setAttribute('aria-haspopup', 'menu'); r.setAttribute('aria-expanded', 'false');
      r.addEventListener('pointerenter', () => { r.focus(); openSub(r, title, sel, split, false); });
      r.addEventListener('click', () => openSub(r, title, sel, split, true));
      return r;
    };
    const note = el('div', { className: 'note', textContent: 'Approvals are asked in the chat when a command needs one.' });
    menu.append(subRow('Profile', profile, false), subRow('Model', model, true), el('div', { className: 'sep' }), note);
    menu.addEventListener('keydown', navKeys(menu, null));
    document.body.append(menu);
    const r = g.getBoundingClientRect(); const h = menu.offsetHeight;
    menu.style.left = `${Math.round(Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.round(Math.max(8, r.top - h - 6))}px`;
    g.setAttribute('aria-expanded', 'true');
    menu.querySelector('.it').focus();
  };
  const onDocDown = (e) => { if (menu && !menu.contains(e.target) && !sub?.contains(e.target) && !e.target.closest('.rdc-gear')) closeMenu(false); };
  document.addEventListener('pointerdown', onDocDown, true);

  // ---------- wiring ----------
  const run = () => { document.querySelectorAll('main article ul > li').forEach(enhanceRun); tidy(); buildGear(); };
  let queued = false;
  const observer = new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; run(); }); });
  observer.observe(document.body, { childList: true, subtree: true });
  run();
  window.__rdcChatSimple = { sheet, observer, closeMenu: () => { closeMenu(false); document.removeEventListener('pointerdown', onDocDown, true); } };
  return 'rdc chat simple ready: cards ' + document.querySelectorAll('li[data-rdc-run]').length + ', gear ' + !!document.querySelector('.rdc-gear');
})();

