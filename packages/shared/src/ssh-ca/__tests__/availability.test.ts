/**
 * Passes are not offered in this version. Besides the answer itself this walks the sources: signing a pass, sealing an
 * authority and installing one happen in the few files that ask first, so a new caller cannot bring them back unseen.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MEMBER_PASSES_UNAVAILABLE,
  MemberPassesUnavailableError,
  memberPassesOffered,
  requireMemberPasses,
} from '../availability.js';

const ROOT = resolve(fileURLToPath(new URL('../../../../..', import.meta.url)));
const TREES = ['packages/cli/src', 'private/account/src', 'private/account/web/src'] as const;
const SIGNS_OR_SEALS = /\b(?:presignPasses|sealAuthorityToAdmin|resealAuthority)\(|sshca install/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('member passes', () => {
  it('are not offered, and say so with a code', () => {
    expect(memberPassesOffered()).toBe(false);
    expect(requireMemberPasses).toThrow(MemberPassesUnavailableError);
    expect(new MemberPassesUnavailableError().code).toBe(MEMBER_PASSES_UNAVAILABLE);
  });

  it('are signed, shared and installed only in files that ask first', () => {
    // The account trees are a private submodule and may be absent from a checkout.
    const users = TREES.filter((tree) => existsSync(join(ROOT, tree)))
      .flatMap((tree) => sources(join(ROOT, tree)))
      .map((path) => ({ path: relative(ROOT, path), text: readFileSync(path, 'utf8') }))
      .filter(({ text }) => SIGNS_OR_SEALS.test(text));
    expect(users.length).toBeGreaterThan(0);
    const silent = users.filter(({ text }) => !text.includes('requireMemberPasses()'));
    expect(silent.map(({ path }) => path)).toEqual([]);
  });
});
