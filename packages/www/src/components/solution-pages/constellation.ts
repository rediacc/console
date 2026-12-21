/**
 * Build-time layout solver for the solution constellation.
 *
 * Geometry is deterministic polar math from each page's `role` in
 * `SOLUTION_PAGES`: three verb anchors (Copy / Test / Recover) sit on an
 * ellipse around an empty centre, each arm's pages hang off its anchor as a
 * CHAIN along the arc (adjacent short hops, a few long reaches - not a spoke
 * fan, which would read as a sunburst), and the five `property` pages sit as
 * an inner ring around the centre. The centre stays empty on purpose: it is
 * the permanent landing zone for the popover, which is why this design never
 * needs CSS anchor positioning.
 *
 * Everything here runs in Astro frontmatter, so the solver ships zero bytes.
 * The SVG edges and the HTML node positions are derived from the SAME arrays,
 * so they cannot drift.
 *
 * RTL: `x <- W - x` is applied ONCE here, at build time, to nodes and edges
 * together. Node positions are consumed as physical left/top percentages with
 * PRE-MIRRORED coordinates - do not "improve" that to inset-inline-start, or
 * the mirror applies twice and Arabic silently flips back to LTR.
 */
import { SOLUTION_PAGES, type SolutionRole } from '../../config/solution-pages';

export type ConstellationPreset = 'full' | 'compact' | 'related';

interface CxPlaced {
  kind: 'centre' | 'anchor' | 'solution';
  /** For anchors: the arm role. For solutions: the page's role. */
  role: SolutionRole | null;
  /** Solution slug (solution nodes only). */
  slug: string | null;
  /** ViewBox coordinates. */
  x: number;
  y: number;
  /** Percent coordinates for the HTML layer, 2dp. */
  px: number;
  py: number;
  /** Bottom-half nodes render their label above the dot so it stays in frame. */
  flip: boolean;
}

interface CxEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Line length, for the build-time stroke-dash draw-in. */
  len: number;
}

export interface CxLayout {
  width: number;
  height: number;
  centre: CxPlaced;
  anchors: CxPlaced[];
  /** Solution nodes grouped by arm role, in chain order. */
  arms: Record<SolutionRole, CxPlaced[]>;
  edges: CxEdge[];
}

const DEG = Math.PI / 180;
const DEFAULT_OTHER_THETA = 270;

interface Geometry {
  width: number;
  height: number;
  /**
   * The layout ellipse's half-axes: where the arms sit, not a corner radius of anything drawn (the drawing's
   * strokes and radii come from the visual kit).
   */
  halfX: number;
  halfY: number;
  /** Arc step between adjacent arm nodes, degrees. */
  step: Record<'copy' | 'test' | 'recover', number>;
  /** Radial reach of arm nodes: base + alternating stagger (the "scatter"). */
  reach: Record<'copy' | 'test' | 'recover', number>;
  stagger: Record<'copy' | 'test' | 'recover', number>;
  /** Property ring reach as a fraction of halfX / halfY. */
  ringX: number;
  ringY: number;
  /** Centre exclusion ellipse half-axes (the headline's footprint). */
  holeA: number;
  holeB: number;
}

/**
 * The `related` preset (the solution page template's "Explore Other Solutions", SolutionTemplate.astro): the
 * page's own role is the subject, so its arm opens across the top of the frame instead of crowding one side,
 * its nodes fanning up from an anchor just above the centre; the other two arms' anchors sit low left and low right as
 * links to their groups on the homepage. The compact preset drew one full arm against three bare words
 * (measured at 1440 on environment-cloning: four nodes packed into the left 420px of a 1440px frame).
 */
const RELATED = {
  /** The focus anchor's distance from the centre, as a fraction of the ellipse. */
  focusReach: 0.3,
  /** The focus arm's widest spread, degrees, and its largest step between nodes. */
  spread: 120,
  maxStep: 40,
  /** The other two anchors, in canonical role order. */
  otherTheta: [215, 325],
  /**
   * The other two arms' neighbours (NEIGHBOURS) hang below their anchors as a small fan: horizontal gap between
   * nodes, drop below the anchor and the alternating extra drop, in viewBox units.
   */
  sideGap: 150,
  sideDrop: 82,
  sideStagger: 22,
  /** A property page's three anchors: a row below the centre, spread as a fraction of halfX, dropped as one of halfY. */
  propertyRow: { spread: 0.9, drop: 0.55 },
} as const;

/**
 * The pages a related constellation shows for an arm that is NOT the page's own: two or three neighbours each, so
 * every anchor carries nodes (an anchor floating alone read as a dead end on the pilot). Picked for the story each
 * group tells, each with a sample chat so a click plays it.
 */
const NEIGHBOURS: Record<'copy' | 'test' | 'recover', readonly string[]> = {
  copy: ['environment-cloning', 'production-parity', 'kubernetes-cluster-mobility'],
  test: ['failover-testing', 'backup-verification', 'vulnerability-management'],
  recover: ['rapid-recovery', 'instant-recovery', 'immutable-backups'],
};

/**
 * The node set of the solution page template's related constellation: the page's whole group plus the
 * neighbours of every other arm. A `property` page (an inner ring, no arm) shows its ring and every arm's
 * neighbours.
 */
export function relatedSlugs(role: SolutionRole): string[] {
  const own = slugsForRole(role);
  const others = (['copy', 'test', 'recover'] as const)
    .filter((r) => r !== role)
    .flatMap((r) => NEIGHBOURS[r]);
  return [...own, ...others.filter((s) => !own.includes(s))];
}

const GEOMETRY: Record<ConstellationPreset, Geometry> = {
  full: {
    width: 1440,
    height: 800,
    halfX: 470,
    halfY: 250,
    step: { copy: 21, test: 16, recover: 19 },
    reach: { copy: 1.34, test: 1.34, recover: 1.28 },
    stagger: { copy: 0.12, test: 0.12, recover: 0.1 },
    ringX: 0.85,
    ringY: 0.9,
    /* Half-axes of the ellipse the centre headline occupies; centre-radiating
       edges start OUTSIDE it so no hairline crosses the text. */
    holeA: 205,
    holeB: 112,
  },
  compact: {
    width: 1440,
    height: 580,
    halfX: 470,
    halfY: 172,
    step: { copy: 20, test: 21, recover: 20 },
    reach: { copy: 1.35, test: 1.32, recover: 1.38 },
    stagger: { copy: 0.1, test: 0.13, recover: 0.09 },
    ringX: 0.85,
    ringY: 0.95,
    holeA: 140,
    holeB: 55,
  },
  related: {
    width: 1440,
    height: 520,
    halfX: 520,
    halfY: 175,
    step: { copy: 40, test: 40, recover: 40 },
    reach: { copy: 0.92, test: 0.92, recover: 0.92 },
    stagger: { copy: 0.06, test: 0.06, recover: 0.06 },
    ringX: 0.85,
    ringY: 0.95,
    holeA: 150,
    holeB: 40,
  },
};

/** Anchor bearings, degrees. Clockwise reading order in LTR: copy, test, recover. */
const ANCHOR_THETA: Record<'copy' | 'test' | 'recover', number> = {
  copy: 150,
  test: 30,
  recover: 270,
};

/** Property ring bearings: one at 12 o'clock, four in the diagonal gaps the
 * three anchors leave free (anchors sit at 150/30/270). */
const RING_PSI = [90, -22, -60, -120, -158] as const;

/** Keep node CENTRES far enough inside the box that a ~150px label survives. */
const MARGIN_X = 88;
const MARGIN_Y = 46;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function place(
  g: Geometry,
  kind: CxPlaced['kind'],
  role: SolutionRole | null,
  slug: string | null,
  x: number,
  y: number,
  rtl: boolean
): CxPlaced {
  const cx = clamp(x, MARGIN_X, g.width - MARGIN_X);
  const cy = clamp(y, MARGIN_Y, g.height - MARGIN_Y);
  const mx = rtl ? g.width - cx : cx;
  return {
    kind,
    role,
    slug,
    x: mx,
    y: cy,
    px: Number(((mx / g.width) * 100).toFixed(2)),
    py: Number(((cy / g.height) * 100).toFixed(2)),
    flip: cy > g.height * 0.55,
  };
}

const ARC_ROLES = ['copy', 'test', 'recover'] as const;
type ArcRole = (typeof ARC_ROLES)[number];

/** A viewBox point before the RTL mirror. */
interface Point {
  x: number;
  y: number;
}

/**
 * An anchor's bearing and its distance from the centre (1 = on the ellipse). The `related` preset opens the focus
 * arm across the top (its anchor just above the centre) and sets the other two low left and low right.
 */
function bearingOf(
  role: ArcRole,
  focus: SolutionRole | undefined
): { theta: number; reach: number } {
  if (!focus || focus === 'property') return { theta: ANCHOR_THETA[role], reach: 1 };
  if (role === focus) return { theta: 90, reach: RELATED.focusReach };
  const others = ARC_ROLES.filter((r) => r !== focus);
  return { theta: RELATED.otherTheta[others.indexOf(role)] ?? DEFAULT_OTHER_THETA, reach: 1 };
}

/** An anchor's position: on its bearing, or, in a property page's related frame, in a row below the centre. */
function anchorPoint(
  g: Geometry,
  role: ArcRole,
  preset: ConstellationPreset,
  focus: SolutionRole | undefined
): Point {
  const cx = g.width / 2;
  const cy = g.height / 2;
  if (preset === 'related' && focus === 'property') {
    return {
      x: cx + (ARC_ROLES.indexOf(role) - 1) * g.halfX * RELATED.propertyRow.spread,
      y: cy + g.halfY * RELATED.propertyRow.drop,
    };
  }
  const { theta, reach } = bearingOf(role, preset === 'related' ? focus : undefined);
  return {
    x: cx + g.halfX * reach * Math.cos(theta * DEG),
    y: cy - g.halfY * reach * Math.sin(theta * DEG),
  };
}

/** A fan's step between nodes, degrees: evenly over RELATED.spread, at most RELATED.maxStep, left to right. */
function fanStep(n: number): number {
  return -Math.min(RELATED.maxStep, n > 1 ? RELATED.spread / (n - 1) : 0);
}

/** `n` nodes along the ellipse around bearing `theta`, `step` degrees apart, every other one reaching further. */
function arcPoints(
  g: Geometry,
  theta: number,
  step: number,
  n: number,
  reach: number,
  stagger: number
): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const phi = theta + (i - (n - 1) / 2) * step;
    const s = reach + (i % 2) * stagger;
    return {
      x: g.width / 2 + g.halfX * s * Math.cos(phi * DEG),
      y: g.height / 2 - g.halfY * s * Math.sin(phi * DEG),
    };
  });
}

/** `n` neighbours hanging below an anchor in a small fan (RELATED.side*). */
function sidePoints(anchor: Point, n: number): Point[] {
  return Array.from({ length: n }, (_, i) => ({
    x: anchor.x + (i - (n - 1) / 2) * RELATED.sideGap,
    y: anchor.y + RELATED.sideDrop + (i % 2) * RELATED.sideStagger,
  }));
}

/**
 * The edge from `a` to `b`. Edges radiating from the centre start at the rim of the headline's exclusion ellipse,
 * so no hairline runs under the text.
 */
function edgeOf(g: Geometry, a: CxPlaced, b: CxPlaced): CxEdge {
  let sx = a.x;
  let sy = a.y;
  if (a.kind === 'centre') {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    // The point where the centre->b ray leaves the exclusion ellipse is exactly (dx, dy) / norm from the centre. Only trim when b is outside the ellipse (norm > 1), otherwise the edge would invert.
    const norm = Math.hypot(dx / g.holeA, dy / g.holeB);
    if (norm > 1) {
      sx = a.x + dx / norm;
      sy = a.y + dy / norm;
    }
  }
  return {
    x1: Math.round(sx),
    y1: Math.round(sy),
    x2: Math.round(b.x),
    y2: Math.round(b.y),
    len: Math.round(Math.hypot(sx - b.x, sy - b.y)),
  };
}

/** Where an arm's nodes go, whether their labels flip above the dots, and whether each ties to the one before. */
interface ArmLayout {
  points: Point[];
  flip: boolean | undefined;
  chain: boolean;
}

/**
 * An arm's nodes. Usually a CHAIN along the arc. In a related frame the focus arm spreads evenly over the top, at
 * most RELATED.spread degrees wide, first node on the left, each node tied to the anchor (a fan); its edges rise to
 * the dots from below, so its labels sit above them. The other arms' neighbours hang below their anchors in a
 * small fan, labels under the dots.
 */
function armLayout(
  g: Geometry,
  role: ArcRole,
  n: number,
  anchor: Point,
  preset: ConstellationPreset,
  focus: SolutionRole | undefined
): ArmLayout {
  const related = preset === 'related' && focus !== undefined;
  if (related && role !== focus)
    return { points: sidePoints(anchor, n), flip: false, chain: false };
  const { theta } = bearingOf(role, related ? focus : undefined);
  const step = related ? fanStep(n) : g.step[role];
  const points = arcPoints(g, theta, step, n, g.reach[role], g.stagger[role]);
  return related ? { points, flip: true, chain: false } : { points, flip: undefined, chain: true };
}

/**
 * The property ring's nodes: an inner ring around the centre; in a property page's related frame the subject, a
 * fan across the top tied to the centre with labels above the dots (the arms stand in a row below, anchorPoint).
 */
function ringLayout(
  g: Geometry,
  n: number,
  preset: ConstellationPreset,
  focus: SolutionRole | undefined
): { points: Point[]; flip: boolean | undefined } {
  if (preset === 'related' && focus === 'property') {
    return { points: arcPoints(g, 90, fanStep(n), n, g.reach.copy, g.stagger.copy), flip: true };
  }
  const points = Array.from({ length: n }, (_, i) => {
    const psi = RING_PSI[i % RING_PSI.length] as number;
    return {
      x: g.width / 2 + g.halfX * g.ringX * Math.cos(psi * DEG),
      y: g.height / 2 - g.halfY * g.ringY * Math.sin(psi * DEG),
    };
  });
  return { points, flip: undefined };
}

/** Object-key order of SOLUTION_PAGES is the canonical arm order. */
export function slugsForRole(role: SolutionRole): string[] {
  return Object.keys(SOLUTION_PAGES).filter((slug) => SOLUTION_PAGES[slug].role === role);
}

/**
 * Solve the layout.
 *
 * @param preset  'full' (the /solutions page, all 21) or 'compact' (a filtered
 *                node set in a shorter frame - hero slot, explore/related slots).
 * @param include solution slugs to render. Empty array = anchors + centre only
 *                (the 4-object hero density). Order within an arm always follows
 *                config key order regardless of the caller's order.
 * @param rtl     mirror the whole coordinate field once.
 * @param focus   the `related` preset's subject: the page's own role, whose arm opens across the top. A
 *                `property` page's ring (no arm) fans across the top instead, the three arms in a row below.
 */
export function buildConstellation(
  preset: ConstellationPreset,
  include: readonly string[],
  rtl: boolean,
  focus?: SolutionRole
): CxLayout {
  const g = GEOMETRY[preset];
  const cx = g.width / 2;
  const cy = g.height / 2;
  const wanted = new Set(include);

  const centre = place(g, 'centre', null, null, cx, cy, rtl);
  const anchors: CxPlaced[] = [];
  const arms: Record<SolutionRole, CxPlaced[]> = { copy: [], test: [], recover: [], property: [] };
  const edges: CxEdge[] = [];

  const edge = (a: CxPlaced, b: CxPlaced) => edges.push(edgeOf(g, a, b));

  const solution = (role: SolutionRole, slug: string, p: Point, flip: boolean | undefined) => {
    const node = place(g, 'solution', role, slug, p.x, p.y, rtl);
    if (flip !== undefined) node.flip = flip;
    arms[role].push(node);
    return node;
  };

  for (const role of ARC_ROLES) {
    const a = anchorPoint(g, role, preset, focus);
    const anchor = place(g, 'anchor', role, null, a.x, a.y, rtl);
    anchors.push(anchor);
    edge(centre, anchor);
    const armSlugs = slugsForRole(role).filter((s) => wanted.has(s));
    const arm = armLayout(g, role, armSlugs.length, a, preset, focus);
    let prev = anchor;
    armSlugs.forEach((slug, i) => {
      const node = solution(role, slug, arm.points[i] as Point, arm.flip);
      edge(prev, node);
      if (arm.chain) prev = node;
    });
  }

  const ring = slugsForRole('property').filter((s) => wanted.has(s));
  const around = ringLayout(g, ring.length, preset, focus);
  ring.forEach((slug, i) =>
    edge(centre, solution('property', slug, around.points[i] as Point, around.flip))
  );

  return { width: g.width, height: g.height, centre, anchors, arms, edges };
}

/**
 * Where each page's short label and blurb lived before the harvest: the page's
 * OWN entry in its `explore.solutions[]` array (deleted by the consolidated
 * i18n pass; see the w9 harvest artifact). Until `pages.solutionPages.<key>.label`
 * and `.blurb` land in the catalogs, the component falls back to reading these
 * paths so every locale keeps its already-naturalized short titles. After the
 * harvest lands, the primary keys win and these paths no longer resolve, which
 * is harmless: the fallback is only consulted when the primary key is absent.
 *
 * `data-sovereignty` is the one slug NO explore array references (0 of 180),
 * so its label/blurb are net-new English pending the operator's wording.
 */
export const LEGACY_EXPLORE_SOURCE: Record<string, { ck: string; idx: number }> = {
  'environment-cloning': { ck: 'environmentCloning', idx: 0 },
  'infrastructure-costs': { ck: 'infrastructureCosts', idx: 2 },
  'production-parity': { ck: 'productionParity', idx: 1 },
  integrations: { ck: 'integrations', idx: 3 },
  'immutable-backups': { ck: 'immutableBackups', idx: 0 },
  'migration-safety': { ck: 'migrationSafety', idx: 2 },
  'instant-recovery': { ck: 'instantRecovery', idx: 2 },
  'safe-os-testing': { ck: 'safeOsTesting', idx: 2 },
  'retention-compliance': { ck: 'retentionCompliance', idx: 1 },
  'cloud-outage-protection': { ck: 'cloudOutageProtection', idx: 0 },
  'failover-testing': { ck: 'failoverTesting', idx: 2 },
  'backup-verification': { ck: 'backupVerification', idx: 0 },
  'vulnerability-management': { ck: 'vulnerabilityManagement', idx: 2 },
  'ai-pentesting': { ck: 'aiPentesting', idx: 0 },
  encryption: { ck: 'encryption', idx: 0 },
  'continuous-security-testing': { ck: 'continuousSecurityTesting', idx: 1 },
  'audit-trail': { ck: 'auditTrail', idx: 1 },
  'rapid-recovery': { ck: 'rapidRecovery', idx: 1 },
  'kubernetes-cluster-mobility': { ck: 'kubernetesClusterMobility', idx: 0 },
  'vendor-lock-in': { ck: 'vendorLockIn', idx: 1 },
};

/*
 * EN_FALLBACK was removed on 2026-08-19. It held one entry, `data-sovereignty`,
 * whose blurb was BYTE-IDENTICAL to the live catalog value at
 * `pages.solutionPages.dataSovereignty.blurb`, with nothing keeping the two in
 * step.
 *
 * It was dead, and measurably: all 13 locales carry both `label` and `blurb` for
 * that key, properly naturalized (tr reads "Sunucularınız, anahtarlarınız, yargı
 * yetkiniz."), so `t(key, '')` never returned empty and the `||` never reached
 * the fallback in any language.
 *
 * Removing rather than syncing, because it was worse than redundant. The
 * condition it guarded -- a locale missing that key -- is exactly what
 * `check:i18n:completeness` FAILS CLOSED on. A silent English fallback would
 * have served stale copy while looking fine, muting a gate designed to shout.
 *
 * `|| slug` in SolutionConstellation.astro remains as the genuine last resort:
 * it degrades to an identifier, which is visibly wrong, rather than to English
 * prose, which is invisibly wrong.
 */
