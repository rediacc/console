/**
 * Stack label proposal (PLAN-ai-security-fixes-mobile Design D2-D3, box SL2): a fixture repository whose README names
 * postgres while only nginx runs gets nginx proposed and postgres reported as an ignored mention, with one evidence
 * line per label; a model reply is held to the same rule.
 */
import { STACK_COMPONENT_IDS } from '@rediacc/shared/stack-labels';
import { describe, expect, it } from 'vitest';
import type { ContainerRuntime, ExecOutcome } from '../../advisory/probe-engine.js';
import {
  acceptModelProposals,
  collectStackEvidence,
  imageName,
  PACKAGE_LIST_COMMAND,
  PROCESS_LIST_COMMAND,
  proposeFromEvidence,
  STACK_MATCHERS,
  STACK_PROPOSE_PROMPT,
} from '../fix-stack-propose.js';

const README = [
  '# shop',
  'The shop stores orders in PostgreSQL. See docs/plans/db.md for the postgres migration plan.',
  'Redis was considered for caching.',
].join('\n');

interface FakeContainer {
  image: string;
  processes: string[] | null;
  packages: string[] | null;
}

function fakeRuntime(
  containers: Record<string, FakeContainer>
): ContainerRuntime & { commands: string[] } {
  const commands: string[] = [];
  const out = (list: string[] | null): ExecOutcome =>
    list === null
      ? { ok: false, exitCode: 127, output: 'not found' }
      : { ok: true, exitCode: 0, output: `${list.join('\n')}\n` };
  return {
    commands,
    listContainers() {
      return Promise.resolve(
        Object.entries(containers).map(([name, c]) => ({ name, image: c.image }))
      );
    },
    inspect() {
      return Promise.resolve(null);
    },
    exec(container, command) {
      commands.push(command);
      const c = containers[container];
      if (!c) return Promise.resolve(out(null));
      if (command === PROCESS_LIST_COMMAND) return Promise.resolve(out(c.processes));
      if (command === PACKAGE_LIST_COMMAND) return Promise.resolve(out(c.packages));
      return Promise.resolve(out(null));
    },
  };
}

/** Only nginx runs; the README names postgres and redis. */
const SHOP = {
  web: {
    image: 'docker.io/library/nginx:1.27-alpine',
    processes: ['nginx', 'sh'],
    packages: ['nginx', 'musl', 'busybox'],
  },
};

describe('rdc stack propose evidence', () => {
  it('proposes only what runs: nginx from the process, not postgres from the README', async () => {
    const runtime = fakeRuntime(SHOP);
    const collected = await collectStackEvidence(runtime, [README]);
    const result = proposeFromEvidence('shop', collected);
    const components = result.proposals.map((p) => p.component);
    expect(components).toContain('nginx');
    expect(components).not.toContain('postgres');
    expect(components).not.toContain('redis');
    const nginx = result.proposals.find((p) => p.component === 'nginx');
    expect(nginx?.evidence).toEqual({
      kind: 'process',
      container: 'web',
      line: 'process nginx runs in web',
    });
    // The mentions are reported as ignored, so the user sees why postgres is missing.
    expect(result.ignoredMentions).toEqual(expect.arrayContaining(['postgres', 'redis']));
    expect(result.explanation).toMatch(/stored unencrypted/);
    // Only the two fixed listing commands ran; no repository text reached a command.
    expect(new Set(runtime.commands)).toEqual(
      new Set([PROCESS_LIST_COMMAND, PACKAGE_LIST_COMMAND])
    );
  });

  it('gives each label one evidence line, preferring a process over an image over a package', async () => {
    const runtime = fakeRuntime({
      db: { image: 'postgres:17', processes: ['postgres'], packages: ['postgresql-17', 'libc6'] },
      cache: { image: 'ghcr.io/acme/cache:2', processes: null, packages: ['redis-server'] },
      app: { image: 'node:22-slim', processes: null, packages: null },
    });
    const result = proposeFromEvidence('app', await collectStackEvidence(runtime));
    const byComponent = Object.fromEntries(result.proposals.map((p) => [p.component, p.evidence]));
    expect(byComponent.postgres).toEqual({
      kind: 'process',
      container: 'db',
      line: 'process postgres runs in db',
    });
    expect(byComponent.redis).toEqual({
      kind: 'package',
      container: 'cache',
      line: 'package redis-server is installed in cache',
    });
    expect(byComponent.node).toEqual({
      kind: 'image',
      container: 'app',
      line: 'container app runs image node:22-slim',
    });
    expect(byComponent.glibc?.kind).toBe('package');
    expect(result.unreadable).toEqual(['app']);
    expect(new Set(result.proposals.map((p) => p.component)).size).toBe(result.proposals.length);
  });

  it('has a matcher for every label of the predefined list and nothing else', () => {
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(Object.keys(STACK_MATCHERS).sort(byName)).toEqual([...STACK_COMPONENT_IDS].sort(byName));
    expect(imageName('registry.example.com:5000/team/nginx:1.27@sha256:abc')).toBe('nginx');
  });
});

describe('model proposals', () => {
  it('states the mention-is-not-evidence rule in the prompt', () => {
    expect(STACK_PROPOSE_PROMPT).toMatch(/only mentions a technology is not evidence/);
    expect(STACK_PROPOSE_PROMPT).toContain('nginx');
  });

  it('drops a label the README backs, a label outside the list and a container never seen', async () => {
    const collected = await collectStackEvidence(fakeRuntime(SHOP), [README]);
    const accepted = acceptModelProposals(
      {
        proposals: [
          {
            component: 'nginx',
            evidence: { kind: 'process', container: 'web', line: 'nginx master process in web' },
          },
          {
            component: 'postgres',
            evidence: { kind: 'process', container: 'web', line: 'README says postgres' },
          },
          {
            component: 'postgres',
            evidence: { kind: 'package', container: 'db', line: 'postgresql-17 in db' },
          },
          {
            component: 'wordpress',
            evidence: { kind: 'image', container: 'web', line: 'wordpress' },
          },
          {
            component: 'nginx',
            evidence: { kind: 'image', container: 'web', line: 'nginx again' },
          },
          {
            component: 'redis',
            evidence: { kind: 'document', container: 'web', line: 'README mentions Redis' },
          },
        ],
      },
      collected
    );
    expect(accepted.map((p) => p.component)).toEqual(['nginx']);
    expect(acceptModelProposals('not json', collected)).toEqual([]);
  });
});
