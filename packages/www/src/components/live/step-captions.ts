/**
 * The step captions under each live picture and the words of its step control (blind panel rounds 0 and 1: a
 * short numbered line that says what the picture is doing now, tied to what the picture shows, and steps a
 * visitor can move through). Keys under `visual.captions.*`, `visual.steps.*` and `visual.nav.*`; the English
 * here is the dev server's fallback until the keys reach en.json (a production build refuses fallbacks,
 * src/i18n/translator.ts).
 *
 * Every number is proven (BRIEF section 4): fork 64 ms reflink and about 12 s for a 2 GB repo
 * (public/assets/tutorials/tutorial-forking.cast); 20.5 s downtime for a 2 GB repo
 * (public/assets/tutorials/tutorial-live-migration.cast); 4 MiB changed cells, encrypted data only, create-only
 * uploads and verified snapshots (agent/plans/PLAN-backup-program.md); the passkey approval of one command and
 * the rehearse-then-apply fix (agent/plans/PLAN-ai-security-fixes-mobile.md, strategy S1).
 */

export const CAPTION_SETS = {
  hero: {
    ask: 'Ask in plain words',
    run: 'Runs one rdc command',
    see: 'Shows what ran',
    answer: 'Shows the result',
  },
  fork: {
    source: 'shop keeps running untouched',
    shared: 'Fork shares the same disk blocks',
    // The run's row still reads Running here: later steps finish the fork (F5 review, item 1).
    reflink: 'Copied in 64 ms, finishing setup',
    diverge: 'Only fork changes take space',
  },
  backup: {
    changed: 'Only changed 4 MiB cells upload',
    encrypted: 'Encrypted before it leaves',
    store: 'Store sees only encrypted data',
    keep: 'Uploads are create-only',
    verified: 'Snapshot verified (read back)',
  },
  migrate: {
    copy: 'Copy data while app runs',
    sync: 'Brief stop, final sync',
    downtime: '20.5 s downtime, 2 GiB app',
    done: 'Now live on {targetCity}',
  },
  /**
   * The vulnerability chat's captions for every answer of its strategy card; each path shows its own in order
   * (question-captions.ts). A copy needs no approval; the passkey approves every change to production.
   */
  ai: {
    exposure: 'Exposure to known exploited vulnerability',
    asks: 'Asks before it changes anything',
    scope: 'Asks two questions before the copy',
    scopeOnly: 'Asks what one approval covers',
    safeCopy: 'A final copy gets the fix',
    copyRuns: 'The test copy starts alone',
    copyClean: 'Copy checked: not exposed',
    snapshot: 'A saved copy comes first',
    saved: 'Saved copy first, then your passkey',
    dataLoss: 'Asks again before losing any data',
    waiting: 'Waiting for your passkey',
    signs: 'Passkey signs exactly one command',
    signsEach: 'Every live change needs a passkey',
    restarted: 'shop restarts on the fixed version',
    fixed: 'Production fixed and checked again',
    paused: 'Shop paused behind a maintenance page',
    promoted: 'The fix is live, orders reopen',
    promotedCopy: 'The fixed version is now live',
    skipped: 'Skipped with a reason, nothing changed',
  },
  /**
   * The OS update chat of the safe-os-testing page: tried on a copy, then a card on how the live website gets it
   * (the swap asks its own data-loss card before the promote).
   */
  osUpdate: {
    copy: 'Updates tried on a website copy',
    asks: 'Asks how the website gets them',
    snapshot: 'Saved copy before the website changes',
    dataLoss: 'Asks again before losing any changes',
    waiting: 'Waiting for your passkey',
    signs: 'Passkey signs exactly one command',
    updated: 'Live website runs the updated packages',
    swapped: 'The tested copy is now live',
    waitingClick: 'Waiting for your approval',
    clicks: 'One click approves the delete',
    deleted: 'Copy deleted, live website unchanged',
    liveChecked: 'Live website checked: healthy',
  },
  /** The backup check (no card: reads and the snapshot run on their own). */
  backupCheck: {
    status: "Reads each repo's newest backup",
    snapshot: 'Backs up files, changed cells only',
    verify: 'Reads snapshots back to verify them',
  },
  /** The move (no card: the target check runs on its own, the move waits for the passkey). */
  moveCheck: {
    target: 'Checks the target machine first',
    waiting: 'The move waits for your passkey',
    signs: 'Passkey signs exactly one command',
    moving: 'Copies data while files keeps running',
  },
} as const;

export type CaptionSet = keyof typeof CAPTION_SETS;

/** The caption sets of the home player's picture chats (home-acts.ts PICTURE_ACTS). */
export type TabSet = 'fork' | 'backup' | 'migrate';

/**
 * Where each tab caption starts, as a state of the picture (round 1: captions followed a timer and ran ahead of
 * the picture). `start`: the labelled start frame. `step`: the frame after a step starts or ends. `data`: the
 * frame after a run value arrives. `result`: the end frame. `settled`: `n` beats past the end frame, the
 * families' settled pose (a fork's own block, a snapshot's ticks).
 */
export type CaptionAnchor =
  | { at: 'start' }
  | { at: 'step'; step: string; edge: 'start' | 'done' }
  | { at: 'data'; key: string }
  | { at: 'result' }
  | { at: 'settled'; n: number };

export const CAPTION_ANCHORS: Readonly<Record<TabSet, readonly CaptionAnchor[]>> = {
  fork: [
    { at: 'start' },
    { at: 'step', step: 'cow_reflink', edge: 'start' },
    { at: 'step', step: 'cow_reflink', edge: 'done' },
    { at: 'settled', n: 1 },
  ],
  backup: [
    { at: 'start' },
    { at: 'step', step: 'backup_push', edge: 'start' },
    { at: 'step', step: 'backup_push', edge: 'done' },
    { at: 'settled', n: 1 },
    { at: 'settled', n: 2 },
  ],
  migrate: [
    { at: 'start' },
    { at: 'step', step: 'compose_down', edge: 'start' },
    // The downtime shows in the picture's result line once it settles (round 3: the caption ran ahead of it).
    { at: 'settled', n: 1 },
    { at: 'settled', n: 2 },
  ],
};

/**
 * A caption that stays up for less than the usual 2.5 s, by tab and caption index: the backup's two closing
 * proofs (create-only uploads, the read-back check) show 1.5 s each over their own overlay (round 3, item 4).
 */
export const CAPTION_MS: Readonly<Partial<Record<TabSet, Readonly<Record<number, number>>>>> = {
  backup: { 3: 1500, 4: 1500 },
};

/**
 * Plain words for the run steps the tabs show (round 1: "Cow reflink", "Luks unmount" and "Repo delete" read as
 * jargon or alarm). Keys `visual.steps.<step>`.
 */
export const PLAIN_STEPS = {
  network_floor: 'Set up network',
  cow_sync: 'Flush data to disk',
  cow_reflink: 'Share disk blocks',
  step_claim: 'Start the copy',
  identity_refresh: 'Give fork its own name',
  luks_unmount: 'Lock encrypted disk',
  compose_down: 'Stop the app',
  docker_stop: 'Stop containers',
  dns: 'Point traffic to new machine',
  repo_delete: 'Remove old copy',
  config: 'Load settings',
  ssh_connect: 'Connect to machine',
  machine_verify: 'Check machine identity',
  backup_push: 'Upload changed parts',
  snapshot: 'Take snapshot',
  transfer: 'Copy data',
  cutover_complete: 'Switch-over done',
} as const;

export type PlainStep = keyof typeof PLAIN_STEPS;

/** The steps each tab lists beside its picture; migrate keeps four of its eleven. */
export const SHOWN_STEPS: Readonly<Record<TabSet, readonly PlainStep[]>> = {
  fork: ['network_floor', 'cow_sync', 'cow_reflink', 'step_claim', 'identity_refresh'],
  backup: ['config', 'ssh_connect', 'backup_push'],
  migrate: ['transfer', 'compose_down', 'cutover_complete', 'dns'],
};

/** A hint line under a tab's picture, when its picture needs one. */
export const TAB_HINTS: Readonly<Partial<Record<TabSet, readonly [string, string]>>> = {
  backup: ['visual.captions.backup.cellHint', '4 MiB cell = a piece of the disk'],
};

/** The backup tab's overlays over its settled picture (TabChatDemo.tsx BackupProof). Keys `visual.backupProof.*`. */
export const BACKUP_PROOF_TEXT = {
  noDelete: ['visual.backupProof.noDelete', "Machines can't delete"],
  delete: ['visual.backupProof.delete', 'Delete'],
  readBack: ['visual.backupProof.readBack', 'Read back and checked'],
} as const;

/** The vulnerability story's closing card and the check row's subtitle (LiveChatDemo.tsx). Keys `visual.summary.cve.*`. */
export const CVE_SUMMARY_TEXT = {
  severity: ['visual.summary.cve.severity', 'Known exploited vulnerability · critical'],
  title: ['visual.summary.cve.title', 'Summary'],
  exposed: ['visual.summary.cve.exposed', 'Was exposed: RDC-2026-0001 (known exploited, critical)'],
  fixed: ['visual.summary.cve.fixed', 'Fixed: shop runs the fixed version (v2.4.1)'],
  recheck: ['visual.summary.cve.recheck', 'Re-check: not exposed'],
  promoted: ['visual.summary.cve.promoted', 'Fixed: the copy with v2.4.1 now serves as shop'],
  lostOrders: ['visual.summary.cve.lostOrders', 'Orders after 14:02: only in the kept old copy'],
  unchanged: ['visual.summary.cve.unchanged', 'Changed: nothing, as asked'],
} as const;

/**
 * The question card's website lines (QuestionChat.tsx), keys `visual.question.*`: the "Something else" field's
 * tooltip where the demo cannot type an order; the cue on the card while it waits for the visitor, and the cue
 * that says the demo itself answers when nobody picks (blind panel QC: the pointer read as the visitor's own
 * click).
 */
export const QUESTION_TEXT = {
  otherDemo: ['visual.question.otherDemo', 'In this demo, pick one of the options above'],
  yourTurn: ['visual.question.yourTurn', 'Your turn: pick an answer'],
  picking: ['visual.question.picking', 'Picking the recommended answer'],
  typing: ['visual.question.typing', 'Typing a different answer'],
  follow: ['visual.question.follow', 'The demo answers with the marked option'],
} as const;

/**
 * The answered record's two lines on the site (the portal's aiChat `questionAsked` and `questionAnswer`, overridden by
 * chat-stage-data.ts chatStrings): the record sits in the person's bubble, so it names who asked and who answered
 * (cards fix 2026-12-14, item 6: "Asked: ..." read as if the person had asked). Keys `visual.question.*`.
 */
export const ANSWER_TEXT = {
  questionAsked: ['visual.question.asked', 'The AI asked: {{question}}'],
  questionAnswer: ['visual.question.answered', 'You answered: {{answer}}'],
} as const;

export type CardWords = { -readonly [K in keyof typeof QUESTION_TEXT]: string };

/** The words of the step control (StepNav.tsx). */
export const NAV_TEXT = {
  previous: ['visual.nav.previous', 'Previous step'],
  next: ['visual.nav.next', 'Next step'],
  pause: ['visual.nav.pause', 'Pause'],
  play: ['visual.nav.play', 'Play'],
  steps: ['visual.nav.steps', 'Steps'],
  step: ['visual.nav.step', 'Step {{current}}: {{text}}'],
  chat: ['visual.nav.chat', 'Chat {{current}} of {{total}}'],
  rdcTag: ['visual.nav.rdcTag', 'rdc = the CLI on your servers'],
  chats: ['visual.nav.chats', 'Sample chats'],
} as const;

/**
 * "Step 2 of 5": the template keeps its placeholders, the island fills them. A player of several chats leads it
 * with the chat count: "Chat 1 of 3 · Step 2 of 7", the dots being the steps of the chat shown (F5 review, item 2).
 */
export const PROGRESS_KEY = 'visual.captions.progress';
export const PROGRESS_EN = 'Step {{current}} of {{total}}';

/**
 * The line before a chat's first step caption, while its worry and its question are on screen (F5 review, item 1:
 * the first caption showed over the worry's cloud, ahead of its picture).
 */
export const INTRO_TEXT = ['visual.captions.hero.ask', 'Ask in plain words'] as const;

export type NavLabels = { -readonly [K in keyof typeof NAV_TEXT]: string };

/** What the islands take: the captions in order, the progress template, the control's words, the intro line. */
export interface StepCaptions {
  items: string[];
  progress: string;
  nav: NavLabels;
  /** The line shown before the first caption (no step is current then). */
  intro?: string;
  /** The question card's words, for the chats that ask one (QUESTION_TEXT). */
  card?: CardWords;
}

type Translate = (key: string, fallback?: string) => string;

/** The control's words in the page's language (templates keep their placeholders). */
export function navLabelsOf(t: Translate): NavLabels {
  const out = {} as NavLabels;
  for (const [name, [key, en]] of Object.entries(NAV_TEXT))
    out[name as keyof NavLabels] = t(key, en);
  return out;
}

/** A caption set in the page's language. */
export function captionsOf(t: Translate, set: CaptionSet): StepCaptions {
  const items = Object.entries(CAPTION_SETS[set]).map(([step, en]) =>
    t(`visual.captions.${set}.${step}`, en)
  );
  const card = {} as CardWords;
  for (const [name, [key, en]] of Object.entries(QUESTION_TEXT))
    card[name as keyof CardWords] = t(key, en);
  return {
    items,
    progress: t(PROGRESS_KEY, PROGRESS_EN),
    nav: navLabelsOf(t),
    intro: t(...INTRO_TEXT),
    // Any chat may ask a question card (a solution chat plays its card with the plain set), so every set carries its words.
    card,
  };
}

/** The plain labels of a tab's shown steps in the page's language, by step name. */
export function plainStepsOf(t: Translate, set: TabSet): Record<string, string> {
  return Object.fromEntries(
    SHOWN_STEPS[set].map((step) => [step, t(`visual.steps.${step}`, PLAIN_STEPS[step])])
  );
}

/** Fills `{{name}}` placeholders. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return Object.entries(values).reduce(
    (out, [k, v]) => out.replaceAll(`{{${k}}}`, String(v)),
    template
  );
}

/** "Step 2 of 5 · Fork shares the same disk blocks" split in its two parts. */
export function progressOf(captions: StepCaptions, index: number): { count: string; text: string } {
  const total = captions.items.length;
  const at = Math.min(Math.max(0, index), Math.max(0, total - 1));
  return {
    count: fill(captions.progress, { current: at + 1, total }),
    text: captions.items[at] ?? '',
  };
}

/**
 * A story chat's caption set and the frame each caption starts at (live-sequence.ts framesOf). fix-a-cve asks a
 * question card and plays one path at a time: its cues are its default path's (question-path.ts, with the card's
 * asking and picking beats and each follow-up card's beat), and question-captions.ts gives every path its own
 * captions and cues (a test holds the two equal). fix-a-cve, recommended answer: 0 the question, 1 the check's row,
 * 2 the card asking, 3 the pointer picking, 4 the answer, 5 the approval scope card, 6 its answer, 7 the network
 * card, 8 its answer, 9 the fork of the test copy, 10 its start (a fork asks nothing), 11 the copy's checks, 12 the
 * copy checked, 13 the saved copy of production, 14 the held start on production, 15 the passkey, 16 the row
 * switched, 17 production checked again, 18 the closing line. The
 * backup check and the move have no card: their cues are frames of their one path. The first caption waits for the
 * first row (or the card); the question alone shows the intro line (F5 review, item 1).
 */
export const STORY_CAPTIONS: Readonly<
  Record<string, { set: CaptionSet; cues: readonly number[] }>
> = {
  'fix-a-cve': { set: 'ai', cues: [1, 2, 5, 10, 11, 13, 15, 17] },
  'check-backups': { set: 'backupCheck', cues: [1, 2, 3] },
  'move-a-repo': { set: 'moveCheck', cues: [1, 2, 3, 4] },
  'safe-os-testing': { set: 'osUpdate', cues: [1, 3, 6, 7, 8, 10] },
};

/**
 * The passkey moment's sheet (PasskeyMoment.tsx), the reduced-motion note in its place (LiveChatDemo.tsx,
 * TabChatDemo.tsx), and the plain approval click's one-command label (ApproveButtonSlot.tsx).
 */
export const PASSKEY_TEXT = {
  sheet: ['visual.passkey.sheet', 'Use your passkey to approve this one command'],
  note: ['visual.passkey.note', 'A passkey tap approved this one command.'],
  accepted: ['visual.passkey.accepted', 'Passkey accepted'],
  approve: ['visual.passkey.approve', 'Approve this step'],
} as const;
