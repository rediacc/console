// REFERENCE ONLY. v1 push card (simulated). All numbers are invented: this is exactly what Q2 forbids in real code.
(() => {
  const build = window.__rfpBuild, li = window.__rfpLi; if (!build || !li) return;
  document.getElementById('rpp-wrap')?.remove();
  const STEPS = [
    { t: 'Connect to hostinger and l1vm', d: 'SSH to both machines', c: '#8b5cf6', dur: 900 },
    { t: 'Check room on l1vm', d: 'Needs 6.0 GB for the image', c: '#f59e0b', dur: 700 },
    { t: 'Freeze a read-only point of mail:falcon', d: 'So the copy is consistent', c: '#06b6d4', dur: 700 },
    { t: 'Send 4.2 GB of used blocks', d: 'Empty space in the image is skipped', c: '#1D9E75', dur: 3000 },
    { t: 'Verify on l1vm', d: 'Checksums match the source', c: '#84cc16', dur: 900 }];
  const wrap = document.createElement('div'); wrap.id = 'rpp-wrap';
  wrap.style.cssText = 'margin:12px 0;padding:12px;border:1px solid rgba(0,0,0,.08);border-radius:10px;background:#fff;font-family:inherit';
  let segs = '', rows = ''; STEPS.forEach((s, i) => {
    segs += `<span class="rpp-seg" style="flex:1;height:4px;border-radius:2px;background:#ECEAE3;transition:background .3s"></span>`;
    rows += `<div class="rpp-row" style="display:flex;align-items:flex-start;gap:10px;padding:6px 8px;border-radius:8px;transition:background .3s,opacity .3s;opacity:.55"><span class="rpp-num" style="flex:none;width:20px;height:20px;border-radius:50%;border:1.5px solid #c9c7bd;font-size:11px;line-height:17px;text-align:center;color:#6b6a65;transition:all .3s;box-sizing:border-box">${i + 1}</span><span style="flex:1;min-width:0"><span style="display:block;font-size:13px;color:#2c2c2a">${s.t}</span><span style="display:block;font-size:11px;color:#8a8984">${s.d}</span></span><span class="rpp-ms" style="flex:none;font-size:11px;color:#8a8984;font-family:ui-monospace,monospace;padding-top:2px"></span></div>`;
  });
  const pill = (n, label, st) => `<span style="display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:2px 8px;border-radius:10px;${st}"><b style="font-weight:500">${n}</b><code style="font-size:11px;background:transparent">${label}</code></span>`;
  let pkts = ''; for (let i = 0; i < 5; i++) pkts += `<rect class="rpp-pk" x="0" y="95" width="12" height="10" rx="2" fill="#9FE1CB" stroke="#0F6E56" stroke-width=".8" style="opacity:0"></rect>`;
  wrap.appendChild(build(`<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px;padding-bottom:8px;border-bottom:1px dashed #e4e2da"><span style="font-size:11px;color:#fff;background:#888780;border-radius:6px;padding:1px 6px">v1</span><span style="font-size:12px;color:#6b6a65">Cross-machine fork:</span>${pill('1', 'repo fork', 'background:#EAF3DE;color:#27500A')}<span style="color:#c9c7bd">→</span>${pill('2', 'repo push', 'background:#E1F5EE;color:#085041;outline:1.5px solid #1D9E75')}<span style="color:#c9c7bd">→</span>${pill('3', 'backup restore', 'background:#F1EFE8;color:#5F5E5A')}<span style="flex:1"></span><span style="font-size:11px;color:#A32D2D;border:1px solid #F7C1C1;border-radius:6px;padding:1px 6px">simulated, not run</span></div>
<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><code style="font-size:12px;color:#2c2c2a">rdc repo push mail:falcon@hostinger --to l1vm</code><span style="flex:1"></span><button id="rpp-replay" style="font-size:12px;border:1px solid #d3d1c7;background:#fff;border-radius:6px;padding:2px 10px;cursor:pointer">Replay</button></div>
<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><span id="rpp-cap" style="font-size:13px;color:#2c2c2a;font-weight:500">Step 1 of 5</span><span id="rpp-left" style="font-size:12px;color:#8a8984"></span></div>
<div style="display:flex;gap:4px;margin-bottom:10px">${segs}</div>
<svg viewBox="0 0 560 210" width="100%" style="display:block;font-family:inherit">
<rect x="8" y="8" width="230" height="170" rx="12" fill="none" stroke="#c9c7bd" stroke-dasharray="4 4"></rect>
<text x="22" y="30" font-size="12" font-weight="500" fill="#3d3d3a">hostinger</text><text x="22" y="46" font-size="10" fill="#8a8984" style="font-family:ui-monospace,monospace">2a02:4780:c:e9b5::1</text>
<rect x="322" y="8" width="230" height="170" rx="12" fill="none" stroke="#c9c7bd" stroke-dasharray="4 4"></rect>
<text x="336" y="30" font-size="12" font-weight="500" fill="#3d3d3a">l1vm</text><text x="336" y="46" font-size="10" fill="#8a8984" style="font-family:ui-monospace,monospace">192.168.111.11</text>
<g id="rpp-disk" style="opacity:0;transition:opacity .4s"><rect x="336" y="150" width="200" height="8" rx="4" fill="#F1EFE8"></rect><rect x="336" y="150" width="70" height="8" rx="4" fill="#B4B2A9"></rect><rect id="rpp-diskneed" x="406" y="150" width="0" height="8" fill="#FAC775" style="transition:width .5s"></rect><text x="336" y="172" font-size="10" fill="#8a8984">disk · room for 6.0 GB ✓</text></g>
<line id="rpp-wire" x1="238" y1="100" x2="322" y2="100" stroke="#c9c7bd" stroke-width="2" stroke-dasharray="4 4"></line>
${pkts}
<text id="rpp-rate" x="280" y="124" font-size="10" text-anchor="middle" fill="#0F6E56" style="opacity:0;transition:opacity .3s;font-family:ui-monospace,monospace">112 MB/s</text>
<g style="transform:translate(26px,62px)"><rect id="rpp-srcr" width="196" height="70" rx="8" fill="#EEEDFE" stroke="#534AB7"></rect><text x="14" y="28" font-size="14" font-weight="500" fill="#3C3489">mail:falcon</text><text x="14" y="50" font-size="11" fill="#534AB7" style="font-family:ui-monospace,monospace">87fed63a · 6.0 GB</text>
<g id="rpp-lock" style="opacity:0;transition:opacity .3s"><rect x="128" y="14" width="56" height="18" rx="9" fill="#E1F5EE"></rect><text x="156" y="27" font-size="10" text-anchor="middle" fill="#085041">read-only</text></g></g>
<g id="rpp-dst" style="opacity:0;transition:opacity .4s;transform:translate(340px,62px)"><clipPath id="rpp-clip"><rect id="rpp-cliprect" width="0" height="70" rx="8"></rect></clipPath><rect width="196" height="70" rx="8" fill="#fff" stroke="#7F77DD" stroke-dasharray="5 4"></rect><rect width="196" height="70" rx="8" fill="#EEEDFE" clip-path="url(#rpp-clip)"></rect><text x="14" y="28" font-size="14" font-weight="500" fill="#3C3489">mail:falcon</text><text id="rpp-dsub" x="14" y="50" font-size="11" fill="#534AB7" style="font-family:ui-monospace,monospace">receiving…</text>
<g id="rpp-dbadge" style="opacity:0;transition:opacity .4s"><rect x="112" y="14" width="74" height="18" rx="9" fill="#FAEEDA"></rect><text x="149" y="27" font-size="10" text-anchor="middle" fill="#633806">image only</text></g></g>
<text id="rpp-bytes" x="280" y="200" font-size="11" text-anchor="middle" fill="#3d3d3a" style="opacity:0;transition:opacity .3s">0.0 of 4.2 GB</text>
</svg>
<div style="margin-top:10px;display:flex;flex-direction:column;gap:2px">${rows}</div>
<div style="margin-top:8px;padding:6px 8px;border-top:1px dashed #e4e2da;font-size:12px;color:#8a8984;display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span>Next, step 3 of the fork:</span><code style="font-size:11px;background:#F1EFE8;border-radius:4px;padding:1px 6px;color:#444441">rdc backup restore mail:falcon --as mail:falcon -m l1vm --up</code><span>registers and starts it on l1vm. A push alone leaves only the image.</span></div>`));
  li.after(wrap);
  const $ = id => wrap.querySelector('#' + id); let timers = [], raf = 0; const T = (ms, f) => timers.push(setTimeout(f, ms));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const R = () => wrap.querySelectorAll('.rpp-row'), N = () => wrap.querySelectorAll('.rpp-num'), S = () => wrap.querySelectorAll('.rpp-seg'), P = () => wrap.querySelectorAll('.rpp-pk'), MS = () => wrap.querySelectorAll('.rpp-ms');
  function setState(i, st) {
    const r = R()[i], n = N()[i], sg = S()[i], c = STEPS[i].c;
    if (st === 'pending') { r.style.opacity = .55; r.style.background = 'transparent'; n.style.borderColor = '#c9c7bd'; n.style.background = 'transparent'; n.style.color = '#6b6a65'; n.textContent = i + 1; sg.style.background = '#ECEAE3'; MS()[i].textContent = ''; }
    if (st === 'active') { r.style.opacity = 1; r.style.background = '#F7F6F2'; n.style.borderColor = c; n.style.background = '#fff'; n.style.color = c; n.textContent = i + 1; sg.style.background = c + '88'; }
    if (st === 'done') { r.style.opacity = 1; r.style.background = 'transparent'; n.style.borderColor = c; n.style.background = c; n.style.color = '#fff'; n.textContent = '✓'; sg.style.background = c; }
  }
  function header(i) {
    if (i >= STEPS.length) { $('rpp-cap').textContent = 'Done · 5 of 5'; $('rpp-left').textContent = '· image on l1vm, mail:falcon on hostinger untouched'; return; }
    $('rpp-cap').textContent = `Step ${i + 1} of ${STEPS.length} · ${STEPS[i].t}…`; const l = STEPS.length - i - 1; $('rpp-left').textContent = l ? `· ${l} left` : '· last step';
  }
  const fakeMs = ['0.8 s', '0.2 s', '0.1 s', '38 s', '2.1 s'];
  function flow(dur) {
    const t0 = performance.now(); const pk = [...P()];
    function f(now) {
      const p = Math.min(1, (now - t0) / dur);
      pk.forEach((r, j) => { const ph = ((now / 600) + j / pk.length) % 1; r.setAttribute('x', 238 + ph * 72); r.style.opacity = p < 1 ? (ph < .1 || ph > .9 ? .3 : 1) : 0; });
      $('rpp-cliprect').setAttribute('width', 196 * p);
      $('rpp-bytes').textContent = p < 1 ? `${(4.2 * p).toFixed(1)} of 4.2 GB · ${Math.ceil(38 * (1 - p))} s left` : '4.2 of 4.2 GB sent';
      if (p < 1) raf = requestAnimationFrame(f);
    }
    raf = requestAnimationFrame(f);
  }
  const enter = [
    () => { $('rpp-wire').setAttribute('stroke', '#8b5cf6'); },
    () => { $('rpp-wire').setAttribute('stroke', '#c9c7bd'); $('rpp-disk').style.opacity = 1; T(200, () => $('rpp-diskneed').setAttribute('width', 90)); },
    () => { $('rpp-lock').style.opacity = 1; $('rpp-srcr').setAttribute('stroke-width', 2.5); T(400, () => $('rpp-srcr').setAttribute('stroke-width', 1)); },
    () => { $('rpp-dst').style.opacity = 1; $('rpp-rate').style.opacity = 1; $('rpp-bytes').style.opacity = 1; $('rpp-wire').setAttribute('stroke', '#1D9E75'); flow(STEPS[3].dur * (reduce ? 0.01 : 1)); },
    () => { $('rpp-rate').style.opacity = 0; $('rpp-wire').setAttribute('stroke', '#c9c7bd'); $('rpp-lock').style.opacity = 0; $('rpp-dsub').textContent = '87fed63a · 6.0 GB'; $('rpp-dbadge').style.opacity = 1; }];
  function reset() {
    timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf);
    ['rpp-disk', 'rpp-dst', 'rpp-rate', 'rpp-bytes', 'rpp-lock', 'rpp-dbadge'].forEach(id => $(id).style.opacity = 0); $('rpp-diskneed').setAttribute('width', 0); $('rpp-cliprect').setAttribute('width', 0); $('rpp-dsub').textContent = 'receiving…'; P().forEach(p => p.style.opacity = 0); $('rpp-wire').setAttribute('stroke', '#c9c7bd');
    STEPS.forEach((_, i) => setState(i, 'pending'));
  }
  function play() {
    reset(); const k = reduce ? 0.01 : 1; let t = 300 * k;
    STEPS.forEach((s, i) => { T(t, () => { if (i > 0) { setState(i - 1, 'done'); MS()[i - 1].textContent = fakeMs[i - 1]; } setState(i, 'active'); header(i); enter[i](); }); t += s.dur * k; });
    T(t, () => { setState(4, 'done'); MS()[4].textContent = fakeMs[4]; header(5); });
  }
  $('rpp-replay').onclick = play; header(0); play();
})();
