/**
 * A positional's value in two parts around an `@` (`app1@machineA`), by its contract kind: the
 * example the usage line and the placeholder row show, the completion of the name before the `@`
 * and of the place after it, and the `@place` diagnostics.
 */
import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import type { ContractCommand, ContractPositional } from '../../cli-contract/types.js';
import { complete } from '../complete.js';
import {
  positionalExample,
  positionalNameKinds,
  positionalPlaceKinds,
  positionalPlaceRequired,
} from '../contract-index.js';
import { diagnose } from '../diagnose.js';
import { analyze, type CommandLineEnv, type ResourceSource } from '../state.js';
import { usageLine } from '../usage.js';

/** An unlocked config: shop sits on prod-2, so a repo context puts prod-2 first. */
const unlocked: ResourceSource = (kind, ctx) => {
  if (kind === 'repo') return ['shop', 'shop:test', 'mail'];
  if (kind === 'machine')
    return ctx.repo?.startsWith('shop') ? ['prod-2', 'prod-1'] : ['prod-1', 'prod-2'];
  if (kind === 'datastore') return ['vault-1', 'vault-2'];
  return [];
};
const locked: ResourceSource = () => 'locked';
const empty: ResourceSource = () => [];

function env(source: ResourceSource): CommandLineEnv {
  return { contract: CLI_CONTRACT, source };
}

/** Complete at the end of `line`. */
function at(line: string, source: ResourceSource = unlocked) {
  return complete(analyze(env(source), line), line.length);
}

const labels = (line: string, source?: ResourceSource): string[] =>
  at(line, source).map((s) => s.label);

function command(pathKey: string): ContractCommand {
  const found = CLI_CONTRACT.commands.find((c) => c.pathKey === pathKey);
  if (!found) throw new Error(`no ${pathKey} in the contract`);
  return found;
}

function positional(pathKey: string): ContractPositional {
  const slot = command(pathKey).positionals[0];
  if (!slot) throw new Error(`${pathKey} has no positional`);
  return slot;
}

describe('place kinds by contract kind', () => {
  it('a repo ref takes a machine place, optional', () => {
    const slot = positional('repo up');
    expect(slot.kind).toBe('repo-ref');
    expect(positionalNameKinds(slot)).toEqual(['repo']);
    expect(positionalPlaceKinds(slot)).toEqual(['machine']);
    expect(positionalPlaceRequired(slot)).toBe(false);
  });

  it('an artifact ref takes a machine or a storage place, required', () => {
    const slot = positional('backup restore');
    expect(slot.kind).toBe('artifact-ref');
    expect(positionalNameKinds(slot)).toEqual(['repo']);
    expect(positionalPlaceKinds(slot)).toEqual(['machine', 'datastore']);
    expect(positionalPlaceRequired(slot)).toBe(true);
  });

  it('a datastore ref and a machine take no place', () => {
    expect(positionalPlaceKinds(positional('datastore attach'))).toEqual([]);
    expect(positionalNameKinds(positional('datastore attach'))).toEqual(['datastore']);
    expect(positionalPlaceKinds(positional('cluster join'))).toEqual([]);
  });
});

describe('positionalExample', () => {
  it('shows a generic example while no config answers', () => {
    expect(positionalExample(positional('repo up'))).toBe('app1@machineA');
    expect(positionalExample(positional('repo up'), locked)).toBe('app1@machineA');
    expect(positionalExample(positional('backup restore'), empty)).toBe('app1@machineA');
    expect(positionalExample(positional('datastore attach'))).toBe('storageA');
    expect(positionalExample(positional('cluster join'))).toBe('machineA');
  });

  it('uses a real repo and the machine it is placed on from an unlocked config', () => {
    expect(positionalExample(positional('repo up'), unlocked)).toBe('shop@prod-2');
    expect(positionalExample(positional('datastore attach'), unlocked)).toBe('vault-1');
  });

  it('is null for a positional that names no resource', () => {
    const plain = command('backup download').positionals[0];
    expect(plain.kind).toBe('plain');
    expect(positionalExample(plain, unlocked)).toBeNull();
  });

  it('replaces a bare <ref> in the usage line, keeping a plain positional named', () => {
    expect(usageLine(command('repo fork'))).toMatch(/^rdc repo fork app1@machineA /);
    expect(usageLine(command('repo fork'), unlocked)).toMatch(/^rdc repo fork shop@prod-2 /);
    expect(usageLine(command('repo up'))).toMatch(/^rdc repo up \[app1@machineA\]/);
    expect(usageLine(command('repo up'))).not.toContain('ref>');
    expect(usageLine(command('backup download'))).toContain('[refs...]');
  });
});

describe('complete: the name before @', () => {
  it('lists repos and their forks for a repo ref', () => {
    expect(labels('rdc repo up ')).toEqual(expect.arrayContaining(['shop', 'shop:test', 'mail']));
    expect(labels('rdc repo up sh')).toEqual(['shop', 'shop:test']);
  });

  it('lists storages for a datastore ref', () => {
    expect(labels('rdc datastore attach ').filter((l) => !l.startsWith('-'))).toEqual([
      'vault-1',
      'vault-2',
    ]);
  });

  it('accepts a repo with an @ where the place is required, so the place list opens next', () => {
    const shop = at('rdc backup restore ').find((r) => r.label === 'shop');
    expect(shop?.insert).toBe('shop@');
  });

  it('accepts a repo with a space where the place is optional, and offers the @ once typed in full', () => {
    expect(at('rdc repo up ').find((r) => r.label === 'shop')?.insert).toBe('shop ');
    const rows = at('rdc repo up shop');
    expect(rows.map((r) => r.label)).toContain('shop@');
    expect(rows.find((r) => r.label === 'shop@')?.insert).toBe('shop@');
  });

  it('a locked config shows the unlock row first, then the example', () => {
    const rows = at('rdc repo up ', locked).filter((r) => !r.label.startsWith('-'));
    expect(rows[0]).toMatchObject({ kind: 'unlock', inert: true });
    expect(rows[1]).toMatchObject({ kind: 'positional', label: 'app1@machineA', inert: true });
  });
});

describe('complete: the place after @', () => {
  it('machine only: a repo ref lists machines, the repo placement first', () => {
    const rows = at('rdc repo up shop@');
    expect(rows.map((r) => r.label)).toEqual(['prod-2', 'prod-1']);
    const line = 'rdc repo up shop@';
    expect(rows[0]).toMatchObject({ insert: 'prod-2 ', start: line.length, end: line.length });
  });

  it('machine only: a terminal target lists machines after the @', () => {
    expect(labels('rdc term connect shop@')).toEqual(['prod-2', 'prod-1']);
  });

  it('both: an artifact ref lists machines and storages', () => {
    expect(labels('rdc backup restore shop@')).toEqual(['prod-2', 'prod-1', 'vault-1', 'vault-2']);
  });

  it('storage only: an artifact ref whose config has no machines lists only storages', () => {
    const storagesOnly: ResourceSource = (kind) => (kind === 'datastore' ? ['vault-1'] : []);
    expect(labels('rdc backup restore shop@', storagesOnly)).toEqual(['vault-1']);
  });

  it('completes only the part after the @, by prefix', () => {
    const line = 'rdc backup restore shop@va';
    const rows = at(line);
    expect(rows.map((r) => r.label)).toEqual(['vault-1', 'vault-2']);
    expect(rows[0]).toMatchObject({ start: line.indexOf('@') + 1, end: line.length });
  });

  it('a locked config shows the one inert unlock row after the @', () => {
    const rows = at('rdc repo up shop@', locked);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'unlock', labelKey: 'commandLine.unlock', inert: true });
  });

  it('control: an @ on a kind that takes no place opens no place list', () => {
    expect(labels('rdc datastore attach vault-1@')).toEqual([]);
  });
});

describe('diagnose: @place', () => {
  const codes = (line: string) => diagnose(analyze(env(unlocked), line)).map((d) => d.code);

  it('refuses an @place on a kind that takes none', () => {
    expect(codes('rdc datastore attach vault-1@prod-1 --to prod-1')).toContain(
      'place-not-accepted'
    );
    expect(codes('rdc cluster join m1@x --cluster c')).toContain('place-not-accepted');
  });

  it('asks for the required place of an artifact ref, with a concrete example', () => {
    const problems = diagnose(analyze(env(unlocked), 'rdc backup restore shop'));
    const missing = problems.find((d) => d.code === 'missing-place');
    expect(missing?.params).toEqual({ name: 'artifact-ref', example: 'shop@prod-2' });
  });

  it('asks for the place when the @ is written with nothing after it (review 86eeb338.1)', () => {
    const problems = diagnose(analyze(env(unlocked), 'rdc backup restore shop@'));
    const missing = problems.find((d) => d.code === 'missing-place');
    expect(missing?.params).toEqual({ name: 'artifact-ref', example: 'shop@prod-2' });
  });

  it('control: an accepted or present place raises nothing', () => {
    expect(codes('rdc repo up shop@prod-2')).not.toContain('place-not-accepted');
    expect(codes('rdc backup restore shop@vault-1')).not.toContain('missing-place');
    expect(codes('rdc backup restore shop@vault-1')).not.toContain('place-not-accepted');
  });
});
