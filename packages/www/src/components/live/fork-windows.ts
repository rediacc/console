/**
 * The fork address story told by two small browser windows (ForkWindows.tsx), pure so it is testable without a
 * browser: the addresses, the steps, the order counters and the words. The home Fork tab plays it after its fork
 * row settles (TabChatDemo.tsx); the environment-cloning pilot page reuses the component.
 *
 * Facts (BRIEF section 4 and the fork address system):
 * - The original serves at https://{svc}.{repo}.{machine}.{base}; a fork tagged {tag} at
 *   https://{svc}-fork-{tag}.{repo}.{machine}.{base} (private/renet/pkg/router/routes.go:320,
 *   src/content/docs/en/rules-of-rediacc-networking.md). The fork reuses the parent's wildcard certificate, so
 *   HTTPS is valid at once.
 * - The reflink copy of a 2 GB repo took 64 ms (public/assets/tutorials/tutorial-forking.cast). The fork shares
 *   the original's disk until it writes; the original's disk is untouched.
 * - A new fork starts with an empty secrets map and reaches only container registries, so it cannot email
 *   customers or take payments (src/content/docs/en/repositories-secrets.md, rules-of-rediacc-networking.md).
 *
 * The shop, its version numbers and its order counts are invented.
 */

export interface ForkAddress {
  /** The service, for example `shop`. */
  svc: string;
  /** The repo, for example `billing-api`. */
  repo: string;
  /** The machine, for example `fra-1`. */
  machine: string;
  /** The base domain, for example `acme.example`. */
  base: string;
  /** The fork's tag, for example `upgrade`. */
  tag: string;
}

/** The home's invented shop (the Fork tab's chat forks billing-api@fra-1 with --tag upgrade). */
export const HOME_FORK_ADDRESS: ForkAddress = {
  svc: 'shop',
  repo: 'billing-api',
  machine: 'fra-1',
  base: 'acme.example',
  tag: 'upgrade',
};

/** The two addresses, the fork's split around the inserted segment. */
export function forkAddressOf(a: ForkAddress): {
  original: string;
  fork: string;
  head: string;
  inserted: string;
  tail: string;
} {
  const head = `https://${a.svc}`;
  const inserted = `-fork-${a.tag}`;
  const tail = `.${a.repo}.${a.machine}.${a.base}`;
  return { original: head + tail, fork: head + inserted + tail, head, inserted, tail };
}

/**
 * The story's steps, in order: 0 the fork opens at its own address, 1 the upgrade lands on the copy only, 2 a
 * test order on the copy while the live shop keeps taking orders, 3 the copy's email and charge are blocked.
 */
export const FORK_STEPS = ['address', 'upgrade', 'serving', 'blocked'] as const;
export type ForkStep = (typeof FORK_STEPS)[number];
export const LAST_FORK_STEP = FORK_STEPS.length - 1;

/** How long each step shows in the home player: its motion plus its new words read at about 200 words a minute. */
export const FORK_STEP_MS: Readonly<Record<ForkStep, number>> = {
  address: 5000,
  upgrade: 3500,
  serving: 4000,
  blocked: 6000,
};

/**
 * The motion inside step 0: the wait before the address changes, a character, the page's load. The copy's page
 * shows with its address, after at most a 300 ms skeleton (round 3, item 6: a grey placeholder for seconds).
 */
export const FORK_MORPH_TIMING = { startMs: 80, perCharMs: 16, loadMs: 0 } as const;

/** The live shop takes an order every this many ms while the story plays. */
export const ORDER_TICK_MS = 2600;

/** The invented shop: its version before and after the upgrade, and its order count when the fork is made. */
export const SHOP = { version: '2.4', upgraded: '3.0', orders: 1284 } as const;

/**
 * The order counters: the fork copies the original's count at step 0 and keeps it (`atFork`), gaining only its
 * one test order; the live shop is already past it and keeps taking orders on its own (`ticks`, never fewer than
 * the step so a jump still shows it moving on). Round 3, item 5: a copy count that followed the live one read as
 * "falling behind".
 */
export function ordersOf(
  step: number,
  ticks: number
): { original: number; atFork: number; test: boolean } {
  return {
    original: SHOP.orders + 2 + Math.max(ticks, step),
    atFork: SHOP.orders,
    test: step >= 2,
  };
}

/** The captions of the steps (the tab's StepNav, after the fork row's own), six words or fewer each. */
export const FORK_STEP_CAPTIONS: Readonly<Record<ForkStep, readonly [string, string]>> = {
  address: ['visual.captions.forkWindows.address', 'Fork live at its own address'],
  upgrade: ['visual.captions.forkWindows.upgrade', 'Upgrade only the copy'],
  serving: ['visual.captions.forkWindows.serving', 'Production keeps serving'],
  blocked: ['visual.captions.forkWindows.blocked', "Copies can't email or charge"],
};

/** The words inside and under the windows. Keys `visual.forkWindows.*`. */
export const FORK_WINDOWS_TEXT = {
  alt: [
    'visual.forkWindows.alt',
    'Two browser windows: the live shop keeps taking orders at its address while its fork, at the same address with -fork-upgrade added and HTTPS at once, gets the upgrade and a test order but is blocked from emailing customers or charging cards.',
  ],
  shop: ['visual.forkWindows.shop', 'acme shop'],
  live: ['visual.forkWindows.live', 'Live'],
  orders: ['visual.forkWindows.orders', 'Orders today'],
  copied: ['visual.forkWindows.copied', 'Copied in 64 ms'],
  upgraded: ['visual.forkWindows.upgraded', 'Upgrade applied'],
  testOrder: ['visual.forkWindows.testOrder', 'Test order placed'],
  atFork: ['visual.forkWindows.atFork', '{{count}} at fork'],
  plusTest: ['visual.forkWindows.plusTest', '+ 1 test'],
  stillTaking: ['visual.forkWindows.stillTaking', 'still taking orders'],
  unchanged: ['visual.forkWindows.unchanged', 'Live shop unchanged'],
  email: ['visual.forkWindows.email', 'Send confirmation email'],
  charge: ['visual.forkWindows.charge', 'Charge card'],
  blocked: [
    'visual.forkWindows.blocked',
    "Blocked: test copies can't email customers or take payments",
  ],
  note: [
    'visual.forkWindows.note',
    "Shares the original's disk; only changes take space. The original keeps serving.",
  ],
} as const;

export type ForkWindowsLabels = { -readonly [K in keyof typeof FORK_WINDOWS_TEXT]: string };

type Translate = (key: string, fallback?: string) => string;

/** The windows' words in the page's language. */
export function forkWindowsLabelsOf(t: Translate): ForkWindowsLabels {
  const out = {} as ForkWindowsLabels;
  for (const [name, [key, en]] of Object.entries(FORK_WINDOWS_TEXT))
    out[name as keyof ForkWindowsLabels] = t(key, en);
  return out;
}

/** The step captions in the page's language, in story order. */
export function forkCaptionsOf(t: Translate): string[] {
  return FORK_STEPS.map((step) => t(...FORK_STEP_CAPTIONS[step]));
}
