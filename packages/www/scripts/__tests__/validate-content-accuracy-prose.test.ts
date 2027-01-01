import { describe, expect, it } from 'vitest';
import { extractProse } from '../lib/json-prose-cli.js';
import { findJsonProseIssues } from '../validate-content-accuracy.js';

type Finding = { rule: string; line: number; matchedText: string };

// Fixture strings, not the live en.json, so the expectations stay stable while the copy changes.
const scan = (value: string): Finding[] =>
  findJsonProseIssues(JSON.stringify({ page: { text: value } }, null, 2), 'translations/en.json');

describe('json-prose-cli-invalid: invented commands in prose fail', () => {
  const invented = [
    'Run rdc repo push production --immutable. The data is saved and locked right away.',
    'Run rdc restore production --from <snapshot>. The whole setup comes back in one shot.',
    'Run rdc retention report for a full audit-ready report in seconds. It exports straight on.',
    'Instant audit-ready reports via rdc retention report',
    'Run one command: rdc replicate production --target secondary. Only changed data moves.',
    'Run rdc keygen production. This makes a key pair that never leaves the machine.',
    'rdc ceph snapshot create',
    'Run rdc ceph snapshot create production. Btrfs CoW takes a sub-second snapshot.',
    'Fork it with <code>rdc repo fork production --verify-parity</code> first.',
  ];
  for (const text of invented) {
    it(`fails: ${text}`, () => {
      const hits = scan(text);
      expect(hits.map((h) => h.rule)).toEqual(['json-prose-cli-invalid']);
      expect(hits[0].line).toBe(3);
    });
  }
});

describe('json-prose-cli-invalid: rdc used as a word, and valid commands, pass', () => {
  const clean = [
    'CLI-first. Every rdc command is <span class="x">built for autonomous agents</span>.',
    'Works anywhere: same rdc commands on AWS, Hetzner, or bare metal',
    'Why rdc is built for AI agents',
    'Run rdc repo fork production --tag t. The copy is ready.',
    'Try `rdc repo fork production --tag t` on a test machine.',
    'Connect the assistant to rdc mcp serve. Or run rdc --help-all for the full reference.',
    'Run rdc backup list to find the last clean backup.',
    'Recorded run, {{date}}, rdc {{version}}, {{model}}.',
  ];
  for (const text of clean) {
    it(`passes: ${text}`, () => {
      expect(scan(text)).toEqual([]);
    });
  }
});

describe('json-prose-cli-invalid: extra words after a group versus a leaf', () => {
  it('fails an invented subcommand under a group', () => {
    for (const text of [
      'Run rdc config backup-strategy set. Set how long to keep data.',
      'Run rdc repo snapshot list production. Pick any saved point.',
    ]) {
      const hits = scan(text);
      expect(hits.map((h) => h.rule)).toEqual(['json-prose-cli-invalid']);
    }
  });

  it('passes a leaf command followed by trailing prose words', () => {
    expect(scan('rdc cluster fork copies the running cluster, data included.')).toEqual([]);
    expect(scan('Connect the assistant to rdc mcp serve and it gets typed tools.')).toEqual([]);
    expect(scan('rdc cluster fork: one command, one JSON reply, whole cluster')).toEqual([]);
  });
});

describe('json-prose-flag-unknown: bare flags', () => {
  it('passes a bare valid flag', () => {
    expect(scan('Name the copy with <code>--tag</code>.')).toEqual([]);
    expect(scan('Name the copy with `--tag`.')).toEqual([]);
  });

  it('passes a bare global flag', () => {
    expect(scan('To accept, pass --accept-terms; --yes alone does not accept.')).toEqual([]);
  });

  it('fails a bare invented flag in plain prose and in code', () => {
    for (const text of [
      '47 seconds, with an automatic parity check (--verify-parity)',
      'An automatic parity check (`--verify-parity`).',
      'An automatic parity check (<code>--verify-parity</code>).',
    ]) {
      const hits = scan(text);
      expect(hits.map((h) => [h.rule, h.matchedText])).toEqual([
        ['json-prose-flag-unknown', '--verify-parity'],
      ]);
    }
  });
});

describe('extractProse boundaries', () => {
  it('stops a plain command at a sentence end, a closing paren and an HTML tag', () => {
    expect(extractProse('Run rdc repo up mail. Then wait.').commands).toEqual(['rdc repo up mail']);
    expect(extractProse('(see rdc repo up mail) later').commands).toEqual(['rdc repo up mail']);
    expect(extractProse('Run rdc repo up mail<br>next').commands).toEqual(['rdc repo up mail']);
  });

  it('keeps an angle-bracket placeholder inside the command', () => {
    expect(extractProse('Run rdc repo up <repo>. Done.').commands).toEqual(['rdc repo up <repo>']);
  });

  it('does not count a flag inside a command as a bare flag', () => {
    expect(extractProse('Run rdc repo fork production --tag t.').flags).toEqual([]);
  });
});
