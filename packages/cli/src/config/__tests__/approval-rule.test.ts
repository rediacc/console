/**
 * THE TABLE OF WHO ASKS FOR WHAT: every command, on an original, on a copy and with each option that raises it, held
 * against what the web console asked before there was one rule. A change of a row that makes a question weaker or stronger
 * shows up here by name, so nobody loosens a command by accident.
 */

import { gateReasons, grantMayAsk } from '@rediacc/shared/approval';
import {
  approvalOf,
  isDeleteCommand,
  isPreviewRun,
  type NamedRepo,
  runNeedsApproval,
} from '@rediacc/shared/auth';
import { CLI_CONTRACT, type ContractCommand } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';
import { COMMAND_REVERSIBILITY, contractReversibility } from '../command-reversibility.js';

/** The commands of the contract with the rows of this tree, whichever contract was generated last. */
const commands: ContractCommand[] = CLI_CONTRACT.commands.map((command) => ({
  ...command,
  reversibility: contractReversibility(command),
}));

/** What the web console asked before the rule: a passkey for all that destroys or deletes. */
const askedBefore = (command: ContractCommand, params: Record<string, unknown>) =>
  (command.severity === 'destructive' || isDeleteCommand(command.pathKey)) &&
  !isPreviewRun(command, params);

/** The run itself, not its preview: a command that previews by default is told to act. */
const acting = ({ preview }: ContractCommand): Record<string, unknown> =>
  preview?.polarity === 'default' ? { [preview.flag]: true } : {};

const onRepo = ({ reversibility }: ContractCommand) =>
  reversibility?.touches === 'target' || reversibility?.touches === 'source-only';

const label = ({ pathKey }: ContractCommand, repo: NamedRepo) =>
  repo === 'fork' ? `${pathKey} (copy)` : pathKey;

/** Every command where the rule and the question before it differ, the way `differs` says. */
function changed(differs: (tier: string, before: boolean) => boolean): string[] {
  return commands
    .flatMap((command) =>
      (onRepo(command) ? (['grand', 'fork'] as const) : (['none'] as const)).flatMap((repo) => {
        const params = acting(command);
        const { tier } = approvalOf(command, { params, repo });
        return differs(tier, askedBefore(command, params)) ? [label(command, repo)] : [];
      })
    )
    .sort((a, b) => a.localeCompare(b));
}

describe('the one rule against the question before it', () => {
  it('a click takes the place of the passkey for these twelve, and for no other', () => {
    expect(changed((tier, before) => before && tier !== 'tap')).toEqual([
      'auth logout',
      'job cancel',
      'job dismiss',
      'job gc',
      'machine access remove',
      'machine infra tls clear',
      'plan machines remove',
      'repo canary remove (copy)',
      'repo down (copy)',
      'repo replicate remove (copy)',
      'repo resize (copy)',
      'vscode cleanup',
    ]);
  });

  it('the passkey is new for these', () => {
    expect(changed((tier, before) => !before && tier === 'tap')).toEqual([
      'backup restore',
      'backup store key set',
      'backup toc-key sync',
      'blueprint publish',
      'blueprint publish (copy)',
      'config access add',
      'config field rotate',
      'config master-password change',
      'config master-password set',
      'machine access push',
      'machine converge',
      'machine infra push',
      'machine infra set',
      'machine setup',
      'repo gpu grant',
      'repo gpu grant (copy)',
      'repo merge',
      'repo policy set',
      'repo policy set (copy)',
      'repo privilege grant',
      'repo privilege grant (copy)',
      'repo pull',
      'vault rotate-key',
    ]);
  });

  it('until the executor checks the tier, the console still asks for the passkey for the twelve as well', () => {
    const quiet = commands.filter(
      (command) =>
        askedBefore(command, acting(command)) &&
        !runNeedsApproval(command, { params: acting(command) })
    );
    expect(quiet.map(({ pathKey }) => pathKey)).toEqual([]);
  });
});

describe('the operator said', () => {
  const tierOf = (pathKey: string, repo: NamedRepo, params: Record<string, unknown> = {}) => {
    const command = commands.find((c) => c.pathKey === pathKey);
    if (!command) throw new Error(`${pathKey} is no command`);
    return approvalOf(command, { params: { ...acting(command), ...params }, repo }).tier;
  };

  it.each([
    'repo delete',
    'repo promote',
    'repo secret unset',
    'vault disable',
    'vault restore',
    'config access remove',
    'config ssh remove',
    'config master-password remove',
    'config recover',
    'config field unset',
    'config prune',
    'provider remove',
    'backup strategy remove',
    'backup retention clear',
    'server upgrade',
  ])('%s takes the passkey, on a copy too', (pathKey) => {
    expect(
      ['grand', 'fork', 'none', 'unknown'].map((r) => tierOf(pathKey, r as NamedRepo))
    ).toEqual(['tap', 'tap', 'tap', 'tap']);
  });

  it('what costs money or cannot be undone takes the passkey, by its command or by an option', () => {
    const weak = commands.flatMap((command) => {
      const levels = command.reversibility?.optionLevels ?? [];
      const runs = [{}, ...levels.flatMap(({ options }) => options.map((o) => ({ [o]: 'given' })))];
      return runs.flatMap((params) =>
        (['none', 'fork'] as const).flatMap((repo) => {
          const approval = approvalOf(command, { params: { ...acting(command), ...params }, repo });
          return approval.class === 'X' && approval.tier !== 'tap' ? [command.pathKey] : [];
        })
      );
    });
    // A code can be redeemed once only, and it takes nothing away and costs nothing.
    expect([...new Set(weak)]).toEqual(['plan redeem']);
    expect(tierOf('repo push', 'fork', { provision: 'hetzner' })).toBe('tap');
    expect(tierOf('repo push', 'fork')).toBe('none');
  });

  it('a fork for another machine takes a click, and one that stays takes nothing', () => {
    expect(tierOf('repo fork', 'grand', { to: 'm2' })).toBe('click');
    expect(tierOf('repo fork', 'fork', { to: 'm2' })).toBe('click');
    expect(tierOf('repo fork', 'grand')).toBe('none');
  });

  it('every key change that a terminal asks the passkey for takes it everywhere', () => {
    const keys = commands.filter((command) =>
      gateReasons(command, { params: {}, positionals: {} }).includes('key-change')
    );
    expect(keys.length).toBeGreaterThan(10);
    for (const { pathKey } of keys) expect(tierOf(pathKey, 'fork'), pathKey).toBe('tap');
  });

  it('every command has a row, so none falls back to the passkey unseen', () => {
    expect(commands.filter(({ reversibility }) => !reversibility)).toEqual([]);
    expect(Object.keys(COMMAND_REVERSIBILITY).length).toBeGreaterThanOrEqual(commands.length);
  });

  /** A command alone and with each of its options, on a grand repository and on a copy. */
  const runsOf = (command: (typeof commands)[number], options: readonly string[]) => {
    const refs = command.positionals.filter(({ kind }) => kind === 'repo-ref');
    const named = { grand: 'shop', fork: 'shop:test', none: undefined };
    const repos = refs.length > 0 ? (['grand', 'fork'] as const) : (['none'] as const);
    return repos.flatMap((repo) =>
      [{}, ...options.map((option) => ({ [option]: 'given' }))].map((extra) => ({
        repo,
        params: { ...acting(command), ...extra },
        positionals: Object.fromEntries(refs.map(({ name }) => [name, named[repo]])),
        title: `${label(command, repo)} ${Object.keys(extra).join()}`.trim(),
      }))
    );
  };

  it('a terminal asks for the passkey for the same runs as the web console, and for four that handle a secret in the open', () => {
    const runs = commands.flatMap((command) => {
      const raising = (command.reversibility?.optionLevels ?? []).flatMap((level) => level.options);
      const given = [...new Set([...command.options.map((option) => option.long), ...raising])];
      return runsOf(command, given).map((run) => ({
        title: run.title,
        console: runNeedsApproval(command, run),
        terminal: gateReasons(command, run).length > 0,
      }));
    });
    const asks = runs.filter((run) => run.console).map(({ title }) => title);
    // Controls: an option alone raises a command, and an original alone does not.
    expect(asks).toContain('repo push (copy) provision');
    expect(asks).not.toContain('repo push (copy)');
    expect(asks).not.toContain('repo up');
    expect(runs.filter((run) => run.console && !run.terminal)).toEqual([]);
    const more = runs.filter((run) => run.terminal && !run.console).map(({ title }) => title);
    expect(more).toEqual([
      'config edit reveal',
      'config field get reveal',
      'config show reveal',
      'vault enable machine-secret',
    ]);
  });

  it('a connected AI cannot ask for a run that an option makes irreversible', () => {
    const levelled = commands.filter(({ reversibility }) => reversibility?.optionLevels);
    const asked = levelled.flatMap((command) =>
      (command.reversibility?.optionLevels ?? []).flatMap((level) =>
        level.class === 'X'
          ? level.options.filter(
              (option) => grantMayAsk(command, { params: { [option]: true }, positionals: {} }).ok
            )
          : []
      )
    );
    expect(levelled.length).toBeGreaterThan(5);
    expect(asked).toEqual([]);
  });

  it('a preview opens no irreversible command to a connected AI', () => {
    const previews = commands.filter(
      ({ preview, reversibility }) => preview && reversibility?.class === 'X'
    );
    const asked = previews.filter(
      (command) =>
        grantMayAsk(command, {
          params: command.preview?.polarity === 'opt-in' ? { [command.preview.flag]: true } : {},
          positionals: {},
        }).ok
    );
    expect(previews.length).toBeGreaterThan(0);
    expect(asked).toEqual([]);
  });
});
