import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ANIMATION_FAMILIES } from '@rediacc/shared/cli-contract/animation-spec';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseRdcCommand } from '../../../../../scripts/lib/cli-reference-catalog.js';
import { PERSONA_PAGES } from '../../../../config/persona-pages';
import { SECTORS } from '../../../../config/sectors';
import { SOLUTION_PAGES } from '../../../../config/solution-pages';
import {
  chatClaimProblems,
  chatForkProblems,
  chatHoldProblems,
  chatReadFirstProblems,
  chatRecoveryProblems,
  NOTHING_LOST,
} from '../../__tests__/hold-rules';
import { SampleChatSchema, sampleChats } from '../../index';

/**
 * One sample chat per solution page (a full chat, or a ref to a chat of the parent folder). The
 * shapes below are local: SampleChatSchema has no `intent` yet, and its family enum lacks
 * `destructive` and `inspect` (and audit-trail has no family at all).
 */
const dir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../../../../../../', import.meta.url));
const overlayDir = `${repoRoot}packages/shared/src/cli-contract/animations/overlay/`;
const fixturesDir = `${repoRoot}private/account/ui/src/run-animations/families/fixtures/`;
const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
/** The sector pages' chats (/<lang>/industries/<slug>), held to every rule below like a solution page's. */
const sectorFiles = readdirSync(fileURLToPath(new URL('../../sectors/', import.meta.url)))
  .filter((name) => name.endsWith('.json'))
  .map((name) => `../sectors/${name}`);
/** A persona page's own chat (/<lang>/<slug>), where no solution page tells it: held to the same rules. */
const personaFiles = readdirSync(fileURLToPath(new URL('../../personas/', import.meta.url)))
  .filter((name) => name.endsWith('.json'))
  .map((name) => `../personas/${name}`);

/** Pages without a chat of their own: properties with no single command. */
// Every solution page has a chat (integrations and encryption joined the template, 2026-12-14).
const NO_CHAT = new Set<string>();
const SLUGS = Object.keys(SOLUTION_PAGES).filter((slug) => !NO_CHAT.has(slug));

const SHORT = 60;
const short = z.string().min(1).max(SHORT);
const IntentSchema = z.strictObject({
  worry: short.regex(/\b(I|I'm|my|me|we|our|us)\b/i, 'a first-person worry'),
  result: z.string().min(1).max(80),
  alternates: z.array(short).min(1).max(2).optional(),
  alsoWhen: short.optional(),
});

const FullChatSchema = z.strictObject({
  ...SampleChatSchema.shape,
  family: z.enum(ANIMATION_FAMILIES).nullable(),
  fixture: z.string().min(1).nullable(),
  intent: IntentSchema,
});

const RefChatSchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  ref: z.string().min(1),
  intent: IntentSchema,
});

const ChatFileSchema = z.union([FullChatSchema, RefChatSchema]);
type FullChat = z.infer<typeof FullChatSchema>;
type Message = FullChat['messages'][number];

const FORBIDDEN = [
  /\btrial\b/i,
  /guaranteed/i,
  /never fails/i,
  /kernel update/i,
  /daily AI attack/i,
  /\bimmutable\b/i,
  /\bWORM\b/,
  /zero downtime/i,
  /—|–/,
  NOTHING_LOST,
];

/**
 * The pages whose chat asks a question card (cards v2, 2026-12-14, /tmp/cyber-work/cards-alignment.md): only where
 * the product asks. safe-os-testing: how the tested update reaches the live website, with the swap's own data-loss
 * card before its promote. Every other page shows the AI acting under its rules with no card.
 */
const CARD_PAGES = ['safe-os-testing'] as const;

const read = (file: string) =>
  ChatFileSchema.parse(JSON.parse(readFileSync(`${dir}${file}`, 'utf8')));
const slugOf = (file: string) => file.replace(/^.*\//, '').replace(/\.json$/, '');
const isFull = (chat: z.infer<typeof ChatFileSchema>): chat is FullChat => 'messages' in chat;
const callsOf = (m: Message) => (m.steps ?? []).flatMap((s) => s.calls ?? []);

/** What breaks the chat's step and length rules in one reply, if anything. */
function replyProblems(message: Message): string[] {
  const callIds = new Set(callsOf(message).map((c) => c.toolCallId));
  const problems = (message.runs ?? [])
    .filter((r) => !callIds.has(r.toolCallId))
    .map((r) => `run ref ${r.toolCallId} has no step call`);
  const sentences = message.text.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > 2) problems.push(`${sentences.length} sentences`);
  const chars = (message.steps ?? []).reduce((sum, s) => sum + (s.textChars ?? 0), 0);
  if (chars !== message.text.length) problems.push(`textChars ${chars} != ${message.text.length}`);
  return problems;
}

/** The words a visitor reads: title, intent, message texts and run summaries (not ids or sources). */
function renderedText(chat: z.infer<typeof ChatFileSchema>): string {
  const { worry, result, alternates = [], alsoWhen = '' } = chat.intent;
  const parts = [worry, result, ...alternates, alsoWhen];
  if (isFull(chat)) parts.push(chat.title, ...fullChatText(chat));
  return parts.join('\n');
}

/** A message's words: its text, its run summaries and its card's question and option lines. */
function messageText(m: Message): string[] {
  const card = (m.question?.questions ?? []).flatMap((q) => [
    q.question,
    ...q.options.flatMap((o) => [o.label, o.description ?? '']),
  ]);
  return [m.text, ...(m.runs ?? []).map((r) => r.summary ?? ''), ...card];
}

/** Every message of a full chat (its single turn, its trunk and every answer) and every answer's Result line. */
function fullChatText(chat: FullChat): string[] {
  const branches = Object.values(chat.branches ?? {});
  const all = [...chat.messages, ...(chat.trunk ?? []), ...branches.flatMap((b) => b.messages)];
  return [...all.flatMap(messageText), ...branches.map((b) => b.result)];
}

const byName = (a: string, b: string) => a.localeCompare(b);
const isRecommended = (o: { recommended?: boolean }) => o.recommended === true;
const EXPORTED_IDS = sampleChats.map((c) => c.id);
const runsOf = (messages: readonly Message[]) => messages.flatMap((m) => m.runs ?? []);
/** Every path a visitor can play: the single turn, or the trunk with each answer of the card. */
const pathsOf = (chat: FullChat): [string, Message[]][] =>
  chat.trunk && chat.branches
    ? Object.entries(chat.branches).map(([id, b]) => [id, [...(chat.trunk ?? []), ...b.messages]])
    : [['messages', chat.messages]];
const chatProblems = (chat: FullChat) =>
  chat.messages.filter((m) => m.role === 'assistant').flatMap(replyProblems);

/** The overlay family of a command, or undefined when the command has no overlay. */
function overlayFamily(pathKey: string): string | undefined {
  const path = `${overlayDir}${pathKey.replaceAll(' ', '.')}.json`;
  if (!existsSync(path)) return undefined;
  return (JSON.parse(readFileSync(path, 'utf8')) as { family?: string }).family;
}

/** Each picture of a chat: the single turn's, or each answer's, with its family and messages. */
function picturesOf(chat: FullChat): [string, string | null, Message[]][] {
  if (!chat.branches) return [['messages', chat.family, chat.messages]];
  return Object.entries(chat.branches).map(([id, b]) => [id, b.family, b.messages]);
}

/** Why one picture's commands do not fit: a line the catalog refuses, a wrong path, no run of its family. */
function commandProblems([id, family, messages]: [string, string | null, Message[]]): string[] {
  const runs = runsOf(messages);
  const offered = messages.flatMap((m) => m.suggestions ?? []).map((x) => x.commandLine);
  const lines = [...runs.map((r) => r.commandLine ?? ''), ...offered];
  const problems = lines.filter((line) => !parseRdcCommand(line).ok).map((l) => `${id}: ${l}`);
  for (const run of runs) {
    const line = run.commandLine ?? '';
    if (!(line.startsWith(`rdc ${run.pathKey} `) || line === `rdc ${run.pathKey}`))
      problems.push(`${id}: ${line} is not ${run.pathKey}`);
  }
  const families = runs.map((r) => overlayFamily(r.pathKey) ?? null);
  // A chat with no picture runs only commands with no overlay (audit-trail's config audit verify).
  if (family === null && families.some((f) => f !== null)) problems.push(`${id}: runs a family`);
  if (family !== null && !families.includes(family)) problems.push(`${id}: no run of ${family}`);
  return problems;
}

/** The cluster operations a path runs (only `cluster status`, a read, may run: a move from the chat is in no plan). */
function clusterRunsOf(chat: FullChat): string[] {
  const runs = pathsOf(chat).flatMap(([, messages]) => runsOf(messages));
  return runs
    .filter((r) => r.pathKey.startsWith('cluster ') && r.pathKey !== 'cluster status')
    .map((r) => r.commandLine ?? r.pathKey);
}

/** Every reply of every path that breaks the step and length rules. */
const pathReplyProblems = (chat: FullChat) =>
  pathsOf(chat).flatMap(([, messages]) =>
    messages.filter((m) => m.role === 'assistant').flatMap(replyProblems)
  );

describe('solution sample chats', () => {
  it('has exactly one file per solution page', () => {
    expect(SLUGS).toHaveLength(21);
    expect(files.map(slugOf).sort(byName)).toEqual([...SLUGS].sort(byName));
  });

  it('has exactly one file per sector page, none named like a solution chat', () => {
    const sectors = SECTORS.map((s) => s.slug).sort(byName);
    expect(sectorFiles.map(slugOf).sort(byName)).toEqual(sectors);
    expect(sectors.filter((slug) => files.map(slugOf).includes(slug))).toEqual([]);
  });

  it('names a persona page by each persona chat, none named like a solution or sector chat', () => {
    const personas = personaFiles.map(slugOf);
    expect(personas.filter((slug) => !(slug in PERSONA_PAGES))).toEqual([]);
    const taken = [...files, ...sectorFiles].map(slugOf);
    expect(personas.filter((slug) => taken.includes(slug))).toEqual([]);
  });

  describe.each([...files, ...sectorFiles, ...personaFiles])('%s', (file) => {
    const chat = read(file);

    it('names its own page', () => {
      expect(isFull(chat) ? chat.id : chat.slug).toBe(slugOf(file));
    });

    it('holds no forbidden phrase in what the site renders', () => {
      const text = renderedText(chat);
      for (const pattern of FORBIDDEN) expect(text, String(pattern)).not.toMatch(pattern);
      expect(JSON.stringify(chat)).not.toMatch(/—|–/);
      expect(JSON.stringify(chat)).not.toMatch(/[\w.]+@[\w-]+\.[a-z]{2,}/i);
    });

    if (!isFull(chat)) {
      it('refers to a chat the site exports', () => {
        expect(EXPORTED_IDS).toContain(chat.ref);
      });
      return;
    }

    it('opens with the user and answers within the step and length rules', () => {
      expect(chat.messages[0]?.role).toBe('user');
      expect(chatProblems(chat)).toEqual([]);
      expect(pathReplyProblems(chat)).toEqual([]);
    });

    it('runs only commands the CLI catalog parses, one of them of the picture family', () => {
      expect(picturesOf(chat).flatMap(commandProblems)).toEqual([]);
      expect(runsOf(chat.messages).length).toBeGreaterThan(0);
    });

    it('asks a card only where the product asks, the recommended option first and alone', () => {
      expect(chat.trunk !== undefined, chat.id).toBe(
        (CARD_PAGES as readonly string[]).includes(chat.id)
      );
      const options = chat.trunk?.at(-1)?.question?.questions[0]?.options;
      if (!options) return;
      expect(options[0]?.recommended).toBe(true);
      expect(options.filter(isRecommended)).toHaveLength(1);
    });

    it('waits for the passkey on a live change, for one click on a fork delete, and for nothing on a read, other fork work or a snapshot', () => {
      expect(chatHoldProblems(chat)).toEqual([]);
    });

    it('takes a recovery point, and names it, before the first passkey on the live repo', () => {
      expect(chatRecoveryProblems(chat)).toEqual([]);
    });

    it('reads first, then asks for the passkey; tells a result only after the check it rests on', () => {
      expect(chatReadFirstProblems(chat)).toEqual([]);
      expect(chatClaimProblems(chat)).toEqual([]);
    });

    it('runs a fork before a path changes the live repo, when it asks a card', () => {
      if (!chat.trunk) return;
      expect(chatForkProblems(chat)).toEqual([]);
    });

    it('lets the AI run no cluster operation from the chat (in no plan): it suggests them', () => {
      expect(clusterRunsOf(chat)).toEqual([]);
    });

    it('names a fixture of its family, or none with no family', () => {
      expect(chat.fixture === null).toBe(chat.family === null);
      if (chat.family === null || !existsSync(fixturesDir)) return;
      const base = `${fixturesDir}${chat.family}/${chat.fixture}`;
      expect(existsSync(`${base}.json`) || existsSync(`${base}.ts`), base).toBe(true);
    });
  });
});
