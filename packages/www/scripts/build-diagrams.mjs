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

// ---- parts for the solution and persona mechanism pictures ---------------------------------

/** Disk cells: a grid of small rounded squares (4 MiB backup cells, image blocks). */
function cells(x, y, cols, rows, tone, { size = 7, gap = 3, opacity } = {}) {
  let s = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      s += rect(x + c * (size + gap), y + r * (size + gap), size, size, { rx: 2, fill: col(tone) });
    }
  }
  return g(s, { opacity });
}

/** A status dot. */
const dot = (cx, cy, tone, r = 3.5) => circle(cx, cy, r, { fill: col(tone) });

/** A clock: a schedule or a waiting window. */
function clock(cx, cy, r, tone) {
  return (
    circle(cx, cy, r, { fill: tint(tone), stroke: col(tone), 'stroke-width': SW }) +
    path_(`M${cx} ${cy - r * 0.55} V${cy} L${cx + r * 0.4} ${cy + r * 0.25}`, {
      stroke: col(tone),
      'stroke-width': SW,
      'stroke-linecap': 'round',
    })
  );
}

/** A red line struck through something the rules drop. */
const strike = (x1, y1, x2, y2) =>
  path_(`M${x1} ${y1} L${x2} ${y2}`, {
    stroke: col('failed'),
    'stroke-width': 2,
    'stroke-linecap': 'round',
  });

/** A red ring with a cross: an attack, an outage, a finding. */
const alertMark = (cx, cy, r) =>
  circle(cx, cy, r, { fill: tint('failed', 22), stroke: col('failed'), 'stroke-width': SW }) +
  cross(cx, cy, r * 0.42);

/** A chain link between two hash-linked lines, centred on (x, y). */
const chainLink = (x, y, tone) =>
  rect(x - 9, y - 4, 11, 8, { rx: 4, stroke: col(tone), 'stroke-width': SW }) +
  rect(x - 2, y - 4, 11, 8, { rx: 4, stroke: col(tone), 'stroke-width': SW });

/** A pending card in grey: a copy that was deleted, or a slot left empty. */
const ghost = (x, y, w, h) =>
  rect(x, y, w, h, {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '5 4',
    opacity: 0.7,
  });

/** A curve between two points that leaves and arrives vertically, with a head pointing down or up. */
function drop(from, to, tone, { pending = false, head = true } = {}) {
  const midY = (from.y + to.y) / 2;
  const d = `M${from.x} ${from.y} C${from.x} ${midY},${to.x} ${midY},${to.x} ${to.y}`;
  const s = path_(d, {
    stroke: col(tone),
    'stroke-width': SW,
    'stroke-dasharray': pending ? '4 3' : undefined,
  });
  return head ? s + arrowHead(to, to.y > from.y ? Math.PI / 2 : -Math.PI / 2, tone) : s;
}

/** A health row: a container square, a text bar, and its verdict. */
const healthRow = (x, y, w, tone, ok = true) =>
  rect(x, y - 4, 8, 8, { rx: 2, fill: col(tone) }) +
  bar(x + 14, y - 2, w) +
  (ok ? check(x + w + 20, y, 7, 'done') : cross(x + w + 24, y, 3.5));

/** A pull request: two branch dots joined by a curve. */
const branchIcon = (x, y, tone) =>
  g(
    circle(x, y, 4) +
      circle(x, y + 26, 4) +
      circle(x + 22, y + 8, 4) +
      path_(
        `M${x} ${y + 4} V${y + 22} M${x + 22} ${y + 12} C${x + 22} ${y + 20},${x} ${y + 16},${x} ${y + 22}`
      ),
    { stroke: col(tone), 'stroke-width': SW }
  );

/** A person: a head and shoulders. */
const person = (x, y, tone) =>
  g(
    circle(x, y, 5) +
      path_(`M${x - 9} ${y + 17} C${x - 9} ${y + 7},${x + 9} ${y + 7},${x + 9} ${y + 17}`),
    {
      stroke: col(tone),
      'stroke-width': SW,
    }
  );

/** A store outside the machine: a grey panel of encrypted cells under a lock. */
function store(x, y, w, h, cols, rows) {
  return (
    rect(x, y, w, h, { fill: tint('cancelled'), stroke: col('cancelled'), 'stroke-width': SW }) +
    lockIcon(x + w / 2 - 8, y + 6, 16, 'cancelled') +
    cells(x + (w - (cols * 10 - 3)) / 2, y + 28, cols, rows, 'cancelled', { opacity: 0.8 })
  );
}

// ---- the solution and persona mechanisms ----------------------------------------------------

/** Every audit line carries the hash of the one before; an edited line breaks the chain and verify finds it. */
diagrams['audit-trail'] = () => {
  let s = '';
  const xs = [16, 94, 172, 250, 328];
  xs.forEach((x, i) => {
    s += rect(x, 52, 58, 76, { fill: CARD, stroke: col('cancelled'), 'stroke-width': SW });
    // The previous line's hash, then the line's own words.
    s += chip(x + 8, 62, 30, 'done');
    s += bar(x + 8, 84, 40);
    s += i === 3 ? chip(x + 8, 96, 36, 'partial') : bar(x + 8, 98, 30);
    s += bar(x + 8, 112, 36);
  });
  // Links: intact between the first four lines, broken after the edited one.
  [84, 162, 240].forEach((x) => {
    s += chainLink(x, 90, 'done');
  });
  s += rect(306, 86, 8, 8, { rx: 4, stroke: col('failed'), 'stroke-width': SW });
  s += rect(320, 86, 8, 8, { rx: 4, stroke: col('failed'), 'stroke-width': SW });
  // The verify walk under the chain: a check at each good link, a stop at the broken one.
  s += path_('M16 168 H306', { stroke: col('progress'), 'stroke-width': SW });
  s += path_('M330 168 H386', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  [84, 162, 240].forEach((x) => {
    s += check(x - 6, 168, 8, 'done');
  });
  s += alertMark(318, 168, 11);
  return s;
};

/** The key lives in the config; the volume is locked on the machine; the store holds only ciphertext. */
diagrams.encryption = () => {
  let s = '';
  // The customer's config, holding the key.
  s += windowCard(16, 42, 100, 80);
  s += bar(26, 70, 56) + keyIcon(28, 84, 38, 'partial');
  // The machine: the repo's volume, locked.
  s += machineBox(144, 24, 136, 178);
  s += repoCard(158, 50, 108, 62, 'original', { blocks: 4 });
  s += lockIcon(240, 58, 18, 'original');
  // Autostart only: a key file kept on the machine, drawn as a dashed red card (root there can read it).
  s += rect(158, 136, 108, 46, {
    stroke: col('failed'),
    'stroke-width': SW,
    'stroke-dasharray': '5 4',
  });
  s += keyIcon(166, 146, 26, 'failed') + bar(200, 157, 52);
  s += flow({ x: 118, y: 82 }, { x: 154, y: 81 }, 'partial', { pending: true });
  // The backup store: ciphertext cells only.
  s += flow({ x: 268, y: 81 }, { x: 310, y: 100 }, 'cancelled');
  s += store(314, 62, 72, 96, 4, 4);
  return s;
};

/** Keys and config stay on the customer side; the provider holds no key; the store gets ciphertext. */
diagrams['data-sovereignty'] = () => {
  let s = '';
  // The customer side: config with the keys, the people who may open it, the machine and its repos.
  s += machineBox(16, 20, 206, 186);
  s += windowCard(30, 44, 92, 70);
  s += bar(40, 70, 48) + keyIcon(40, 82, 32, 'partial');
  s += person(150, 94, 'partial') + person(184, 94, 'partial');
  s += repoCard(30, 132, 178, 56, 'original', { blocks: 5 });
  s += lockIcon(184, 140, 16, 'original');
  // The provider: a card with an empty key slot, and the way there closed.
  s += windowCard(262, 30, 122, 76);
  s += bar(272, 56, 60) + ghost(272, 70, 52, 24);
  s += path_('M122 79 H260', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += stop(242, 79, 18);
  // The backup store: what leaves the machine is ciphertext.
  s += flow({ x: 208, y: 160 }, { x: 286, y: 164 }, 'cancelled');
  s += store(290, 126, 94, 76, 6, 3);
  return s;
};

/** A snapshot is restored under a throwaway name, compared with the source, then marked proven. */
diagrams['backup-verification'] = () => {
  let s = '';
  // The source and its snapshot in the store.
  s += repoCard(16, 30, 76, 52, 'original', { blocks: 3 });
  s += vault(26, 132, 56, 'cancelled');
  // The test restore: a throwaway copy.
  s += flow({ x: 84, y: 160 }, { x: 116, y: 160 }, 'fork');
  s += repoCard(120, 130, 80, 60, 'fork', { pending: true, blocks: 3 });
  // The compare.
  s += flow({ x: 94, y: 56 }, { x: 226, y: 100 }, 'progress', { head: false });
  s += flow({ x: 202, y: 160 }, { x: 226, y: 116 }, 'progress', { head: false });
  s += circle(240, 108, 16, {
    fill: tint('progress'),
    stroke: col('progress'),
    'stroke-width': SW,
  });
  s += path_('M232 103 H248 M232 113 H248', {
    stroke: col('progress'),
    'stroke-width': 2,
    'stroke-linecap': 'round',
  });
  // Proven: a green badge, and the climb unverified, verified, proven.
  s += flow({ x: 258, y: 108 }, { x: 300, y: 82 }, 'done');
  s += repoCard(304, 54, 64, 56, 'done');
  s += check(326, 82, 12, 'done');
  // The climb: unverified, verified, proven, one green step higher each.
  s += rect(290, 178, 30, 10, {
    rx: 3,
    fill: tint('done', 10),
    stroke: col('done'),
    'stroke-width': 1,
    'stroke-dasharray': '3 2',
  });
  s += rect(322, 164, 30, 24, {
    rx: 3,
    fill: tint('done', 25),
    stroke: col('done'),
    'stroke-width': 1,
  });
  s += rect(354, 150, 30, 38, {
    rx: 3,
    fill: tint('done', 45),
    stroke: col('done'),
    'stroke-width': 1,
  });
  return s;
};

/** Daily, weekly, monthly and yearly rules; what falls outside is struck and previewed; keeping less waits. */
diagrams['retention-compliance'] = () => {
  let s = '';
  const rows = [
    { y: 30, n: 9, keep: 7, gap: 4 },
    { y: 72, n: 6, keep: 4, gap: 12 },
    { y: 114, n: 5, keep: 4, gap: 22 },
    { y: 156, n: 3, keep: 3, gap: 40 },
  ];
  rows.forEach(({ y, n: count, keep, gap }, r) => {
    // The rule's marker: one row per rule, daily to yearly, its rung a step longer each.
    s += rect(16, y + 4, 6 + r * 6, 8, { rx: 4, fill: col('progress') });
    for (let i = 0; i < count; i++) {
      const x = 46 + i * (16 + gap);
      if (i < keep) {
        s += rect(x, y, 16, 16, {
          rx: 3,
          fill: tint('original', 30),
          stroke: col('original'),
          'stroke-width': 1,
        });
      } else {
        s += rect(x, y, 16, 16, { rx: 3, stroke: col('failed'), 'stroke-width': 1, opacity: 0.6 });
        s += strike(x - 2, y + 18, x + 18, y - 2);
      }
    }
  });
  // The preview lists what a clean-up would delete before it runs.
  s += flow({ x: 236, y: 38 }, { x: 270, y: 62 }, 'failed', { pending: true });
  s += windowCard(274, 26, 110, 96);
  s += chip(284, 54, 30, 'failed') + bar(320, 56, 50);
  s += chip(284, 74, 30, 'failed') + bar(320, 76, 40);
  s += chip(284, 94, 30, 'failed') + bar(320, 96, 46);
  // A rule that keeps less waits the delete window, and can be undone until then.
  s += clock(292, 168, 16, 'partial');
  s += path_('M314 168 H364', {
    stroke: col('partial'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += ghost(366, 158, 20, 20);
  return s;
};

/** Snapshots keep their time; the clean one before the attack comes back as a new copy. */
diagrams['rapid-recovery'] = () => {
  let s = '';
  s += path_('M16 58 H384', { stroke: TRACK, 'stroke-width': 1.5 });
  const xs = [28, 78, 128, 178, 262, 312, 362];
  xs.forEach((x, i) => {
    const hit = i >= 4;
    s += rect(x - 9, 49, 18, 18, {
      rx: 4,
      fill: tint(hit ? 'failed' : 'cancelled', 22),
      stroke: col(hit ? 'failed' : 'cancelled'),
      'stroke-width': SW,
    });
  });
  // The attack, and the last clean snapshot before it.
  s += alertMark(220, 58, 12);
  s += rect(165, 45, 26, 26, { rx: 6, stroke: col('done'), 'stroke-width': 2 });
  // The attacked copy stays as it is.
  s += repoCard(16, 128, 128, 62, 'failed', { blocks: 4 });
  // The clean snapshot restored as a new copy, started.
  s += drop({ x: 178, y: 73 }, { x: 290, y: 124 }, 'fork');
  s += repoCard(226, 128, 158, 62, 'fork', { blocks: 4 });
  s += dot(370, 142, 'done');
  return s;
};

/** Site A is down; a chosen snapshot from the outside store comes up on site B as a new copy. */
diagrams['cloud-outage-protection'] = () => {
  let s = '';
  // Site A, down.
  s += machineBox(16, 26, 124, 104);
  s += repoCard(30, 54, 96, 58, 'failed', { blocks: 3 });
  s += alertMark(132, 30, 12);
  // Site B, the new copy running.
  s += machineBox(260, 26, 124, 104);
  s += repoCard(274, 54, 96, 58, 'fork', { blocks: 3 });
  s += dot(358, 66, 'done');
  // The store outside both, its snapshots; one is chosen.
  s += rect(140, 150, 120, 56, {
    fill: tint('cancelled'),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  [156, 182, 208, 234].forEach((x) => {
    s += rect(x - 8, 170, 16, 16, {
      rx: 3,
      fill: tint('cancelled', 30),
      stroke: col('cancelled'),
      'stroke-width': 1,
    });
  });
  s += rect(200, 164, 28, 28, { rx: 6, stroke: col('progress'), 'stroke-width': 2 });
  s += drop({ x: 78, y: 132 }, { x: 138, y: 178 }, 'cancelled', { pending: true, head: false });
  s += drop({ x: 214, y: 162 }, { x: 322, y: 132 }, 'progress');
  return s;
};

/** A restore drill on the standby: per-service health checks while production keeps serving. */
diagrams['failover-testing'] = () => {
  let s = '';
  // Production, serving the whole time.
  s += machineBox(16, 22, 156, 108);
  s += repoCard(30, 50, 128, 58, 'original', { blocks: 4 });
  s += dot(146, 62, 'done');
  s += path_('M138 54 A12 12 0 0 1 154 54', {
    stroke: col('done'),
    'stroke-width': 1,
    opacity: 0.6,
  });
  // The store with the newest snapshot.
  s += store(40, 148, 108, 60, 7, 2);
  // The standby: the drill copy and one check per service.
  s += machineBox(212, 22, 172, 186);
  s += repoCard(226, 48, 144, 52, 'fork', { blocks: 4 });
  s += flow({ x: 150, y: 178 }, { x: 222, y: 76 }, 'progress');
  s += healthRow(234, 126, 70, 'fork');
  s += healthRow(234, 152, 56, 'fork');
  s += healthRow(234, 178, 64, 'fork');
  return s;
};

/** The copy is made from the running repo's own disk: app, data and settings match; memory does not come. */
diagrams['production-parity'] = () => {
  let s = '';
  const side = (x, tone) => {
    let p = repoCard(x, 24, 140, 128, tone);
    p += rect(x + 12, 50, 12, 12, { rx: 3, fill: col(tone) }) + bar(x + 32, 54, 60);
    p += cells(x + 12, 80, 9, 1, tone, { size: 9, gap: 4 });
    p += chip(x + 12, 112, 34, tone) + bar(x + 54, 114, 48);
    return p;
  };
  s += side(24, 'original') + side(236, 'fork');
  // Each row matches.
  [56, 84, 116].forEach((y) => {
    s += path_(`M190 ${y - 3} H210 M190 ${y + 3} H210`, {
      stroke: col('done'),
      'stroke-width': 2,
      'stroke-linecap': 'round',
    });
  });
  // Held only in memory: on the original, an empty slot on the copy.
  s += chip(126, 32, 30, 'cancelled', { 'stroke-dasharray': '3 2' });
  s += ghost(338, 32, 30, 9);
  // One set of blocks under both: solid owns, dashed shares.
  s += path_('M94 154 V180', { stroke: col('original'), 'stroke-width': SW });
  s += path_('M306 154 V170 H262 V180', {
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += cells(80, 184, 18, 1, 'original', { size: 9, gap: 4 });
  return s;
};

/** The update goes onto a copy; a health pass leads to a passkey for live, a fail leaves live untouched. */
diagrams['safe-os-testing'] = () => {
  let s = '';
  // The live app, untouched.
  s += repoCard(16, 82, 84, 60, 'original', { blocks: 3 });
  s += dot(88, 94, 'done');
  // The copy, with the update applied.
  s += flow({ x: 102, y: 112 }, { x: 126, y: 112 }, 'fork');
  s += repoCard(130, 82, 88, 60, 'fork', { blocks: 3 });
  s += chip(140, 92, 48, 'progress');
  // The health check.
  s += flow({ x: 220, y: 112 }, { x: 236, y: 112 }, 'progress', { head: false });
  s += circle(250, 112, 14, {
    fill: tint('progress'),
    stroke: col('progress'),
    'stroke-width': SW,
  });
  s += path_('M240 112 H245 L248 105 L253 119 L256 112 H260', {
    stroke: col('progress'),
    'stroke-width': 1.5,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  // Pass: a passkey approves the step for live.
  s += flow({ x: 264, y: 106 }, { x: 290, y: 58 }, 'done');
  s += repoCard(294, 40, 34, 36, 'done');
  s += check(304, 58, 9, 'done');
  s += flow({ x: 330, y: 58 }, { x: 342, y: 58 }, 'partial', { pending: true });
  s += phone(344, 26, 40, 66) + keyIcon(348, 46, 30, 'partial');
  // Fail: the copy is deleted, nothing changes on live.
  s += flow({ x: 264, y: 118 }, { x: 290, y: 166 }, 'failed');
  s += repoCard(294, 148, 34, 36, 'failed');
  s += cross(311, 166, 6);
  s += flow({ x: 330, y: 166 }, { x: 342, y: 166 }, 'cancelled', { head: false });
  s += ghost(344, 146, 40, 40);
  return s;
};

/** A pull request gets its own copy of the repo, health checks run on it, a cleanup step deletes it. */
diagrams.integrations = () => {
  let s = '';
  // Production keeps serving above the lane.
  s += repoCard(140, 16, 120, 46, 'original', { blocks: 4 });
  s += dot(248, 28, 'done');
  // The pull request.
  s += windowCard(16, 106, 80, 76);
  s += branchIcon(36, 132, 'progress') + bar(66, 160, 20);
  // Its own copy, sharing production's blocks.
  s += path_('M200 64 C200 90,166 84,166 108', {
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += flow({ x: 98, y: 144 }, { x: 122, y: 144 }, 'fork');
  s += repoCard(126, 112, 80, 64, 'fork', { blocks: 3 });
  // Health checks on real data.
  s += flow({ x: 208, y: 144 }, { x: 228, y: 144 }, 'progress');
  s += windowCard(232, 106, 92, 76);
  s +=
    healthRow(242, 134, 34, 'fork') +
    healthRow(242, 152, 44, 'fork') +
    healthRow(242, 170, 28, 'fork');
  // The cleanup step deletes the copy.
  s += flow({ x: 326, y: 144 }, { x: 344, y: 144 }, 'cancelled');
  s += ghost(348, 118, 36, 52);
  return s;
};

/** A move copies the encrypted image while the app serves; the key stays in the config. */
diagrams['migration-safety'] = () => {
  let s = '';
  // The key, in the customer's config, apart from the data path.
  s += windowCard(150, 14, 100, 56);
  s += keyIcon(176, 34, 40, 'partial');
  // Both machines: the repo locked at either end.
  s += machineBox(16, 86, 124, 116);
  s += repoCard(30, 114, 96, 64, 'original', { blocks: 3 });
  s += lockIcon(102, 120, 16, 'original');
  s += machineBox(260, 86, 124, 116);
  s += repoCard(274, 114, 96, 64, 'original', { pending: true, blocks: 3 });
  s += lockIcon(346, 120, 16, 'original');
  // Encrypted cells on the way, the bulk copy and the short final sync.
  s += flow({ x: 128, y: 138 }, { x: 270, y: 138 }, 'cancelled');
  s += cells(160, 126, 3, 1, 'cancelled', { size: 9, gap: 14 });
  s += rect(146, 168, 108, 6, { rx: 3, stroke: TRACK, 'stroke-width': 1 });
  s += rect(146, 168, 90, 6, { rx: 3, fill: col('progress') });
  s += rect(238, 168, 16, 6, { rx: 3, fill: col('partial') });
  return s;
};

/** Each node runs from an image file, so the cluster moves as a set of images, volumes with them. */
diagrams['kubernetes-cluster-mobility'] = () => {
  let s = '';
  const ys = [44, 96, 148];
  const cluster = (x, pending) => {
    let c = machineBox(x, 20, 150, 186);
    ys.forEach((y) => {
      c += repoCard(x + 12, y, 84, 40, 'original', { pending, blocks: 3 });
      // The node's volume, a disk beside it.
      c += rect(x + 104, y + 6, 34, 28, {
        rx: 6,
        fill: tint('original', pending ? 8 : 22),
        stroke: col('original'),
        'stroke-width': SW,
        'stroke-dasharray': pending ? '5 4' : undefined,
      });
      c += path_(`M${x + 110} ${y + 16} H${x + 132} M${x + 110} ${y + 24} H${x + 126}`, {
        stroke: col('original'),
        'stroke-width': 1,
        opacity: 0.6,
      });
    });
    return c;
  };
  s += cluster(16, false) + cluster(234, true);
  ys.forEach((y) => {
    s += flow({ x: 168, y: y + 20 }, { x: 242, y: y + 20 }, 'progress');
    s += dot(330, y + 10, 'done');
  });
  return s;
};

/** On a schedule, the versions running containers use are compared with known-exploited lists. */
diagrams['continuous-security-testing'] = () => {
  let s = '';
  // The schedule.
  s += clock(38, 112, 20, 'progress');
  s += path_('M38 84 A28 28 0 1 1 12 102', {
    stroke: col('progress'),
    'stroke-width': 1,
    'stroke-dasharray': '3 3',
  });
  s += flow({ x: 62, y: 112 }, { x: 74, y: 112 }, 'progress', { head: false });
  // The running containers and their versions.
  s += repoCard(76, 34, 104, 156, 'original');
  const ys = [64, 112, 160];
  ys.forEach((y, i) => {
    s += rect(88, y - 6, 12, 12, { rx: 3, fill: col('original') });
    s += chip(108, y - 4.5, 60, i === 1 ? 'partial' : 'cancelled');
  });
  // The list of known exploited vulnerabilities.
  s += windowCard(206, 34, 82, 156);
  ys.forEach((y, i) => {
    s += bar(216, y - 10, 56);
    s += i === 1 ? chip(216, y + 2, 50, 'failed') : bar(216, y + 4, 40);
  });
  ys.forEach((y, i) => {
    s += path_(`M170 ${y} H204`, {
      stroke: col(i === 1 ? 'partial' : 'progress'),
      'stroke-width': SW,
      'stroke-dasharray': i === 1 ? undefined : '3 3',
    });
  });
  // A match opens a chat with a proposed fix.
  s += flow({ x: 290, y: 112 }, { x: 306, y: 112 }, 'partial');
  s += windowCard(310, 64, 74, 96);
  s += bar(320, 90, 46) + bar(320, 102, 34) + chip(320, 118, 50, 'fork') + bar(320, 140, 28);
  return s;
};

/** The fix is tried on a copy and checked again; the live step waits for a passkey. */
diagrams['vulnerability-management'] = () => {
  let s = '';
  // The live app with a finding.
  s += repoCard(16, 80, 88, 64, 'original', { blocks: 3 });
  s += alertMark(100, 82, 10);
  // The fix on a copy, checked again.
  s += flow({ x: 106, y: 112 }, { x: 130, y: 112 }, 'fork');
  s += repoCard(134, 80, 88, 64, 'fork', { blocks: 3 });
  s += chip(144, 90, 40, 'progress');
  s += check(196, 94, 10, 'done');
  // One passkey, one command.
  s += flow({ x: 224, y: 112 }, { x: 250, y: 112 }, 'partial', { pending: true });
  s += phone(254, 72, 46, 80) + keyIcon(260, 98, 34, 'partial');
  // The live app, fixed.
  s += flow({ x: 302, y: 112 }, { x: 322, y: 112 }, 'done');
  s += repoCard(326, 84, 58, 56, 'done', { blocks: 2 });
  s += check(344, 100, 12, 'done');
  return s;
};

/** An agent reads JSON replies of one shape; copies are free to try, production waits for a passkey. */
diagrams['for-ai-agents'] = () => {
  let s = '';
  // The agent.
  s += repoCard(16, 84, 64, 56, 'progress');
  s += progressTrack(26, 104, 44, 0.7) + progressTrack(26, 118, 44, 0.4);
  // rdc, answering in rows of the same shape.
  s += flow({ x: 82, y: 102 }, { x: 108, y: 102 }, 'progress');
  s += path_('M108 122 H86', { stroke: col('progress'), 'stroke-width': SW });
  s += arrowHead({ x: 82, y: 122 }, Math.PI, 'progress');
  s += rect(112, 60, 96, 104, {
    fill: 'var(--muted)',
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  [82, 102, 122, 142].forEach((y) => {
    s += chip(122, y - 4.5, 26, 'cancelled') + bar(154, y - 2, 42);
  });
  // A copy: the agent may try things there.
  s += flow({ x: 210, y: 92 }, { x: 250, y: 50 }, 'fork');
  s += repoCard(254, 22, 130, 56, 'fork', { blocks: 3 });
  // Production: the command waits for a person's passkey.
  s += flow({ x: 210, y: 132 }, { x: 240, y: 172 }, 'partial', { pending: true });
  s += phone(244, 136, 40, 70) + keyIcon(248, 158, 32, 'partial');
  s += flow({ x: 286, y: 172 }, { x: 300, y: 172 }, 'done');
  s += repoCard(304, 144, 80, 56, 'original', { blocks: 3 });
  return s;
};

/** A copy per task off one repo: each shares the blocks and keeps only its own changes. */
diagrams['for-devops'] = () => {
  let s = '';
  s += repoCard(16, 82, 96, 62, 'original', { blocks: 4 });
  s += cells(16, 162, 9, 1, 'original', { size: 7, gap: 4 });
  s += path_('M64 146 V158', { stroke: col('original'), 'stroke-width': SW });
  const ys = [22, 88, 154];
  ys.forEach((y, i) => {
    const deleted = i === 2;
    s += path_(`M114 113 C170 113,170 ${y + 24},${deleted ? 232 : 236} ${y + 24}`, {
      stroke: col(deleted ? 'cancelled' : 'fork'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
    if (deleted) {
      s += ghost(240, y, 144, 48);
    } else {
      s += repoCard(240, y, 144, 48, 'fork', { blocks: 3 });
      // The copy's own change: the only new space it takes.
      s += rect(352, y + 26, 16, 12, { rx: 3, fill: col('fork') });
    }
  });
  return s;
};

/** A curve that runs right to left, its head pointing left (an attack or a reply coming back). */
function flowBack(from, to, tone, { pending = false } = {}) {
  const midX = (from.x + to.x) / 2;
  const d = `M${from.x} ${from.y} C${midX} ${from.y},${midX} ${to.y},${to.x} ${to.y}`;
  return (
    path_(d, {
      stroke: col(tone),
      'stroke-width': SW,
      'stroke-dasharray': pending ? '4 3' : undefined,
    }) + arrowHead(to, Math.PI, tone)
  );
}

/** A health check: a ring with a pulse line. */
const pulse = (cx, cy, r, tone) =>
  circle(cx, cy, r, { fill: tint(tone), stroke: col(tone), 'stroke-width': SW }) +
  path_(
    `M${cx - r * 0.72} ${cy} H${cx - r * 0.35} L${cx - r * 0.14} ${cy - r * 0.5} L${cx + r * 0.21} ${cy + r * 0.5} L${cx + r * 0.42} ${cy} H${cx + r * 0.72}`,
    { stroke: col(tone), 'stroke-width': SW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
  );

/** A crosshair: the customer's own test tool aiming at a target. */
const crosshair = (cx, cy, r, tone) =>
  g(
    circle(cx, cy, r) +
      circle(cx, cy, r * 0.45) +
      path_(
        `M${cx - r - 4} ${cy} H${cx - r * 0.6} M${cx + r * 0.6} ${cy} H${cx + r + 4} M${cx} ${cy - r - 4} V${cy - r * 0.6} M${cx} ${cy + r * 0.6} V${cy + r + 4}`
      ),
    { stroke: col(tone), 'stroke-width': SW, 'stroke-linecap': 'round' }
  );

/** Two pause bars: a stopped copy. */
const pauseMark = (x, y, tone) =>
  rect(x, y, 4, 12, { rx: 1.5, fill: col(tone) }) +
  rect(x + 7, y, 4, 12, { rx: 1.5, fill: col(tone) });

/** A snapshot square on a timeline or in a store. */
const snap = (cx, cy, tone, o = {}) =>
  rect(cx - 8, cy - 8, 16, 16, {
    rx: 3,
    fill: tint(tone, 30),
    stroke: col(tone),
    'stroke-width': 1,
    ...o,
  });

/** The pentest runs on a copy: the customer's own tool attacks the copy, the live app keeps serving untouched. */
diagrams['ai-pentesting'] = () => {
  let s = '';
  // The live app, serving, untouched.
  s += repoCard(16, 22, 124, 60, 'original', { blocks: 4 });
  s += dot(128, 34, 'done');
  // The copy, sharing its blocks, inside its own network.
  s += drop({ x: 78, y: 84 }, { x: 78, y: 128 }, 'fork', { pending: true });
  s += rect(8, 124, 142, 90, {
    rx: 12,
    stroke: col('fork'),
    'stroke-width': 1,
    'stroke-dasharray': '2 3',
  });
  s += repoCard(16, 138, 124, 62, 'fork', { blocks: 4 });
  // Its network reaches only the container registries.
  s += path_('M150 150 C200 150,210 54,256 54', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += windowCard(260, 20, 124, 66);
  s += cells(272, 48, 4, 2, 'cancelled', { size: 9, gap: 5 }) + bar(332, 52, 40) + bar(332, 66, 30);
  // The customer's own tool attacks the copy, and lists what it found.
  s += windowCard(260, 112, 124, 98);
  s += crosshair(292, 162, 14, 'failed');
  s +=
    bar(320, 136, 52) +
    chip(320, 152, 46, 'partial') +
    chip(320, 168, 38, 'partial') +
    bar(320, 188, 40);
  s += flowBack({ x: 258, y: 146 }, { x: 146, y: 152 }, 'failed');
  s += flowBack({ x: 258, y: 178 }, { x: 146, y: 184 }, 'failed');
  return s;
};

/** A business view of a restore: keys with the company, the last clean snapshot back as a new copy, checked, live. */
diagrams['for-ceos'] = () => {
  let s = '';
  // The keys stay with the company.
  s += windowCard(16, 18, 104, 70);
  s += bar(26, 42, 52) + keyIcon(28, 54, 34, 'partial');
  // The shop, hit by an attack.
  s += repoCard(16, 128, 104, 64, 'failed', { blocks: 3 });
  s += alertMark(116, 130, 11);
  // Encrypted backups on storage the company chooses; the last clean snapshot is ringed.
  s += path_('M68 126 C68 104,132 70,146 62', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += rect(150, 18, 140, 76, {
    fill: tint('cancelled'),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  s += lockIcon(212, 24, 16, 'cancelled');
  [172, 202, 232, 262].forEach((x, i) => {
    s += snap(x, 66, i === 3 ? 'failed' : 'cancelled');
  });
  s += rect(219, 53, 26, 26, { rx: 6, stroke: col('fork'), 'stroke-width': 2 });
  // Back as a new copy, checked, then live again.
  s += drop({ x: 232, y: 96 }, { x: 196, y: 128 }, 'fork');
  s += repoCard(150, 130, 92, 62, 'fork', { blocks: 3 });
  s += flow({ x: 244, y: 161 }, { x: 266, y: 161 }, 'progress', { head: false });
  s += pulse(282, 161, 15, 'progress');
  s += flow({ x: 298, y: 161 }, { x: 322, y: 161 }, 'done');
  s += repoCard(326, 132, 58, 58, 'done');
  s += check(344, 161, 12, 'done');
  return s;
};

/** A hacked server can add backups but not delete them; a delete waits its window and can be cancelled. */
diagrams['immutable-backups'] = () => {
  let s = '';
  // The hacked server.
  s += machineBox(16, 20, 124, 106);
  s += repoCard(28, 46, 100, 60, 'failed', { blocks: 3 });
  s += alertMark(136, 24, 11);
  // The store: encrypted backups.
  s += store(290, 20, 94, 106, 6, 4);
  // Create only: a new backup goes in; a delete or an overwrite from the machine is refused.
  s += flow({ x: 142, y: 56 }, { x: 286, y: 56 }, 'progress');
  s += path_('M142 98 H262', {
    stroke: col('failed'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += stop(270, 98, 20);
  // A delete goes through the account server and waits its window, a day per mark.
  s += windowCard(16, 150, 92, 60);
  s += bar(26, 174, 50) + chip(26, 188, 40, 'partial');
  s += flow({ x: 110, y: 180 }, { x: 126, y: 180 }, 'partial', { head: false });
  s += clock(142, 180, 14, 'partial');
  s += path_('M158 180 H334', {
    stroke: col('partial'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  [176, 200, 224, 248, 272, 296, 320].forEach((x) => {
    s += circle(x, 180, 2.5, { fill: col('partial') });
  });
  // Cancelled inside the window: the backup stays in the store. Only after the window does it go.
  s += path_('M236 172 C236 150,300 154,318 132', { stroke: col('done'), 'stroke-width': SW });
  s += arrowHead({ x: 318, y: 132 }, -Math.PI / 3, 'done');
  s += ghost(346, 166, 28, 28);
  return s;
};

/** A copy takes new disk only for its changes; deleting it gives that space back; a stopped copy keeps its disk. */
diagrams['infrastructure-costs'] = () => {
  let s = '';
  // The original and its blocks.
  s += repoCard(16, 58, 116, 64, 'original', { blocks: 4 });
  // Three copies off it: running, stopped, deleted.
  const ys = [14, 76, 138];
  ys.forEach((y, i) => {
    s += path_(`M134 90 C170 90,160 ${y + 24},188 ${y + 24}`, {
      stroke: col(i === 2 ? 'cancelled' : 'fork'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
  });
  s += repoCard(192, 14, 136, 48, 'fork', { blocks: 3 });
  s += rect(300, 38, 16, 12, { rx: 3, fill: col('fork') });
  s += repoCard(192, 76, 136, 48, 'fork', { blocks: 3 });
  s += rect(300, 100, 16, 12, { rx: 3, fill: col('partial') });
  s += pauseMark(282, 100, 'partial');
  s += ghost(192, 138, 136, 48);
  s += rect(300, 162, 16, 12, {
    rx: 3,
    stroke: col('cancelled'),
    'stroke-width': 1,
    'stroke-dasharray': '2 2',
  });
  // The disk: the original's blocks, each copy's own changes, and the space a delete gives back.
  s += rect(16, 204, 368, 12, { rx: 4, stroke: TRACK, 'stroke-width': 1 });
  s += rect(16, 204, 236, 12, {
    rx: 4,
    fill: tint('original', 40),
    stroke: col('original'),
    'stroke-width': 1,
  });
  s += rect(256, 204, 22, 12, { rx: 3, fill: col('fork') });
  s += rect(282, 204, 22, 12, { rx: 3, fill: col('partial') });
  s += rect(308, 204, 30, 12, {
    rx: 3,
    stroke: col('cancelled'),
    'stroke-width': 1,
    'stroke-dasharray': '3 2',
  });
  s += path_('M330 168 C354 168,352 184,324 200', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += arrowHead({ x: 324, y: 200 }, (3 * Math.PI) / 4, 'cancelled');
  return s;
};

/** A move to another provider: the bulk copy runs while the app serves, then a short stop for the last changes. */
diagrams['vendor-lock-in'] = () => {
  let s = '';
  // Provider A and provider B, the same repository at both ends.
  s += machineBox(16, 20, 132, 118);
  s += repoCard(28, 48, 108, 66, 'original', { blocks: 4 });
  s += dot(124, 60, 'done');
  s += machineBox(252, 20, 132, 118);
  s += repoCard(264, 48, 108, 66, 'original', { pending: true, blocks: 4 });
  // The bulk copy while it serves, then the short final sync.
  s += flow({ x: 138, y: 70 }, { x: 260, y: 70 }, 'progress');
  s += cells(170, 62, 4, 1, 'progress', { size: 7, gap: 14 });
  s += flow({ x: 138, y: 98 }, { x: 260, y: 98 }, 'partial');
  // Time: serving on A the whole bulk copy, a short stop, serving on B.
  s += rect(16, 166, 300, 10, { rx: 5, fill: col('done'), opacity: 0.85 });
  s += rect(320, 166, 12, 10, { rx: 3, fill: col('partial') });
  s += rect(336, 166, 48, 10, { rx: 5, fill: col('done'), opacity: 0.85 });
  s += rect(60, 190, 256, 6, { rx: 3, fill: col('progress') });
  s += path_('M326 180 V196', {
    stroke: col('partial'),
    'stroke-width': 1,
    'stroke-dasharray': '2 2',
  });
  return s;
};

/** A restore brings the whole repository back as a new copy beside the broken one, every part with it. */
diagrams['instant-recovery'] = () => {
  let s = '';
  // The broken repository stays as it is.
  s += repoCard(16, 24, 116, 62, 'failed', { blocks: 3 });
  s += alertMark(128, 26, 10);
  // The snapshot in the encrypted store.
  s += store(16, 120, 116, 86, 8, 4);
  // Back as a new copy: the app's containers, its data, its settings, its network.
  s += flow({ x: 134, y: 163 }, { x: 196, y: 112 }, 'fork');
  s += repoCard(200, 20, 184, 186, 'fork');
  const rows = [52, 92, 132, 172];
  s += rect(214, rows[0] - 7, 14, 14, { rx: 3, fill: col('fork') });
  s += rect(232, rows[0] - 7, 14, 14, { rx: 3, fill: col('fork') });
  s += rect(250, rows[0] - 7, 14, 14, { rx: 3, fill: col('fork') });
  s += cells(214, rows[1] - 8, 8, 2, 'fork', { size: 6, gap: 3 });
  s += chip(214, rows[2] - 4.5, 60, 'fork') + bar(282, rows[2] - 2, 40);
  s += g(
    circle(220, rows[3], 4) +
      circle(246, rows[3] - 8, 4) +
      circle(246, rows[3] + 8, 4) +
      circle(272, rows[3], 4) +
      path_(
        `M224 ${rows[3] - 2} L242 ${rows[3] - 7} M224 ${rows[3] + 2} L242 ${rows[3] + 7} M250 ${rows[3] - 7} L268 ${rows[3] - 2} M250 ${rows[3] + 7} L268 ${rows[3] + 2}`
      ),
    { stroke: col('fork'), 'stroke-width': SW }
  );
  // Each part started and checked.
  rows.forEach((y) => {
    s += check(352, y, 9, 'done');
  });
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
