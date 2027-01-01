/**
 * The fixed `rdc ` prefix of the dock box and the side card's usage line
 * (agent/plans/PLAN-console-dock-prompt.md Design 1, 2, 4), over the real generated contract.
 */
import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import type { ContractCommand } from '../../cli-contract/types.js';
import { complete } from '../complete.js';
import { childrenOf } from '../contract-index.js';
import { diagnose } from '../diagnose.js';
import { analyze, type CommandLineEnv } from '../state.js';
import { RDC_PREFIX, stripRdcPrefix, usageLine, withRdcPrefix } from '../usage.js';

const env: CommandLineEnv = { contract: CLI_CONTRACT, source: () => [] };

/** Suggestions for the editable text of a prefixed box, at its end. */
function prefixed(text: string) {
  const line = withRdcPrefix(text);
  return complete(analyze(env, line), line.length);
}

function command(pathKey: string): ContractCommand {
  const found = CLI_CONTRACT.commands.find((c) => c.pathKey === pathKey);
  if (!found) throw new Error(`no ${pathKey} in the contract`);
  return found;
}

describe('the fixed rdc prefix', () => {
  it('lists every root group on the empty text', () => {
    const roots = childrenOf(CLI_CONTRACT, []).map((c) => c.word);
    expect(roots.length).toBeGreaterThan(5);
    const labels = prefixed('').map((s) => s.label);
    const first = ['repo', 'machine', 'backup', 'blueprint', 'job'];
    expect(labels).toEqual([...first, ...roots.filter((word) => !first.includes(word))]);
  });

  it('lists repo, never rdc, for the text r', () => {
    const labels = prefixed('r').map((s) => s.label);
    expect(labels[0]).toBe('repo');
    expect(labels).not.toContain('rdc');
  });

  it('never raises not-rdc, whatever the text', () => {
    for (const text of [
      '',
      'r',
      'repo',
      'ls -la',
      'rdc repo',
      '   rdc  repo list',
      'echo "x',
      '--help',
    ]) {
      const codes = diagnose(analyze(env, withRdcPrefix(text))).map((d) => d.code);
      expect(codes, text).not.toContain('not-rdc');
    }
  });

  it('drops a typed or pasted leading rdc and never doubles it', () => {
    expect(stripRdcPrefix('rdc repo list')).toBe('repo list');
    expect(stripRdcPrefix('  rdc   repo')).toBe('repo');
    expect(stripRdcPrefix('rdc')).toBe('');
    expect(stripRdcPrefix('  rdc  ')).toBe('');
    expect(stripRdcPrefix('rdcx')).toBe('rdcx');
    expect(withRdcPrefix('rdc repo')).toBe('rdc repo');
    expect(withRdcPrefix('')).toBe(RDC_PREFIX);
    // A bare typed or pasted `rdc` is dropped too, so the line is never `rdc rdc`.
    expect(withRdcPrefix('rdc')).toBe(RDC_PREFIX);
    expect(withRdcPrefix('rdcx')).toBe(`${RDC_PREFIX}rdcx`);
  });

  it('names the command words and count of a path row', () => {
    const repo = prefixed('repo').find((s) => s.label === 'repo');
    expect(repo?.path).toEqual(['repo']);
    expect(repo?.count).toBeGreaterThan(1);
    const list = prefixed('repo li').find((s) => s.label === 'list');
    expect(list?.path).toEqual(['repo', 'list']);
  });
});

describe('usageLine', () => {
  it('prints positionals, mandatory options and [options] in order', () => {
    expect(usageLine(command('backup download'))).toBe(
      'rdc backup download [refs...] --to <dir> [options]'
    );
    expect(usageLine(command('backup run'))).toBe(
      'rdc backup run [strategy] --machine <name> [options]'
    );
  });

  it('prints a required positional in angle brackets, never a real name', () => {
    expect(usageLine(command('repo fork'))).toMatch(/^rdc repo fork <repo> /);
    const plain = command('backup undelete');
    expect(usageLine(plain)).toContain(`<${plain.positionals[0].name}>`);
  });

  it('leaves [options] out when every option is mandatory', () => {
    const bare: ContractCommand = {
      ...command('backup run'),
      positionals: [],
      options: command('backup run').options.filter((o) => o.mandatory),
    };
    expect(usageLine(bare)).toBe('rdc backup run --machine <name>');
  });
});
