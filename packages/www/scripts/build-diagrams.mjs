#!/usr/bin/env node
/**
 * Writes the textless diagrams in src/assets/images/diagrams/*.svg.
 *
 * Every picture is drawn in the portal run animations' visual language
 * (private/account/ui/src/run-animations/glyphs.tsx): the same shapes, stroke weight 1.5, corner
 * radii and object colours, painted from the `--run-*` tokens that the `.rdui` root declares
 * (DiagramFigure renders inside `.rdui`). Legend: original = teal, fork or copy = purple, in
 * progress = blue, warning or waiting = amber, done = green, retired or encrypted = grey (a lock),
 * failed = red. Nothing paints with the text colour. No SVG holds text (operator ruling L4).
 *
 * The drawing space is 400 x 225, so the glyph stroke weights match the portal's one to one; the
 * width and height attributes keep the 16:9 box the pages lay out.
 *
 * Usage: node packages/www/scripts/build-diagrams.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../src/assets/images/diagrams');
const W = 400;
const H = 225;
const SW = 1.5;

const VAR = {
  original: '--run-original',
  fork: '--run-fork',
  partial: '--run-partial',
  failed: '--run-failed',
  cancelled: '--run-cancelled',
  progress: '--run-progress',
  done: '--run-done',
};
const col = (t) => `var(${VAR[t]})`;
const tint = (t, p = 14) => `color-mix(in oklch, ${col(t)} ${p}%, transparent)`;
const TRACK = 'var(--border)';
const CARD = 'var(--card)';

const n = (v) => Number(v.toFixed(2));

/** Attribute string from an object; undefined values are dropped. */
const attrs = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}="${typeof v === 'number' ? n(v) : v}"`)
    .join(' ');

const rect = (x, y, w, h, o = {}) =>
  `<rect ${attrs({ x, y, width: w, height: h, rx: 8, fill: 'none', ...o })}/>`;
const path_ = (d, o = {}) => `<path ${attrs({ d, fill: 'none', ...o })}/>`;
const circle = (cx, cy, r, o = {}) => `<circle ${attrs({ cx, cy, r, fill: 'none', ...o })}/>`;
const g = (inner, o = {}) => `<g ${attrs(o)}>${inner}</g>`;

// ---- the portal glyphs, ported one to one -------------------------------------------------

function machineBox(x, y, w, h) {
  return g(
    rect(x, y, w, h, {
      rx: 10,
      stroke: col('cancelled'),
      'stroke-width': SW,
      'stroke-dasharray': '4 4',
    }) +
      `<line ${attrs({ x1: x + 10, y1: y + 16, x2: x + w - 10, y2: y + 16, stroke: TRACK, 'stroke-width': 1 })}/>`
  );
}

function repoCard(x, y, w, h, tone, { pending = false, blocks = 0, opacity } = {}) {
  let s = rect(x, y, w, h, {
    fill: tint(tone),
    stroke: col(tone),
    'stroke-width': SW,
    'stroke-dasharray': pending ? '5 4' : undefined,
  });
  for (let i = 0; i < blocks; i++) {
    s += rect(x + 8 + i * 14, y + h - 16, 10, 8, { rx: 2, fill: col(tone) });
  }
  return g(s, { opacity });
}

/** A curve that leaves and arrives horizontally (the picture reads left to right). */
function flow(from, to, tone, { pending = false, head = true } = {}) {
  const midX = (from.x + to.x) / 2;
  const d = `M${from.x} ${from.y} C${midX} ${from.y},${midX} ${to.y},${to.x} ${to.y}`;
  const s = path_(d, {
    stroke: col(tone),
    'stroke-width': SW,
    'stroke-dasharray': pending ? '4 3' : undefined,
  });
  return head ? s + arrowHead(to, 0, tone) : s;
}

function arrowHead(to, angle, tone) {
  const head = 7;
  const spread = Math.PI / 7;
  const p1 = [to.x - head * Math.cos(angle - spread), to.y - head * Math.sin(angle - spread)];
  const p2 = [to.x - head * Math.cos(angle + spread), to.y - head * Math.sin(angle + spread)];
  return path_(`M${to.x} ${to.y} L${n(p1[0])} ${n(p1[1])} L${n(p2[0])} ${n(p2[1])} Z`, {
    fill: col(tone),
  });
}

function lockIcon(x, y, size, tone, fill = CARD) {
  const bodyY = y + size * 0.45;
  const bodyH = size * 0.55;
  const r = size * 0.24;
  const sx = x + size / 2 - r;
  return g(
    path_(
      `M${n(sx)} ${n(bodyY)} V${n(y + size * 0.3)} A${n(r)} ${n(r)} 0 0 1 ${n(sx + 2 * r)} ${n(y + size * 0.3)} V${n(bodyY)}`,
      { stroke: col(tone), 'stroke-width': SW, 'stroke-linecap': 'round' }
    ) +
      rect(x + size * 0.12, bodyY, size * 0.76, bodyH, { rx: size * 0.1, fill: col(tone) }) +
      rect(x + size / 2 - size * 0.05, bodyY + bodyH * 0.3, size * 0.1, bodyH * 0.4, {
        rx: size * 0.05,
        fill,
      })
  );
}

function keyIcon(x, y, size, tone) {
  const r = size * 0.2;
  const cx = x + size * 0.3;
  const cy = y + size * 0.5;
  const end = x + size * 0.92;
  return g(
    circle(cx, cy, r) +
      path_(
        `M${n(cx + r)} ${n(cy)} H${n(end)} M${n(end - size * 0.12)} ${n(cy)} v${n(size * 0.16)} M${n(end - size * 0.28)} ${n(cy)} v${n(size * 0.12)}`
      ),
    { stroke: col(tone), 'stroke-width': SW, 'stroke-linecap': 'round' }
  );
}

function vault(x, y, size, tone) {
  return g(
    rect(x, y, size, size, {
      rx: 6,
      fill: tint(tone),
      stroke: col(tone),
      'stroke-width': SW,
    }) + lockIcon(x + size * 0.25, y + size * 0.2, size * 0.5, tone)
  );
}

function progressTrack(x, y, w, fraction, h = 6) {
  return g(
    rect(x, y, w, h, { rx: h / 2, stroke: TRACK, 'stroke-width': 1 }) +
      rect(x, y, w * fraction, h, { rx: h / 2, fill: col('progress') })
  );
}

// ---- small parts built from the same vocabulary --------------------------------------------

/** A grey bar standing for a line of text (never letters). */
const bar = (x, y, w, o = {}) =>
  rect(x, y, w, 4, { rx: 2, fill: 'var(--muted-foreground)', opacity: 0.4, ...o });

/** A window card: panel fill, grey outline, three dots, then children. */
function windowCard(x, y, w, h) {
  const dots = [0, 1, 2]
    .map((i) => circle(x + 10 + i * 8, y + 9, 2, { fill: col('cancelled'), opacity: 0.6 }))
    .join('');
  return (
    rect(x, y, w, h, { fill: CARD, stroke: col('cancelled'), 'stroke-width': SW }) +
    dots +
    `<line ${attrs({ x1: x + 8, y1: y + 18, x2: x + w - 8, y2: y + 18, stroke: TRACK, 'stroke-width': 1 })}/>`
  );
}

/** A value chip: a small rounded pill in a tone. */
const chip = (x, y, w, tone, o = {}) =>
  rect(x, y, w, 9, { rx: 4.5, fill: tint(tone, 22), stroke: col(tone), 'stroke-width': 1, ...o });

/** A phone: a tall rounded outline with a speaker slot. */
function phone(x, y, w, h) {
  return (
    rect(x, y, w, h, { rx: 8, fill: CARD, stroke: col('cancelled'), 'stroke-width': SW }) +
    rect(x + w / 2 - 6, y + 5, 12, 2.5, { rx: 1.25, fill: col('cancelled'), opacity: 0.5 })
  );
}

const check = (x, y, s, tone) =>
  path_(`M${x} ${y} l${n(s * 0.4)} ${n(s * 0.4)} l${n(s * 0.8)} ${n(-s * 0.9)}`, {
    stroke: col(tone),
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });

/** A red stop mark: a short vertical bar the request cannot pass. */
const stop = (x, y, len = 14) =>
  path_(`M${x} ${y - len / 2} V${y + len / 2}`, {
    stroke: col('failed'),
    'stroke-width': 2.5,
    'stroke-linecap': 'round',
  });

const cross = (x, y, r = 5) =>
  path_(`M${x - r} ${y - r} L${x + r} ${y + r} M${x + r} ${y - r} L${x - r} ${y + r}`, {
    stroke: col('failed'),
    'stroke-width': 2,
    'stroke-linecap': 'round',
  });

/** A gate: a tall tinted pill the request must clear. */
const gate = (x, y, h, tone) =>
  rect(x, y, 10, h, { rx: 5, fill: tint(tone, 22), stroke: col(tone), 'stroke-width': SW });

// ---- the diagrams ---------------------------------------------------------------------------

const diagrams = {};

/** The AI never sees a secret: a redactor sits between the output and the model. */
diagrams['secrets-redaction'] = () => {
  let s = '';
  // Terminal output with two secret values (amber chips).
  s += windowCard(18, 52, 112, 122);
  s +=
    bar(28, 80, 60) +
    chip(28, 96, 70, 'partial') +
    bar(28, 116, 80) +
    chip(28, 132, 54, 'partial') +
    bar(28, 152, 40);
  // Redactor, then the second scan: a blue card with a scan track.
  s += flow({ x: 132, y: 113 }, { x: 160, y: 113 }, 'progress');
  s += repoCard(162, 78, 62, 70, 'progress');
  s +=
    progressTrack(172, 100, 42, 1) +
    progressTrack(172, 114, 42, 0.6) +
    progressTrack(172, 128, 42, 0.8);
  // Two outputs: the model, and the person.
  s += flow({ x: 224, y: 100 }, { x: 258, y: 66 }, 'progress');
  s += flow({ x: 224, y: 126 }, { x: 258, y: 162 }, 'progress');
  // Model card: values masked as grey lock chips.
  s += windowCard(262, 24, 120, 82);
  s +=
    bar(272, 52, 64) +
    rect(272, 64, 38, 9, {
      rx: 4.5,
      fill: tint('cancelled', 22),
      stroke: col('cancelled'),
      'stroke-width': 1,
    });
  s += lockIcon(277, 63, 11, 'cancelled') + bar(272, 84, 44);
  // Person card: the values stay readable (amber) with a lock chip: hidden from the AI.
  s += windowCard(262, 120, 120, 82);
  s +=
    bar(272, 148, 64) +
    chip(272, 160, 62, 'partial') +
    lockIcon(344, 157, 16, 'cancelled') +
    bar(272, 180, 44);
  return s;
};

/** One command, one passkey approval, one run; a changed target voids it. */
diagrams.approvals = () => {
  let s = '';
  // Row 1: the command waits, a person approves on a phone, it runs once.
  s += windowCard(16, 30, 100, 62);
  s +=
    rect(26, 52, 56, 9, {
      rx: 4.5,
      fill: tint('progress', 22),
      stroke: col('progress'),
      'stroke-width': 1,
    }) + bar(26, 72, 36);
  s += flow({ x: 118, y: 61 }, { x: 156, y: 61 }, 'partial', { pending: true });
  s += phone(160, 22, 50, 78) + keyIcon(168, 48, 34, 'partial');
  s += flow({ x: 212, y: 61 }, { x: 250, y: 61 }, 'done');
  s += repoCard(254, 30, 124, 62, 'done', { blocks: 3 });
  s += check(300, 46, 14, 'done');
  // Row 2: the target changed, so the approval is void.
  s += windowCard(16, 132, 100, 62);
  s +=
    rect(26, 154, 56, 9, {
      rx: 4.5,
      fill: tint('progress', 22),
      stroke: col('progress'),
      'stroke-width': 1,
    }) + bar(26, 174, 36);
  s += flow({ x: 118, y: 163 }, { x: 156, y: 163 }, 'partial', { pending: true });
  s += g(phone(160, 124, 50, 78) + keyIcon(168, 150, 34, 'partial'), { opacity: 0.4 });
  s += cross(185, 163, 12);
  s += repoCard(254, 132, 56, 62, 'original', { blocks: 2 });
  s += flow({ x: 312, y: 163 }, { x: 322, y: 163 }, 'fork', { head: false });
  s += repoCard(322, 132, 56, 62, 'fork', { pending: true, blocks: 2 });
  return s;
};

/** Guards hold when the model is wrong: only one request clears every gate. */
diagrams.guards = () => {
  let s = '';
  // The model.
  s += repoCard(16, 88, 62, 50, 'progress');
  s += progressTrack(26, 108, 42, 0.7);
  const ys = [34, 80, 146, 192];
  // Three blocked requests, each stopped at a different gate.
  const stopX = [150, 196, 242];
  ys.slice(0, 3).forEach((y, i) => {
    s += path_(`M78 113 C112 113,112 ${y},${stopX[i] - 18} ${y} H${stopX[i] - 4}`, {
      stroke: col('failed'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
    s += stop(stopX[i], y, 18);
  });
  // The request that passes every gate.
  s += path_('M78 113 H298', { stroke: col('done'), 'stroke-width': SW });
  s += gate(145, 98, 30, 'progress');
  s += gate(191, 98, 30, 'progress') + gate(237, 98, 30, 'progress');
  s += arrowHead({ x: 304, y: 113 }, 0, 'done');
  // Gate bodies for the blocked rows, so each gate reads as a column.
  [150, 196, 242].forEach((x) => {
    s += `<line ${attrs({ x1: x, y1: 20, x2: x, y2: 205, stroke: TRACK, 'stroke-width': 1, 'stroke-dasharray': '2 3' })}/>`;
  });
  // The server.
  s += machineBox(310, 56, 76, 114);
  s += repoCard(322, 84, 52, 62, 'original', { blocks: 2 });
  return s;
};

/** A customer-chosen model: any provider plugs into one socket; the key stays in a vault. */
diagrams['byo-model'] = () => {
  let s = '';
  // Three providers (outside cards, grey).
  [28, 82, 136].forEach((y) => {
    s += rect(16, y, 74, 40, { fill: CARD, stroke: col('cancelled'), 'stroke-width': SW });
    s +=
      circle(34, y + 20, 8, { stroke: col('cancelled'), 'stroke-width': SW }) +
      bar(50, y + 15, 28) +
      bar(50, y + 23, 18);
    s += path_(`M90 ${y + 20} C122 ${y + 20},118 100,150 100`, {
      stroke: col('progress'),
      'stroke-width': SW,
    });
  });
  // The console machine with one socket (progress) and the encrypted config.
  s += machineBox(150, 42, 232, 150);
  s += repoCard(166, 76, 70, 46, 'original');
  s += bar(176, 90, 40) + bar(176, 100, 28);
  // The socket.
  s += rect(150, 88, 16, 24, {
    rx: 4,
    fill: tint('progress', 30),
    stroke: col('progress'),
    'stroke-width': SW,
  });
  s += flow({ x: 238, y: 99 }, { x: 266, y: 99 }, 'progress');
  s += repoCard(268, 76, 100, 46, 'progress');
  s += progressTrack(280, 94, 76, 0.65);
  // The key: a vault of ciphertext that never leaves.
  s += vault(196, 138, 38, 'cancelled');
  s += keyIcon(244, 142, 30, 'partial');
  // The way to the cloud is closed.
  s += path_('M300 150 H352', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += stop(330, 150, 18);
  return s;
};

/** The babysitter: sweep the repos, open a chat on a finding, a person approves, repo fixed. */
diagrams['watch-over'] = () => {
  let s = '';
  // The sweep: a blue radar.
  s += circle(38, 112, 22, { stroke: col('progress'), 'stroke-width': SW });
  s += circle(38, 112, 11, { stroke: col('progress'), 'stroke-width': 1, opacity: 0.5 });
  s += path_('M38 112 L55 98 A22 22 0 0 1 60 112 Z', {
    fill: tint('progress', 30),
    stroke: col('progress'),
    'stroke-width': 1,
  });
  // The repos: three teal cards, the middle one amber (a finding).
  s += repoCard(82, 30, 76, 44, 'original', { blocks: 2 });
  s += repoCard(82, 90, 76, 44, 'partial', { blocks: 2 });
  s += repoCard(82, 150, 76, 44, 'original', { blocks: 2 });
  s += flow({ x: 160, y: 112 }, { x: 184, y: 112 }, 'partial');
  // The chat opened for the finding, with a proposed fix (a purple copy of the change).
  s += windowCard(188, 62, 76, 100);
  s += bar(198, 88, 48) + bar(198, 100, 36) + chip(198, 116, 52, 'fork') + bar(198, 138, 28);
  s += flow({ x: 266, y: 112 }, { x: 288, y: 112 }, 'partial', { pending: true });
  // The person approves on a phone; the repo gets a check.
  s += phone(292, 72, 42, 80) + keyIcon(297, 98, 30, 'partial');
  s += flow({ x: 336, y: 112 }, { x: 352, y: 112 }, 'done');
  s += repoCard(354, 88, 30, 48, 'done');
  s += check(361, 111, 10, 'done');
  return s;
};

mkdirSync(OUT, { recursive: true });
for (const [slug, draw] of Object.entries(diagrams)) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="1200" height="675" ` +
    `fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" ` +
    `style="display:block;width:100%;height:auto">${draw()}</svg>\n`;
  writeFileSync(path.join(OUT, `${slug}.svg`), svg);
}
console.log(`wrote ${Object.keys(diagrams).length} diagrams to ${OUT}`);
