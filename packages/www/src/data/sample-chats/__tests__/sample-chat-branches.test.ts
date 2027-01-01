import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { questionAnswerText } from '@rediacc/shared/ai/question';
import { type AiMessageBody, AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
import { parseRdcCommand } from '../../../../scripts/lib/cli-reference-catalog.js';
import { PICTURE_ACTS } from '../../../components/live/home-acts';
import { allPairs, fillMessages, fillRegions, REGIONS } from '../../../components/live/regions';
import {
  branchIdOf,
  type ChatBranch,
  inlineMessages,
  OPTION_DESCRIPTION_MAX,
  OPTION_LABEL_MAX,
  QUESTION_MAX,
  questionOf,
  RESULT_MAX,
  recommendedBranchId,
  type SampleChat,
  SampleChatSchema,
  sampleChats,
  TYPED_ORDER_MAX,
} from '../index';
import {
  chatClaimProblems,
  chatForkProblems,
  chatHoldProblems,
  chatReadFirstProblems,
  chatRecoveryProblems,
  NOTHING_LOST,
} from './hold-rules';

/**
 * The chats with a question card (PLAN-question-cards Step 2): the card, one branch per option, each branch a full
 * run to its end with its own Result line, and the single-turn `messages` a consumer without branches plays. Each
 * check below returns its problems, so a failure names the chat, the branch and the line.
 */
const repoRoot = fileURLToPath(new URL('../../../../../../', import.meta.url));
const overlayDir = `${repoRoot}packages/shared/src/cli-contract/animations/overlay/`;
const fixturesDir = `${repoRoot}private/account/ui/src/run-animations/families/fixtures/`;

/**
 * Cards v2 (2026-12-14, /tmp/cyber-work/cards-alignment.md): only the fix asks a card (the product's strategy
 * card). The backup check and the move act under the AI's rules with no card: reads and the snapshot run on their
 * own, the move waits for the passkey.
 */
const CARD_CHATS = ['fix-a-cve'] as const;
const NO_CARD = ['check-backups', 'move-a-repo'] as const;
const carded = sampleChats.filter((chat) => chat.branches !== undefined);
const byName = (a: string, b: string) => a.localeCompare(b);

/** Words the site never says about a card: no trial, no promise, and no timed default (none is shipped). */
const FORBIDDEN = [
  /\btrial\b/i,
  /guaranteed/i,
  /countdown/i,
  /auto-?pick/i,
  /\bauto(matically)? (chosen|picked|selected)\b/i,
  /\u2014|\u2013/,
  NOTHING_LOST,
];

const callsOf = (m: AiMessageBody) => (m.steps ?? []).flatMap((s) => s.calls ?? []);
const linesOf = (m: AiMessageBody) => [
  ...(m.runs ?? []).flatMap((r) => (r.commandLine ? [r.commandLine] : [])),
  ...(m.suggestions ?? []).map((s) => s.commandLine),
];
/** Whether a message calls repo promote (held or run). */
const promotes = (m: AiMessageBody) => callsOf(m).some((c) => c.toolName === 'repo_promote');
/** Whether a message runs a fork. */
const runsFork = (m: AiMessageBody) => (m.runs ?? []).some((r) => r.pathKey === 'repo fork');
const branchesOf = (chat: SampleChat): [string, ChatBranch][] =>
  Object.entries(chat.branches ?? {});
const optionsOf = (chat: SampleChat) => questionOf(chat)?.questions[0]?.options ?? [];

const longest = [...REGIONS].sort((a, b) => b.city.length - a.city.length)[0] ?? REGIONS[0];
const widest = { source: longest, target: longest } as Parameters<typeof fillRegions>[1];

/** What breaks the step and length rules in one reply (the rules of sample-chats.test.ts). */
function replyProblems(message: AiMessageBody): string[] {
  const calls = callsOf(message);
  const problems = (message.runs ?? [])
    .filter((r) => !calls.some((c) => c.toolCallId === r.toolCallId))
    .map((r) => `run ref ${r.toolCallId} has no step call`);
  const sentences = message.text.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > 2) problems.push(`${sentences.length} sentences: ${message.text}`);
  const chars = (message.steps ?? []).reduce((sum, s) => sum + (s.textChars ?? 0), 0);
  if (chars !== message.text.length) problems.push(`textChars ${chars} != ${message.text.length}`);
  for (const run of message.runs ?? []) {
    const call = calls.find((c) => c.toolCallId === run.toolCallId && c.outcome === 'ok');
    if (call?.toolName !== run.pathKey.replaceAll(' ', '_'))
      problems.push(`run ${run.toolCallId} names another tool`);
  }
  return problems;
}

/** Whether a later message resumes a held call under the same id. */
const resumedLater = (later: readonly AiMessageBody[], id: string) =>
  later.flatMap(callsOf).some((c) => c.toolCallId === id && c.outcome === 'ok');

/** Every held call is resumed later in the same branch, and its reply offers the held command. */
function holdProblems(messages: readonly AiMessageBody[]): string[] {
  return messages.flatMap((message, index) =>
    callsOf(message)
      .filter((c) => c.outcome === 'held')
      .flatMap((call) => {
        const offered = (message.suggestions ?? []).map((s) => s.pathKey.replaceAll(' ', '_'));
        return [
          ...(resumedLater(messages.slice(index + 1), call.toolCallId)
            ? []
            : [`${call.toolCallId} stays held`]),
          ...(offered.includes(call.toolName) ? [] : [`${call.toolCallId} held, not offered`]),
        ];
      })
  );
}

/** Why an option's title or example line does not fit the card. */
function optionTextProblems(option: ReturnType<typeof optionsOf>[number]): string[] {
  const line = fillRegions(option.description ?? '', widest);
  return [
    ...(option.label.length > OPTION_LABEL_MAX ? [`long title ${option.label}`] : []),
    ...(/recommended/i.test(option.label) ? [`"Recommended" in ${option.label}`] : []),
    ...(line.length === 0 || line.length > OPTION_DESCRIPTION_MAX ? [`line ${line}`] : []),
  ];
}

/** The card: one question, the recommended option first and alone, every text inside its limit. */
function cardProblems(chat: SampleChat): string[] {
  const asked = questionOf(chat);
  const question = asked?.questions[0];
  if (!asked || !question || asked.questions.length !== 1) return ['no single question'];
  const checks: [boolean, string][] = [
    [chat.trunk?.[0]?.role === 'user', 'the trunk opens with the reply'],
    [question.options[0]?.recommended === true, 'recommended is not first'],
    [question.options.filter((o) => o.recommended).length === 1, 'not one recommended'],
    [question.header.length <= 16, `header ${question.header}`],
    [fillRegions(question.question, widest).length <= QUESTION_MAX, 'long question'],
    [(chat.typedOrder?.text.length ?? 0) <= TYPED_ORDER_MAX, 'long typed order'],
  ];
  return [
    ...checks.filter(([ok]) => !ok).map(([, problem]) => problem),
    ...question.options.flatMap(optionTextProblems),
  ];
}

/** One branch per option, every branch reachable from an option or the typed order. */
function coverageProblems(chat: SampleChat): string[] {
  const ids = optionsOf(chat).map((o) => branchIdOf(chat, o.label));
  const problems = optionsOf(chat)
    .filter((_o, i) => {
      const id = ids[i];
      return id === undefined || chat.branches?.[id] === undefined;
    })
    .map((o) => `option ${o.label} has no branch`);
  const reachable = new Set([...ids, chat.typedOrder?.branch]);
  for (const [id] of branchesOf(chat)) if (!reachable.has(id)) problems.push(`${id} unreachable`);
  return problems;
}

/** Each branch opens with the answer the card records, its text the portal's answer text. */
function answerProblems(chat: SampleChat): string[] {
  const asked = questionOf(chat);
  return branchesOf(chat).flatMap(([id, branch]) => {
    const [answer, first] = branch.messages;
    const record = answer?.questionAnswer;
    const ok =
      answer?.role === 'user' &&
      record?.toolCallId === asked?.toolCallId &&
      JSON.stringify(record?.questions) === JSON.stringify(asked?.questions) &&
      answer?.text === (record ? questionAnswerText(record) : '') &&
      first?.role === 'assistant';
    return ok ? [] : [`${id} does not open with the card's answer`];
  });
}

/** Every command line of every branch, filled for every region pair, parses with the CLI catalog. */
function commandProblems(chat: SampleChat): string[] {
  const trunk = chat.trunk ?? [];
  return branchesOf(chat).flatMap(([id, branch]) =>
    allPairs()
      .flatMap((pair) => fillMessages([...trunk, ...branch.messages], pair).flatMap(linesOf))
      .filter((line) => !parseRdcCommand(line).ok)
      .map((line) => `${id}: ${line}`)
  );
}

/** Why one branch does not end on an answer with a Result line inside its limit. */
function branchEndProblems([id, branch]: [string, ChatBranch]): string[] {
  const last = branch.messages.at(-1);
  const answered = last?.role === 'assistant' && last.text.length > 0;
  const short = fillRegions(branch.result, widest).length <= RESULT_MAX;
  return [
    ...(answered ? [] : [`${id} ends without an answer`]),
    ...(short ? [] : [`${id} long result`]),
    ...holdProblems(branch.messages).map((p) => `${id}: ${p}`),
  ];
}

/** Each branch ends on an answer with its own Result line, and nothing stays held. */
function endProblems(chat: SampleChat): string[] {
  const results = branchesOf(chat).map(([, b]) => b.result);
  const shared = new Set(results).size === results.length ? [] : ['two branches share a result'];
  return [...branchesOf(chat).flatMap(branchEndProblems), ...shared];
}

/** Every reply of the chat's trunk and branches. */
const repliesOf = (chat: SampleChat): AiMessageBody[] =>
  [...(chat.trunk ?? []), ...branchesOf(chat).flatMap(([, b]) => b.messages)].filter(
    (m) => m.role === 'assistant'
  );

/** Why `messages` is not the inlined branch told as one turn, with that branch's Result line. */
function inlineProblems(chat: SampleChat): string[] {
  const card = questionOf(chat)?.toolCallId;
  const branch = chat.branches?.[chat.inline ?? recommendedBranchId(chat) ?? ''];
  if (!branch) return ['no inlined branch'];
  const same =
    JSON.stringify(chat.messages) ===
    JSON.stringify(
      inlineMessages(chat.trunk ?? [], branch).map((m) => AiMessageBodySchema.parse(m))
    );
  return [
    ...(same ? [] : ['messages differ from the inlined branch']),
    ...(chat.intent?.result === branch.result ? [] : ['the result is not the branch result']),
    // A follow-up card of the answer (the fix's scope and egress) stays; the chat's own card never shows.
    ...(chat.messages.some(
      (m) => m.question?.toolCallId === card || m.questionAnswer?.toolCallId === card
    )
      ? ['the card in messages']
      : []),
  ];
}

/** The run paths one branch of a chat runs, in order. */
function pathsOf(chat: SampleChat | undefined, id: string): string[] {
  const messages = chat?.branches?.[id]?.messages ?? [];
  return messages.flatMap((m) => m.runs ?? []).map((r) => r.pathKey);
}

/** The overlay family of a command, or undefined when the command has no overlay. */
function overlayFamily(pathKey: string): string | undefined {
  const path = `${overlayDir}${pathKey.replaceAll(' ', '.')}.json`;
  if (!existsSync(path)) return undefined;
  return (JSON.parse(readFileSync(path, 'utf8')) as { family?: string }).family;
}

const runsOf = (m: AiMessageBody) => m.runs ?? [];

/** A branch's picture: a family one of its runs plays (overlay), and a fixture of that family. */
function pictureProblems(chat: SampleChat): string[] {
  return branchesOf(chat).flatMap(branchPictureProblems);
}

/** Whether a family's fixture file exists (true when the private fixtures are not checked out). */
function hasFixture(family: string, fixture: string | null): boolean {
  const base = `${fixturesDir}${family}/${fixture}`;
  return !existsSync(fixturesDir) || existsSync(`${base}.json`) || existsSync(`${base}.ts`);
}

/** One branch's picture problems. */
function branchPictureProblems([id, branch]: [string, ChatBranch]): string[] {
  const runs = branch.messages.flatMap(runsOf);
  if (branch.family === null)
    return branch.fixture === null && runs.length === 0 ? [] : [`${id}: runs with no picture`];
  if (!runs.some((r) => overlayFamily(r.pathKey) === branch.family))
    return [`${id}: no run of ${branch.family}`];
  return hasFixture(branch.family, branch.fixture) ? [] : [`${id}: no fixture`];
}

describe('sample chats with a question card', () => {
  it('gives a card to the three planned chats only', () => {
    expect(carded.map((c) => c.id).sort(byName)).toEqual(CARD_CHATS);
  });

  describe.each(carded.map((c) => [c.id, c] as const))('%s', (_id, chat) => {
    it('ends its trunk on one question, the recommended option first and alone, texts short', () => {
      expect(cardProblems(chat)).toEqual([]);
      expect(recommendedBranchId(chat)).toBeDefined();
    });

    it('plays one branch for every option, each opening with the answer the card records', () => {
      expect(coverageProblems(chat)).toEqual([]);
      expect(answerProblems(chat)).toEqual([]);
    });

    it('runs only commands the CLI catalog parses, in every branch and for every region pair', () => {
      expect(commandProblems(chat)).toEqual([]);
    });

    it('keeps run refs, step calls and short answers in step, filled for the widest city too', () => {
      expect(repliesOf(chat).flatMap(replyProblems)).toEqual([]);
      expect(fillMessages(repliesOf(chat), widest).flatMap(replyProblems)).toEqual([]);
    });

    it('ends every branch on an answer with its own Result line, nothing left held', () => {
      expect(endProblems(chat)).toEqual([]);
    });

    it("names each branch's picture: a family one of its runs plays, and a fixture of it", () => {
      expect(pictureProblems(chat)).toEqual([]);
    });

    it('plays the inlined branch as one turn for a consumer that reads no branches', () => {
      expect(inlineProblems(chat)).toEqual([]);
    });

    it('holds no forbidden phrase, invented data only', () => {
      const text = JSON.stringify({ t: chat.trunk, b: chat.branches, o: chat.typedOrder });
      for (const pattern of FORBIDDEN) expect(text, String(pattern)).not.toMatch(pattern);
      expect(text).not.toMatch(/[\w.]+@[\w-]+\.[a-z]{2,}/i);
    });
  });

  it('inlines the recommended branch everywhere', () => {
    expect(carded.filter((c) => c.inline !== undefined).map((c) => c.id)).toEqual([]);
  });

  it('types the skip with a reason into "Something else", never as the default', () => {
    expect(carded.filter((c) => c.typedOrder).map((c) => c.id)).toEqual(['fix-a-cve']);
    const chat = carded.find((c) => c.id === 'fix-a-cve');
    const typed = chat?.typedOrder;
    if (!chat || !typed) throw new Error('no typed order');
    const branch = chat.branches?.[typed.branch];
    expect(branch?.messages[0]?.questionAnswer?.answers[0]).toEqual({
      selected: [],
      other: 'Skip for now, we patch at the weekend',
    });
    // The product's way out (S8, with a reason): nothing runs.
    expect(pathsOf(chat, typed.branch)).toEqual([]);
    const labels = optionsOf(chat).map((o) => o.label.toLowerCase());
    expect(labels).not.toContain(typed.text.toLowerCase());
    expect(recommendedBranchId(chat)).not.toBe(typed.branch);
  });

  it("mirrors the product's strategy card in plain words: S1, S2, S3, S3a, and no option it does not offer", () => {
    const chat = carded.find((c) => c.id === 'fix-a-cve');
    const question = chat ? questionOf(chat)?.questions[0] : undefined;
    expect(question?.header).toBe('Strategy');
    // Cards fix (2026-12-14): the "Also possible" line named options the card does not offer.
    expect(question?.question).toBe('How should the orders system get the fix?');
    expect(question?.options.map((o) => o.label)).toEqual([
      'Test the fix on a copy first',
      'Fix the live app, after a saved copy',
      'Fix a copy, then switch to it',
      'Pause orders, then switch to a fixed copy',
    ]);
    // S1 says why it is recommended; S1 and S2 go back to a saved copy (data loss possible); S3 leaves later orders
    // in the kept old copy (certain), as its summary says; S3a states its downtime.
    const lines = question?.options.map((o) => o.description ?? '') ?? [];
    expect(lines[0]).toMatch(/^Safest while orders keep coming/);
    expect(lines[0]).toMatch(/saved copy later loses newer orders/);
    expect(lines[1]).toMatch(/saved copy later loses newer orders/);
    expect(lines[2]).toMatch(/stay only in the kept old copy/);
    expect(lines[3]).toMatch(/no new ones come in until the switch is done/);
    // No jargon on the card: plain words with an example.
    const text = JSON.stringify(question);
    for (const word of [
      /snapshot/i,
      /roll ?back/i,
      /make it live/i,
      /frozen/i,
      /route switch/i,
      /also possible/i,
    ])
      expect(text).not.toMatch(word);
  });

  it('offers the commands each strategy runs', () => {
    const chat = carded.find((c) => c.id === 'fix-a-cve');
    const paths = (id: string) => pathsOf(chat, id);
    // S1: the rehearsal fork, its start (no prompt on a fork), its checks; the snapshot; production after the passkey.
    expect(paths('rehearse')).toEqual([
      'repo fork',
      'repo up',
      'repo health',
      'advisory check',
      'repo fork',
      'repo up',
      'repo health',
      'advisory check',
    ]);
    // S2: the snapshot, then production after the passkey.
    expect(paths('in-place')).toEqual(['repo fork', 'repo up', 'repo health', 'advisory check']);
    // S3: the rehearsal, its data-loss card, the promote after the passkey.
    expect(paths('promote-copy')).toEqual([
      'repo fork',
      'repo up',
      'repo health',
      'advisory check',
      'repo fork',
      'repo promote',
      'advisory check',
    ]);
    // S3a: the saved copy, the passkey on the freeze, then the final fork, its checks, the promote and the thaw.
    expect(paths('pause-and-promote')).toEqual([
      'repo fork',
      'repo freeze',
      'repo fork',
      'repo up',
      'repo health',
      'advisory check',
      'repo promote',
      'repo thaw',
      'advisory check',
    ]);
  });

  it('asks the approval scope, then the copy network on its own card, before a copy starts', () => {
    const chat = carded.find((c) => c.id === 'fix-a-cve');
    for (const id of ['rehearse', 'promote-copy', 'pause-and-promote']) {
      const messages = chat?.branches?.[id]?.messages ?? [];
      const scope = messages.findIndex((m) => m.question?.toolCallId === 'q2');
      const egress = messages.findIndex((m) => m.question?.toolCallId === 'q3');
      const firstFork = messages.findIndex(runsFork);
      expect(scope, id).toBeGreaterThan(0);
      expect(egress, id).toBe(scope + 2);
      expect(egress, id).toBeLessThan(firstFork);
      expect(messages[scope]?.question?.questions.map((q) => q.header)).toEqual(['Approval scope']);
      expect(messages[egress]?.question?.questions.map((q) => q.header)).toEqual([
        'Network access',
      ]);
      expect(messages[egress]?.question?.questions[0]?.options[0]).toMatchObject({
        label: 'Registry only',
        recommended: true,
      });
    }
  });

  it('honours the approval scope answered: a pre-approval never skips a passkey tap on the live repo', () => {
    const chat = carded.find((c) => c.id === 'fix-a-cve');
    const held = (m: AiMessageBody) => callsOf(m).filter((c) => c.outcome === 'held').length;
    for (const [id, branch] of branchesOf(chat as SampleChat)) {
      const answer = branch.messages.find((m) => m.questionAnswer?.toolCallId === 'q2');
      if (!answer) continue;
      const holds = branch.messages.reduce((sum, m) => sum + held(m), 0);
      // Only a change to the live system asks (a fork's start runs on its own), under either scope answered.
      const changes = branch.messages
        .flatMap((m) => m.runs ?? [])
        .filter(
          (r) =>
            r.pathKey === 'repo promote' ||
            (['repo up', 'repo freeze', 'repo thaw'].includes(r.pathKey) &&
              !r.commandLine?.includes(':'))
        );
      expect(holds, id).toBe(changes.length);
    }
  });

  it('asks the data-loss card right before the promote that loses writes (S3)', () => {
    const chat = carded.find((c) => c.id === 'fix-a-cve');
    const messages = chat?.branches?.['promote-copy']?.messages ?? [];
    const asked = messages.findIndex((m) => m.question?.questions[0]?.header === 'Data loss');
    const promote = messages.findIndex(promotes);
    expect(asked).toBeGreaterThan(0);
    expect(promote).toBe(asked + 2);
  });

  it('fix-a-cve runs a fork before every change to the live repo', () => {
    const chat = sampleChats.find((c) => c.id === 'fix-a-cve');
    if (!chat) throw new Error('no fix-a-cve chat');
    expect(chatForkProblems(chat)).toEqual([]);
  });

  describe.each(sampleChats.map((c) => [c.id, c] as const))(
    '%s under the hold rules',
    (id, chat) => {
      it('holds a live change for the passkey and a fork delete for a click, never other fork work or a safe step', () => {
        expect(chatHoldProblems(chat)).toEqual([]);
      });

      it('takes a recovery point, and names it, before the first passkey on the live repo', () => {
        expect(chatRecoveryProblems(chat)).toEqual([]);
      });

      it('never says "Nothing is lost"', () => {
        expect(JSON.stringify(chat)).not.toMatch(NOTHING_LOST);
      });

      it('reads first, then asks for the passkey; tells a result only after the check it rests on', () => {
        // A home picture tab tells one command with its large picture (tab-sequence.ts: line, row, answer).
        if (!(id in PICTURE_ACTS)) expect(chatReadFirstProblems(chat)).toEqual([]);
        expect(chatClaimProblems(chat)).toEqual([]);
      });
    }
  );

  it('asks no card on the backup check or the move', () => {
    for (const id of NO_CARD) {
      const chat = sampleChats.find((c) => c.id === id);
      expect(chat?.trunk, id).toBeUndefined();
      expect(
        chat?.messages.some((m) => m.question !== undefined),
        id
      ).toBe(false);
    }
  });

  it('refuses a card whose option has no branch, or whose recommended option is not first', () => {
    const chat = carded.find((c) => c.id === 'fix-a-cve');
    const ask = chat?.trunk?.at(-1);
    const asked = ask?.question;
    if (!chat || !ask || !asked) throw new Error('no fix-a-cve card');
    const { 'in-place': droppedInPlace, ...rest } = chat.branches ?? {};
    expect(SampleChatSchema.safeParse({ ...chat, branches: rest }).success).toBe(false);
    const options = [...(asked.questions[0]?.options ?? [])].reverse();
    const swapped = { ...asked, questions: [{ ...asked.questions[0], options }] };
    const trunk = [...(chat.trunk ?? []).slice(0, -1), { ...ask, question: swapped }];
    expect(SampleChatSchema.safeParse({ ...chat, trunk }).success).toBe(false);
  });
});
