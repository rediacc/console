/**
 * How each command that a command service can run, and that changes something, behaves at a question. An approval for one sending covers a
 * line and at most one question that was shown, so a command that changes something first, or that a `--yes` makes do more than it asks, takes
 * none (NOT_RELAYED, shared approval/relayed.ts). A new command has to be entered here, after a look at its questions.
 */
import { NOT_RELAYED } from '@rediacc/shared/approval';
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';

const AT_A_QUESTION = {
  quiet: [
    'backup cancel',
    'backup check',
    'backup reconcile',
    'backup repair',
    'backup run',
    'backup snapshot',
    'backup store key set',
    'backup strategy bind',
    'backup strategy remove',
    'backup strategy set',
    'backup strategy unbind',
    'backup toc-key sync',
    'backup undelete',
    'blueprint install',
    'blueprint publish',
    'cluster fork',
    'cluster join',
    'cluster migrate',
    'cluster rehearse',
    'cluster scale',
    'cluster snapshot create',
    'config clear',
    'config field list',
    'config field unset',
    'config reconcile',
    'config set',
    'datastore attach',
    'datastore create',
    'datastore fork',
    'datastore resize',
    'datastore snapshot create',
    'forensics level',
    'machine access remove',
    'machine access set',
    'machine converge',
    'machine fingerprint',
    'machine infra tls clear',
    'machine infra tls push',
    'machine repair',
    'machine restart-services',
    'machine scan-keys',
    'plan refresh',
    'plan status',
    'provider add',
    'provider remove',
    'repo admin autostart disable',
    'repo admin autostart enable',
    'repo admin autostart list',
    'repo admin ownership',
    'repo admin template apply',
    'repo admin validate',
    'repo canary create',
    'repo canary remove',
    'repo canary status',
    'repo canary weight',
    'repo checkout',
    'repo commit',
    'repo create',
    'repo exact-browse disable',
    'repo exact-browse status',
    'repo exec',
    'repo expand',
    'repo fork',
    'repo freeze',
    'repo gc',
    'repo gpu grant',
    'repo gpu revoke',
    'repo merge',
    'repo policy get',
    'repo privilege grant',
    'repo privilege revoke',
    'repo privilege show',
    'repo replicate',
    'repo replicate refresh',
    'repo resize',
    'repo route reset',
    'repo route switch',
    'repo thaw',
    'repo trim',
    'stack propose',
    'vscode expose',
    'vscode serve status',
    'vscode serve stop',
    'vscode unexpose',
  ],
  asks: [
    'backup restore',
    'backup schedule',
    'backup store key remove',
    'cluster destroy',
    'cluster evict',
    'config field set',
    'config prune',
    'datastore delete',
    'datastore detach',
    'feedback report',
    'job dismiss',
    'machine add',
    'machine deprovision',
    'machine prune',
    'machine remove',
    'machine setup',
    'repo down',
    'repo exact-browse enable',
    'repo own-port',
    'repo policy set',
    'repo promote',
    'repo prune',
    'repo push',
    'repo replicate remove',
  ],
  'changes-first': [
    'cluster create',
    'job cancel',
    'job gc',
    'job wait',
    'machine infra push',
    'machine provision',
    'repo delete',
    'repo migrate',
    'repo pull',
    'repo repair',
    'repo undelete',
    'repo up',
  ],
  silent: ['machine infra set'],
};

/** Changes first at a terminal only, or only the record of an app from before network ids: a served run asks before it acts. */
const ASKS_FIRST_WHEN_SERVED = new Set([
  'job cancel',
  'job gc',
  'job wait',
  'repo delete',
  'repo pull',
  'repo repair',
  'repo up',
]);

describe('the commands whose approval is for one sending', () => {
  it('has every command that a command service runs and that is no read', () => {
    const served = CLI_CONTRACT.commands
      .filter((c) => c.proxyCapable && !(c.timeout === 'read' && !c.destructive))
      .map((c) => c.pathKey);
    const looked = Object.values(AT_A_QUESTION).flat();
    expect(looked).toHaveLength(served.length);
    expect(new Set(looked)).toEqual(new Set(served));
  });

  it('refuses each that changes something before its question or answers one unasked', () => {
    const unsafe = [...AT_A_QUESTION['changes-first'], ...AT_A_QUESTION.silent].filter(
      (name) => !ASKS_FIRST_WHEN_SERVED.has(name)
    );
    expect(unsafe.filter((name) => !NOT_RELAYED.has(name))).toEqual([]);
  });

  it('gives a reason for each, and names no command that does not exist', () => {
    const known = new Set(CLI_CONTRACT.commands.map((c) => c.pathKey));
    for (const [name, reason] of NOT_RELAYED) {
      expect(known.has(name), name).toBe(true);
      expect(reason.length, name).toBeGreaterThan(20);
    }
  });
});
