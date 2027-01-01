import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CUSTOM_TOOLS } from '../custom-tools.js';
import type { ToolDef } from '../tool-factory.js';
import { buildAllTools } from '../tools.js';

// Build the full tool list from the generated CLI contract
const TOOLS: ToolDef[] = buildAllTools();

describe('MCP tool definitions', () => {
  it('has at least 24 tools defined', () => {
    expect(TOOLS.length).toBeGreaterThanOrEqual(24);
  });

  it('has no duplicate tool names', () => {
    const names = TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('all tools have non-empty descriptions', () => {
    for (const tool of TOOLS) {
      expect(tool.description.length, `${tool.name} description is empty`).toBeGreaterThan(0);
    }
  });

  describe('read tools', () => {
    const readTools = TOOLS.filter((t) => !t.isDestructive);

    it('includes expected read tools', () => {
      const names = readTools.map((t) => t.name);
      expect(names).toContain('machine_status');
      expect(names).toContain('machine_list');
      expect(names).toContain('machine_containers');
      expect(names).toContain('machine_services');
      expect(names).toContain('machine_repos');
      expect(names).toContain('machine_health');
    });

    it('are not marked as destructive', () => {
      for (const tool of readTools) {
        expect(tool.isDestructive, `${tool.name} should not be destructive`).toBe(false);
      }
    });
  });

  describe('write tools', () => {
    const writeTools = TOOLS.filter((t) => t.isDestructive);

    it('includes expected write tools', () => {
      const names = writeTools.map((t) => t.name);
      expect(names).toContain('repo_create');
      expect(names).toContain('repo_up');
      expect(names).toContain('repo_down');
      expect(names).toContain('repo_delete');
      expect(names).toContain('repo_fork');
      expect(names).toContain('repo_pull');
      expect(names).toContain('repo_exec');
    });

    it('are marked as destructive', () => {
      for (const tool of writeTools) {
        expect(tool.isDestructive, `${tool.name} should be destructive`).toBe(true);
      }
    });

    it('write tools have longer timeouts', () => {
      for (const name of [
        'repo_create',
        'repo_up',
        'repo_down',
        'repo_delete',
        'repo_fork',
        'repo_push',
        'repo_pull',
        'repo_exec',
      ]) {
        const tool = TOOLS.find((t) => t.name === name)!;
        expect(tool.timeoutMs, `${name} should have >= 300s timeout`).toBeGreaterThanOrEqual(
          300_000
        );
      }
    });
  });

  describe('command builders produce valid argv', () => {
    it('machine_status builds correct argv', () => {
      const tool = TOOLS.find((t) => t.name === 'machine_status')!;
      expect(tool.command({ name: 'prod' })).toEqual(['machine', 'status', 'prod']);
    });

    it('machine_containers builds correct argv', () => {
      const tool = TOOLS.find((t) => t.name === 'machine_containers')!;
      expect(tool.command({ name: 'staging' })).toEqual([
        'machine',
        'status',
        'staging',
        '--containers',
      ]);
    });

    it('repo_create builds correct argv', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_create')!;
      const argv = tool.command({ name: 'webapp', machine: 'prod', size: '10G' });
      // `repo create <name>` takes the repo name POSITIONALLY (spec §5.4 placement union); the old `--name` flag is gone, and placement is --machine XOR --datastore.
      expect(argv.slice(0, 3)).toEqual(['repo', 'create', 'webapp']);
      expect(argv).not.toContain('--name');
      expect(argv).toContain('--machine');
      expect(argv).toContain('prod');
      expect(argv).toContain('--size');
      expect(argv).toContain('10G');
    });

    it('repo_up builds correct argv on the <ref> positional (machine derived)', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_up')!;
      const argv = tool.command({ ref: 'gitlab' });
      expect(argv.slice(0, 3)).toEqual(['repo', 'up', 'gitlab']);
      expect(argv).not.toContain('--name');
      expect(argv).not.toContain('--machine');
    });

    it('repo_down builds correct argv on the <ref> positional', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_down')!;
      const argv = tool.command({ ref: 'gitlab' });
      expect(argv.slice(0, 3)).toEqual(['repo', 'down', 'gitlab']);
      expect(argv).not.toContain('--name');
      expect(argv).not.toContain('--machine');
    });

    it('repo_down includes --unmount when set', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_down')!;
      const argv = tool.command({ ref: 'gitlab', unmount: true });
      expect(argv).toContain('--unmount');
    });

    it('repo_down excludes --unmount when false', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_down')!;
      const argv = tool.command({ ref: 'gitlab', unmount: false });
      expect(argv).not.toContain('--unmount');
    });

    it('repo_fork builds correct argv', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_fork')!;
      // repo fork <parent-ref>: the parent is positional; the machine is derived
      // from its placement (spec §2.3), so there is no --parent or --machine flag.
      const argv = tool.command({ ref: 'webapp', tag: 'test' });
      expect(argv.slice(0, 3)).toEqual(['repo', 'fork', 'webapp']);
      expect(argv).not.toContain('--parent');
      expect(argv).toContain('--tag');
      expect(argv).toContain('test');
    });

    it('repo_push builds correct argv on the <ref> positional with --to-machine', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_push')!;
      const argv = tool.command({ ref: 'webapp', to_machine: 'staging' });
      expect(argv.slice(0, 3)).toEqual(['repo', 'push', 'webapp']);
      expect(argv).not.toContain('--name');
      expect(argv).not.toContain('--machine');
      expect(argv).toContain('--to-machine');
      expect(argv).toContain('staging');
    });

    it('repo_pull builds correct argv on the <ref> positional with --from-machine', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_pull')!;
      const argv = tool.command({ ref: 'webapp', from_machine: 'prod' });
      expect(argv.slice(0, 3)).toEqual(['repo', 'pull', 'webapp']);
      expect(argv).not.toContain('--name');
      expect(argv).not.toContain('--machine');
      expect(argv).toContain('--from-machine');
      expect(argv).toContain('prod');
    });

    it('repo_delete builds correct argv', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_delete')!;
      // repo delete <ref>: the repo is a positional; the machine is DERIVED, so there is no --machine flag to carry (spec §2.3).
      const argv = tool.command({ ref: 'webapp' });
      expect(argv.slice(0, 3)).toEqual(['repo', 'delete', 'webapp']);
      expect(argv).not.toContain('--name');
    });

    it('no tool offers what only a person answers: repo down --all, and a sync with --confirm', () => {
      const down = TOOLS.find((t) => t.name === 'repo_down')!;
      expect(Object.keys(down.schema)).not.toContain('all');
      expect(TOOLS.filter((t) => t.name.startsWith('repo_sync'))).toEqual([]);
    });

    it('repo_delete offers no delete at once, no end of an older disk and no end of the backups', () => {
      const tool = TOOLS.find((t) => t.name === 'repo_delete')!;
      expect(Object.keys(tool.schema)).toContain('archive_config');
      for (const option of ['now', 'old_disk', 'purge_backups'])
        expect(Object.keys(tool.schema)).not.toContain(option);
      expect(tool.description).not.toContain('--now');
    });

    it('machine_deprovision neither appends --force nor offers it, and waits for the person', () => {
      const tool = TOOLS.find((t) => t.name === 'machine_deprovision')!;
      // The reshape gave `machine deprovision` a positional <name>. The builder derives argv from the live Commander tree, so it followed on its own, this assertion is what had to catch up.
      expect(tool.command({ name: 'old-server' })).toEqual([
        'machine',
        'deprovision',
        'old-server',
      ]);
      expect(tool.schema).not.toHaveProperty('force');
      expect(tool.schema).not.toHaveProperty('confirm');
      expect(tool.asksPerson).toBe(true);
    });
  });

  describe('repoArgField names the repo field', () => {
    it('is set on the destructive repo tools', () => {
      const repoTools = [
        'repo_up',
        'repo_down',
        'repo_delete',
        'repo_push',
        'repo_pull',
        // repo_exec replaced term_exec (w2b): the tool that used to build `term connect -m <machine> -c <cmd>` and whose argv silently went invalid when -m died. It is a real leaf now, so it is auto-derived.
        'repo_exec',
      ];
      for (const name of repoTools) {
        const tool = TOOLS.find((t) => t.name === name)!;
        expect(tool.repoArgField, `${name} should have repoArgField`).toBeDefined();
      }
    });

    it('is not set on safe or non-repo tools', () => {
      const safe = [
        'repo_create',
        'machine_status',
        'machine_list',
        'machine_provision',
        'machine_deprovision',
      ];
      for (const name of safe) {
        const tool = TOOLS.find((t) => t.name === name)!;
        expect(tool.repoArgField, `${name} should not have repoArgField`).toBeUndefined();
      }
    });

    it('the positional-converted repo tools bind their repo to the <ref> arg', () => {
      // repo cat/status/delete/fork/migrate/up/down carry a positional <ref> (spec §2.2); the repo field is the positional name, not a dead --name flag.
      for (const name of [
        'repo_cat',
        'repo_status',
        'repo_delete',
        'repo_fork',
        'repo_migrate',
        'repo_up',
        'repo_down',
        'repo_commit',
        'repo_log',
        'repo_merge',
        'repo_secret_get',
        'repo_secret_list',
        'repo_diff',
      ]) {
        expect(TOOLS.find((t) => t.name === name)!.repoArgField, name).toBe('ref');
      }
    });

    it('repo_checkout binds its repo to the --from option, not the commit-or-branch positional', () => {
      // The positional names a commit or branch, never a repository (058bb2b32b), so the repo field is the --from working fork.
      expect(TOOLS.find((t) => t.name === 'repo_checkout')!.repoArgField).toBe('from');
    });

    it('the backup tools bind their repo to the <ref> positional too', () => {
      // Previously repoArg was 'repo', but no such field existed in the derived MCP schema (it had 'name'), so the field named nothing on repo_push / repo_pull. It names the real positional now.
      expect(TOOLS.find((t) => t.name === 'repo_push')!.repoArgField).toBe('ref');
      expect(TOOLS.find((t) => t.name === 'repo_pull')!.repoArgField).toBe('ref');
    });
  });

  describe('job_wait', () => {
    // PLAN-detached-jobs Design 12 kept `rdc job wait` off MCP (it blocks until the job ends). PLAN-rmcp-local-mcp LM6 adds a bounded job_wait instead: repeated `job status` reads for at most 50 s (job-wait.test.ts).
    it('is the bounded custom tool over job status, not the unbounded `rdc job wait`', () => {
      const tool = TOOLS.find((t) => t.name === 'job_wait');
      expect(tool?.commandPath).toBe('job status');
      expect(tool?.poll?.ceilingMs).toBe(50_000);
      expect(tool?.command({ 'job-id': 'j-1' })).toEqual(['job', 'status', 'j-1']);
    });
  });

  describe('timeouts', () => {
    it('all tools have explicit timeoutMs', () => {
      for (const tool of TOOLS) {
        expect(tool.timeoutMs, `${tool.name} missing timeoutMs`).toBeDefined();
        expect(tool.timeoutMs, `${tool.name} timeoutMs should be positive`).toBeGreaterThan(0);
      }
    });
  });

  describe('schemas are valid Zod objects', () => {
    it('all schemas can be wrapped in z.object()', () => {
      for (const tool of TOOLS) {
        expect(() => z.object(tool.schema), `${tool.name} schema is invalid`).not.toThrow();
      }
    });

    it('schemas with required fields reject missing values', () => {
      // machine_status' name is now an OPTIONAL positional; machine_containers still requires the machine name, so it is the required-field example.
      const tool = TOOLS.find((t) => t.name === 'machine_containers')!;
      const schema = z.object(tool.schema);
      const result = schema.safeParse({});
      expect(result.success).toBe(false);
    });

    it('schemas with optional fields accept missing values', () => {
      // repo_up requires only its <ref> positional; no-start/skip-checkpoint/tls are optional and may be absent.
      const tool = TOOLS.find((t) => t.name === 'repo_up')!;
      const schema = z.object(tool.schema);
      const result = schema.safeParse({ ref: 'app' });
      expect(result.success).toBe(true);
    });
  });

  describe('enum options (.choices())', () => {
    // `config audit log` exposes `--actor` as `.choices(['human', 'agent'])` and carries an mcp block, so its derived schema must turn that closed set into a z.enum, accepting in-set values and rejecting anything else, rather than the permissive z.string() the auto-deriver produced before A5. The other value-taking options (`--since`, `--path`) are held constant so this asserts
    // the enum constraint in isolation. (Value-taking options derive to REQUIRED fields in this deriver, see deriveSchema, so all three are supplied.)
    it('derives a z.enum for an option declared with .choices()', () => {
      const tool = TOOLS.find((t) => t.name === 'config_audit_log')!;
      const schema = z.object(tool.schema);
      const others = { since: '24h', path: '/credentials/*' };

      expect(schema.safeParse({ ...others, actor: 'human' }).success).toBe(true);
      expect(schema.safeParse({ ...others, actor: 'agent' }).success).toBe(true);
      expect(schema.safeParse({ ...others, actor: 'robot' }).success).toBe(false);
    });

    it('value-taking options without .choices() stay unconstrained strings', () => {
      // Guard against over-reach: only the `.choices()` option becomes an enum;
      // `--since`/`--path` accept any string.
      const tool = TOOLS.find((t) => t.name === 'config_audit_log')!;
      const schema = z.object(tool.schema);
      const parsed = schema.safeParse({ since: 'anything', path: '/x', actor: 'human' });
      expect(parsed.success).toBe(true);
    });
  });

  describe('custom tools', () => {
    it('has exactly 4 custom tools', () => {
      // 5 -> 4: term_exec retired in w2b (repo_exec replaces it as a real leaf). 4 -> 3: machine_health retired, it ran `machine status --system`, not the health checker, so the tool named "health" never returned the aggregated issues. `machine health` is no longer experimental, so the contract-derived tool of that name now runs the real command. 3 -> 4: job_wait (PLAN-rmcp-local-mcp LM6), the bounded poll over `job status`.
      expect(CUSTOM_TOOLS.length).toBe(4);
    });

    it('custom tools are all present in full tool list', () => {
      const allNames = new Set(TOOLS.map((t) => t.name));
      for (const tool of CUSTOM_TOOLS) {
        expect(allNames.has(tool.name), `custom tool ${tool.name} missing from full list`).toBe(
          true
        );
      }
    });
  });
});
