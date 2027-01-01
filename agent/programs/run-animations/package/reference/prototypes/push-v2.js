// REFERENCE ONLY. v2 push card: simulation of every scored decision (docs/02-decisions.md).
// The run is SIMULATED with timers here; real code must drive the same states from run events (Q1).
// Controls: scenario (success, slow + retry, failure, cancel), backend reports bytes (on/off), width (wide/narrow).
(() => {
  const build = window.__rfpBuild; if (!build) return;
  document.getElementById('rv-wrap')?.remove();
  const anchor = document.getElementById('rpp-wrap'); if (!anchor) return;
  const OL = '#4d5b23', RED = '#A32D2D', AMB = '#BA7517', GRY = '#888780';
  const STEPS = [
    { t: 'Connect to hostinger and l1vm', d: 'SSH to both machines', int: ['Config', 'SSH connect · hostinger', 'SSH connect · l1vm', 'Machine verify'] },
    { t: 'Check room on l1vm', d: 'Needs 4.2 GB on disk', int: ['Disk check'] },
    { t: 'Send mail:falcon', d: 'Read-only point first, then the used blocks', int: ['CoW snapshot (read-only point)', 'rsync transfer'] },
    { t: 'Verify on l1vm', d: 'Checksums match the source', int: ['Checksum', 'Step claim'] }];
  const wrap = document.createElement('div'); wrap.id = 'rv-wrap';
  wrap.style.cssText = 'margin:16px 0;padding:12px;border:2px solid #4d5b23;border-radius:12px;background:#FCFCFA;font-family:inherit';
  const btn = 'font-size:12px;border:1px solid #d3d1c7;background:#fff;border-radius:6px;padding:2px 9px;cursor:pointer';
  const chipC = (n, l, st) => `<span class="rv-cmd" style="display:inline-flex;gap:5px;align-items:center;font-size:12px;padding:2px 8px;border-radius:10px;${st}"><b style="font-weight:500">${n}</b><code style="font-size:11px">${l}</code></span>`;
  let rows = ''; STEPS.forEach((s, i) => {
    rows += `<div class="rv-row" style="border-radius:8px;transition:background .3s,opacity .3s;opacity:.55">
<div style="display:flex;align-items:flex-start;gap:10px;padding:6px 8px"><span class="rv-num" style="flex:none;width:20px;height:20px;border-radius:50%;border:1.5px solid #c9c7bd;font-size:11px;line-height:17px;text-align:center;color:#6b6a65;box-sizing:border-box;transition:all .3s">${i + 1}</span>
<span style="flex:1;min-width:0"><span class="rv-title" style="display:block;font-size:13px;color:#2c2c2a">${s.t}</span><span class="rv-sub" style="display:block;font-size:11px;color:#8a8984">${s.d}</span>
<span class="rv-mini" style="display:none;margin-top:5px;height:4px;border-radius:2px;background:#ECEAE3;overflow:hidden;position:relative"><span class="rv-minifill" style="position:absolute;left:0;top:0;bottom:0;width:0;background:#4d5b23"></span></span></span>
<span class="rv-time" style="flex:none;font-size:11px;color:#8a8984;font-family:ui-monospace,monospace;padding-top:2px"></span>
<button class="rv-chev" style="flex:none;border:none;background:none;cursor:pointer;color:#8a8984;font-size:11px;padding:0 2px" aria-label="Show internal steps">▸</button></div>
<div class="rv-int" style="display:none;margin:0 8px 6px 38px;font-size:11px;color:#6b6a65;font-family:ui-monospace,monospace">${s.int.map(n => `<div style="display:flex;gap:8px"><span style="flex:1">${n}</span><span class="rv-intt"></span></div>`).join('')}</div>
<div class="rv-err" style="display:none;margin:0 8px 8px 38px;padding:8px;border-radius:6px;background:#FCEBEB;color:#791F1F;font-size:12px"></div></div>`;
  });
  wrap.appendChild(build(`<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:10px">
<span style="font-size:11px;font-weight:500;color:#fff;background:#4d5b23;border-radius:6px;padding:2px 7px">v2 · scored options</span><span style="font-size:11px;color:${RED};border:1px solid #F7C1C1;border-radius:6px;padding:1px 6px">simulated, not run</span><span style="flex:1"></span>
<span style="font-size:11px;color:#8a8984">Scenario</span><button class="rv-sc" data-s="ok" style="${btn}">Success</button><button class="rv-sc" data-s="retry" style="${btn}">Slow + retry</button><button class="rv-sc" data-s="fail" style="${btn}">Failure</button><button class="rv-sc" data-s="cancel" style="${btn}">Cancel</button></div>
<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:12px"><span style="font-size:11px;color:#8a8984">Backend reports bytes</span><button id="rv-bytesbtn" style="${btn}">on</button><span style="font-size:11px;color:#8a8984;margin-left:8px">Width</span><button id="rv-narrowbtn" style="${btn}">wide</button></div>
<div style="padding:8px 10px;border-radius:8px;background:#F1EFE8;display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px"><span style="font-size:12px;color:#444441;font-weight:500">Task · fork mail onto l1vm</span><span style="flex:1"></span>${chipC('1', 'repo fork', 'background:#EAF3DE;color:#27500A')}<span style="color:#b4b2a9">→</span>${chipC('2', 'repo push', 'background:#fff;color:#27500A;outline:1.5px solid #4d5b23')}<span style="color:#b4b2a9">→</span>${chipC('3', 'backup restore', 'background:#fff;color:#8a8984')}</div>
<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 10px;border:1px solid #e4e2da;border-radius:8px;background:#fff;margin-bottom:8px;font-size:12px;color:#444441"><span style="color:#4d5b23">✓</span><code style="font-size:11px">rdc repo fork mail@hostinger --tag falcon</code><span style="color:#8a8984">mail:falcon created on hostinger · stopped · 0 B copied · 8.5 s</span><span style="flex:1"></span><button id="rv-showanim" style="border:none;background:none;color:#185FA5;cursor:pointer;font-size:12px;padding:0">Show animation</button></div>
<div style="border:1px solid #e4e2da;border-radius:10px;background:#fff;padding:10px">
<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px"><code style="font-size:12px;color:#2c2c2a">rdc repo push mail:falcon@hostinger --to l1vm</code><span style="flex:1"></span><button id="rv-cancel" style="${btn};display:none">Cancel</button><span id="rv-pill" style="font-size:11px;border-radius:10px;padding:2px 8px;background:#F1EFE8;color:#444441">Running</span></div>
<div id="rv-bar" style="display:flex;gap:4px;margin-bottom:10px"></div>
<div id="rv-stage" style="display:flex;align-items:stretch;margin-bottom:4px">
<div style="flex:1;min-width:0;border:1px dashed #c9c7bd;border-radius:10px;padding:8px 10px"><div style="font-size:12px;font-weight:500;color:#3d3d3a">hostinger</div><div style="font-size:10px;color:#8a8984;font-family:ui-monospace,monospace;word-break:break-all">2a02:4780:c:e9b5::1</div>
<div style="margin-top:10px;border:1px solid #534AB7;background:#EEEDFE;border-radius:8px;padding:8px 10px"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span style="font-size:13px;font-weight:500;color:#3C3489">mail:falcon</span><span id="rv-ro" style="font-size:10px;border-radius:9px;padding:1px 7px;background:#fff;color:#3C3489;border:1px solid #AFA9EC;opacity:0;transition:opacity .3s">read-only point</span></div><div style="font-size:11px;color:#3C3489;margin-top:2px">6.0 GB image · 4.2 GB on disk</div></div></div>
<div style="flex:0 0 70px;position:relative;display:flex;align-items:center"><div id="rv-wire" style="width:100%;height:0;border-top:2px dashed #c9c7bd"></div><div id="rv-pk" style="position:absolute;left:0;right:0;top:50%;height:0"></div></div>
<div style="flex:1;min-width:0;border:1px dashed #c9c7bd;border-radius:10px;padding:8px 10px"><div style="font-size:12px;font-weight:500;color:#3d3d3a">l1vm</div><div style="font-size:10px;color:#8a8984;font-family:ui-monospace,monospace">192.168.111.11</div>
<div id="rv-dst" style="margin-top:10px;position:relative;border:1px dashed #AFA9EC;background:#fff;border-radius:8px;padding:8px 10px;overflow:hidden;opacity:.35;transition:opacity .3s,border-color .3s"><div id="rv-dfill" style="position:absolute;left:0;top:0;bottom:0;width:0;background:#EEEDFE"></div><div style="position:relative;display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span style="font-size:13px;font-weight:500;color:#3C3489">mail:falcon</span><span id="rv-dbadge" style="font-size:10px;border-radius:9px;padding:1px 7px;display:none"></span></div><div id="rv-dsub" style="position:relative;font-size:11px;color:#3C3489;margin-top:2px">waiting</div></div>
<div id="rv-disk" style="margin-top:8px;font-size:10px;color:#8a8984;opacity:0;transition:opacity .3s"><div style="height:6px;border-radius:3px;background:#F1EFE8;display:flex;overflow:hidden"><span style="width:40%;background:#B4B2A9"></span><span style="width:18%;background:#FAC775"></span></div><div style="margin-top:3px">needs 4.2 GB · 18 GB free ✓</div></div></div></div>
<div id="rv-bytes" style="font-size:12px;color:#3d3d3a;text-align:center;min-height:30px"></div>
<div style="display:flex;flex-direction:column;gap:2px">${rows}</div>
<div id="rv-left" style="display:none;margin-top:8px;padding:8px 10px;border-radius:8px;font-size:12px"></div>
<div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button id="rv-details" style="border:none;background:none;color:#185FA5;cursor:pointer;font-size:12px;padding:0">Details ▸</button><span style="font-size:11px;color:#8a8984">internal timeline and JSON</span></div>
<div id="rv-detbox" style="display:none;margin-top:6px;padding:8px;border-radius:6px;background:#F7F6F2;font-size:11px;color:#6b6a65"><div style="height:6px;border-radius:3px;display:flex;overflow:hidden;margin-bottom:4px"><span style="flex:1;background:#378ADD"></span><span style="flex:2;background:#7F77DD"></span><span style="flex:1;background:#EF9F27"></span><span style="flex:9;background:#1D9E75"></span><span style="flex:2;background:#97C459"></span></div>Config · SSH ×2 · Machine verify · Disk check · CoW snapshot · rsync · Checksum · Step claim. The old timeline bar and the JSON output live here.</div>
<div id="rv-sr" aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"></div></div>
<div style="margin-top:6px;padding:6px 10px;border:1px dashed #e4e2da;border-radius:8px;font-size:12px;color:#8a8984;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span>Next</span><code style="font-size:11px">rdc backup restore mail:falcon -m l1vm --up</code><span id="rv-qstate">waits for push</span><span style="flex:1"></span><button id="rv-continue" style="${btn};display:none;border-color:#4d5b23;color:#27500A">Continue: backup restore…</button></div>
<div id="rv-form" style="display:none;margin-top:8px;padding:10px;border:1px solid #e4e2da;border-radius:10px;background:#fff"><div style="font-size:13px;font-weight:500;color:#2c2c2a;margin-bottom:2px">Restore mail:falcon on l1vm</div><div style="font-size:11px;color:#8a8984;margin-bottom:8px">Preview of the end state, before you submit</div>
<div style="border:1px dashed #c9c7bd;border-radius:10px;padding:8px 10px;opacity:.75"><div style="font-size:12px;font-weight:500;color:#3d3d3a">l1vm</div><div style="margin-top:8px;border:1px dashed #534AB7;background:#EEEDFE;border-radius:8px;padding:8px 10px"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span style="font-size:13px;font-weight:500;color:#3C3489">mail:falcon</span><span style="font-size:10px;border-radius:9px;padding:1px 7px;background:#EAF3DE;color:#27500A">will run · 2 containers</span></div><div style="font-size:11px;color:#3C3489;margin-top:2px">registered on l1vm · new IP range · hostinger copy untouched</div></div></div>
<div style="display:flex;gap:8px;margin-top:10px"><button style="font-size:12px;border:none;background:#4d5b23;color:#fff;border-radius:6px;padding:4px 12px;opacity:.6;cursor:not-allowed" title="Simulation">Submit</button><button id="rv-formcancel" style="${btn}">Cancel</button></div></div>`));
  anchor.after(wrap);
  const $ = id => wrap.querySelector('#' + id), $$ = c => [...wrap.querySelectorAll(c)];
  let timers = [], anims = [], raf = 0, scenario = 'ok', bytesOn = true, narrow = false, halted = false, cur = -1, stepT0 = 0;
  const T = (ms, f) => timers.push(setTimeout(f, ms));
  function stopAll() { timers.forEach(clearTimeout); timers = []; anims.forEach(a => a.cancel()); anims = []; cancelAnimationFrame(raf); }
  STEPS.forEach(() => { const s = document.createElement('span'); s.className = 'rv-seg'; s.style.cssText = 'flex:1;height:4px;border-radius:2px;background:#ECEAE3;transition:background .3s'; $('rv-bar').appendChild(s); });
  function setRow(i, st, extra) {
    const r = $$('.rv-row')[i], n = $$('.rv-num')[i], sg = $$('.rv-seg')[i], tt = $$('.rv-title')[i];
    const S = { pending: ['#c9c7bd', 'transparent', '#6b6a65', i + 1, '#ECEAE3', .55, 'transparent'], active: [OL, '#fff', OL, i + 1, OL + '77', 1, '#F7F6F2'], done: [OL, OL, '#fff', '✓', OL, 1, 'transparent'], retry: [AMB, '#fff', AMB, i + 1, AMB + '99', 1, '#FAEEDA'], fail: [RED, RED, '#fff', '!', RED, 1, '#FCEBEB'], notrun: ['#d3d1c7', 'transparent', '#b4b2a9', i + 1, '#ECEAE3', .45, 'transparent'], cancel: [GRY, GRY, '#fff', '■', GRY, 1, 'transparent'] }[st];
    n.style.borderColor = S[0]; n.style.background = S[1]; n.style.color = S[2]; n.textContent = S[3]; sg.style.background = S[4]; r.style.opacity = S[5]; r.style.background = S[6];
    tt.style.textDecoration = st === 'notrun' ? 'line-through' : 'none'; $$('.rv-sub')[i].textContent = extra || STEPS[i].d;
  }
  const say = t => { $('rv-sr').textContent = t; };
  function pill(t, bg, c) { const p = $('rv-pill'); p.textContent = t; p.style.background = bg; p.style.color = c; }
  function packets(on) { $('rv-pk').replaceChildren(); if (!on) return; for (let k = 0; k < 4; k++) { const d = document.createElement('span'); d.style.cssText = 'position:absolute;top:-5px;left:0;width:10px;height:10px;border-radius:2px;background:#EEEDFE;border:1px solid #534AB7'; $('rv-pk').appendChild(d); anims.push(d.animate([{ transform: 'translateX(-6px)', opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .85 }, { transform: 'translateX(64px)', opacity: 0 }], { duration: 1100, delay: k * 275, iterations: Infinity })); } }
  const fmt = ms => ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(1) + ' s';
  function haltMotion() { halted = true; cancelAnimationFrame(raf); anims.forEach(a => a.cancel()); anims = []; packets(false); $('rv-cancel').style.display = 'none'; $('rv-ro').style.opacity = 0; $('rv-wire').style.borderTopColor = '#c9c7bd'; }
  function reset() {
    stopAll(); halted = false; STEPS.forEach((_, i) => { setRow(i, 'pending'); $$('.rv-time')[i].textContent = ''; $$('.rv-err')[i].style.display = 'none'; $$('.rv-mini')[i].style.display = 'none'; }); $$('.rv-intt').forEach(x => x.textContent = '');
    pill('Running', '#F1EFE8', '#444441'); $('rv-cancel').style.display = 'none'; $('rv-left').style.display = 'none'; $('rv-ro').style.opacity = 0; $('rv-disk').style.opacity = 0;
    const d = $('rv-dst'); d.style.opacity = .35; d.style.borderColor = '#AFA9EC'; d.style.borderStyle = 'dashed'; $('rv-dfill').style.width = '0'; $('rv-dfill').style.opacity = 1; $('rv-dfill').style.background = '#EEEDFE'; $('rv-dsub').textContent = 'waiting'; $('rv-dbadge').style.display = 'none'; $('rv-bytes').textContent = ''; $('rv-wire').style.borderTopColor = '#c9c7bd'; packets(false);
    $('rv-continue').style.display = 'none'; $('rv-qstate').textContent = 'waits for push'; $('rv-form').style.display = 'none';
    const c = $$('.rv-cmd'); c[1].style.outline = '1.5px solid #4d5b23'; c[1].style.background = '#fff'; c[1].style.color = '#27500A'; c[2].style.background = '#fff'; c[2].style.color = '#8a8984'; c[2].style.outline = 'none';
  }
  function start(i, extra) { cur = i; stepT0 = performance.now(); setRow(i, 'active', extra); say(`Step ${i + 1} of ${STEPS.length}: ${STEPS[i].t}`); if (narrow && i === 2) $$('.rv-mini')[2].style.display = 'block'; }
  function end(i) { const ms = Math.round(performance.now() - stepT0); setRow(i, 'done'); $$('.rv-time')[i].textContent = fmt(ms); const it = $$('.rv-row')[i].querySelectorAll('.rv-intt'); it.forEach(x => x.textContent = fmt(Math.round(ms / it.length))); $$('.rv-mini')[i].style.display = 'none'; }
  function sendPhase(dur, failAt) {
    const s0 = performance.now(); $('rv-dst').style.opacity = 1; $('rv-dsub').textContent = 'receiving…'; $('rv-wire').style.borderTopColor = '#534AB7'; packets(true); $('rv-cancel').style.display = '';
    const mini = $$('.rv-minifill')[2]; mini.style.transform = 'none';
    if (!bytesOn) { $('rv-bytes').textContent = 'Sending 4.2 GB on disk… · no byte progress reported'; anims.push($('rv-dfill').animate([{ width: '0%', opacity: .4 }, { width: '100%', opacity: .8 }], { duration: 1400, iterations: Infinity, direction: 'alternate' })); mini.style.width = '35%'; anims.push(mini.animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(300%)' }], { duration: 1200, iterations: Infinity })); return; }
    const lim = failAt || 1;
    function f(now) { if (halted) return; const p = Math.min(lim, (now - s0) / dur); $('rv-dfill').style.width = (p * 100) + '%'; mini.style.width = (p * 100) + '%'; $('rv-bytes').textContent = `${(4.2 * p).toFixed(1)} of 4.2 GB · 112 MB/s · ${Math.max(0, Math.round(38 * (1 - p)))} s left`; if (p < lim) raf = requestAnimationFrame(f); }
    raf = requestAnimationFrame(f);
  }
  function finishOK() {
    haltMotion(); $('rv-dfill').style.width = '100%'; $('rv-dfill').style.opacity = 1; $('rv-dst').style.borderStyle = 'solid'; $('rv-dsub').textContent = '6.0 GB image · 4.2 GB on disk';
    const b = $('rv-dbadge'); b.style.display = ''; b.textContent = 'image only'; b.style.background = '#FAEEDA'; b.style.color = '#633806';
    $('rv-bytes').textContent = '4.2 GB sent' + (bytesOn ? ' · 112 MB/s average' : ''); pill('Succeeded', '#EAF3DE', '#27500A'); say('Push succeeded. Image only on l1vm. Next: backup restore.');
    const c = $$('.rv-cmd'); c[1].style.background = '#EAF3DE'; c[1].style.outline = 'none'; c[2].style.outline = '1.5px solid #4d5b23'; c[2].style.color = '#27500A';
    $('rv-qstate').textContent = 'ready'; $('rv-continue').style.display = '';
  }
  function leftBox(html, bg, c) { const l = $('rv-left'); l.style.display = 'block'; l.style.background = bg; l.style.color = c; l.replaceChildren(build(html)); }
  function play(sc) {
    reset(); scenario = sc || scenario; $$('.rv-sc').forEach(b => { b.style.background = b.dataset.s === scenario ? '#EAF3DE' : '#fff'; });
    let t = 250; T(t, () => start(0));
    if (scenario === 'retry') { T(t + 1600, () => { setRow(0, 'retry', 'attempt 2 of 3 · l1vm did not answer in time'); say('Connect to l1vm, attempt 2 of 3'); }); t += 3000; } else t += 800;
    T(t, () => { end(0); start(1); $('rv-disk').style.opacity = 1; }); t += 500;
    T(t, () => { end(1); start(2, 'Read-only point of mail:falcon…'); $('rv-ro').style.opacity = 1; }); t += 500;
    const sendDur = scenario === 'retry' ? 7000 : 5000;
    T(t, () => { $$('.rv-sub')[2].textContent = 'Sending the used blocks'; sendPhase(sendDur, scenario === 'fail' ? .5 : 0); });
    if (scenario === 'fail') {
      T(t + sendDur * .5 + 50, () => {
        haltMotion(); setRow(2, 'fail', 'Stopped at 2.1 of 4.2 GB'); $$('.rv-time')[2].textContent = fmt(Math.round(performance.now() - stepT0));
        const e = $$('.rv-err')[2]; e.style.display = 'block'; e.replaceChildren(build(`<div><b style="font-weight:500">rsync transfer</b> failed: connection to l1vm lost (broken pipe)</div><div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button class="rv-retry" style="${btn}">Retry</button><span style="color:#A32D2D;font-size:11px;align-self:center">reruns the whole push, this step can't resume</span></div>`));
        e.querySelector('.rv-retry').onclick = () => play('ok');
        setRow(3, 'notrun', 'Not run'); $('rv-dst').style.borderColor = RED; $('rv-dfill').style.width = '50%'; $('rv-dfill').style.background = '#FCEBEB'; const b = $('rv-dbadge'); b.style.display = ''; b.textContent = 'partial'; b.style.background = '#FCEBEB'; b.style.color = '#791F1F'; $('rv-dsub').textContent = '2.1 GB on disk, incomplete';
        pill('Failed', '#FCEBEB', '#791F1F'); $('rv-bytes').textContent = 'Stopped at 2.1 of 4.2 GB'; $('rv-qstate').textContent = 'not started, push failed'; say('Push failed at step 3. Partial image left on l1vm.');
        leftBox(`<div style="font-weight:500;margin-bottom:3px">Left behind (checked on l1vm just now)</div><div>Partial image mail:falcon, 2.1 GB on l1vm. hostinger is untouched.</div><div style="margin-top:4px">Clean up: <code style="font-size:11px;background:#fff;border-radius:4px;padding:1px 5px">rdc repo delete mail:falcon -m l1vm</code></div>`, '#FAEEDA', '#633806');
      }); return;
    }
    if (scenario === 'cancel') { T(t + 2000, () => doCancel(true)); return; }
    t += sendDur;
    T(t, () => { haltMotion(); halted = false; end(2); start(3); $('rv-dfill').style.width = '100%'; $('rv-bytes').textContent = 'Checking checksums on l1vm…'; }); t += 1300;
    T(t, () => { end(3); finishOK(); });
  }
  function doCancel(auto) {
    if (cur !== 2 || halted) return; const at = $('rv-bytes').textContent.split(' ·')[0]; stopAll(); haltMotion();
    setRow(2, 'cancel', (auto ? 'You pressed Cancel' : 'Cancelled') + (bytesOn ? ' at ' + at : '')); setRow(3, 'notrun', 'Not run');
    $('rv-dst').style.opacity = .3; $('rv-dfill').style.width = '0'; $('rv-dsub').textContent = 'removed'; const b = $('rv-dbadge'); b.style.display = ''; b.textContent = 'removed'; b.style.background = '#F1EFE8'; b.style.color = '#444441'; $('rv-bytes').textContent = '';
    pill('Cancelled', '#F1EFE8', '#444441'); $('rv-qstate').textContent = 'not started, push cancelled'; say('Push cancelled at step 3.');
    leftBox(`<div style="font-weight:500;margin-bottom:3px">Cancelled at step 3 (checked on l1vm just now)</div><div>The partial image was removed from l1vm. Nothing is left behind, and hostinger is untouched.</div>`, '#F1EFE8', '#444441');
  }
  $('rv-cancel').onclick = () => doCancel(false);
  $$('.rv-sc').forEach(b => b.onclick = () => play(b.dataset.s));
  $('rv-bytesbtn').onclick = () => { bytesOn = !bytesOn; $('rv-bytesbtn').textContent = bytesOn ? 'on' : 'off'; play(); };
  $('rv-narrowbtn').onclick = () => { narrow = !narrow; $('rv-narrowbtn').textContent = narrow ? 'narrow (360 px)' : 'wide'; wrap.style.maxWidth = narrow ? '360px' : ''; $('rv-stage').style.display = narrow ? 'none' : 'flex'; play(); };
  $$('.rv-chev').forEach((c, i) => c.onclick = () => { const b = $$('.rv-int')[i], o = b.style.display === 'none'; b.style.display = o ? 'block' : 'none'; c.textContent = o ? '▾' : '▸'; });
  $('rv-details').onclick = () => { const b = $('rv-detbox'), o = b.style.display === 'none'; b.style.display = o ? 'block' : 'none'; $('rv-details').textContent = o ? 'Details ▾' : 'Details ▸'; };
  $('rv-showanim').onclick = () => { const f = document.getElementById('rfp-wrap'); if (f) { f.scrollIntoView({ block: 'start' }); f.querySelector('#rfp-replay')?.click(); } };
  $('rv-continue').onclick = () => { $('rv-form').style.display = 'block'; }; $('rv-formcancel').onclick = () => { $('rv-form').style.display = 'none'; };
  play('ok');
})();
