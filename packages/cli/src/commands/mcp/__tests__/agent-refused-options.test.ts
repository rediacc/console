/**
 * An MCP tool must not advertise an option the CLI refuses to an agent.
 *
 * Every `isAgentEnvironment()` call site under src/commands is classified below as refusing named
 * options of named commands, or as refusing none with the reason. An unclassified site fails the
 * scan, and a refused option that a built tool schema still carries fails the schema check.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildAllTools } from '../tools.js';

const COMMANDS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

interface Refusal {
  /** Command path whose MCP tool, if any, must not carry the option. */
  command: string;
  /** Long option name without dashes. */
  option: string;
}

interface Site {
  /** Number of `isAgentEnvironment` and `isAiAsking` references in the file, import lines excluded. */
  sites: number;
  refuses: Refusal[];
  /** Required when `refuses` is empty. */
  none?: string;
}

const CLASSIFIED: Record<string, Site> = {
  // The second site shows an AI the public part of one app's entry.
  'blueprint.ts': {
    sites: 2,
    refuses: [],
    none: 'publishes an app that nobody has chosen a reach for only when a person runs it, no option',
  },
  'config.ts': { sites: 1, refuses: [{ command: 'config show', option: 'reveal' }] },
  // The second site refuses `config field rotate` whole, which is no tool.
  'config/field.ts': { sites: 2, refuses: [{ command: 'config field get', option: 'reveal' }] },
  // The second site only drops the stub fingerprint suffix from a --dump an agent may read; it refuses no option.
  'config/edit.ts': {
    sites: 2,
    refuses: [
      { command: 'config edit', option: 'reveal' },
      { command: 'config edit', option: 'apply' },
    ],
  },
  'repo-permission.ts': {
    sites: 2,
    refuses: [
      { command: 'repo privilege grant', option: 'root' },
      { command: 'repo privilege grant', option: 'path' },
    ],
  },
  'repo-secret.ts': {
    sites: 2,
    refuses: [],
    none: 'omits the secret digest from the agent view of a secret read, and names the way with --current alone after a refusal',
  },
  'config-prune-cmd.ts': {
    sites: 1,
    refuses: [],
    none: 'refuses --orphan-repos to an agent at a terminal alone; the tool of an assistant has it, since a person approves each run there',
  },
  // `repo admin archive purge` is refused to an agent whole and is no MCP tool; `config prune` is one.
  'repo-archive-purge.ts': {
    sites: 4,
    refuses: [{ command: 'config prune', option: 'purge-archived' }],
  },
  'backup-restore-lineage.ts': {
    sites: 1,
    refuses: [],
    none: 'refuses one choice of --lineage, that a copy is the app itself, and leaves the option to an agent for a copy',
  },
  'repo-own-port.ts': {
    sites: 2,
    refuses: [],
    none: 'asks a person before a kept number goes, and lets an agent hear the refusal, no option',
  },
  'repo-delete-old-disk.ts': {
    sites: 1,
    refuses: [{ command: 'repo delete', option: 'old-disk' }],
  },
  'repo-delete-machine-gone.ts': {
    sites: 1,
    refuses: [],
    none: 'leaves --now out of the command to repeat after an ambiguous name, no option',
  },
  'repo-delete-places.ts': {
    sites: 1,
    refuses: [{ command: 'repo delete', option: 'purge-backups' }],
  },
  'repo-delete-week.ts': { sites: 7, refuses: [{ command: 'repo delete', option: 'now' }] },
  'repo-deleted.ts': {
    sites: 2,
    refuses: [],
    none: 'leaves the words of a machine out of the list, no option',
  },
  'repo-deleted-reason.ts': {
    sites: 5,
    refuses: [],
    none: 'says that a person can end the week, finish the delete or update rdc, without the command, no option',
  },
  'repo-migrate-before.ts': {
    sites: 1,
    refuses: [],
    none: 'leaves the way to give an old disk up out of a refusal, no option',
  },
  'repo-migrate-said.ts': {
    sites: 1,
    refuses: [],
    none: 'leaves the way to give an old disk up out of a refusal, no option',
  },
  'repo-undelete.ts': {
    sites: 1,
    refuses: [],
    none: 'takes back an app that may run elsewhere only from a person who types its name, no option',
  },
  'pushed-copy-rules.ts': {
    sites: 1,
    refuses: [],
    none: 'leaves the delete and the stop of a pushed copy of an original to a person, whatever the options',
  },
  'repo-delete-pushed.ts': {
    sites: 1,
    refuses: [],
    none: 'leaves the way to end the week of a deleted copy out of the answer, no option',
  },
  'repo-migrate-source.ts': {
    sites: 1,
    refuses: [],
    none: 'leaves the way to end the old disk at once out of the answer, no option',
  },
  'machine/prune-push-bases.ts': {
    sites: 1,
    refuses: [],
    none: 'names what a push has left and says that a person removes it, whatever the options',
  },
  'machine/unowned-units.ts': {
    sites: 2,
    refuses: [],
    none: 'gives the names in place of the lines of the machine, no option',
  },
  'machine/left-disks.ts': {
    sites: 2,
    refuses: [],
    none: 'leaves the words of a machine and its command for a disk that is left over out of the verdict, no option',
  },
  'containers-aside.ts': {
    sites: 2,
    refuses: [],
    none: 'leaves the lines of a machine that name the delete of a container out of the health, no option',
  },
  'machine/machine-lines.ts': {
    sites: 1,
    refuses: [],
    none: 'gives a sentence of rdc in place of a line of the machine, no option',
  },
  'machine/containers-notes.ts': {
    sites: 2,
    refuses: [],
    none: 'leaves the words of a machine about containers, which name a restart, out of the health, no option',
  },
  'machine/deprovision-question.ts': {
    sites: 1,
    refuses: [],
    none: 'the command is refused to an agent at a terminal whole; as a tool each call asks a person',
  },
  'runs-elsewhere.ts': {
    sites: 1,
    refuses: [],
    none: 'leaves the way to delete one of two running copies out of a warning, no option',
  },
  'repo-orphan-adopt.ts': {
    sites: 1,
    refuses: [],
    none: 'is refused to an agent whole, and is no MCP tool',
  },
  'repo-prune.ts': { sites: 1, refuses: [{ command: 'repo prune', option: 'offline' }] },
  'datastore.ts': {
    sites: 1,
    refuses: [{ command: 'datastore delete', option: 'forget-record' }],
  },
  'backup-strategy-guard.ts': {
    sites: 1,
    refuses: [],
    none: 'refuses a retention by the repositories it covers, not by an option',
  },
  'backup-immutability.ts': {
    sites: 1,
    refuses: [],
    none: 'refuses a shorter wait before a delete by its value, not by an option',
  },
  'backup-store-key.ts': {
    sites: 1,
    refuses: [],
    none: 'the whole command is for a person, and it is no tool',
  },
  'repo-policy.ts': {
    sites: 1,
    refuses: [],
    none: 'refuses a limits change on a grand repository by repo identity, not by an option',
  },
  'repo-policy-lineage.ts': {
    sites: 1,
    refuses: [
      { command: 'repo policy set', option: 'lineage' },
      { command: 'repo policy set', option: 'workers' },
      { command: 'repo up', option: 'take-network-back' },
    ],
  },
  'config-remote-unlink.ts': {
    sites: 2,
    refuses: [],
    none: 'refuses vault disable and an import by the server and the policy of the config, not by an option',
  },
  'repo.ts': { sites: 1, refuses: [], none: 'hides the help tree from agents, no option' },
  'machine/infra-take-away.ts': {
    sites: 1,
    refuses: [],
    none: 'leaves the DNS records of an address that is taken away where they are, no option',
  },
  'machine/index.ts': { sites: 1, refuses: [], none: 'hides the help tree from agents, no option' },
  'repo-migrate-abandon.ts': {
    sites: 1,
    refuses: [],
    none: 'refuses --abandon for a deleted app alone; for any other app an agent has the option',
  },
  'term.ts': {
    sites: 2,
    refuses: [],
    none: 'refuses command text (direct renet, file writes) given to term connect, no option',
  },
  'backup-named.ts': {
    sites: 1,
    refuses: [],
    none: 'refuses a name for everybody; an agent is told that the printed restore is for the person',
  },
  'feedback.ts': {
    sites: 1,
    refuses: [],
    none: 'an agent without --yes gets a preview; --yes is a global the tools never expose',
  },
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name === '__tests__' || name === 'node_modules') continue;
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (name.endsWith('.ts')) out.push(full);
  }
  return out;
}

/** References in code, with import lines and comment lines left out. */
function countSites(text: string): number {
  return text.split('\n').filter((line) => {
    const trimmed = line.trim();
    if (!/isAgentEnvironment|isAiAsking/.test(trimmed)) return false;
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
      return false;
    }
    if (/\bimport\b/.test(trimmed) || /^(isAgentEnvironment|isAiAsking),?$/.test(trimmed))
      return false;
    return true;
  }).length;
}

function scan(): Record<string, number> {
  const found: Record<string, number> = {};
  for (const file of sourceFiles(COMMANDS_DIR)) {
    const n = countSites(readFileSync(file, 'utf8'));
    if (n > 0) found[relative(COMMANDS_DIR, file)] = n;
  }
  return found;
}

describe('agent-refused options', () => {
  it('classifies every place under src/commands that asks whether an agent is there', () => {
    const counts = Object.fromEntries(Object.entries(CLASSIFIED).map(([f, s]) => [f, s.sites]));
    expect(scan()).toEqual(counts);
  });

  it('gives every site that refuses no option a reason', () => {
    for (const [file, site] of Object.entries(CLASSIFIED)) {
      if (site.refuses.length === 0) expect(site.none, file).toBeTruthy();
    }
  });

  it('counts references the way the scan expects (control)', () => {
    expect(countSites("import { isAgentEnvironment } from 'x';\n// isAgentEnvironment\n")).toBe(0);
    expect(countSites('  if (isAgentEnvironment()) {\n  agent: isAgentEnvironment,\n')).toBe(2);
    expect(countSites('  if (!isAiAsking()) return;\n')).toBe(1);
  });

  // The refusing commands that are not MCP tools at all. Exact, so a tool renamed or mapped wrongly shows up as a new entry here, and a command that becomes a tool leaves the list and its schema is checked (review 2b807c97.1).
  const NOT_MCP_TOOLS = [
    'config edit',
    'config field get',
    'datastore delete',
    'repo policy set',
    'repo privilege grant',
    'repo prune',
  ] as const;

  it('exposes no refused option in any MCP tool schema', () => {
    const tools = new Map(buildAllTools().map((tool) => [tool.name, tool]));
    const unmapped = new Set<string>();
    for (const site of Object.values(CLASSIFIED)) {
      for (const { command, option } of site.refuses) {
        const tool = tools.get(command.replaceAll(' ', '_'));
        if (!tool) {
          unmapped.add(command);
          continue;
        }
        // The schema writes the words of an option with underscores.
        const shown = Object.keys(tool.schema).map((name) => name.replaceAll('_', '-'));
        expect(shown, `${command} advertises --${option}`).not.toContain(option);
      }
    }
    expect([...unmapped].sort((a, b) => a.localeCompare(b))).toEqual(NOT_MCP_TOOLS);
  });

  it('keeps config_show a tool without reveal (control: the check sees the tool)', () => {
    const tool = buildAllTools().find((t) => t.name === 'config_show');
    expect(tool).toBeDefined();
    expect(Object.keys(tool?.schema ?? {})).not.toContain('reveal');
  });
});
