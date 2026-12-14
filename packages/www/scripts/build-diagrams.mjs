#!/usr/bin/env node
/**
 * Writes the textless diagrams in src/assets/images/diagrams/*.svg.
 *
 * Every picture is drawn in the portal run animations' visual language
 * (private/account/ui/src/run-animations/glyphs.tsx): the same shapes, stroke weight 1.5, corner
 * radii and object colours, painted from the `--run-*` tokens that the `.rdui` root declares
 * (DiagramFigure renders inside `.rdui`). One colour key on every picture (rows review r2):
 * - teal (original): the original, the live app;
 * - purple (fork): a copy, or a restored copy;
 * - amber (partial, legend tone `warning`): a key or a secret, nothing else;
 * - blue (progress): data moving or a running step; every restore arrow is blue;
 * - red (failed): a failure, a threat, a refusal, a void approval;
 * - green (done): passed or approved;
 * - grey (cancelled, legend tone `muted`): neutral, including waiting and encrypted (a lock).
 * Nothing paints with the text colour. No SVG holds text (operator ruling L4). Marks that must read at
 * 343 px wide (a phone's content width) are drawn at least about 10 units across (the drawing is 400 wide).
 *
 * The drawing space is 400 x 225, so the glyph stroke weights match the portal's one to one; the
 * width and height attributes keep the 16:9 box the pages lay out.
 *
 * Usage: node packages/www/scripts/build-diagrams.mjs
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../src/assets/images/diagrams');

/**
 * The diagram ids drawn by scripts/build-scenes.ts from visual-kit scene files, src/scenes/<group>/<id>.ts (agent
 * plan "one visual system", step 3). This script skips them; their drawings below are dead until removed.
 */
const SCENES = path.resolve(import.meta.dirname, '../src/scenes');
export const SCENE_OWNED = new Set(
  existsSync(SCENES)
    ? readdirSync(SCENES, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
        .flatMap((d) => readdirSync(path.join(SCENES, d.name)))
        .filter((f) => f.endsWith('.ts') && !f.startsWith('_'))
        .map((f) => f.slice(0, -'.ts'.length))
    : []
);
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
  s += flow({ x: 118, y: 61 }, { x: 156, y: 61 }, 'cancelled', { pending: true });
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
  s += flow({ x: 118, y: 163 }, { x: 156, y: 163 }, 'cancelled', { pending: true });
  // Rows review r2: the void approval in red, at full weight so it reads on a phone.
  s += phone(160, 124, 50, 78) + keyIcon(168, 150, 34, 'cancelled');
  s += cross(185, 163, 9);
  // Rows review r1: the void lane read too faint at 390 dark; a full-weight stop and a larger changed target.
  s += path_('M212 163 H236', {
    stroke: col('failed'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += stop(242, 163, 28);
  s += repoCard(254, 132, 124, 62, 'failed', { pending: true, blocks: 3 });
  s += path_('M330 146 a10 10 0 1 1 -2 14', { stroke: col('failed'), 'stroke-width': 2 });
  s += arrowHead({ x: 328, y: 160 }, (3 * Math.PI) / 4, 'failed');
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
  // The repos: three teal cards, the middle one red (a finding).
  s += repoCard(82, 30, 76, 44, 'original', { blocks: 2 });
  s += repoCard(82, 90, 76, 44, 'failed', { blocks: 2 });
  s += repoCard(82, 150, 76, 44, 'original', { blocks: 2 });
  s += flow({ x: 160, y: 112 }, { x: 184, y: 112 }, 'progress');
  // The chat opened for the finding, with a proposed fix (a purple copy of the change).
  s += windowCard(188, 62, 76, 100);
  s += bar(198, 88, 48) + bar(198, 100, 36) + chip(198, 116, 52, 'progress') + bar(198, 138, 28);
  s += flow({ x: 266, y: 112 }, { x: 288, y: 112 }, 'cancelled', { pending: true });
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
  rect(x - 13, y - 6, 16, 12, { rx: 6, stroke: col(tone), 'stroke-width': 2 }) +
  rect(x - 3, y - 6, 16, 12, { rx: 6, stroke: col(tone), 'stroke-width': 2 });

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
  // Rows review r2: an edited line is red (a threat), not amber (amber is for keys); links sized for a phone.
  const xs = [16, 96, 176, 256, 336];
  xs.forEach((x, i) => {
    s += rect(x, 52, 52, 76, {
      fill: CARD,
      stroke: col(i === 3 ? 'failed' : 'cancelled'),
      'stroke-width': SW,
    });
    // The previous line's hash, then the line's own words.
    s += chip(x + 8, 62, 30, 'done');
    s += bar(x + 8, 84, 36);
    s += i === 3 ? chip(x + 8, 96, 36, 'failed') : bar(x + 8, 98, 28);
    s += bar(x + 8, 112, 32);
  });
  // Links: intact between the first four lines, broken after the edited one.
  [82, 162, 242].forEach((x) => {
    s += chainLink(x, 90, 'done');
  });
  s += rect(310, 84, 12, 12, { rx: 6, stroke: col('failed'), 'stroke-width': 2 });
  s += rect(326, 84, 12, 12, { rx: 6, stroke: col('failed'), 'stroke-width': 2 });
  // The verify walk under the chain: a check at each good link, a stop at the broken one.
  s += path_('M16 168 H306', { stroke: col('progress'), 'stroke-width': SW });
  s += path_('M338 168 H386', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  [82, 162, 242].forEach((x) => {
    s += check(x - 7, 168, 11, 'done');
  });
  s += alertMark(322, 168, 13);
  return s;
};

/** The key lives in the config; the volume is locked on the machine; the store holds only ciphertext. */
diagrams.encryption = () => {
  let s = '';
  // Rows review r2: one path, every mark in the legend; the autostart key file is left to the words.
  // The customer's config, holding the key.
  s += windowCard(16, 56, 104, 92);
  s += bar(26, 84, 56) + keyIcon(28, 98, 44, 'partial');
  s += flow({ x: 122, y: 112 }, { x: 156, y: 112 }, 'partial', { pending: true });
  // The machine: the repo's volume, locked.
  s += machineBox(160, 40, 120, 144);
  s += repoCard(174, 78, 92, 70, 'original', { blocks: 4 });
  s += lockIcon(240, 86, 20, 'original');
  // The backup store: ciphertext only.
  s += flow({ x: 268, y: 112 }, { x: 304, y: 112 }, 'progress');
  s += store(308, 58, 76, 108, 4, 5);
  return s;
};

/** Keys and config stay on the customer side; the provider holds no key; the store gets ciphertext. */
diagrams['data-sovereignty'] = () => {
  let s = '';
  // Rows review r2: a barrier between the customer's side and the vendor, not a copy of the encryption picture.
  // The customer side: the config with the key, the machine with its locked repository.
  s += machineBox(16, 20, 178, 186);
  s += windowCard(32, 40, 146, 66);
  s += bar(42, 64, 52) + keyIcon(110, 58, 44, 'partial');
  s += repoCard(32, 124, 146, 64, 'original', { blocks: 5 });
  s += lockIcon(150, 132, 20, 'original');
  // The barrier: a tall brick wall no key path crosses.
  s += barrier(222, 16, 30, 194, 'failed');
  [73, 156].forEach((y) => {
    s += path_(`M196 ${y} H212`, {
      stroke: col('failed'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
  });
  // The vendor: a cloud with an empty key slot.
  s += cloud(270, 62, 114, 'cancelled');
  s += rect(304, 98, 46, 20, {
    rx: 6,
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  return s;
};

/** A snapshot is restored under a throwaway name, compared with the source, then marked proven. */
diagrams['backup-verification'] = () => {
  let s = '';
  // Rows review r2: every mark is in the legend; the restore arrow is blue; the match is green.
  // The source and its snapshot in the store.
  s += repoCard(16, 26, 92, 60, 'original', { blocks: 3 });
  s += vault(30, 132, 64, 'cancelled');
  // The test restore: a temporary copy.
  s += flow({ x: 96, y: 164 }, { x: 132, y: 164 }, 'progress');
  s += repoCard(136, 134, 92, 60, 'fork', { pending: true, blocks: 3 });
  // The compare: source and copy match.
  s += flow({ x: 110, y: 56 }, { x: 250, y: 104 }, 'done', { head: false });
  s += flow({ x: 230, y: 164 }, { x: 250, y: 120 }, 'done', { head: false });
  s += circle(266, 112, 18, { fill: tint('done'), stroke: col('done'), 'stroke-width': SW });
  s += path_('M257 106 H275 M257 118 H275', {
    stroke: col('done'),
    'stroke-width': 2.5,
    'stroke-linecap': 'round',
  });
  // Marked proven.
  s += flow({ x: 286, y: 112 }, { x: 314, y: 112 }, 'done');
  s += seal(348, 112, 18, 'done');
  return s;
};

/** Daily, weekly, monthly and yearly rules; what falls outside is struck and previewed; keeping less waits. */
diagrams['retention-compliance'] = () => {
  let s = '';
  // Rows review r2: five rules, as the row says (recent, daily, weekly, monthly, yearly); the delete window is
  // the third row's picture, not this one.
  const rows = [
    { y: 18, n: 8, keep: 7, gap: 4 },
    { y: 58, n: 7, keep: 6, gap: 8 },
    { y: 98, n: 6, keep: 5, gap: 12 },
    { y: 138, n: 5, keep: 4, gap: 20 },
    { y: 178, n: 3, keep: 3, gap: 40 },
  ];
  rows.forEach(({ y, n: count, keep, gap }, r) => {
    // The rule's marker: one row per rule, recent to yearly, its rung a step longer each.
    s += rect(16, y + 6, 6 + r * 5, 8, { rx: 4, fill: col('cancelled') });
    for (let i = 0; i < count; i++) {
      const x = 52 + i * (18 + gap);
      if (i < keep) {
        s += rect(x, y, 18, 20, {
          rx: 4,
          fill: tint('original', 30),
          stroke: col('original'),
          'stroke-width': SW,
        });
      } else {
        s += rect(x, y, 18, 20, { rx: 4, stroke: col('failed'), 'stroke-width': SW });
        s += strike(x - 2, y + 22, x + 20, y - 2);
      }
    }
  });
  // The preview lists the four a clean-up would drop, before it runs.
  s += flow({ x: 236, y: 110 }, { x: 270, y: 110 }, 'failed', { pending: true });
  s += windowCard(274, 44, 110, 132);
  [74, 100, 126, 152].forEach((y, i) => {
    s += chip(284, y, 30, 'failed') + bar(320, y + 2.5, [50, 40, 46, 36][i]);
  });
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
  s += drop({ x: 178, y: 73 }, { x: 290, y: 124 }, 'progress');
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
  s += flow({ x: 330, y: 58 }, { x: 342, y: 58 }, 'cancelled', { pending: true });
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
  // Rows review r2: data moving is blue, the pieces grey and locked; amber is the key alone.
  s += flow({ x: 128, y: 138 }, { x: 270, y: 138 }, 'progress');
  s += lockedPiece(156, 124, 18) + lockedPiece(190, 124, 18) + lockedPiece(224, 124, 18);
  s += rect(146, 168, 108, 8, { rx: 4, stroke: TRACK, 'stroke-width': 1 });
  s += rect(146, 168, 84, 8, { rx: 4, fill: col('progress') });
  s += rect(236, 168, 18, 8, { rx: 4, fill: col('progress') });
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
  // Rows review r2: the check alone; the chat a finding opens is the third row's picture. A match is red.
  // The schedule.
  s += clock(42, 112, 22, 'progress');
  s += path_('M42 82 A30 30 0 1 1 13 102', {
    stroke: col('progress'),
    'stroke-width': 1,
    'stroke-dasharray': '3 3',
  });
  s += flow({ x: 66, y: 112 }, { x: 92, y: 112 }, 'progress');
  // The running containers and their versions.
  s += repoCard(96, 30, 116, 164, 'original');
  const ys = [64, 112, 160];
  ys.forEach((y, i) => {
    s += rect(108, y - 7, 14, 14, { rx: 3, fill: col('original') });
    s += chip(130, y - 4.5, 66, i === 1 ? 'failed' : 'cancelled');
  });
  // The list of known exploited vulnerabilities.
  s += windowCard(276, 30, 108, 164);
  ys.forEach((y, i) => {
    s += bar(288, y - 10, 70);
    s += i === 1 ? chip(288, y + 2, 66, 'failed') : bar(288, y + 4, 50);
  });
  ys.forEach((y, i) => {
    s += path_(`M198 ${y} H272`, {
      stroke: col(i === 1 ? 'failed' : 'progress'),
      'stroke-width': SW,
      'stroke-dasharray': i === 1 ? undefined : '3 3',
    });
  });
  s += alertMark(236, 112, 11);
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
  s += flow({ x: 224, y: 112 }, { x: 250, y: 112 }, 'cancelled', { pending: true });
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
  s += flow({ x: 210, y: 132 }, { x: 240, y: 172 }, 'cancelled', { pending: true });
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
  // Rows review r2: one claim (the tool hits the copy, live untouched); what the copy reaches is row two.
  // The live app, serving, untouched.
  s += repoCard(16, 18, 150, 64, 'original', { blocks: 4 });
  s += dot(152, 32, 'done', 4);
  // The copy, sharing its blocks, inside its own network.
  s += drop({ x: 91, y: 84 }, { x: 91, y: 126 }, 'fork', { pending: true });
  s += rect(8, 122, 166, 94, {
    rx: 12,
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '3 3',
  });
  s += repoCard(18, 136, 146, 66, 'fork', { blocks: 4 });
  // The customer's own tool attacks the copy, and lists what it found.
  s += windowCard(246, 70, 138, 140);
  s += crosshair(282, 126, 18, 'failed');
  s +=
    bar(312, 100, 56) +
    chip(312, 118, 52, 'failed') +
    chip(312, 136, 44, 'failed') +
    bar(312, 158, 48);
  s += bar(262, 184, 100);
  s += flowBack({ x: 244, y: 150 }, { x: 170, y: 158 }, 'failed');
  s += flowBack({ x: 244, y: 178 }, { x: 170, y: 186 }, 'failed');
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
  s += rect(219, 53, 26, 26, { rx: 6, stroke: col('done'), 'stroke-width': 2 });
  // Back as a new copy, checked, then live again.
  s += drop({ x: 232, y: 96 }, { x: 196, y: 128 }, 'progress');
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
  // Rows review r2: one claim, the undoable delete window; create-only is rapid-recovery's row. Waiting is grey.
  // The backup in the store.
  s += store(16, 40, 96, 120, 4, 6);
  // A delete request reaches it, and waits.
  s += windowCard(16, 176, 96, 40);
  s += bin(30, 198, 'failed') + bar(52, 198, 46);
  s += path_('M114 196 H136', { stroke: col('cancelled'), 'stroke-width': SW });
  s += clock(156, 196, 18, 'cancelled');
  // The window: seven days, one mark each.
  s += path_('M176 196 H330', {
    stroke: col('cancelled'),
    'stroke-width': 2,
    'stroke-dasharray': '5 4',
  });
  [192, 214, 236, 258, 280, 302, 324].forEach((x) => {
    s += circle(x, 196, 4.5, { fill: col('cancelled') });
  });
  // Only after the window is the backup gone.
  s += ghost(344, 178, 36, 36);
  // Undone inside the window: the backup stays in the store.
  s += path_('M236 186 C236 96,176 92,120 96', { stroke: col('done'), 'stroke-width': 2.5 });
  s += arrowHead({ x: 116, y: 96 }, Math.PI, 'done');
  s += circle(236, 120, 14, { fill: tint('done', 22), stroke: col('done'), 'stroke-width': SW });
  s += check(229, 120, 10, 'done');
  return s;
};

/** A copy takes new disk only for its changes; deleting it gives that space back; a stopped copy keeps its disk. */
diagrams['infrastructure-costs'] = () => {
  let s = '';
  // Rows review r2: one claim (a copy adds only its changes); stopping and deleting are the next rows'.
  // The original and its blocks.
  s += repoCard(16, 58, 116, 64, 'original', { blocks: 4 });
  // Three copies off it, each with its own small change.
  const ys = [14, 76, 138];
  ys.forEach((y) => {
    s += path_(`M134 90 C170 90,160 ${y + 24},188 ${y + 24}`, {
      stroke: col('fork'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
    s += repoCard(192, y, 136, 48, 'fork', { blocks: 3 });
    s += rect(300, y + 24, 16, 12, { rx: 3, fill: col('fork') });
  });
  // The disk: the original's blocks once, then each copy's own change.
  s += rect(16, 204, 368, 12, { rx: 4, stroke: TRACK, 'stroke-width': 1 });
  s += rect(16, 204, 236, 12, {
    rx: 4,
    fill: tint('original', 40),
    stroke: col('original'),
    'stroke-width': 1,
  });
  [256, 282, 308].forEach((x) => {
    s += rect(x, 204, 22, 12, { rx: 3, fill: col('fork') });
  });
  return s;
};

/** A move to another provider: the bulk copy runs while the app serves, then a short stop for the last changes. */
diagrams['vendor-lock-in'] = () => {
  let s = '';
  // Rows review r2: the provider move's one owner picture. The one command as a prompt glyph; the stop as a
  // labelled gap in the serving line (the legend names it: 20.5 s, tutorial-live-migration.cast).
  // The one command.
  s += windowCard(142, 6, 116, 42);
  s += path_('M154 30 L161 35 L154 40', { stroke: col('progress'), 'stroke-width': 2 });
  s += rect(168, 32, 72, 7, { rx: 3.5, fill: col('progress') });
  // Provider A and provider B, the same repository at both ends.
  s += machineBox(16, 56, 124, 100);
  s += repoCard(28, 82, 100, 58, 'original', { blocks: 4 });
  s += machineBox(260, 56, 124, 100);
  s += repoCard(272, 82, 100, 58, 'original', { pending: true, blocks: 4 });
  // The bulk copy while it serves.
  s += flow({ x: 142, y: 111 }, { x: 266, y: 111 }, 'progress');
  s += cells(170, 105, 4, 1, 'progress', { size: 8, gap: 14 });
  s += drop({ x: 200, y: 50 }, { x: 200, y: 98 }, 'progress', { head: false });
  // Time: serving on A through the bulk copy, the gap of the stop, then serving on B.
  s += rect(16, 178, 268, 12, { rx: 6, fill: col('original') });
  s += rect(290, 172, 50, 24, {
    rx: 6,
    stroke: col('cancelled'),
    'stroke-width': 2,
    'stroke-dasharray': '4 3',
  });
  s += rect(346, 178, 38, 12, { rx: 6, fill: col('original') });
  s += rect(60, 204, 224, 7, { rx: 3.5, fill: col('progress') });
  s += rect(296, 204, 38, 7, { rx: 3.5, fill: col('progress') });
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
  s += flow({ x: 134, y: 163 }, { x: 196, y: 112 }, 'progress');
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

// ---- parts for the showcase rows (solution-pages/rows.ts) -------------------------------------

/** A tinted step box with a status mark in its middle. */
function stepBox(x, y, s, tone) {
  return rect(x, y, s, s, { rx: 10, fill: tint(tone), stroke: col(tone), 'stroke-width': SW });
}

/** A grey dashed cross: something not used, struck off without alarm. */
const greyCross = (x, y, r = 8) =>
  path_(`M${x - r} ${y - r} L${x + r} ${y + r} M${x + r} ${y - r} L${x - r} ${y + r}`, {
    stroke: col('cancelled'),
    'stroke-width': 2,
    'stroke-linecap': 'round',
  });

/** A door in its frame; `open` swings the leaf out. */
function door(x, y, w, h, tone, open) {
  let s = rect(x, y, w, h, { rx: 2, stroke: col(tone), 'stroke-width': SW });
  s += open
    ? path_(`M${x} ${y} L${x - w * 0.55} ${y + h * 0.12} V${y + h * 1.0} L${x} ${y + h}`, {
        fill: tint(tone, 30),
        stroke: col(tone),
        'stroke-width': SW,
        'stroke-linejoin': 'round',
      })
    : rect(x + 2, y + 2, w - 4, h - 4, { rx: 1, fill: tint(tone, 30) });
  return s;
}

/** A low brick wall in front of something. */
function wall(x, y, w, h, tone) {
  let s = rect(x, y, w, h, { rx: 2, fill: tint(tone, 40), stroke: col(tone), 'stroke-width': SW });
  s += path_(
    `M${x} ${y + h / 2} H${x + w} M${x + w / 3} ${y} V${y + h / 2} M${x + (2 * w) / 3} ${y} V${y + h / 2} M${x + w / 2} ${y + h / 2} V${y + h}`,
    { stroke: col(tone), 'stroke-width': 1 }
  );
  return s;
}

/** A tall brick wall: a barrier nothing crosses. */
function barrier(x, y, w, h, tone) {
  const s = rect(x, y, w, h, {
    rx: 3,
    fill: tint(tone, 22),
    stroke: col(tone),
    'stroke-width': SW,
  });
  const course = 16;
  let d = '';
  for (let i = 1; i * course < h; i++) d += `M${x} ${y + i * course} H${x + w} `;
  for (let i = 0; i * course < h; i++) {
    const vx = x + (i % 2 ? w / 3 : (2 * w) / 3);
    d += `M${n(vx)} ${y + i * course} V${Math.min(y + (i + 1) * course, y + h)} `;
  }
  return s + path_(d.trim(), { stroke: col(tone), 'stroke-width': 1 });
}

/** A magnifier: a read-only look. */
const magnifier = (cx, cy, r, tone) =>
  circle(cx, cy, r, { fill: tint(tone), stroke: col(tone), 'stroke-width': SW }) +
  path_(`M${n(cx + r * 0.72)} ${n(cy + r * 0.72)} L${n(cx + r * 1.5)} ${n(cy + r * 1.5)}`, {
    stroke: col(tone),
    'stroke-width': 3,
    'stroke-linecap': 'round',
  });

/** A pen with a stroke through it: nothing is written. */
const noWrite = (x, y, tone) =>
  path_(
    `M${x} ${y + 14} L${x + 3} ${y + 7} L${x + 11} ${y - 1} L${x + 15} ${y + 3} L${x + 7} ${y + 11} Z`,
    {
      stroke: col(tone),
      'stroke-width': SW,
      'stroke-linejoin': 'round',
    }
  ) +
  path_(`M${x - 2} ${y - 2} L${x + 17} ${y + 17}`, {
    stroke: col(tone),
    'stroke-width': 2,
    'stroke-linecap': 'round',
  });

/** A seal: a ringed badge with a check, a signature. */
const seal = (cx, cy, r, tone) =>
  circle(cx, cy, r, { fill: tint(tone, 22), stroke: col(tone), 'stroke-width': SW }) +
  circle(cx, cy, r + 3.5, { stroke: col(tone), 'stroke-width': 1, 'stroke-dasharray': '2 2' }) +
  check(cx - r * 0.5, cy, r * 0.8, tone);

/** A bin: something deleted later. */
const bin = (x, y, tone, o = {}) =>
  g(
    path_(`M${x} ${y} H${x + 14} M${x + 5} ${y} V${y - 2} H${x + 9} V${y}`) +
      path_(`M${x + 1.5} ${y + 2} L${x + 2.5} ${y + 15} H${x + 11.5} L${x + 12.5} ${y + 2}`),
    { stroke: col(tone), 'stroke-width': SW, 'stroke-linecap': 'round', ...o }
  );

/** An envelope. */
const envelope = (x, y, w, h, tone) =>
  rect(x, y, w, h, { rx: 3, fill: tint(tone), stroke: col(tone), 'stroke-width': SW }) +
  path_(`M${x + 2} ${y + 2} L${x + w / 2} ${y + h * 0.55} L${x + w - 2} ${y + 2}`, {
    stroke: col(tone),
    'stroke-width': SW,
    'stroke-linejoin': 'round',
  });

/** A calendar page: a day, a daily digest. */
const calendar = (x, y, s, tone) =>
  rect(x, y, s, s, { rx: 3, fill: CARD, stroke: col(tone), 'stroke-width': SW }) +
  rect(x, y, s, s * 0.28, { rx: 3, fill: col(tone) }) +
  [0, 1, 2]
    .map((i) => circle(x + s * (0.25 + i * 0.25), y + s * 0.62, 1.4, { fill: col(tone) }))
    .join('');

/** A server rack: two stacked units with status dots. */
const rack = (x, y, w, tone) =>
  [0, 1]
    .map(
      (i) =>
        rect(x, y + i * 16, w, 12, {
          rx: 3,
          fill: tint(tone),
          stroke: col(tone),
          'stroke-width': SW,
        }) +
        circle(x + w - 8, y + i * 16 + 6, 2, { fill: col(tone) }) +
        bar(x + 6, y + i * 16 + 4, w * 0.4)
    )
    .join('');

/** A cloud outline. */
const cloud = (x, y, w, tone) => {
  const h = w * 0.55;
  return path_(
    `M${n(x + w * 0.22)} ${n(y + h)} H${n(x + w * 0.8)} A${n(w * 0.2)} ${n(w * 0.2)} 0 0 0 ${n(x + w * 0.78)} ${n(y + h * 0.3)} A${n(w * 0.27)} ${n(w * 0.27)} 0 0 0 ${n(x + w * 0.27)} ${n(y + h * 0.36)} A${n(w * 0.2)} ${n(w * 0.2)} 0 0 0 ${n(x + w * 0.22)} ${n(y + h)} Z`,
    { fill: tint(tone), stroke: col(tone), 'stroke-width': SW, 'stroke-linejoin': 'round' }
  );
};

// ---- the showcase rows' pictures -------------------------------------------------------------

/** What a test copy can reach: registries only by default, nothing at all, or read-only data. */
diagrams['pentest-reach'] = () => {
  let s = '';
  // Rows review r2: one copy and its reach choices, picked like radio buttons: registries only (the default),
  // nothing at all, or a read-only copy whose data the attack cannot change.
  s += rect(8, 54, 150, 116, {
    rx: 12,
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '3 3',
  });
  s += repoCard(20, 72, 126, 80, 'fork', { blocks: 4 });
  const ys = [40, 112, 184];
  ys.forEach((y, i) => {
    s += path_(`M160 112 C190 112,180 ${y},206 ${y}`, {
      stroke: col('cancelled'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
    // The choice: a radio dot, the default filled.
    s += circle(218, y, 8, { stroke: col('cancelled'), 'stroke-width': SW });
    if (i === 0) s += circle(218, y, 4, { fill: col('cancelled') });
  });
  // Registries only: the way reaches the registry.
  s += path_('M230 40 H284', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += arrowHead({ x: 290, y: 40 }, 0, 'cancelled');
  s += rect(294, 14, 90, 52, { fill: CARD, stroke: col('cancelled'), 'stroke-width': SW });
  s += cells(306, 26, 5, 2, 'cancelled', { size: 10, gap: 5 });
  // Nothing at all: stopped at the edge.
  s += path_('M230 112 H262', {
    stroke: col('failed'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += stop(270, 112, 26);
  // Read-only: the data cannot be written.
  s += rect(294, 160, 90, 48, { fill: CARD, stroke: col('cancelled'), 'stroke-width': SW });
  s += cells(304, 172, 3, 2, 'fork', { size: 10, gap: 4 });
  s += noWrite(350, 174, 'cancelled');
  s += path_('M230 184 H288', { stroke: col('cancelled'), 'stroke-width': SW });
  return s;
};

/** A signed advisory is verified, then a read-only probe looks at a container's versions, settings, exposure. */
diagrams['advisory-probe'] = () => {
  let s = '';
  // The advisory with its signature.
  s += windowCard(16, 56, 96, 112);
  s += bar(26, 82, 60) + bar(26, 96, 44) + bar(26, 110, 52);
  s += seal(88, 142, 10, 'progress');
  // The signature check opens.
  s += flow({ x: 114, y: 112 }, { x: 144, y: 112 }, 'progress');
  s += gate(148, 84, 56, 'done');
  s += check(146, 70, 12, 'done');
  s += flow({ x: 160, y: 112 }, { x: 196, y: 112 }, 'done');
  // The running container: versions (a stack), settings (sliders), exposure (a door).
  s += repoCard(200, 30, 184, 166, 'original');
  // Versions.
  [0, 1, 2].forEach((i) => {
    s += rect(222, 62 + i * 10, 36, 7, {
      rx: 2,
      fill: tint('original', 40),
      stroke: col('original'),
      'stroke-width': 1,
    });
  });
  // Settings.
  [0, 1].forEach((i) => {
    s += path_(`M274 ${68 + i * 14} H318`, { stroke: col('original'), 'stroke-width': SW });
    s += circle(i ? 306 : 286, 68 + i * 14, 4, {
      fill: CARD,
      stroke: col('original'),
      'stroke-width': SW,
    });
  });
  // Exposure.
  s += door(344, 58, 22, 30, 'original', true);
  // The probe passes over them; it writes nothing.
  s += path_('M222 118 H366', {
    stroke: col('cancelled'),
    'stroke-width': 1,
    'stroke-dasharray': '3 3',
  });
  s += magnifier(292, 146, 16, 'cancelled');
  s += noWrite(340, 150, 'cancelled');
  return s;
};

/** One advisory compared with four containers: exposed, vulnerable but unreachable, unaffected, unknown. */
diagrams['exposure-verdicts'] = () => {
  let s = '';
  s += windowCard(150, 12, 100, 60);
  s += bar(160, 38, 64) + bar(160, 52, 44) + seal(234, 54, 6, 'progress');
  const xs = [16, 112, 208, 304];
  // Rows review r2: no amber (keys only); the unreachable one is a red door behind a grey wall.
  const tones = ['failed', 'cancelled', 'done', 'cancelled'];
  xs.forEach((x, i) => {
    s += drop({ x: 200, y: 74 }, { x: x + 40, y: 116 }, 'progress', { pending: true });
    s += repoCard(x, 120, 80, 88, tones[i]);
  });
  // Exposed: an open door.
  s += door(62, 142, 22, 34, 'failed', true);
  // Vulnerable but unreachable: the door behind a wall.
  s += door(141, 138, 22, 34, 'failed', false) + wall(130, 160, 44, 22, 'cancelled');
  // Unaffected.
  s += check(234, 166, 22, 'done');
  // Unknown: could not be read.
  s += circle(344, 164, 18, {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  [-7, 0, 7].forEach((d) => {
    s += circle(344 + d, 164, 2, { fill: col('cancelled') });
  });
  return s;
};

/** A pipeline: enroll, fork, test; the test fails, the cleanup step still runs and the copy is deleted. */
diagrams['pipeline-always-cleanup'] = () => {
  let s = '';
  const xs = [16, 98, 180, 262];
  const tones = ['done', 'done', 'failed', 'done'];
  xs.forEach((x, i) => {
    s += stepBox(x, 92, 56, tones[i]);
    s += bar(x + 12, 132, 32);
    s += i === 2 ? cross(x + 28, 114, 8) : check(x + 19, 114, 12, 'done');
    if (i < 2) s += flow({ x: x + 58, y: 120 }, { x: x + 94, y: 120 }, 'done');
  });
  // The copy the fork step made, below it.
  s += path_('M126 150 V172', {
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += repoCard(100, 174, 52, 34, 'fork', { blocks: 2 });
  // The failed test does not stop the cleanup: it always runs.
  s += path_('M208 90 C208 52,290 52,290 86', {
    stroke: col('progress'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += arrowHead({ x: 290, y: 88 }, Math.PI / 2, 'progress');
  s += rect(256, 86, 68, 68, { rx: 14, stroke: col('progress'), 'stroke-width': 2 });
  // The copy is deleted.
  s += flow({ x: 326, y: 120 }, { x: 344, y: 120 }, 'cancelled');
  s += ghost(348, 103, 36, 34);
  s += path_('M154 191 C250 191,300 160,366 140', {
    stroke: col('cancelled'),
    'stroke-width': 1,
    'stroke-dasharray': '2 3',
  });
  return s;
};

/** The attacked copy stays as it was, with its hold; a snapshot comes back beside it as a new, checked copy. */
diagrams['rapid-recovery-evidence'] = () => {
  let s = '';
  // Rows review r2: the kept copy is under investigation (a magnifier and a hold tag), not quarantined; the
  // restore arrow is blue.
  s += machineBox(16, 14, 368, 126);
  // The attacked copy, kept as it was, held for a look.
  s += repoCard(30, 42, 156, 82, 'failed', { blocks: 4 });
  s += alertMark(172, 48, 10);
  s += magnifier(84, 76, 18, 'cancelled');
  s += path_('M132 60 H160 L170 72 L160 84 H132 Z', {
    fill: tint('cancelled', 30),
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-linejoin': 'round',
  });
  s += circle(140, 72, 3, { fill: CARD, stroke: col('cancelled'), 'stroke-width': 1.5 });
  s += pauseMark(148, 66, 'cancelled');
  // The new copy, each service checked.
  s += repoCard(214, 42, 156, 82, 'fork');
  s +=
    healthRow(228, 62, 80, 'fork') +
    healthRow(228, 82, 64, 'fork') +
    healthRow(228, 102, 72, 'fork');
  // The encrypted store; only the new copy gets the snapshot.
  s += store(150, 156, 100, 56, 7, 2);
  s += rect(194.5, 182, 11, 11, { rx: 3, stroke: col('progress'), 'stroke-width': 2 });
  s += drop({ x: 200, y: 154 }, { x: 292, y: 128 }, 'progress');
  return s;
};

/** A snapshot comes back as a new copy beside the broken repository, or on a second machine. */
diagrams['instant-recovery-targets'] = () => {
  let s = '';
  s += store(150, 8, 100, 62, 7, 2);
  s += rect(194.5, 34, 11, 11, { rx: 3, stroke: col('progress'), 'stroke-width': 2 });
  // The first machine: the broken repository stays, the new copy beside it.
  s += machineBox(16, 92, 224, 120);
  s += repoCard(28, 120, 96, 76, 'failed', { blocks: 3 });
  s += alertMark(120, 122, 9);
  s += bin(102, 176, 'cancelled', { opacity: 0.6 });
  s += repoCard(134, 120, 94, 76, 'fork', { blocks: 3 });
  s += dot(216, 132, 'done');
  // The second machine: the same restore lands here instead.
  s += machineBox(262, 92, 122, 120);
  s += repoCard(276, 120, 94, 76, 'fork', { pending: true, blocks: 3 });
  s += drop({ x: 190, y: 72 }, { x: 181, y: 116 }, 'progress');
  s += drop({ x: 214, y: 72 }, { x: 323, y: 116 }, 'progress', { pending: true });
  return s;
};

/** A clean-up strikes the snapshots past the rules; the newest verified and newest proven stay. */
diagrams['retention-newest-kept'] = () => {
  let s = '';
  // Rows review r2: the checked snapshots sit inside the clean-up's reach and are kept anyway; the newer ones
  // the rules keep are not checked yet. Verified (a check) and proven (a seal) are both green: passed.
  s += path_('M16 120 H384', { stroke: TRACK, 'stroke-width': 1.5 });
  const xs = [32, 66, 100, 134, 168, 202, 252, 288, 324, 360];
  // The clean-up's reach: the six oldest.
  s += path_('M18 84 V74 H220 V84', {
    stroke: col('failed'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  const verified = 4;
  const proven = 1;
  xs.forEach((x, i) => {
    if (i < 6 && i !== verified && i !== proven) {
      s += rect(x - 11, 109, 22, 22, { rx: 4, stroke: col('failed'), 'stroke-width': SW });
      s += strike(x - 13, 133, x + 13, 107);
    } else if (i < 6) {
      s += rect(x - 11, 109, 22, 22, {
        rx: 4,
        fill: tint('done', 30),
        stroke: col('done'),
        'stroke-width': SW,
      });
      s += rect(x - 17, 103, 34, 34, { rx: 8, stroke: col('done'), 'stroke-width': 2.5 });
    } else {
      s += rect(x - 11, 109, 22, 22, {
        rx: 4,
        fill: tint('original', 30),
        stroke: col('original'),
        'stroke-width': SW,
      });
    }
  });
  // Their marks: the newest verified a check, the newest proven a seal.
  s += circle(xs[verified], 172, 13, {
    fill: tint('done', 22),
    stroke: col('done'),
    'stroke-width': SW,
  });
  s += check(xs[verified] - 6, 172, 10, 'done');
  s += seal(xs[proven], 172, 12, 'done');
  // The rules keep the newest four.
  s += path_('M236 84 V74 H380 V84', { stroke: col('original'), 'stroke-width': SW });
  return s;
};

/** A rule that keeps fewer: the snapshots outside it wait the delete window, undoable, then go. */
diagrams['retention-rule-change'] = () => {
  let s = '';
  // Rows review r2: waiting is grey; amber is for keys.
  // The rule: six monthly cells become three.
  s += windowCard(16, 40, 116, 104);
  s += cells(28, 66, 6, 1, 'cancelled', { size: 12, gap: 4, opacity: 0.5 });
  s += drop({ x: 74, y: 82 }, { x: 74, y: 104 }, 'progress');
  s += cells(28, 108, 3, 1, 'progress', { size: 12, gap: 4 });
  s += ghost(76, 108, 44, 12);
  s += flow({ x: 134, y: 92 }, { x: 160, y: 92 }, 'cancelled', { pending: true });
  // The three outside it wait the delete window, and can be brought back inside it.
  [176, 204, 232].forEach((x) => {
    s += snap(x, 92, 'cancelled', { 'stroke-dasharray': '3 2', 'stroke-width': SW });
  });
  s += clock(204, 140, 16, 'cancelled');
  s += path_('M232 70 C232 46,176 46,176 66', { stroke: col('done'), 'stroke-width': SW });
  s += arrowHead({ x: 176, y: 70 }, Math.PI / 2, 'done');
  // After the window, gone.
  s += flow({ x: 248, y: 92 }, { x: 290, y: 92 }, 'cancelled', { pending: true });
  [306, 334, 362].forEach((x) => {
    s += ghost(x - 9, 83, 18, 18);
  });
  // The timeline under the three steps.
  s += path_('M16 192 H384', { stroke: TRACK, 'stroke-width': 1.5 });
  s += dot(74, 192, 'progress', 5);
  s += path_('M160 192 H250', {
    stroke: col('cancelled'),
    'stroke-width': 3,
    'stroke-dasharray': '4 3',
  });
  s += dot(334, 192, 'cancelled', 5);
  return s;
};

/** Three checks: a few random cells each run, one repository in full each day, a test restore on demand. */
diagrams['backup-check-cadence'] = () => {
  let s = '';
  s += path_('M16 76 H384 M16 150 H384', { stroke: TRACK, 'stroke-width': 1 });
  // Every run: a few random cells of the upload, ticked.
  s += dot(30, 22, 'progress', 3) + dot(42, 22, 'progress', 3) + dot(54, 22, 'progress', 3);
  s += cells(80, 16, 16, 3, 'cancelled', { size: 10, gap: 4, opacity: 0.45 });
  [
    [2, 0],
    [9, 1],
    [13, 2],
  ].forEach(([c, r]) => {
    const x = 80 + c * 14;
    const y = 16 + r * 14;
    s += rect(x - 1, y - 1, 12, 12, { rx: 3, fill: col('progress') });
  });
  s += check(320, 38, 14, 'progress');
  // Daily: one repository in full, then the next.
  s += clock(42, 113, 14, 'done');
  [80, 156, 232, 308].forEach((x, i) => {
    s += repoCard(x, 92, 64, 42, i === 1 ? 'done' : 'original', { blocks: 3 });
  });
  s += check(200, 108, 12, 'done');
  s += path_('M196 90 C214 76,250 76,262 88', { stroke: col('progress'), 'stroke-width': SW });
  s += arrowHead({ x: 264, y: 90 }, Math.PI / 4, 'progress');
  // On demand: a throwaway copy compared with the source.
  s += person(42, 178, 'cancelled');
  s += repoCard(80, 166, 96, 46, 'original', { blocks: 3 });
  s += path_('M178 189 H214 M250 189 H284', { stroke: col('progress'), 'stroke-width': SW });
  s += circle(232, 189, 16, {
    fill: tint('progress'),
    stroke: col('progress'),
    'stroke-width': SW,
  });
  s += path_('M224 184 H240 M224 194 H240', {
    stroke: col('progress'),
    'stroke-width': 2,
    'stroke-linecap': 'round',
  });
  s += repoCard(288, 166, 96, 46, 'fork', { pending: true, blocks: 3 });
  return s;
};

/** A failed backup or check: a daily digest email, and a health check that exits non-zero for scripts. */
diagrams['backup-failure-alert'] = () => {
  let s = '';
  s += repoCard(16, 84, 88, 58, 'failed', { blocks: 3 });
  s += alertMark(98, 88, 10);
  // Upper path: the daily digest to the account.
  s += flow({ x: 106, y: 104 }, { x: 150, y: 50 }, 'progress');
  s += envelope(154, 32, 50, 36, 'progress') + calendar(194, 20, 20, 'progress');
  s += flow({ x: 216, y: 50 }, { x: 270, y: 50 }, 'progress');
  s += windowCard(274, 14, 110, 76);
  s += person(306, 50, 'progress') + bar(326, 46, 44) + bar(326, 58, 30);
  // Lower path: the machine's health check exits non-zero, and a script stops.
  s += flow({ x: 106, y: 124 }, { x: 140, y: 172 }, 'failed');
  s += machineBox(144, 136, 72, 72);
  s += pulse(180, 178, 15, 'failed');
  s += flow({ x: 218, y: 172 }, { x: 236, y: 172 }, 'failed');
  s += rect(240, 162, 34, 20, {
    rx: 10,
    fill: tint('failed', 30),
    stroke: col('failed'),
    'stroke-width': SW,
  });
  s += rect(250, 170, 14, 4, { rx: 2, fill: col('failed') });
  s += flow({ x: 276, y: 172 }, { x: 292, y: 172 }, 'failed', { head: false });
  s += windowCard(296, 130, 88, 82);
  s += bar(306, 156, 56) + bar(306, 170, 40);
  s += stop(296, 172, 22);
  s += bar(306, 186, 48, { opacity: 0.15 }) + bar(306, 198, 30, { opacity: 0.15 });
  return s;
};

/** Only the changed cells leave for a store on another site, locked; the rest stay. */
diagrams['changed-cells-offsite'] = () => {
  let s = '';
  // Rows review r2: the store at site B outlives site A. Before the loss, only changed pieces went across.
  // Site A, lost.
  s += machineBox(16, 26, 150, 150);
  s += repoCard(30, 58, 122, 84, 'failed', { pending: true, blocks: 4 });
  s += alertMark(150, 34, 16);
  // Earlier, only the changed pieces went across.
  s += flow({ x: 168, y: 100 }, { x: 226, y: 100 }, 'progress', { pending: true });
  s += rect(178, 92, 12, 12, { rx: 3, fill: col('progress') });
  s += rect(198, 92, 12, 12, { rx: 3, fill: col('progress') });
  // Site B: a region tile with the store, still there.
  s += rect(230, 14, 154, 196, {
    rx: 14,
    fill: tint('done', 8),
    stroke: col('done'),
    'stroke-width': SW,
  });
  s += store(254, 40, 106, 124, 6, 6);
  s += circle(307, 186, 13, { fill: tint('done', 22), stroke: col('done'), 'stroke-width': SW });
  s += check(300, 186, 10, 'done');
  return s;
};

/**
 * A repository is a LUKS image on btrfs: standard Linux tools open it with the key from the config, first the
 * unlock (cryptsetup, an opening lock), then the mount (a disk joined to a folder), then the files are there.
 */
diagrams['open-formats'] = () => {
  let s = '';
  // The image on the customer's filesystem.
  s += rect(16, 44, 104, 62, {
    fill: tint('cancelled'),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  s += lockIcon(54, 56, 28, 'cancelled');
  s += rect(16, 114, 104, 62, { fill: CARD, stroke: col('original'), 'stroke-width': SW });
  s += cells(26, 124, 8, 4, 'original', { size: 8, gap: 3.6, opacity: 0.6 });
  // The key from the config.
  s += keyIcon(142, 18, 40, 'partial');
  s += drop({ x: 162, y: 48 }, { x: 162, y: 82 }, 'partial', { pending: true });
  // Tool one: unlock.
  s += flow({ x: 122, y: 108 }, { x: 136, y: 108 }, 'progress');
  s += stepBox(138, 84, 48, 'progress') + openLock(148, 90, 28, 'progress');
  // Tool two: mount.
  s += flow({ x: 188, y: 108 }, { x: 214, y: 108 }, 'progress');
  s += stepBox(218, 84, 48, 'progress');
  s += rect(228, 94, 28, 12, { rx: 3, stroke: col('progress'), 'stroke-width': SW });
  s += circle(250, 100, 1.8, { fill: col('progress') });
  s += path_('M242 108 V122 M236 116 L242 122 L248 116', {
    stroke: col('progress'),
    'stroke-width': SW,
  });
  // The files, readable.
  s += flow({ x: 268, y: 108 }, { x: 294, y: 108 }, 'original');
  s += folder(298, 66, 86, 86, 'original');
  s += bar(312, 98, 56) + bar(312, 112, 44) + bar(312, 126, 50);
  return s;
};

/** Three rdc commands, a change, a refusal and a secret reveal, each a line in one log; filters below. */
diagrams['audit-events'] = () => {
  let s = '';
  s += windowCard(16, 34, 132, 148);
  const ys = [66, 106, 146];
  // Rows review r2: a refusal is red; a secret reveal is amber (a secret).
  const tones = ['progress', 'failed', 'partial'];
  ys.forEach((y, i) => {
    s += rect(26, y - 4.5, 50, 9, {
      rx: 4.5,
      fill: tint(tones[i], 22),
      stroke: col(tones[i]),
      'stroke-width': 1,
    });
    s += bar(82, y - 2, 52);
    s += flow({ x: 150, y }, { x: 208, y: 52 + i * 32 }, tones[i]);
  });
  // The log: on by default.
  s += windowCard(212, 14, 172, 140);
  s += chip(350, 22, 26, 'done') + dot(368, 26.5, 'done', 2.5);
  [52, 84, 116].forEach((y, i) => {
    s += rect(222, y - 7, 14, 14, {
      rx: 3,
      fill: i === 2 ? CARD : col(tones[i]),
      stroke: col(tones[i]),
      'stroke-width': 1.5,
    });
    s += bar(244, y - 4, 96) + bar(244, y + 3, 64);
  });
  // The filters: time, path, actor.
  s += rect(212, 166, 172, 40, {
    stroke: col('cancelled'),
    'stroke-width': 1,
    'stroke-dasharray': '3 3',
  });
  s += chip(222, 181.5, 44, 'cancelled') + clock(236, 186, 3.5, 'cancelled');
  s +=
    chip(276, 181.5, 44, 'cancelled') +
    rect(286, 183, 8, 6, { rx: 1, stroke: col('cancelled'), 'stroke-width': 1 });
  s +=
    chip(330, 181.5, 44, 'cancelled') +
    circle(344, 185, 2.5, { stroke: col('cancelled'), 'stroke-width': 1 });
  return s;
};

/** One terminal reaches local servers, an EU cloud, or both, over SSH; one setup command each. */
diagrams['server-choice'] = () => {
  let s = '';
  // Rows review r2: two region tiles, shapes not text: local servers under a roof, an EU cloud region marked by
  // a ring of twelve stars (dots). The legend names them.
  s += windowCard(16, 72, 104, 82);
  s += rect(26, 102, 58, 9, {
    rx: 4.5,
    fill: tint('progress', 22),
    stroke: col('progress'),
    'stroke-width': 1,
  });
  s += bar(26, 122, 70) + bar(26, 136, 46);
  // Local servers: a tile with a roof.
  s += rect(170, 14, 214, 90, {
    rx: 14,
    fill: tint('original', 8),
    stroke: col('original'),
    'stroke-width': SW,
  });
  s += path_('M184 52 L208 30 L232 52 M190 48 V86 H226 V48', {
    stroke: col('original'),
    'stroke-width': 2,
    'stroke-linejoin': 'round',
  });
  s += rack(250, 34, 54, 'original') + rack(314, 34, 54, 'original');
  // An EU cloud region: a tile with the ring of stars.
  s += rect(170, 122, 214, 90, {
    rx: 14,
    fill: tint('cancelled', 10),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    s += circle(208 + Math.cos(a) * 22, 167 + Math.sin(a) * 22, 3, { fill: col('cancelled') });
  }
  s += cloud(254, 140, 112, 'cancelled');
  // One terminal reaches either, or both.
  s += flow({ x: 122, y: 106 }, { x: 166, y: 59 }, 'progress', { pending: true });
  s += flow({ x: 122, y: 120 }, { x: 166, y: 167 }, 'progress', { pending: true });
  return s;
};

/** Each repository has its own key in the config; a fork shares its parent's. */
diagrams['repo-keys'] = () => {
  let s = '';
  // Rows review r2: three repositories, three keys; the fork hangs under its parent and uses its key.
  s += windowCard(16, 12, 368, 72);
  const xs = [16, 146, 276];
  xs.forEach((x) => {
    s += keyIcon(x + 34, 34, 42, 'partial');
    s += repoCard(x, 112, 108, 62, 'original', { blocks: 3 });
    s += lockIcon(x + 80, 120, 18, 'original');
    s += drop({ x: x + 54, y: 76 }, { x: x + 54, y: 108 }, 'partial', { pending: true });
  });
  // The fork of the first repository: same key.
  s += path_('M40 176 V196 H62', {
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += repoCard(66, 184, 72, 30, 'fork', { pending: true });
  s += lockIcon(112, 190, 16, 'fork');
  return s;
};

/** A row of commits: the last good one ringed, a later one broken; a new copy checked out from the good one. */
diagrams['devops-checkout'] = () => {
  let s = '';
  // The original keeps serving.
  s += repoCard(16, 14, 150, 56, 'original', { blocks: 4 });
  s += dot(154, 26, 'done');
  s += path_('M60 72 V104 C60 112,66 116,76 116', {
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  // The copy's commits.
  s += path_('M80 116 H330', { stroke: TRACK, 'stroke-width': 1.5 });
  const xs = [96, 152, 208, 264, 320];
  xs.forEach((x, i) => {
    const tone = i === 4 ? 'failed' : 'cancelled';
    s += circle(x, 116, 7, { fill: tint(tone, 40), stroke: col(tone), 'stroke-width': SW });
  });
  s += cross(320, 116, 3.5);
  s += circle(264, 116, 13, { stroke: col('done'), 'stroke-width': 2 });
  // Checked out as a new copy.
  s += drop({ x: 264, y: 131 }, { x: 300, y: 152 }, 'fork');
  s += repoCard(232, 156, 152, 54, 'fork', { pending: true, blocks: 3 });
  s += check(350, 180, 12, 'done');
  return s;
};

/** An agent asks the MCP server for its tools, gets typed tools back, calls one, gets one JSON reply. */
diagrams['agent-mcp-tools'] = () => {
  let s = '';
  // Rows review r2: plain steps, left to right: the agent asks for the list, gets the tools, calls one.
  // The agent.
  s += repoCard(16, 82, 68, 60, 'progress');
  s += progressTrack(26, 104, 48, 0.7) + progressTrack(26, 120, 48, 0.4);
  // One: list the tools.
  s += flow({ x: 86, y: 100 }, { x: 116, y: 60 }, 'progress');
  s += windowCard(120, 14, 116, 148);
  [50, 76, 102, 128].forEach((y, i) => {
    s += chip(132, y - 4.5, 92, i === 2 ? 'progress' : 'cancelled');
  });
  // Two: call one by name.
  s += rect(126, 92, 104, 20, { rx: 10, stroke: col('progress'), 'stroke-width': 2 });
  s += flow({ x: 238, y: 102 }, { x: 270, y: 102 }, 'progress');
  // The tool runs and one reply comes back.
  s += stepBox(274, 74, 56, 'progress') + gear(302, 102, 13, 'progress');
  s += flow({ x: 332, y: 102 }, { x: 354, y: 132 }, 'progress', { head: false });
  s += path_('M354 132 V176 H50 V150', { stroke: col('original'), 'stroke-width': SW });
  s += arrowHead({ x: 50, y: 146 }, -Math.PI / 2, 'original');
  s += rect(150, 164, 120, 24, {
    rx: 5,
    fill: tint('original', 22),
    stroke: col('original'),
    'stroke-width': SW,
  });
  s += bar(160, 174, 36) + bar(204, 174, 56);
  return s;
};

/** Each backup destination with its last run and result: two fresh, one stale. */
diagrams['backup-site-status'] = () => {
  let s = '';
  s += windowCard(40, 14, 320, 196);
  // The status view.
  s += path_('M184 34 C192 26,208 26,216 34 C208 42,192 42,184 34 Z', {
    stroke: col('progress'),
    'stroke-width': SW,
  });
  s += circle(200, 34, 3, { fill: col('progress') });
  [76, 124, 172].forEach((y, i) => {
    const stale = i === 2;
    s += rect(56, y - 18, 288, 36, {
      rx: 8,
      fill: stale ? tint('failed', 10) : CARD,
      stroke: col(stale ? 'failed' : 'cancelled'),
      'stroke-width': 1,
    });
    s += vault(66, y - 12, 24, 'cancelled');
    s += chip(100, y - 4.5, 60, 'cancelled') + bar(172, y - 2, 70, { opacity: stale ? 0.25 : 0.4 });
    s += stale ? clock(318, y, 11, 'failed') : check(310, y, 14, 'done');
  });
  return s;
};

/** The rdc log beside the portal's own record of sign-ins and account events. */
diagrams['portal-record'] = () => {
  let s = '';
  s += path_('M30 22 H24 V206 H30 M370 22 H376 V206 H370', {
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  // The rdc log.
  s += windowCard(40, 30, 150, 168);
  [62, 92, 122, 152].forEach((y) => {
    s += rect(50, y - 4.5, 34, 9, {
      rx: 4.5,
      fill: tint('progress', 22),
      stroke: col('progress'),
      'stroke-width': 1,
    });
    s += bar(92, y - 2, 82);
    s += chainLink(64, y + 15, 'done');
  });
  // The portal's record.
  s += windowCard(210, 30, 150, 168);
  [62, 102, 142].forEach((y, i) => {
    // Rows review r1: keys in amber, as on every other picture.
    s += i === 0 ? person(232, y - 6, 'original') : keyIcon(222, y - 9, 22, 'partial');
    s += bar(254, y - 4, 90) + bar(254, y + 4, 60);
  });
  return s;
};

/** A running cluster forked: every node image and volume cloned copy-on-write while the parent keeps serving. */
diagrams['cluster-fork'] = () => {
  let s = '';
  // Rows review r2: one node, as the row's measured single-node fork (about 85 s, docs/design/README.md).
  const node = (x, tone, pending) => {
    let c = machineBox(x, 30, 150, 140);
    c += repoCard(x + 14, 62, 122, 44, tone, { pending, blocks: 4 });
    c += rect(x + 14, 118, 122, 34, {
      rx: 8,
      fill: tint(tone, pending ? 8 : 22),
      stroke: col(tone),
      'stroke-width': SW,
      'stroke-dasharray': pending ? '5 4' : undefined,
    });
    c += cells(x + 24, 128, 9, 1, tone, { size: 9, gap: 3.6, opacity: 0.7 });
    return c;
  };
  s += node(16, 'original', false) + node(234, 'fork', true);
  // The node image and its volume, shared until either side changes them.
  [84, 135].forEach((y) => {
    s += path_(`M168 ${y} H240`, {
      stroke: col('fork'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
    s += arrowHead({ x: 244, y }, 0, 'fork');
  });
  // The parent answers its health checks the whole time.
  for (let i = 0; i < 14; i++) s += dot(26 + i * 10, 192, 'done', 3);
  s += dot(152, 46, 'done', 4);
  return s;
};

// ---- parts for the round-1 row pictures (rows review, 2026-12-14) ------------------------------

/** A database: a short cylinder. */
const dbIcon = (x, y, w, h, tone) => {
  const ry = h * 0.18;
  return g(
    path_(
      `M${x} ${y + ry} V${y + h - ry} A${w / 2} ${ry} 0 0 0 ${x + w} ${y + h - ry} V${y + ry}`,
      { fill: tint(tone) }
    ) +
      `<ellipse ${attrs({ cx: x + w / 2, cy: y + ry, rx: w / 2, ry, fill: tint(tone, 30) })}/>` +
      path_(`M${x} ${y + h / 2} A${w / 2} ${ry} 0 0 0 ${x + w} ${y + h / 2}`),
    { stroke: col(tone), 'stroke-width': SW }
  );
};

/** Settings: two slider rails with their knobs. */
const sliders = (x, y, w, tone) =>
  [0, 1]
    .map(
      (i) =>
        path_(`M${x} ${y + i * 12} H${x + w}`, { stroke: col(tone), 'stroke-width': SW }) +
        circle(x + (i ? w * 0.7 : w * 0.3), y + i * 12, 4, {
          fill: CARD,
          stroke: col(tone),
          'stroke-width': SW,
        })
    )
    .join('');

/** Containers: a row of small filled squares. */
const containers = (x, y, count, tone, size = 12) =>
  Array.from({ length: count }, (_, i) =>
    rect(x + i * (size + 5), y, size, size, { rx: 3, fill: col(tone) })
  ).join('');

/** A round plus mark: something added. */
const plusMark = (cx, cy, r, tone) =>
  circle(cx, cy, r, { fill: tint(tone, 22), stroke: col(tone), 'stroke-width': SW }) +
  path_(`M${cx - r * 0.5} ${cy} H${cx + r * 0.5} M${cx} ${cy - r * 0.5} V${cy + r * 0.5}`, {
    stroke: col(tone),
    'stroke-width': 2,
  });

/** A pencil: an overwrite. */
const pencil = (x, y, tone) =>
  path_(
    `M${x} ${y + 16} L${x + 3} ${y + 8} L${x + 12} ${y - 1} L${x + 17} ${y + 4} L${x + 8} ${y + 13} Z M${x + 9} ${y + 2} L${x + 14} ${y + 7}`,
    { stroke: col(tone), 'stroke-width': SW, 'stroke-linejoin': 'round' }
  );

/** A padlock with its shackle lifted out of the body: unlocked. */
function openLock(x, y, size, tone) {
  const bodyY = y + size * 0.45;
  const r = size * 0.24;
  const sx = x + size / 2 - r;
  const top = y + size * 0.14;
  return g(
    path_(
      `M${n(sx + 2 * r)} ${n(bodyY)} V${n(top + r)} A${n(r)} ${n(r)} 0 0 0 ${n(sx)} ${n(top + r)} V${n(top + r * 1.6)}`,
      { stroke: col(tone), 'stroke-width': SW, 'stroke-linecap': 'round' }
    ) + rect(x + size * 0.12, bodyY, size * 0.76, size * 0.55, { rx: size * 0.1, fill: col(tone) })
  );
}

/** A folder with a tab. */
const folder = (x, y, w, h, tone) =>
  path_(
    `M${x} ${y + 6} Q${x} ${y} ${x + 6} ${y} H${x + w * 0.35} L${x + w * 0.45} ${y + 8} H${x + w - 6} Q${x + w} ${y + 8} ${x + w} ${y + 14} V${y + h - 6} Q${x + w} ${y + h} ${x + w - 6} ${y + h} H${x + 6} Q${x} ${y + h} ${x} ${y + h - 6} Z`,
    { fill: tint(tone), stroke: col(tone), 'stroke-width': SW, 'stroke-linejoin': 'round' }
  );

/** A disk image file: a page with a folded corner, locked. */
const imageFile = (x, y, w, h, tone, pending = false) =>
  path_(
    `M${x} ${y + 4} Q${x} ${y} ${x + 4} ${y} H${x + w - 14} L${x + w} ${y + 14} V${y + h - 4} Q${x + w} ${y + h} ${x + w - 4} ${y + h} H${x + 4} Q${x} ${y + h} ${x} ${y + h - 4} Z M${x + w - 14} ${y} V${y + 14} H${x + w}`,
    {
      fill: tint(tone, 22),
      stroke: col(tone),
      'stroke-width': SW,
      'stroke-linejoin': 'round',
      'stroke-dasharray': pending ? '5 4' : undefined,
    }
  ) + lockIcon(x + w / 2 - 11, y + h / 2 - 8, 22, tone);

/** A gear: a conversion or setup step. */
const gear = (cx, cy, r, tone) => {
  let d = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    d += `M${n(cx + Math.cos(a) * r * 0.8)} ${n(cy + Math.sin(a) * r * 0.8)} L${n(cx + Math.cos(a) * r * 1.2)} ${n(cy + Math.sin(a) * r * 1.2)} `;
  }
  return (
    circle(cx, cy, r * 0.8, { stroke: col(tone), 'stroke-width': SW }) +
    circle(cx, cy, r * 0.3, { stroke: col(tone), 'stroke-width': SW }) +
    path_(d.trim(), { stroke: col(tone), 'stroke-width': 3, 'stroke-linecap': 'round' })
  );
};

/** A map pin: a place, a data region. */
const pin = (cx, cy, r, tone) =>
  path_(
    `M${cx} ${cy + r * 2.2} C${cx - r * 0.6} ${cy + r * 1.2},${cx - r} ${cy + r * 0.7},${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy} C${cx + r} ${cy + r * 0.7},${cx + r * 0.6} ${cy + r * 1.2},${cx} ${cy + r * 2.2} Z`,
    { fill: tint(tone, 30), stroke: col(tone), 'stroke-width': SW, 'stroke-linejoin': 'round' }
  ) + circle(cx, cy, r * 0.35, { fill: col(tone) });

/** A tick on a time axis. */
const tick = (x, y, h = 8) =>
  path_(`M${x} ${y - h / 2} V${y + h / 2}`, { stroke: col('cancelled'), 'stroke-width': SW });

/** A store piece that left the machine: a grey square with a lock on it. */
const lockedPiece = (x, y, s = 16) =>
  rect(x, y, s, s, {
    rx: 3,
    fill: tint('cancelled', 30),
    stroke: col('cancelled'),
    'stroke-width': SW,
  }) + lockIcon(x + s * 0.2, y + s * 0.14, s * 0.6, 'cancelled');

// ---- the round-1 row pictures ------------------------------------------------------------------

/**
 * A fork's timing on one axis: the data copy, the mount, then the app's own start until it serves.
 * Source: packages/www/public/assets/tutorials/tutorial-forking.cast (2 GB repo: reflink copy 64 ms,
 * mount 168 ms, about 12 s total including app start). The zoom above the axis widens the first 0.3 s.
 */
diagrams['fork-timeline'] = () => {
  let s = '';
  // The original and its copy, sharing blocks.
  s += repoCard(16, 14, 110, 50, 'original', { blocks: 4 });
  s += path_('M128 39 H160', {
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += arrowHead({ x: 166, y: 39 }, 0, 'fork');
  s += repoCard(170, 14, 110, 50, 'fork', { blocks: 4 });
  // The zoom: data copy, then mount, at their measured proportion (64 : 168).
  s += rect(30, 90, 58, 16, { rx: 4, fill: col('fork') });
  s += rect(92, 90, 152, 16, { rx: 4, fill: col('progress') });
  s += path_('M30 108 L30 146 M244 108 L50 146', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  // The whole axis: the first two steps are a sliver; the app's start is most of it.
  // Rows review r2: the slivers kept wide enough to see on a phone; the app's start is a running step (blue,
  // dashed), not amber (amber is for keys).
  s += rect(30, 148, 320, 18, { rx: 4, stroke: TRACK, 'stroke-width': SW });
  s += rect(30, 148, 8, 18, { rx: 2, fill: col('fork') });
  s += rect(40, 148, 10, 18, { rx: 2, fill: col('progress') });
  s += rect(54, 148, 284, 18, {
    rx: 4,
    fill: tint('progress', 22),
    stroke: col('progress'),
    'stroke-width': SW,
    'stroke-dasharray': '5 4',
  });
  // Serving.
  s += circle(366, 157, 14, { fill: tint('done', 22), stroke: col('done'), 'stroke-width': SW });
  s += check(359, 157, 10, 'done');
  s += path_('M280 39 C330 39,366 80,366 138', {
    stroke: col('done'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  [60, 120, 180, 240, 300].forEach((x) => {
    s += tick(x, 184);
  });
  s += path_('M30 184 H350', { stroke: TRACK, 'stroke-width': SW });
  return s;
};

/** A copy made now but not started: no memory, almost no disk; started when someone needs it. */
diagrams['copy-start-later'] = () => {
  let s = '';
  s += repoCard(16, 80, 92, 66, 'original', { blocks: 4 });
  s += flow({ x: 110, y: 104 }, { x: 146, y: 70 }, 'fork', { pending: true });
  // Not started: paused, its memory track empty, one block of its own.
  s += repoCard(150, 40, 104, 60, 'fork', { pending: true, blocks: 1 });
  s += pauseMark(228, 52, 'fork');
  s += rect(150, 112, 104, 10, { rx: 5, stroke: col('cancelled'), 'stroke-width': SW });
  // Started when needed.
  s += flow({ x: 256, y: 70 }, { x: 286, y: 70 }, 'progress');
  s += path_('M270 61 L279 70 L270 79', { stroke: col('progress'), 'stroke-width': 2 });
  s += repoCard(290, 40, 94, 60, 'fork', { blocks: 1 });
  s += dot(372, 52, 'done');
  s += rect(290, 112, 94, 10, { rx: 5, stroke: col('cancelled'), 'stroke-width': SW });
  s += rect(290, 112, 56, 10, { rx: 5, fill: col('progress') });
  // The disk under all three: the original's blocks, the copy's own sliver.
  s += rect(16, 176, 368, 14, { rx: 4, stroke: TRACK, 'stroke-width': SW });
  s += rect(16, 176, 290, 14, {
    rx: 4,
    fill: tint('original', 40),
    stroke: col('original'),
    'stroke-width': SW,
  });
  s += rect(310, 176, 12, 14, { rx: 3, fill: col('fork') });
  return s;
};

/** A stopped copy keeps its disk; a deleted copy's space is free again. */
diagrams['space-returned'] = () => {
  let s = '';
  const diskBar = (y) =>
    rect(150, y, 234, 16, { rx: 4, stroke: TRACK, 'stroke-width': SW }) +
    rect(150, y, 140, 16, {
      rx: 4,
      fill: tint('original', 40),
      stroke: col('original'),
      'stroke-width': SW,
    });
  // Stopped: the copy still holds its part.
  s += repoCard(16, 28, 104, 56, 'fork', { blocks: 3 });
  s += pauseMark(96, 38, 'fork');
  s += flow({ x: 122, y: 56 }, { x: 146, y: 56 }, 'fork', { head: false });
  s += diskBar(48) + rect(294, 48, 44, 16, { rx: 3, fill: col('fork') });
  // Deleted: the same part is free.
  s += ghost(16, 136, 104, 56);
  s += bin(61, 158, 'cancelled');
  s += diskBar(156);
  s += rect(294, 156, 44, 16, {
    rx: 3,
    fill: tint('done', 22),
    stroke: col('done'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += path_('M122 164 C200 200,300 204,314 176', { stroke: col('done'), 'stroke-width': SW });
  s += arrowHead({ x: 316, y: 176 }, -Math.PI / 2.4, 'done');
  return s;
};

/** One status view lists the copies on a machine with the disk each uses; the idle one stands out. */
diagrams['copies-with-sizes'] = () => {
  let s = '';
  s += windowCard(16, 14, 368, 196);
  const rows = [
    { y: 52, w: 56, idle: false },
    { y: 92, w: 28, idle: false },
    { y: 132, w: 120, idle: true },
    { y: 172, w: 40, idle: false },
  ];
  rows.forEach(({ y, w, idle }) => {
    if (idle) {
      s += rect(26, y - 16, 348, 32, {
        fill: tint('cancelled', 22),
        stroke: col('cancelled'),
        'stroke-width': 2,
      });
    }
    s += rect(38, y - 7, 14, 14, { rx: 3, fill: col('fork') });
    s += bar(62, y - 2, 70);
    s += rect(150, y - 5, 150, 10, { rx: 5, stroke: TRACK, 'stroke-width': SW });
    s += rect(150, y - 5, w, 10, { rx: 5, fill: col('fork') });
    s += idle
      ? pauseMark(318, y - 6, 'cancelled') + bin(346, y - 7, 'cancelled')
      : dot(324, y, 'done');
  });
  return s;
};

/** The copy starts from the containers production runs now, not from a declared setup file. */
diagrams['live-containers'] = () => {
  let s = '';
  const list = (x, tone) =>
    [62, 92, 122]
      .map(
        (y) =>
          rect(x, y - 7, 14, 14, { rx: 3, fill: col(tone) }) +
          bar(x + 22, y - 2, 64) +
          dot(x + 104, y, 'done')
      )
      .join('');
  s += machineBox(16, 20, 150, 132);
  s += list(30, 'original');
  s += flow({ x: 168, y: 92 }, { x: 228, y: 92 }, 'fork');
  s += repoCard(232, 28, 152, 118, 'fork');
  s += list(246, 'fork');
  // The declared setup file is not what the copy starts from.
  s += g(windowCard(150, 164, 100, 50) + bar(160, 186, 60) + bar(160, 198, 40), { opacity: 0.55 });
  s += greyCross(200, 189, 14);
  return s;
};

/** A pipeline job on the customer's servers tests a copy at its own address; production keeps serving. */
diagrams['ci-job-copy'] = () => {
  let s = '';
  // The job: three steps.
  s += windowCard(16, 70, 110, 110);
  [100, 126, 152].forEach((y, i) => {
    s += dot(32, y, i < 2 ? 'done' : 'progress', 4) + bar(44, y - 2, 64);
  });
  // The servers: production and its copy, each at its own address.
  s += machineBox(150, 14, 234, 198);
  s += repoCard(164, 40, 206, 58, 'original', { blocks: 4 });
  s += dot(358, 52, 'done');
  s += chip(290, 76, 56, 'original');
  s += path_('M220 100 V128', {
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += repoCard(164, 130, 206, 66, 'fork', { blocks: 3 });
  s += chip(290, 170, 56, 'fork');
  // The tests reach the copy's address.
  s += flow({ x: 128, y: 152 }, { x: 160, y: 163 }, 'progress');
  return s;
};

/** A health check on the copy: exit code 0 lets the job go on, 1 stops it. */
diagrams['exit-code-gate'] = () => {
  let s = '';
  s += repoCard(16, 82, 80, 60, 'fork', { blocks: 3 });
  s += flow({ x: 98, y: 112 }, { x: 116, y: 112 }, 'progress', { head: false });
  s += pulse(134, 112, 17, 'progress');
  // Exit code 0: a green pill, and the next steps run.
  s += flow({ x: 152, y: 104 }, { x: 180, y: 52 }, 'done');
  s += rect(184, 40, 40, 24, {
    rx: 12,
    fill: tint('done', 30),
    stroke: col('done'),
    'stroke-width': SW,
  });
  s += check(197, 52, 10, 'done');
  s += flow({ x: 226, y: 52 }, { x: 246, y: 52 }, 'done');
  [250, 296, 342].forEach((x) => {
    s += stepBox(x, 30, 42, 'done') + check(x + 14, 51, 10, 'done');
  });
  // Exit code 1: a red pill, and the job stops there.
  s += flow({ x: 152, y: 120 }, { x: 180, y: 172 }, 'failed');
  s += rect(184, 160, 40, 24, {
    rx: 12,
    fill: tint('failed', 30),
    stroke: col('failed'),
    'stroke-width': SW,
  });
  s += cross(204, 172, 5);
  s += path_('M226 172 H240', { stroke: col('failed'), 'stroke-width': SW });
  s += stop(246, 172, 26);
  s += g([260, 306].map((x) => stepBox(x, 151, 42, 'cancelled')).join(''), { opacity: 0.5 });
  return s;
};

/** On a copy: the hole found, the fix applied and tested, the hole closed and the other checks still pass. */
diagrams['patch-test-closed'] = () => {
  let s = '';
  // Rows review r2: plain glyphs that read on a phone: the hole a red alert, the fix a wrench, closed a check.
  s += repoCard(16, 62, 100, 100, 'fork', { blocks: 3 });
  s += alertMark(66, 98, 18);
  s += flow({ x: 118, y: 112 }, { x: 138, y: 112 }, 'progress');
  // The fix.
  s += stepBox(142, 84, 56, 'progress');
  s += wrench(156, 98, 28, 'progress');
  s += flow({ x: 200, y: 112 }, { x: 214, y: 112 }, 'progress', { head: false });
  // The test.
  s += pulse(232, 112, 17, 'progress');
  s += flow({ x: 250, y: 112 }, { x: 272, y: 112 }, 'done');
  // Closed, and nothing else broke.
  s += repoCard(276, 30, 108, 164, 'fork');
  s += circle(330, 66, 20, { fill: tint('done', 22), stroke: col('done'), 'stroke-width': 2 });
  s += check(320, 66, 15, 'done');
  s +=
    healthRow(292, 118, 44, 'fork') +
    healthRow(292, 144, 52, 'fork') +
    healthRow(292, 170, 36, 'fork');
  return s;
};

/** A wrench: a fix being made. An open jaw (a ring with its upper right quarter open) on a handle. */
function wrench(x, y, size, tone) {
  const k = size / 28;
  const p = (dx, dy) => `${n(x + dx * k)} ${n(y + dy * k)}`;
  return path_(
    `M${p(27, 10)} A${n(7 * k)} ${n(7 * k)} 0 1 1 ${p(20, 3)} M${p(15, 15)} L${p(3, 27)}`,
    { stroke: col(tone), 'stroke-width': 4, 'stroke-linecap': 'round' }
  );
}

/** Promoting the tested copy waits for one passkey; the old data stays as a backup copy. */
diagrams['promote-keeps-old'] = () => {
  let s = '';
  s += repoCard(16, 52, 96, 66, 'fork', { blocks: 3 });
  s += check(80, 66, 10, 'done');
  s += flow({ x: 114, y: 85 }, { x: 140, y: 85 }, 'cancelled', { pending: true });
  s += phone(144, 46, 48, 80) + keyIcon(151, 72, 34, 'partial');
  s += flow({ x: 194, y: 85 }, { x: 226, y: 85 }, 'done');
  // Live now runs the tested copy.
  s += repoCard(230, 52, 154, 66, 'original', { blocks: 4 });
  s += dot(372, 64, 'done');
  // The old data, kept as a backup copy.
  s += drop({ x: 300, y: 120 }, { x: 300, y: 146 }, 'cancelled');
  s += repoCard(230, 150, 110, 56, 'original', { pending: true, blocks: 3, opacity: 0.6 });
  s += vault(348, 160, 36, 'cancelled');
  return s;
};

/** The copy leaves the stored secrets behind; a key built into an image comes along. */
diagrams['secrets-stripped'] = () => {
  let s = '';
  const side = (x, tone, copy) => {
    let p = repoCard(x, 22, 150, 180, tone);
    // The image, with a key built into it.
    p += rect(x + 14, 40, 122, 34, {
      fill: tint('cancelled'),
      stroke: col('cancelled'),
      'stroke-width': SW,
    });
    p += bar(x + 24, 55, 50) + keyIcon(x + 96, 44, 28, 'partial');
    // The volume.
    p += cells(x + 14, 90, 10, 2, tone, { size: 9, gap: 3.4 });
    // The stored secrets.
    if (copy) {
      p += ghost(x + 14, 140, 122, 46);
    } else {
      p += rect(x + 14, 140, 122, 46, {
        fill: tint('partial', 14),
        stroke: col('partial'),
        'stroke-width': SW,
      });
      p += keyIcon(x + 24, 148, 30, 'partial') + keyIcon(x + 76, 148, 30, 'partial');
    }
    return p;
  };
  s += side(16, 'original', false) + side(234, 'fork', true);
  s += flow({ x: 168, y: 112 }, { x: 230, y: 112 }, 'fork');
  s += path_('M168 163 H226', {
    stroke: col('partial'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += stop(214, 163, 20);
  // The built-in key came along: ringed in red.
  s += circle(344, 58, 20, { stroke: col('failed'), 'stroke-width': 2 });
  return s;
};

/** The copy holds the whole app: containers, database and settings; a break there leaves live as it is. */
diagrams['whole-app-copy'] = () => {
  let s = '';
  const app = (x, tone) =>
    repoCard(x, 34, 150, 156, tone) +
    containers(x + 16, 56, 3, tone) +
    dbIcon(x + 16, 90, 40, 46, tone) +
    sliders(x + 76, 104, 56, tone) +
    bar(x + 16, 162, 90);
  s += app(16, 'original');
  s += dot(152, 46, 'done');
  // The copy inside its own edge: own Docker daemon and network.
  s += rect(226, 22, 170, 180, {
    rx: 14,
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 4',
  });
  s += app(236, 'fork');
  s += flow({ x: 168, y: 112 }, { x: 230, y: 112 }, 'fork');
  // Broken on purpose, only in the copy.
  s += alertMark(352, 62, 13);
  return s;
};

/** A test copy's disk: a few pieces of its own on the shared blocks, free again once it is deleted. */
diagrams['small-copy-disk'] = () => {
  let s = '';
  const own = [
    [2, 1],
    [7, 3],
    [10, 2],
  ];
  const grid = (x, after) => {
    let p = rect(x, 40, 172, 120, { fill: CARD, stroke: col('cancelled'), 'stroke-width': SW });
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 12; c++) {
        const mine = own.some(([cc, rr]) => cc === c && rr === r);
        const px = x + 10 + c * 13.2;
        const py = 52 + r * 20;
        if (!mine) {
          p += rect(px, py, 10, 12, {
            rx: 2,
            fill: tint('original', 40),
            stroke: col('original'),
            'stroke-width': 1,
          });
        } else if (after) {
          p += rect(px, py, 10, 12, {
            rx: 2,
            stroke: col('done'),
            'stroke-width': SW,
            'stroke-dasharray': '3 2',
          });
        } else {
          p += rect(px, py, 10, 12, { rx: 2, fill: col('fork') });
        }
      }
    }
    return p;
  };
  s += grid(16, false);
  s += repoCard(40, 172, 124, 40, 'fork', { blocks: 2 });
  s += flow({ x: 192, y: 100 }, { x: 208, y: 100 }, 'cancelled');
  s += grid(212, true);
  s += ghost(236, 172, 124, 40) + bin(291, 184, 'cancelled');
  return s;
};

/** Ten copies of production, all pointing at its one set of disk blocks; each adds only its own change. */
diagrams['devops-many-copies'] = () => {
  let s = '';
  s += repoCard(16, 40, 92, 70, 'original', { blocks: 4 });
  s += path_('M62 112 V146', { stroke: col('original'), 'stroke-width': SW });
  const xs = [130, 182, 234, 286, 338];
  xs.forEach((x) => {
    [18, 66].forEach((y) => {
      s += repoCard(x, y, 46, 36, 'fork');
      s += rect(x + 28, y + 20, 10, 8, { rx: 2, fill: col('fork') });
    });
    s += path_(`M${x + 23} 104 V146`, {
      stroke: col('fork'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
  });
  s += cells(16, 150, 28, 3, 'original', { size: 9.6, gap: 3.6, opacity: 0.75 });
  return s;
};

/** A cluster copied with its data while the parent serves; no machines set up, no data loaded again. */
diagrams['cluster-no-reprovision'] = () => {
  let s = '';
  // Rows review r2: one node, its data with it; what a copy does not need, crossed out below.
  const node = (x, tone, pending) => {
    let c = machineBox(x, 14, 150, 112);
    c += repoCard(x + 12, 38, 56, 70, tone, { pending, blocks: 3 });
    c += dbIcon(x + 82, 40, 54, 66, tone);
    return c;
  };
  s += node(16, 'original', false) + node(234, 'fork', true);
  s += flow({ x: 168, y: 70 }, { x: 230, y: 70 }, 'fork');
  s += cells(180, 62, 3, 1, 'fork', { size: 9, gap: 6 });
  // Not needed: setting up machines, loading the data again.
  s += rack(110, 156, 70, 'cancelled');
  s += dbIcon(240, 148, 46, 54, 'cancelled');
  s += path_('M206 175 H234', { stroke: col('cancelled'), 'stroke-width': SW });
  s += arrowHead({ x: 238, y: 175 }, 0, 'cancelled');
  s += greyCross(145, 172, 18) + greyCross(263, 175, 18);
  return s;
};

/** An agent forks the app, fixes the copy and checks its health; production keeps serving above. */
diagrams['agent-fix-on-copy'] = () => {
  let s = '';
  s += repoCard(130, 14, 254, 50, 'original', { blocks: 5 });
  s += dot(372, 26, 'done');
  s += repoCard(16, 110, 72, 64, 'progress');
  s += progressTrack(26, 132, 52, 0.7) + progressTrack(26, 148, 52, 0.4);
  s += path_('M180 66 V100', {
    stroke: col('fork'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += flow({ x: 90, y: 142 }, { x: 120, y: 142 }, 'progress');
  s += repoCard(124, 104, 104, 76, 'fork', { blocks: 3 });
  s += chip(136, 118, 52, 'progress');
  s += flow({ x: 230, y: 142 }, { x: 248, y: 142 }, 'progress', { head: false });
  s += pulse(266, 142, 17, 'progress');
  s += flow({ x: 284, y: 142 }, { x: 306, y: 142 }, 'done');
  s += repoCard(310, 112, 74, 60, 'done');
  s += check(336, 142, 14, 'done');
  return s;
};

/** The first backup uploads every piece; later runs upload only the pieces that changed, encrypted. */
diagrams['backup-runs-incremental'] = () => {
  let s = '';
  // Rows review r2: counts that add up: sixteen pieces on the machine, all sixteen in the first backup, then the
  // three that changed, and only those three, in the next.
  s += machineBox(16, 20, 132, 186);
  const changed = [
    [1, 0],
    [3, 2],
    [0, 3],
  ];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const hit = changed.some(([cc, rr]) => cc === c && rr === r);
      s += rect(32 + c * 26, 56 + r * 30, 20, 20, {
        rx: 4,
        fill: hit ? col('progress') : tint('original', 30),
        stroke: hit ? undefined : col('original'),
        'stroke-width': hit ? undefined : SW,
      });
    }
  }
  s += flow({ x: 150, y: 112 }, { x: 180, y: 112 }, 'progress');
  // The store: two columns of eight for the first run, one short column after.
  s += rect(184, 20, 200, 186, {
    fill: tint('cancelled'),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  s += lockIcon(276, 26, 18, 'cancelled');
  for (let i = 0; i < 8; i++) {
    s += lockedPiece(204, 182 - i * 18.5, 16) + lockedPiece(224, 182 - i * 18.5, 16);
  }
  s += path_('M262 60 V198', {
    stroke: col('cancelled'),
    'stroke-width': 1,
    'stroke-dasharray': '3 3',
  });
  for (let i = 0; i < 3; i++) {
    const y = 182 - i * 22;
    s += lockedPiece(300, y, 16);
    s += rect(298, y - 2, 20, 20, { rx: 4, stroke: col('progress'), 'stroke-width': SW });
  }
  return s;
};

/** The hacked machine cannot delete the snapshots; the whole repository comes back from them as a new copy. */
diagrams['store-survives-restore'] = () => {
  let s = '';
  // Rows review r2: one claim (a restore comes back as a new copy beside the old one); no ticked panel.
  s += machineBox(16, 14, 368, 124);
  // The old copy stays as it was.
  s += repoCard(32, 42, 150, 80, 'failed', { blocks: 4 });
  s += alertMark(176, 46, 12);
  // The new copy beside it: the whole repository, containers, data and settings.
  s += repoCard(214, 42, 156, 80, 'fork');
  s += containers(228, 56, 3, 'fork', 12);
  s += dbIcon(286, 54, 28, 34, 'fork');
  s += sliders(326, 62, 32, 'fork');
  s += bar(228, 104, 120);
  // The snapshot in the store, restored up into the new copy.
  s += store(150, 156, 100, 56, 7, 2);
  s += rect(194.5, 182, 11, 11, { rx: 3, stroke: col('progress'), 'stroke-width': 2 });
  s += drop({ x: 214, y: 154 }, { x: 292, y: 126 }, 'progress');
  return s;
};

/**
 * The measured restore: a 4 GB repository from the store onto a fresh server in 63 s, then the apps start.
 * Source: agent/plans/PLAN-backup-program.md live records (disaster-recovery restore to a fresh server, 63 s).
 * The axis has one tick per 10 s.
 */
diagrams['restore-measured'] = () => {
  let s = '';
  s += store(16, 20, 104, 112, 7, 5);
  s += flow({ x: 122, y: 76 }, { x: 246, y: 76 }, 'progress');
  [150, 176, 202].forEach((x) => {
    s += rect(x, 70, 12, 12, { rx: 3, fill: col('progress') });
  });
  // The fresh server, the repository in four blocks.
  s += machineBox(250, 20, 134, 112);
  s += repoCard(262, 46, 110, 70, 'fork', { pending: true });
  [0, 1, 2, 3].forEach((i) => {
    s += rect(274 + i * 22, 88, 16, 16, { rx: 3, fill: col('fork') });
  });
  // Time: 63 s of restore, then the apps start and pass their checks.
  const scale = 4.4;
  s += path_('M16 184 H384', { stroke: TRACK, 'stroke-width': SW });
  for (let t = 0; t <= 80; t += 10) s += tick(16 + t * scale, 184, 10);
  s += rect(16, 154, 63 * scale, 16, { rx: 4, fill: col('progress') });
  s += rect(16 + 63 * scale + 4, 154, 80, 16, {
    rx: 4,
    fill: tint('progress', 18),
    stroke: col('progress'),
    'stroke-width': SW,
    'stroke-dasharray': '5 4',
  });
  // Rows review r2: 63 s marked on the axis itself, a tall mark between the sixth and seventh tick.
  const at = 16 + 63 * scale;
  s += path_(`M${at} 146 V204`, { stroke: col('progress'), 'stroke-width': 2.5 });
  s += circle(at, 184, 6, { fill: CARD, stroke: col('progress'), 'stroke-width': 2.5 });
  return s;
};

/** A hacked machine's own grant can only add: a new backup goes in, an overwrite or a delete is refused. */
diagrams['create-only'] = () => {
  let s = '';
  s += machineBox(16, 22, 128, 184);
  s += repoCard(28, 48, 104, 60, 'failed', { blocks: 3 });
  s += alertMark(136, 26, 11);
  // The machine's grant: add only.
  s += keyIcon(36, 136, 50, 'partial') + plusMark(110, 161, 11, 'progress');
  // The store.
  s += rect(290, 22, 94, 184, {
    fill: tint('cancelled'),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  s += lockIcon(329, 28, 16, 'cancelled');
  [70, 104, 138].forEach((y) => {
    s += lockedPiece(328, y - 8, 18);
  });
  s += rect(326, 164, 22, 22, { rx: 4, stroke: col('progress'), 'stroke-width': 2 });
  s += lockedPiece(328, 166, 18);
  // Add: goes in.
  s += path_('M146 175 H318', { stroke: col('progress'), 'stroke-width': SW });
  s += arrowHead({ x: 322, y: 175 }, 0, 'progress');
  s += plusMark(214, 175, 10, 'progress');
  // Overwrite and delete: refused at the store.
  [70, 120].forEach((y, i) => {
    s += path_(`M146 ${y} H268`, {
      stroke: col('failed'),
      'stroke-width': SW,
      'stroke-dasharray': '4 3',
    });
    s += stop(276, y, 24);
    s += i === 0 ? pencil(204, y - 9, 'failed') : bin(205, y - 8, 'failed');
  });
  return s;
};

/** The restored copy's services each pass a health check; the restore says done only after the last one. */
diagrams['restore-health-gate'] = () => {
  let s = '';
  // Copy RFC2: a restored app's health checked again at any time, by one command, as often as needed.
  s += windowCard(16, 70, 104, 64);
  s += path_('M26 100 L32 104 L26 108', { stroke: col('progress'), 'stroke-width': 2 });
  s += rect(38, 101, 60, 7, { rx: 3.5, fill: col('progress') });
  // Again and again: a loop under the command.
  s += path_('M40 140 C40 176,96 176,96 146', { stroke: col('progress'), 'stroke-width': SW });
  s += arrowHead({ x: 96, y: 142 }, -Math.PI / 2, 'progress');
  s += flow({ x: 122, y: 102 }, { x: 150, y: 102 }, 'progress', { head: false });
  s += pulse(168, 102, 17, 'progress');
  s += flow({ x: 186, y: 102 }, { x: 212, y: 102 }, 'progress');
  // The restored copy: every service checked again.
  s += repoCard(216, 22, 168, 160, 'fork');
  [56, 96, 136].forEach((y) => {
    s += rect(230, y - 8, 16, 16, { rx: 3, fill: col('fork') }) + bar(254, y - 2, 70);
    s += check(340, y, 14, 'done');
  });
  // Any time: three checks along a line.
  s += path_('M16 206 H384', { stroke: TRACK, 'stroke-width': SW });
  [60, 180, 330].forEach((x) => {
    s += circle(x, 206, 7, { fill: tint('done', 30), stroke: col('done'), 'stroke-width': SW });
  });
  return s;
};

/** The drill copy's services each pass or fail on the standby, while production is not touched. */
diagrams['per-service-verdicts'] = () => {
  let s = '';
  s += machineBox(16, 30, 132, 166);
  s += repoCard(28, 58, 108, 120, 'original', { blocks: 4 });
  s += dot(124, 70, 'done', 4);
  s += path_('M172 18 V208', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '6 5',
  });
  s += machineBox(196, 14, 188, 198);
  [52, 92, 132, 172].forEach((y, i) => {
    const bad = i === 2;
    s += rect(208, y - 14, 164, 28, {
      fill: tint(bad ? 'failed' : 'fork', 14),
      stroke: col(bad ? 'failed' : 'fork'),
      'stroke-width': SW,
    });
    s += rect(218, y - 6, 12, 12, { rx: 3, fill: col('fork') }) + bar(238, y - 2, 70);
    s += bad ? cross(348, y, 6) : check(340, y, 12, 'done');
  });
  return s;
};

/** The drill copy's disk on the standby, and the same space free once the copy is deleted. */
diagrams['standby-disk-freed'] = () => {
  let s = '';
  s += machineBox(16, 14, 368, 198);
  // While the drill runs: the copy and its part of the disk.
  s += repoCard(34, 42, 110, 58, 'fork', { blocks: 3 });
  s += rect(170, 62, 196, 18, { rx: 4, stroke: TRACK, 'stroke-width': SW });
  s += rect(170, 62, 70, 18, {
    rx: 4,
    fill: tint('cancelled', 40),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  s += rect(244, 62, 82, 18, { rx: 4, fill: col('fork') });
  // Deleted: the same part free again.
  s += ghost(34, 136, 110, 58) + bin(82, 158, 'cancelled');
  s += rect(170, 156, 196, 18, { rx: 4, stroke: TRACK, 'stroke-width': SW });
  s += rect(170, 156, 70, 18, {
    rx: 4,
    fill: tint('cancelled', 40),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  s += rect(244, 156, 82, 18, {
    rx: 4,
    fill: tint('done', 18),
    stroke: col('done'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += drop({ x: 285, y: 84 }, { x: 285, y: 150 }, 'done');
  return s;
};

/** A recovery drill in one line: restore a backup as a copy, check its health, delete it; production serves above. */
diagrams['cto-drill-cycle'] = () => {
  let s = '';
  s += repoCard(16, 14, 368, 50, 'original', { blocks: 4 });
  for (let i = 0; i < 12; i++) s += dot(120 + i * 22, 39, 'done', 3.5);
  s += vault(16, 120, 56, 'cancelled');
  s += flow({ x: 74, y: 148 }, { x: 96, y: 148 }, 'progress');
  s += repoCard(100, 114, 92, 68, 'fork', { blocks: 3 });
  s += flow({ x: 194, y: 148 }, { x: 212, y: 148 }, 'progress', { head: false });
  s += pulse(230, 148, 17, 'progress');
  s += flow({ x: 248, y: 148 }, { x: 268, y: 148 }, 'done', { head: false });
  s += circle(284, 148, 15, { fill: tint('done', 22), stroke: col('done'), 'stroke-width': SW });
  s += check(277, 148, 10, 'done');
  s += flow({ x: 300, y: 148 }, { x: 322, y: 148 }, 'cancelled');
  s += ghost(326, 122, 58, 52) + bin(348, 142, 'cancelled');
  return s;
};

/** Only the changed pieces travel, locked, to the hosted store or a bucket of the customer's; the keys stay. */
diagrams['cto-store-choice'] = () => {
  let s = '';
  // The keys stay in the config.
  s += windowCard(16, 14, 112, 66);
  s += bar(26, 38, 50) + keyIcon(28, 48, 30, 'partial');
  s += path_('M130 47 H214', {
    stroke: col('partial'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += stop(220, 47, 22);
  // The machine.
  s += machineBox(16, 102, 130, 108);
  s += repoCard(28, 128, 106, 64, 'original', { blocks: 4 });
  // Two destinations: the hosted store, or the customer's own bucket.
  s += flow({ x: 148, y: 150 }, { x: 250, y: 108 }, 'progress');
  s += flow({ x: 148, y: 164 }, { x: 250, y: 184 }, 'progress');
  s += lockedPiece(178, 112, 22) + lockedPiece(192, 162, 22);
  s += cloud(254, 72, 128, 'cancelled') + lockIcon(306, 104, 20, 'cancelled');
  s += rect(254, 160, 128, 50, {
    fill: tint('cancelled'),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  s += rect(270, 172, 96, 26, { rx: 6, stroke: col('cancelled'), 'stroke-width': SW });
  s += lockIcon(308, 175, 20, 'cancelled');
  return s;
};

/** The data is an image on a filesystem the customer owns; the move copies it as it is while the app serves. */
diagrams['cto-provider-copy'] = () => {
  let s = '';
  // Rows review r2: the business view (the data is a file the company owns, copied as it is); the timed move
  // with its stop is vendor-lock-in's picture.
  s += cloud(16, 50, 150, 'cancelled') + imageFile(70, 84, 44, 52, 'original');
  s += cloud(234, 50, 150, 'cancelled') + imageFile(288, 84, 44, 52, 'original', true);
  s += flow({ x: 118, y: 110 }, { x: 282, y: 110 }, 'progress');
  // The same file at both ends.
  s += path_('M190 150 H210 M190 158 H210', {
    stroke: col('done'),
    'stroke-width': 2.5,
    'stroke-linecap': 'round',
  });
  // No export or conversion step.
  s += g(stepBox(178, 174, 44, 'cancelled') + gear(200, 196, 11, 'cancelled'), { opacity: 0.8 });
  s += greyCross(200, 196, 18);
  return s;
};

/** An agent gets a reduced set of rights; every decision is written to a log on the machine, and one command checks it. */
diagrams['agent-rights-log'] = () => {
  let s = '';
  s += repoCard(16, 70, 72, 84, 'progress');
  s += progressTrack(26, 100, 52, 0.7) + progressTrack(26, 116, 52, 0.4);
  // Its rights: two kept, three taken away.
  s += windowCard(108, 22, 104, 180);
  [56, 84, 112, 140, 168].forEach((y, i) => {
    const kept = i < 2;
    s += kept
      ? chip(120, y - 4.5, 70, 'progress')
      : g(chip(120, y - 4.5, 70, 'cancelled'), { opacity: 0.5 }) + greyCross(155, y, 6);
  });
  s += flow({ x: 90, y: 112 }, { x: 104, y: 112 }, 'progress');
  s += flow({ x: 214, y: 112 }, { x: 236, y: 112 }, 'progress');
  // The machine's log: one line per decision, allowed or refused.
  s += machineBox(240, 14, 144, 198);
  s += windowCard(252, 38, 120, 118);
  [72, 96, 120, 144].forEach((y, i) => {
    s += (i === 2 ? cross(266, y, 4.5) : dot(266, y, 'done', 4.5)) + bar(280, y - 2, 78);
  });
  // One command checks it was not edited.
  s += magnifier(276, 180, 10, 'progress');
  s += check(304, 182, 12, 'done');
  return s;
};

/** For a board: the attack, the last clean snapshot, the app back as a new, checked copy. */
diagrams['ceo-recover'] = () => {
  let s = '';
  // Rows review r2: the newer backups already hold the attack, so they are skipped for the last clean one.
  s += path_('M16 58 H384', { stroke: TRACK, 'stroke-width': 1.5 });
  const xs = [40, 96, 152, 252, 308, 364];
  xs.forEach((x, i) => {
    const hit = i >= 3;
    s += rect(x - 14, 44, 28, 28, {
      rx: 6,
      fill: tint(hit ? 'failed' : 'cancelled', 22),
      stroke: col(hit ? 'failed' : 'cancelled'),
      'stroke-width': SW,
    });
    if (hit) s += cross(x, 58, 6);
  });
  // The attack, between the last clean backup and the next.
  s += alertMark(202, 58, 14);
  // Skipped: the restore jumps back over the newer ones.
  s += path_('M364 40 C364 10,160 10,154 34', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += arrowHead({ x: 153, y: 36 }, Math.PI / 2, 'cancelled');
  // The last clean one.
  s += rect(132, 38, 40, 40, { rx: 10, stroke: col('done'), 'stroke-width': 2.5 });
  // Back as a new copy, checked.
  s += drop({ x: 152, y: 80 }, { x: 200, y: 124 }, 'progress');
  s += repoCard(130, 128, 140, 76, 'fork', { blocks: 4 });
  s += circle(234, 156, 15, { fill: tint('done', 22), stroke: col('done'), 'stroke-width': SW });
  s += check(227, 156, 10, 'done');
  return s;
};

/** For a board: the company keeps the key; backups leave locked; the store cannot read them. */
diagrams['ceo-keys'] = () => {
  let s = '';
  s += machineBox(16, 30, 160, 166);
  s += keyIcon(36, 60, 64, 'partial');
  s += repoCard(36, 130, 120, 48, 'original', { blocks: 4 });
  s += flow({ x: 178, y: 154 }, { x: 244, y: 130 }, 'progress');
  s += lockedPiece(194, 146, 22);
  s += rect(248, 50, 136, 140, {
    fill: tint('cancelled'),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  [0, 1, 2].forEach((r) => {
    [0, 1, 2, 3].forEach((c) => {
      s += lockedPiece(264 + c * 28, 66 + r * 28, 20);
    });
  });
  s += magnifier(296, 166, 9, 'cancelled') + greyCross(340, 170, 8);
  return s;
};

/** For a board: the app on one provider, a copy the company makes itself, ready on another. */
diagrams['ceo-leave'] = () => {
  let s = '';
  // Rows review r2: a planned copy of the whole app, not a rebuild from parts; no serving line (the timed
  // move is vendor-lock-in's).
  s += calendar(184, 10, 32, 'progress');
  s += cloud(16, 52, 150, 'cancelled');
  s += repoCard(52, 94, 86, 44, 'original', { blocks: 3 });
  s += cloud(234, 52, 150, 'cancelled');
  s += repoCard(270, 94, 86, 44, 'original', { pending: true, blocks: 3 });
  s += flow({ x: 140, y: 116 }, { x: 266, y: 116 }, 'progress');
  s += drop({ x: 200, y: 44 }, { x: 200, y: 106 }, 'progress', { pending: true, head: false });
  // Not rebuilt from loose parts.
  s += g(
    containers(150, 178, 2, 'cancelled', 14) +
      sliders(196, 182, 34, 'cancelled') +
      rect(170, 198, 14, 14, { rx: 3, fill: col('cancelled') }),
    { opacity: 0.8 }
  );
  s += greyCross(196, 192, 26);
  return s;
};

/** For a board: a backup delete waits seven days, and can be undone inside them. */
diagrams['ceo-delete-undo'] = () => {
  let s = '';
  // Rows review r2 / copy RFC2: a notice picture (owners hear within the hour), not the delete window.
  // Someone deletes a backup.
  s += vault(16, 70, 80, 'cancelled');
  s += circle(90, 150, 17, { fill: CARD, stroke: col('failed'), 'stroke-width': SW });
  s += circle(90, 150, 17, { fill: tint('failed', 22) });
  s += bin(83, 143, 'failed');
  // The notice goes out at once.
  s += flow({ x: 100, y: 110 }, { x: 150, y: 110 }, 'progress');
  s += envelope(154, 88, 62, 44, 'progress');
  s += clock(185, 164, 16, 'progress');
  s += flow({ x: 218, y: 110 }, { x: 262, y: 110 }, 'progress');
  // The owner and the admins, each on a phone.
  [266, 324].forEach((x) => {
    s += phone(x, 62, 52, 100);
    s += person(x + 26, 100, 'cancelled');
    s += rect(x + 10, 132, 32, 10, {
      rx: 5,
      fill: tint('progress', 30),
      stroke: col('progress'),
      'stroke-width': 1,
    });
  });
  return s;
};

/** Any plain Linux machine reached over SSH; no agent installed and no cloud API needed. */
diagrams['plain-linux-box'] = () => {
  let s = '';
  s += windowCard(16, 66, 110, 90);
  s += chip(26, 96, 58, 'progress') + bar(26, 116, 76) + bar(26, 130, 50);
  s += path_('M128 111 H200', {
    stroke: col('progress'),
    'stroke-width': SW,
    'stroke-dasharray': '5 4',
  });
  s += arrowHead({ x: 206, y: 111 }, 0, 'progress');
  s += machineBox(210, 52, 174, 118);
  s += repoCard(226, 84, 142, 64, 'original', { blocks: 4 });
  // Not needed: an agent, a cloud API.
  // Rows review r2: the crossed marks sized and weighted to read on a phone.
  s += g(repoCard(132, 172, 64, 44, 'progress') + cloud(226, 162, 90, 'cancelled'), {
    opacity: 0.8,
  });
  s += greyCross(164, 194, 18) + greyCross(271, 190, 18);
  return s;
};

/** A move that fails before the cutover: the source keeps serving with all its data; the target is never switched to. */
diagrams['failed-move'] = () => {
  let s = '';
  s += machineBox(16, 26, 140, 130);
  s += repoCard(30, 56, 112, 72, 'original', { blocks: 5 });
  s += dot(130, 68, 'done', 4);
  s += machineBox(244, 26, 140, 130);
  s += ghost(258, 56, 112, 72);
  s +=
    rect(266, 106, 10, 8, { rx: 2, fill: col('cancelled') }) +
    rect(280, 106, 10, 8, { rx: 2, fill: col('cancelled') });
  // The copy breaks off before the cutover.
  s += path_('M158 92 H196', { stroke: col('progress'), 'stroke-width': SW });
  s += path_('M214 92 H240', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += alertMark(205, 92, 11);
  // The source serves the whole time.
  for (let i = 0; i < 31; i++) s += dot(22 + i * 12, 190, 'done', 3.5);
  return s;
};

/** Before a move: read where the repository runs and how big it is; the move comes after. */
diagrams['move-status-first'] = () => {
  let s = '';
  s += machineBox(16, 30, 150, 164);
  s += repoCard(30, 62, 122, 70, 'original', { blocks: 4 });
  s += magnifier(124, 154, 14, 'progress');
  // What the status shows: the machine, and the size as a stack.
  s += windowCard(186, 30, 96, 164);
  s += pin(212, 66, 9, 'progress') + bar(230, 66, 40);
  [0, 1, 2, 3].forEach((i) => {
    s += rect(204, 170 - i * 20, 60, 14, {
      rx: 3,
      fill: tint('progress', 30),
      stroke: col('progress'),
      'stroke-width': SW,
    });
  });
  // The move, after.
  s += path_('M284 112 H318', {
    stroke: col('cancelled'),
    'stroke-width': SW,
    'stroke-dasharray': '5 4',
  });
  s += arrowHead({ x: 324, y: 112 }, 0, 'cancelled');
  s += ghost(328, 72, 56, 80);
  return s;
};

/** Readable data is locked with the customer's key on the machine; only locked pieces reach the store. */
diagrams['cells-locked-before-leave'] = () => {
  let s = '';
  s += machineBox(16, 20, 208, 186);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      s += rect(32 + c * 22, 52 + r * 22, 16, 16, {
        rx: 3,
        fill: tint('original', 40),
        stroke: col('original'),
        'stroke-width': SW,
      });
    }
  }
  s += flow({ x: 124, y: 96 }, { x: 150, y: 96 }, 'progress');
  // The lock, with the key, before the machine's edge.
  s += rect(154, 70, 52, 52, {
    rx: 10,
    fill: tint('cancelled', 14),
    stroke: col('cancelled'),
    'stroke-width': SW,
  });
  s += lockIcon(166, 80, 28, 'cancelled');
  s += keyIcon(150, 148, 48, 'partial');
  s += path_('M180 146 V126', {
    stroke: col('partial'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  // Out: locked pieces only.
  s += flow({ x: 208, y: 96 }, { x: 292, y: 96 }, 'progress');
  s += lockedPiece(224, 85, 22) + lockedPiece(256, 85, 22);
  s += store(296, 20, 88, 150, 4, 7);
  s += magnifier(316, 188, 10, 'cancelled') + greyCross(360, 192, 11);
  return s;
};

/** Where the config lives: encrypted, its data region if synced, secrets hidden until a person reveals one. */
diagrams['config-where-lives'] = () => {
  let s = '';
  s += windowCard(16, 26, 180, 180);
  s += lockIcon(166, 30, 18, 'cancelled');
  s += bar(28, 54, 90);
  // Secrets: hidden, and one shown to the person who asked.
  [84, 112].forEach((y) => {
    s += rect(28, y - 6, 88, 12, {
      rx: 6,
      fill: tint('cancelled', 22),
      stroke: col('cancelled'),
      'stroke-width': SW,
    });
    s += lockIcon(66, y - 6, 12, 'cancelled');
  });
  s += chip(28, 136, 88, 'partial', { height: 12, rx: 6 });
  s += person(150, 132, 'cancelled');
  s += bar(28, 170, 70) + bar(28, 184, 50);
  // The synced config's data region.
  s += path_('M198 70 H238', {
    stroke: col('progress'),
    'stroke-width': SW,
    'stroke-dasharray': '4 3',
  });
  s += rect(242, 26, 142, 110, {
    rx: 14,
    fill: tint('progress', 10),
    stroke: col('progress'),
    'stroke-width': SW,
  });
  s += pin(313, 66, 14, 'progress');
  return s;
};

/**
 * The fork's steps on a 12 s axis, one tick a second: the data copy and the mount are slivers, the other start
 * steps a short bar, and the app's own start 8.5 s of the 12. Source: tutorial-forking.cast (2 GB repo: copy
 * 64 ms, mount 168 ms, about 12 s total including the app's start).
 */
diagrams['devops-fork-steps'] = () => {
  let s = '';
  s += windowCard(16, 14, 368, 198);
  const x0 = 118;
  const k = 21; // units a second: 12 s = 252
  const steps = [
    { y: 48, tone: 'fork', from: 0, w: 8, dashed: false },
    { y: 78, tone: 'progress', from: 8, w: 8, dashed: false },
    { y: 108, tone: 'cancelled', from: 16, w: 3.5 * k - 16, dashed: false },
    { y: 138, tone: 'progress', from: 3.5 * k, w: 8.5 * k, dashed: true },
  ];
  steps.forEach(({ y, tone, from, w, dashed }) => {
    s += dot(32, y, tone, 5) + bar(44, y - 2, 58);
    s += rect(x0 + from, y - 8, w, 16, {
      rx: 4,
      fill: dashed ? tint(tone, 22) : col(tone),
      stroke: dashed ? col(tone) : undefined,
      'stroke-width': dashed ? SW : undefined,
      'stroke-dasharray': dashed ? '5 4' : undefined,
    });
  });
  // Serving at 12 s.
  s += circle(x0 + 12 * k - 2, 170, 12, {
    fill: tint('done', 22),
    stroke: col('done'),
    'stroke-width': SW,
  });
  s += check(x0 + 12 * k - 8, 170, 9, 'done');
  s += dot(32, 170, 'done', 5) + bar(44, 168, 58);
  // The axis: one tick a second.
  s += path_(`M${x0} 196 H${x0 + 12 * k}`, { stroke: TRACK, 'stroke-width': SW });
  for (let t = 0; t <= 12; t++) s += tick(x0 + t * k, 196, t % 4 === 0 ? 10 : 6);
  return s;
};

/** Making the copy is a sliver of the time; the app's own start is the wait (tutorial-forking.cast). */
/** Making the copy is a sliver of the time; the app's own start is the wait (tutorial-forking.cast). */
diagrams['parity-ready'] = () => {
  let s = '';
  // The original, and the copy on its blocks.
  s += repoCard(16, 20, 120, 64, 'original', { blocks: 4 });
  s += flow({ x: 138, y: 52 }, { x: 196, y: 52 }, 'fork', { pending: true });
  s += repoCard(200, 20, 120, 64, 'fork', { pending: true, blocks: 4 });
  // Two bars on one scale: making the copy, then starting the app.
  s += rect(44, 112, 300, 14, { rx: 4, stroke: TRACK, 'stroke-width': SW });
  s += dot(24, 119, 'fork', 6) + rect(44, 112, 10, 14, { rx: 3, fill: col('fork') });
  s += dot(24, 157, 'progress', 6);
  s += rect(44, 150, 300, 14, {
    rx: 4,
    fill: tint('progress', 22),
    stroke: col('progress'),
    'stroke-width': SW,
    'stroke-dasharray': '5 4',
  });
  s += clock(196, 157, 13, 'progress');
  // Serving.
  s += circle(366, 157, 14, { fill: tint('done', 22), stroke: col('done'), 'stroke-width': SW });
  s += check(359, 157, 10, 'done');
  s += path_('M44 192 H344', { stroke: TRACK, 'stroke-width': SW });
  return s;
};

/** Different commands, one reply shape: three commands, three replies laid out the same way. */
/** Different commands, one reply shape: three commands, three replies laid out the same way. */
diagrams['agent-one-shape'] = () => {
  let s = '';
  const ys = [40, 112, 184];
  const widths = [64, 44, 80];
  ys.forEach((y, i) => {
    // A command: the prompt and its words, each a different length.
    s += windowCard(16, y - 26, 120, 52);
    s += path_(`M26 ${y + 2} L32 ${y + 6} L26 ${y + 10}`, {
      stroke: col('progress'),
      'stroke-width': 2,
    });
    s += rect(38, y + 3, widths[i], 7, { rx: 3.5, fill: col('progress') });
    s += flow({ x: 138, y: y + 2 }, { x: 196, y: y + 2 }, 'progress');
    // The reply: the same fields in the same order every time.
    s += rect(200, y - 26, 184, 56, { fill: CARD, stroke: col('cancelled'), 'stroke-width': SW });
    s += path_(
      `M212 ${y - 16} Q206 ${y - 16} 206 ${y - 10} V${y + 14} Q206 ${y + 20} 212 ${y + 20}`,
      {
        stroke: col('cancelled'),
        'stroke-width': SW,
      }
    );
    [y - 12, y + 0, y + 12].forEach((ry, j) => {
      s += chip(218, ry - 4.5, 30, 'cancelled') + bar(256, ry - 2, [70, 52, 90][j]);
    });
  });
  // The same shape: an equals sign between each pair of replies.
  [76, 148].forEach((y) => {
    s += path_(`M282 ${y - 4} H302 M282 ${y + 4} H302`, {
      stroke: col('done'),
      'stroke-width': 2.5,
      'stroke-linecap': 'round',
    });
  });
  return s;
};

/** A finding opens a case; in its team chat the AI proposes a fix, and each live change waits for a passkey. */
diagrams['finding-case'] = () => {
  let s = '';
  // The running container with a finding.
  s += repoCard(16, 76, 76, 72, 'original', { blocks: 2 });
  s += alertMark(84, 82, 12);
  s += flow({ x: 94, y: 112 }, { x: 118, y: 112 }, 'progress');
  // The case: a folder holding the finding and its chat.
  s += folder(122, 26, 170, 176, 'cancelled');
  s += chip(136, 48, 50, 'failed') + bar(192, 50.5, 70);
  // The chat: a question, then the AI's reply with the proposed fix.
  s += rect(136, 72, 100, 30, { rx: 10, fill: CARD, stroke: col('cancelled'), 'stroke-width': SW });
  s += bar(146, 85, 70);
  s += rect(160, 112, 120, 58, {
    rx: 10,
    fill: tint('progress', 14),
    stroke: col('progress'),
    'stroke-width': SW,
  });
  s += bar(172, 126, 84) + chip(172, 142, 70, 'progress');
  s += bar(172, 158, 50);
  // Each change to the live app waits for a passkey.
  s += flow({ x: 294, y: 112 }, { x: 326, y: 112 }, 'cancelled', { pending: true });
  s += phone(330, 72, 54, 84) + keyIcon(337, 100, 40, 'partial');
  return s;
};

mkdirSync(OUT, { recursive: true });
const written = Object.entries(diagrams).filter(([slug]) => !SCENE_OWNED.has(slug));
for (const [slug, draw] of written) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="1200" height="675" ` +
    `fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" ` +
    `style="display:block;width:100%;height:auto">${draw()}</svg>\n`;
  writeFileSync(path.join(OUT, `${slug}.svg`), svg);
}
console.log(
  `wrote ${written.length} diagrams to ${OUT} (${SCENE_OWNED.size} drawn by build-scenes.ts)`
);
