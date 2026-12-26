// REFERENCE ONLY. v1 fork card, built with real data from the bench run (scripted timing, 5 steps).
// Superseded rules (see docs/02-decisions.md): live events instead of a script (Q1), 4 steps with identity as a beat (Q3),
// no "Step N of M" header (Q5), one progress color (Q14), "image · on disk" sizes (Q15).
(() => {
  const build = window.__rfpBuild;
  document.getElementById('rfp-wrap')?.remove();
  const lis = [...document.querySelectorAll('li')].filter(l => l.innerText.startsWith('rdc repo fork mail@hostinger --tag falcon'));
  const li = lis.find(l => !l.closest('aside')) || lis[0]; if (!li) return;
  window.__rfpLi = li;
  const STEPS = [
    { t: 'Connect to hostinger', d: 'Config, SSH, runtime check', ms: '0.9 s', c: '#8b5cf6', dur: 900 },
    { t: 'Flush mail to disk', d: 'Consistent point while mail keeps running', ms: '155 ms', c: '#06b6d4', dur: 700 },
    { t: 'Reflink the 6.0 GB image', d: 'Fork points at the same blocks, nothing copied', ms: '1.7 s', c: '#84cc16', dur: 1300 },
    { t: 'Give the fork its own identity', d: 'New GUID, network and IP range', ms: '', c: '#534AB7', dur: 900 },
    { t: 'Register mail:falcon', d: 'License, account, routing', ms: '5.7 s', c: '#d946ef', dur: 900 }];
  const wrap = document.createElement('div'); wrap.id = 'rfp-wrap';
  wrap.style.cssText = 'margin:10px 0 12px;padding:12px;border:1px solid rgba(0,0,0,.08);border-radius:10px;background:#fff;font-family:inherit';
  let blocks = ''; for (let i = 0; i < 14; i++) blocks += `<rect class="rfp-b" x="${66 + i * 30}" y="160" width="24" height="18" rx="3" fill="#F1EFE8" stroke="#B4B2A9" stroke-width="1" style="transition:fill .35s ${i * 25}ms,stroke .35s ${i * 25}ms"></rect>`;
  let segs = '', rows = ''; STEPS.forEach((s, i) => {
    segs += `<span class="rfp-seg" style="flex:1;height:4px;border-radius:2px;background:#ECEAE3;transition:background .3s"></span>`;
    rows += `<div class="rfp-row" style="display:flex;align-items:flex-start;gap:10px;padding:6px 8px;border-radius:8px;transition:background .3s,opacity .3s;opacity:.55"><span class="rfp-num" style="flex:none;width:20px;height:20px;border-radius:50%;border:1.5px solid #c9c7bd;font-size:11px;line-height:17px;text-align:center;color:#6b6a65;transition:all .3s;box-sizing:border-box">${i + 1}</span><span style="flex:1;min-width:0"><span style="display:block;font-size:13px;color:#2c2c2a">${s.t}</span><span style="display:block;font-size:11px;color:#8a8984">${s.d}</span></span><span style="flex:none;font-size:11px;color:#8a8984;font-family:ui-monospace,monospace;padding-top:2px">${s.ms}</span></div>`;
  });
  const chip = 'background:#F1EFE8;border-radius:10px;padding:1px 8px';
  wrap.appendChild(build(`<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><span style="font-size:11px;color:#fff;background:#888780;border-radius:6px;padding:1px 6px">v1</span><span id="rfp-cap" style="font-size:13px;color:#2c2c2a;font-weight:500">Step 1 of 5</span><span id="rfp-left" style="font-size:12px;color:#8a8984"></span><span style="flex:1"></span><button id="rfp-replay" style="font-size:12px;border:1px solid #d3d1c7;background:#fff;border-radius:6px;padding:2px 10px;cursor:pointer">Replay</button></div>
<div style="display:flex;gap:4px;margin-bottom:10px">${segs}</div>
<svg viewBox="0 0 560 214" width="100%" style="display:block;font-family:inherit">
<rect x="8" y="8" width="544" height="198" rx="12" fill="none" stroke="#c9c7bd" stroke-dasharray="4 4"></rect>
<text x="24" y="30" font-size="12" font-weight="500" fill="#3d3d3a">hostinger</text>
<text x="92" y="30" font-size="11" fill="#8a8984">· 5.9 GB disk · 4.2 GB used</text>
<path d="M128 118 C128 140,200 140,210 158" fill="none" stroke="#1D9E75" stroke-width="1.5" stroke-dasharray="4 3"></path>
<path id="rfp-l2" d="M432 118 C432 140,360 140,350 158" fill="none" stroke="#7F77DD" stroke-width="1.5" stroke-dasharray="4 3" style="opacity:0;transition:opacity .5s"></path>
${blocks}
<text x="66" y="196" font-size="11" fill="#6b6a65">image blocks · 6.0 GB</text>
<text id="rfp-ctr" x="536" y="196" font-size="11" text-anchor="end" fill="#534AB7" style="opacity:0;transition:opacity .4s">0 B copied · 6.0 GB shared</text>
<g id="rfp-fk" style="opacity:0;transform:translate(28px,48px);transition:transform .9s cubic-bezier(.2,.8,.2,1),opacity .4s">
<rect id="rfp-fkr" width="200" height="70" rx="8" fill="#EEEDFE" stroke="#534AB7" stroke-dasharray="5 4"></rect>
<text x="14" y="28" font-size="14" font-weight="500" fill="#3C3489">mail:falcon</text>
<text id="rfp-fsub" x="14" y="50" font-size="11" fill="#534AB7" style="font-family:ui-monospace,monospace">waiting</text>
<g id="rfp-badge" style="opacity:0;transition:opacity .4s"><rect x="132" y="14" width="56" height="18" rx="9" fill="#F1EFE8"></rect><text x="160" y="27" font-size="10" text-anchor="middle" fill="#5F5E5A">stopped</text></g>
</g>
<g style="transform:translate(28px,48px)">
<rect id="rfp-srcr" width="200" height="70" rx="8" fill="#E1F5EE" stroke="#0F6E56" style="transition:stroke-width .2s"></rect>
<text x="14" y="28" font-size="14" font-weight="500" fill="#085041">mail</text>
<text x="14" y="50" font-size="11" fill="#0F6E56" style="font-family:ui-monospace,monospace">24effd58 · 6.0 GB · running</text>
<circle cx="166" cy="23" r="4" fill="#1D9E75"><animate attributeName="opacity" values="1;.35;1" dur="1.6s" repeatCount="indefinite"></animate></circle>
<circle cx="180" cy="23" r="4" fill="#1D9E75"><animate attributeName="opacity" values="1;.35;1" dur="1.6s" begin=".4s" repeatCount="indefinite"></animate></circle>
</g>
<g id="rfp-conn" style="opacity:0;transition:opacity .3s"><circle cx="530" cy="26" r="4" fill="#8b5cf6"><animate attributeName="r" values="3;6;3" dur="1s" repeatCount="indefinite"></animate></circle></g>
</svg>
<div style="margin-top:10px;display:flex;flex-direction:column;gap:2px">${rows}</div>
<div style="margin-top:8px;padding:6px 8px;border-top:1px dashed #e4e2da;font-size:12px;color:#8a8984;display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span>After this:</span><code style="font-size:11px;background:#F1EFE8;border-radius:4px;padding:1px 6px;color:#444441">rdc repo up mail:falcon@hostinger</code><span>starts the fork (not part of this command)</span></div>
<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px;font-size:12px;color:#6b6a65"><span>Forks of mail on hostinger:</span><span style="${chip}">pre-cve-20261120</span><span style="${chip}">test</span><span style="${chip}">test2</span><span id="rfp-chip" style="background:#EEEDFE;color:#3C3489;border-radius:10px;padding:1px 8px;opacity:0;transform:scale(.6);transition:all .4s cubic-bezier(.2,.8,.2,1)">falcon · new</span></div>`));
  li.firstElementChild.after(wrap);
  const $ = id => wrap.querySelector('#' + id); let timers = []; const T = (ms, f) => timers.push(setTimeout(f, ms));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const B = () => wrap.querySelectorAll('.rfp-b'), R = () => wrap.querySelectorAll('.rfp-row'), N = () => wrap.querySelectorAll('.rfp-num'), S = () => wrap.querySelectorAll('.rfp-seg');
  function setState(i, st) {
    const r = R()[i], n = N()[i], sg = S()[i], c = STEPS[i].c;
    if (st === 'pending') { r.style.opacity = .55; r.style.background = 'transparent'; n.style.borderColor = '#c9c7bd'; n.style.background = 'transparent'; n.style.color = '#6b6a65'; n.textContent = i + 1; sg.style.background = '#ECEAE3'; }
    if (st === 'active') { r.style.opacity = 1; r.style.background = '#F7F6F2'; n.style.borderColor = c; n.style.background = '#fff'; n.style.color = c; n.textContent = i + 1; sg.style.background = c + '88'; }
    if (st === 'done') { r.style.opacity = 1; r.style.background = 'transparent'; n.style.borderColor = c; n.style.background = c; n.style.color = '#fff'; n.textContent = '✓'; sg.style.background = c; }
  }
  function header(i) {
    if (i >= STEPS.length) { $('rfp-cap').textContent = 'Done · 5 of 5'; $('rfp-left').textContent = '· mail:falcon ready, 0 B copied, mail kept running'; return; }
    $('rfp-cap').textContent = `Step ${i + 1} of ${STEPS.length} · ${STEPS[i].t}…`; const l = STEPS.length - i - 1; $('rfp-left').textContent = l ? `· ${l} left` : '· last step';
  }
  const enter = [
    () => { $('rfp-conn').style.opacity = 1; },
    () => { $('rfp-conn').style.opacity = 0; $('rfp-srcr').style.strokeWidth = 3; B().forEach(b => { b.setAttribute('fill', '#9FE1CB'); b.setAttribute('stroke', '#0F6E56'); }); T(450, () => { $('rfp-srcr').style.strokeWidth = 1; B().forEach(b => b.setAttribute('fill', '#E1F5EE')); }); },
    () => { $('rfp-fsub').textContent = 'reflinking…'; $('rfp-fk').style.opacity = 1; $('rfp-fk').style.transform = 'translate(332px,48px)'; T(800, () => { $('rfp-l2').style.opacity = 1; $('rfp-ctr').style.opacity = 1; B().forEach(b => b.setAttribute('stroke', '#7F77DD')); }); },
    () => { const h = '0123456789abcdef'; for (let k = 0; k < 9; k++) T(k * 70, () => { $('rfp-fsub').textContent = Array.from({ length: 8 }, () => h[Math.random() * 16 | 0]).join('') + ' · 6.0 GB'; }); T(700, () => { $('rfp-fsub').textContent = '87fed63a · 6.0 GB'; }); },
    () => { $('rfp-fkr').removeAttribute('stroke-dasharray'); $('rfp-badge').style.opacity = 1; $('rfp-chip').style.opacity = 1; $('rfp-chip').style.transform = 'scale(1)'; }];
  function reset() {
    timers.forEach(clearTimeout); timers = []; const fk = $('rfp-fk'); fk.style.transition = 'none'; fk.style.opacity = 0; fk.style.transform = 'translate(28px,48px)'; fk.getBoundingClientRect(); fk.style.transition = 'transform .9s cubic-bezier(.2,.8,.2,1),opacity .4s';
    $('rfp-l2').style.opacity = 0; $('rfp-ctr').style.opacity = 0; $('rfp-badge').style.opacity = 0; $('rfp-fkr').setAttribute('stroke-dasharray', '5 4'); $('rfp-fsub').textContent = 'waiting'; $('rfp-chip').style.opacity = 0; $('rfp-chip').style.transform = 'scale(.6)'; $('rfp-conn').style.opacity = 0;
    B().forEach(b => { b.setAttribute('fill', '#F1EFE8'); b.setAttribute('stroke', '#B4B2A9'); }); STEPS.forEach((_, i) => setState(i, 'pending'));
  }
  function play() {
    reset(); const k = reduce ? 0.01 : 1; let t = 300 * k;
    STEPS.forEach((s, i) => { T(t, () => { if (i > 0) setState(i - 1, 'done'); setState(i, 'active'); header(i); enter[i](); }); t += s.dur * k; });
    T(t, () => { setState(STEPS.length - 1, 'done'); header(STEPS.length); });
  }
  $('rfp-replay').onclick = play; header(0); play();
})();
