import { describe, expect, it } from 'vitest';
import { writerCompose } from '../exactBrowseSuite';

/** YAML reads `: ` in an unquoted value as a nested mapping and ` #` as a comment, whatever shell quotes stand around it. */
const brokenPlainScalars = (yaml: string): string[] =>
  yaml.split('\n').filter((line) => {
    const value = /^\s*(?:- )?[\w-]+: (.+)$/.exec(line)?.[1] ?? '';
    return !/^["']/.test(value) && /: | #/.test(value);
  });

describe('writerCompose', () => {
  it('is a compose file YAML can read: no unquoted value holds a colon and a space', () => {
    expect(brokenPlainScalars(writerCompose('writer-1'))).toEqual([]);
  });

  it('control: the check names a shell null command inside an unquoted value', () => {
    const line = "    command: sh -c 'true && : > /data/n1'";
    expect(brokenPlainScalars(line)).toEqual([line]);
  });
});
