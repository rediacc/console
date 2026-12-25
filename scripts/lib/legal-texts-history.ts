/**
 * What git knows about the legal texts: the words of an original that has changed since, and, for the first register, from
 * which original each translation was made (scripts/lib/legal-texts.ts).
 */
import { execFileSync } from 'node:child_process';
import {
  fileOf,
  grouped,
  hashOf,
  type LegalText,
  type Parts,
  partsOf,
  type Read,
  type Side,
  versionOf,
} from './legal-texts.js';

export function gitIn(root: string, args: readonly string[]): string | null {
  try {
    return execFileSync('git', ['-C', root, ...args], {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

/** Reads the files of a side as they were in a commit. */
export const readAt =
  (root: string, commit: string): Read =>
  (file) =>
    gitIn(root, ['show', `${commit}:./${file}`]);

/** The commits that touched one of the files, newest first. */
export const commitsOf = (root: string, files: readonly string[]): string[] =>
  (gitIn(root, ['log', '--format=%H', '--', ...files]) ?? '').split('\n').filter(Boolean);

function quietly<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    // An older commit may hold the file in another shape.
    return null;
  }
}

/** Finds the words behind a hash in the history of the original; null when git no longer has them. */
export function oldOriginals(side: Side): (text: LegalText, hash: string) => string | null {
  const known = new Map<string, Map<string, string>>();
  return (text, hash) => {
    let words = known.get(text.id);
    if (!words) {
      words = new Map();
      for (const commit of commitsOf(side.root, [fileOf(text, text.original)])) {
        const parts = quietly(() => partsOf(text, text.original, readAt(side.root, commit)));
        for (const value of parts?.values() ?? []) words.set(hashOf(value), value);
      }
      known.set(text.id, words);
    }
    return words.get(hash) ?? null;
  };
}

export interface Origin {
  /** The words that the original had when the translation got its words of today. */
  original: string;
  version: string;
}

/** The blob of each file in a commit, so that a file is read once for each of its states. */
function blobsIn(root: string, commit: string, files: readonly string[]): Map<string, string> {
  const lines = gitIn(root, ['ls-tree', '-r', commit, '--', ...files]) ?? '';
  return new Map(
    lines
      .split('\n')
      .filter(Boolean)
      .map((line) => [line.split('\t')[1] ?? '', line.split(/\s/)[2] ?? ''])
  );
}

/**
 * For each part of today's translations: the original it was made from. A translation belongs to the original that stood
 * beside it in the first commit that holds its words; an original that changed later without it left it behind.
 *
 * Answers text -> language -> part -> origin.
 */
export function originsOf(
  side: Side,
  texts: readonly LegalText[],
  now: Read
): Map<string, Map<string, Map<string, Origin>>> {
  const filesOf = (text: LegalText) =>
    [text.original, ...text.languages].map((language) => fileOf(text, language));
  const first = new Map<string, Map<string, Origin>>();
  const seenIn = (text: LegalText, language: string) => {
    const key = `${text.id} ${language}`;
    const seen = first.get(key) ?? new Map<string, Origin>();
    first.set(key, seen);
    return seen;
  };
  const visit = (text: LegalText, languages: readonly string[], read: Read) => {
    const original = quietly(() => partsOf(text, text.original, read));
    if (!original) return;
    const version = quietly(() => versionOf(text, read)) ?? 'before versions';
    for (const language of languages) {
      const translation = quietly(() => partsOf(text, language, read));
      if (translation) note(original, translation, version, seenIn(text, language));
    }
  };
  // Texts that share their files are read together, commit by commit.
  for (const group of grouped(texts, ({ file }) => file).values()) {
    const files = [...new Set(group.flatMap(filesOf))];
    let before = new Map<string, string>();
    const sources = new Map<string, { blob: string; source: string | null }>();
    for (const commit of [...commitsOf(side.root, files)].reverse()) {
      const blobs = blobsIn(side.root, commit, files);
      const others = new Map<string, string | null>();
      const read: Read = (file) => {
        const blob = blobs.get(file);
        if (!files.includes(file)) {
          if (!others.has(file)) others.set(file, readAt(side.root, commit)(file));
          return others.get(file) ?? null;
        }
        if (blob === undefined) return null;
        const known = sources.get(file);
        if (known?.blob === blob) return known.source;
        const source = gitIn(side.root, ['cat-file', 'blob', blob]);
        sources.set(file, { blob, source });
        return source;
      };
      const moved = (file: string) => blobs.get(file) !== before.get(file);
      for (const text of group) {
        const all = moved(fileOf(text, text.original));
        const languages = text.languages.filter((language) => all || moved(fileOf(text, language)));
        if (languages.length > 0) visit(text, languages, read);
      }
      before = blobs;
    }
    for (const text of group) visit(text, text.languages, now);
  }
  return new Map(
    texts.map((text) => {
      const today = partsOf(text, text.original, now) ?? new Map<string, string>();
      const languages = text.languages.map((language): [string, Map<string, Origin>] => {
        const seen = seenIn(text, language);
        const translation = partsOf(text, language, now) ?? new Map<string, string>();
        const found = [...translation].flatMap(([part, words]) => {
          const origin = seen.get(`${part}\n${words}`) ?? seen.get(words);
          return origin && today.has(part) ? [[part, origin] as const] : [];
        });
        return [language, new Map(found)];
      });
      return [text.id, new Map(languages)];
    })
  );
}

function note(
  original: Parts,
  translation: Parts,
  version: string,
  seen: Map<string, Origin>
): void {
  for (const [part, words] of translation) {
    const from = original.get(part);
    if (from === undefined) continue;
    for (const key of [`${part}\n${words}`, words]) {
      if (!seen.has(key)) seen.set(key, { original: from, version });
    }
  }
}
