/**
 * The website makes no promise about when the AI asks: a reversible change of a copy runs without a question, so "before
 * each change" was not true. Nor does it say that Rediacc never sees a key: the hosted services open one to use it.
 * A gate of the code may be named ("a change to production waits for a passkey"), without a word that makes it a rule for
 * every step.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import english from '../translations/en.json' with { type: 'json' };

const DOCS = new URL('../../content/docs/en/', import.meta.url);
const CHATS = new URL('../../data/sample-chats/fix-a-cve.json', import.meta.url);
/** These two say what the AI console itself does, and follow its code (their own writer corrects them). */
const OWN_WRITER = ['ai-console.md', 'security-advisories.md'] as const;

const PROMISES = [
  /\basks? (you )?before (it changes|each|every|any)\b/i,
  /\b(each|every) (change|command|step|dangerous command)[^.]{0,60}\b(waits? for|asks?)\b/i,
  /\bevery command an AI proposes\b/i,
  /\bnothing (risky )?(runs|changes)[^.]{0,40}\b(without your approval|until a person)\b/i,
  /\balways asks for its own passkey\b/i,
  /\bEvery live change needs\b/i,
  /\byou approve anything\b/i,
] as const;
const KEYS = [
  /\bzero.?knowledge\b/i,
  /\bRediacc never sees\b/i,
  /\bnever reach(es)? Rediacc\b/i,
  /\bRediacc cannot open your data\b/i,
] as const;

/** Every text outside the legal documents, which have a version of their own. */
function texts(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    path === '.pages' && 'sections' in Object(inner) && 'toc' in Object(inner)
      ? []
      : texts(inner, `${path}.${key}`)
  );
}
const found = (all: [string, string][], patterns: readonly RegExp[]) =>
  all.filter(([, text]) => patterns.some((pattern) => pattern.test(text)));

const catalog = texts(english);
const docs = readdirSync(DOCS)
  .filter((file) => file.endsWith('.md') && !(OWN_WRITER as readonly string[]).includes(file))
  .flatMap((file) =>
    readFileSync(new URL(file, DOCS), 'utf8')
      .split('\n')
      .filter((line) => /\bAI\b|assistant|agent/i.test(line))
      .map((line): [string, string] => [file, line])
  );
const chat: [string, string][] = [['fix-a-cve.json', readFileSync(CHATS, 'utf8')]];

describe('what the website says about the AI', () => {
  it('promises no question before each step', () => {
    expect(catalog.length).toBeGreaterThan(1_000);
    expect(docs.length).toBeGreaterThan(100);
    expect(found([...catalog, ...docs, ...chat], PROMISES)).toEqual([]);
  });

  it('says that other steps can run without a question, where it speaks of the questions', () => {
    const { hero, rows } = english.aiPage;
    for (const text of [hero.subtitle, rows.watchOver.body])
      expect(text).toContain(
        'It asks you before some steps, and other steps can run without a question.'
      );
  });

  it('does not say that Rediacc can never see a key', () => {
    expect(found([...catalog, ...docs], KEYS)).toEqual([]);
  });
});
