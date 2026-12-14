import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ANIMATION_FAMILIES } from '@rediacc/shared/cli-contract/animation-spec';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseRdcCommand } from '../../../../../scripts/lib/cli-reference-catalog.js';
import { SOLUTION_PAGES } from '../../../../config/solution-pages';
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
];

const read = (file: string) =>
  ChatFileSchema.parse(JSON.parse(readFileSync(`${dir}${file}`, 'utf8')));
const slugOf = (file: string) => file.replace(/\.json$/, '');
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
  if (isFull(chat)) {
    parts.push(chat.title);
    for (const m of chat.messages) {
      parts.push(m.text, ...(m.runs ?? []).map((r) => r.summary ?? ''));
    }
  }
  return parts.join('\n');
}

const byName = (a: string, b: string) => a.localeCompare(b);
const EXPORTED_IDS = sampleChats.map((c) => c.id);
const runsOf = (chat: FullChat) => chat.messages.flatMap((m) => m.runs ?? []);
const chatProblems = (chat: FullChat) =>
  chat.messages.filter((m) => m.role === 'assistant').flatMap(replyProblems);

/** The overlay family of a command, or undefined when the command has no overlay. */
function overlayFamily(pathKey: string): string | undefined {
  const path = `${overlayDir}${pathKey.replaceAll(' ', '.')}.json`;
  if (!existsSync(path)) return undefined;
  return (JSON.parse(readFileSync(path, 'utf8')) as { family?: string }).family;
}

describe('solution sample chats', () => {
  it('has exactly one file per solution page', () => {
    expect(SLUGS).toHaveLength(21);
    expect(files.map(slugOf).sort(byName)).toEqual([...SLUGS].sort(byName));
  });

  describe.each(files)('%s', (file) => {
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
    });

    it('runs only commands the CLI catalog parses, of the chat family', () => {
      const runs = runsOf(chat);
      expect(runs.length).toBeGreaterThan(0);
      for (const run of runs) {
        expect(run.commandLine, run.pathKey).toBeDefined();
        const parsed = parseRdcCommand(run.commandLine ?? '');
        expect(parsed.ok, `${run.commandLine} ${JSON.stringify(parsed)}`).toBe(true);
        expect(
          run.commandLine?.startsWith(`rdc ${run.pathKey} `) ||
            run.commandLine === `rdc ${run.pathKey}`
        ).toBe(true);
        expect(overlayFamily(run.pathKey) ?? null, run.pathKey).toBe(chat.family);
      }
    });

    it('names a fixture of its family, or none with no family', () => {
      expect(chat.fixture === null).toBe(chat.family === null);
      if (chat.family === null || !existsSync(fixturesDir)) return;
      const base = `${fixturesDir}${chat.family}/${chat.fixture}`;
      expect(existsSync(`${base}.json`) || existsSync(`${base}.ts`), base).toBe(true);
    });
  });
});
