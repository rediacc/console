#!/usr/bin/env tsx
/**
 * check:ci-tofu-schema -- every provider in provider-registry.json still means what the generator
 * writes for it, judged by the pinned provider's own schema.
 *
 * WHY. The registry names attributes (`defaults`, `sshKey.attr`, `regionAttr`, `sizeAttr`,
 * `imageAttr`, `ipv4Output`) as plain strings that only a provider's schema can vouch for. A
 * provider release that renames or drops one still locks, still inits and still passes every
 * offline test, and fails on a customer's machine at `tofu apply`. This gate runs the real
 * thing for each pinned provider (agent/plans/PLAN-machine-access-approvals.md MA18):
 *
 *   1. generateTfJson with dummy values, the pinned lock block (generateProviderLock) written
 *      beside it, then `tofu init -lockfile=readonly` (so a hash the pin does not list is red)
 *      with a cached TF_PLUGIN_CACHE_DIR, then `tofu validate -json`;
 *   2. `tofu providers schema -json`, walked for the resource type and each attribute path the
 *      registry names. A path through an output expression that uses `@self` is not a path and
 *      is left to validate, which type-checks the expression.
 *
 * KNOWN EXCEPTIONS. A provider whose `validate` needs provider-block credentials the dummy
 * token cannot satisfy is listed in VALIDATE_EXCEPTIONS with its reason. It still gets init and
 * the schema walk. An exception whose provider now validates is red (stale), so the list shrinks.
 *
 * UNKNOWN IS FAILURE. A missing tofu, an entry that cannot be inited, or a registry with no
 * pinned provider is red, never skipped. A registry entry with no version (kvm) is not a pinned
 * provider; it is printed by name every run.
 *
 * ---- gate ----
 * step: OpenTofu provider schema
 * needs: node
 * lane: quality-packages
 * slow: true
 * selftest: true
 * why: the registry names provider attributes as strings; only the pinned provider's schema can
 *      say they still exist, and a rename otherwise surfaces as a failed apply on a machine
 * ---- end gate ----
 *
 * Usage:
 *   npx tsx scripts/gates/check-tofu-schema.ts [--selftest] [--only <ns/name>]... [--json]
 *
 * The binary is the pinned one the repo's toolchain installs (REDIACC_TOFU, else
 * $XDG_STATE_HOME/rediacc/tools/opentofu/<OPENTOFU_PIN.version>/tofu); install it with
 * `npx tsx packages/cli/scripts/install-pinned-tofu.ts`.
 *
 * Exit codes: 0 = every provider inited, validated (or is a named exception) and matched its
 * schema; 1 = any finding, a missing tool, or nothing to check.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
  PROVIDER_LOCK_HOST,
  PROVIDER_PINS,
} from '../../packages/cli/src/services/tofu/provider-pins.generated.js';
import {
  generateProviderLock,
  generateTfJson,
} from '../../packages/cli/src/services/tofu/tf-generator.js';
import { OPENTOFU_PIN } from '../../packages/cli/src/services/tools/opentofu-pin.generated.js';
import type { ProviderMapping } from '../../packages/cli/src/types/index.js';
import { GREEN, NC, RED, YELLOW } from '../lib/console.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { REPO_ROOT } from '../lib/repo-root.js';

export const REGISTRY_REL = 'packages/cli/src/services/tofu/provider-registry.json';

/**
 * Providers whose `tofu validate` needs credentials in the provider block that a dummy token
 * cannot supply. BLOCKER: each reason is the observed validate error; the schema walk and init
 * still apply to them, and an entry here that validates cleanly is itself red.
 */
export const VALIDATE_EXCEPTIONS: Readonly<Record<string, string>> = {
  'Kamatera/kamatera':
    'the provider block needs api_secret beside the token, which rdc has no input for',
  'glesys/glesys': 'the provider block needs userid beside the token, which rdc has no input for',
  'hashicorp/azurerm':
    'the provider block needs an empty features block and subscription credentials',
  'huaweicloud/huaweicloud': 'the provider block needs access_key and secret_key together',
  'scaleway/scaleway':
    'the provider block validates the token as a UUID, which the dummy token is not',
};

export interface RegistryEntry extends Omit<ProviderMapping, 'source'> {
  untested?: boolean;
}

/** A cty type as `tofu providers schema -json` prints it. */
type CtyType = string | [string, ...unknown[]];
interface SchemaAttribute {
  type?: CtyType;
  nested_type?: { attributes?: Record<string, SchemaAttribute> };
}
interface SchemaBlock {
  attributes?: Record<string, SchemaAttribute>;
  block_types?: Record<string, { block: SchemaBlock }>;
}
export interface ProvidersSchema {
  provider_schemas?: Record<string, { resource_schemas?: Record<string, { block: SchemaBlock }> }>;
}

const isIndex = (s: string): boolean => /^\d+$/.test(s);

/** Whether `segments` resolve inside a cty type (an object attribute, or a collection index). */
function inCty(type: CtyType | undefined, segments: string[]): boolean {
  if (segments.length === 0) return true;
  if (type === undefined || typeof type === 'string') return false;
  const [kind, inner] = type;
  const [head, ...rest] = segments;
  if (kind === 'list' || kind === 'set') return isIndex(head) && inCty(inner as CtyType, rest);
  if (kind === 'map') return inCty(inner as CtyType, rest);
  if (kind === 'tuple') {
    const el = (inner as CtyType[])[Number(head)];
    return isIndex(head) && el !== undefined && inCty(el, rest);
  }
  if (kind === 'object') {
    const attrs = inner as Record<string, CtyType>;
    return Object.hasOwn(attrs, head) && inCty(attrs[head], rest);
  }
  return false;
}

function inNested(attr: SchemaAttribute, segments: string[]): boolean {
  if (segments.length === 0) return true;
  if (attr.nested_type?.attributes) {
    // A nested attribute collection is indexed (`name.0.x`) or keyed; skip a leading index.
    const rest = isIndex(segments[0]) ? segments.slice(1) : segments;
    if (rest.length === 0) return true;
    const next = attr.nested_type.attributes[rest[0]];
    return next !== undefined && inNested(next, rest.slice(1));
  }
  return inCty(attr.type, segments);
}

/** Whether a dotted attribute path (`a.0.b`) exists in a resource's schema block. */
export function pathExists(block: SchemaBlock, dotted: string): boolean {
  const walk = (b: SchemaBlock, segments: string[]): boolean => {
    if (segments.length === 0) return true;
    const [head, ...rest] = segments;
    const attr = b.attributes?.[head];
    if (attr !== undefined) return inNested(attr, rest);
    const nested = b.block_types?.[head];
    if (nested !== undefined)
      return walk(nested.block, isIndex(rest[0] ?? '') ? rest.slice(1) : rest);
    return false;
  };
  return walk(block, dotted.split('.'));
}

/** The registry paths a provider's schema must hold, each with the field that names it. */
export function declaredPaths(entry: RegistryEntry): { field: string; path: string }[] {
  const out: { field: string; path: string }[] = [
    ...Object.keys(entry.defaults ?? {}).map((k) => ({ field: `defaults.${k}`, path: k })),
    { field: 'sshKey.attr', path: entry.sshKey.attr },
    { field: 'regionAttr', path: entry.regionAttr },
    { field: 'sizeAttr', path: entry.sizeAttr },
    { field: 'imageAttr', path: entry.imageAttr },
    { field: 'labelAttr', path: entry.labelAttr },
  ];
  // An output written with @self is an expression, which `tofu validate` type-checks.
  if (!entry.ipv4Output.includes('@self'))
    out.push({ field: 'ipv4Output', path: entry.ipv4Output });
  if (entry.ipv6Output && !entry.ipv6Output.includes('@self'))
    out.push({ field: 'ipv6Output', path: entry.ipv6Output });
  for (const attr of Object.keys(entry.requiredEnvAttrs ?? {}))
    out.push({ field: `requiredEnvAttrs.${attr}`, path: attr });
  return out;
}

/** Findings of one provider's schema against its registry entry (empty = matches). */
export function schemaProblems(
  source: string,
  entry: RegistryEntry,
  schema: ProvidersSchema
): string[] {
  const address = `${PROVIDER_LOCK_HOST}/${source.toLowerCase()}`;
  const resources = schema.provider_schemas?.[address]?.resource_schemas;
  if (resources === undefined) return [`${source}: the schema holds no provider ${address}`];
  const block = resources[entry.resource]?.block;
  if (block === undefined) return [`${source}: resource ${entry.resource} is not in the schema`];
  const problems: string[] = [];
  for (const { field, path: p } of declaredPaths(entry)) {
    if (!pathExists(block, p))
      problems.push(`${source}: ${field} = ${p} is not an attribute of ${entry.resource}`);
  }
  for (const extra of [entry.firewall?.resource, entry.sshKey.keyResource]) {
    if (extra !== undefined && resources[extra] === undefined)
      problems.push(`${source}: resource ${extra} is not in the schema`);
  }
  return problems;
}

/** The pinned tofu binary, the way scripts/pins/tofu-provider-pins.ts resolves it. */
export function tofuBinary(env: NodeJS.ProcessEnv = process.env): string {
  if (env.REDIACC_TOFU) return env.REDIACC_TOFU;
  const state = env.XDG_STATE_HOME ?? path.join(os.homedir(), '.local', 'state');
  return path.join(state, 'rediacc', 'tools', 'opentofu', OPENTOFU_PIN.version, 'tofu');
}

function exec(
  bin: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv
): Promise<{ rc: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      { cwd, env, maxBuffer: 256 * 1024 * 1024, timeout: 600_000 },
      (err, stdout, stderr) => {
        const rc = err ? ((err as { code?: number }).code ?? 1) : 0;
        resolve({ rc: typeof rc === 'number' ? rc : 1, stdout, stderr });
      }
    );
  });
}

/** The first lines of a validate -json report that are errors, as one string. */
function validateErrors(stdout: string): string {
  try {
    const report = JSON.parse(stdout) as {
      diagnostics?: { severity: string; summary: string; detail?: string }[];
    };
    return (report.diagnostics ?? [])
      .filter((d) => d.severity === 'error')
      .map((d) => `${d.summary}${d.detail ? `: ${d.detail.split('\n')[0]}` : ''}`)
      .slice(0, 3)
      .join(' | ');
  } catch {
    return stdout.trim().slice(0, 300);
  }
}

/**
 * The findings of one provider's `tofu validate` run (`rc` 0 is a pass), given its known exception
 * and its registry `untested` flag. A failure is red unless the provider is a named exception or
 * marked untested; an exception or an untested flag on a provider that now validates is red too,
 * which is how both lists shrink.
 */
export function validateProblems(
  source: string,
  rc: number,
  why: string,
  exception: string | undefined,
  untested: boolean
): string[] {
  if (rc !== 0) {
    return exception === undefined && !untested
      ? [`${source}: tofu validate rc=${rc}: ${why}`]
      : [];
  }
  if (exception !== undefined) {
    return [`${source}: now validates; delete its VALIDATE_EXCEPTIONS entry (${exception})`];
  }
  return untested ? [`${source}: now validates; remove "untested" from its registry entry`] : [];
}

interface ProviderResult {
  source: string;
  problems: string[];
  validated: boolean;
  exception?: string;
  untested?: string;
  seconds: number;
}

async function checkProvider(
  bin: string,
  scratch: string,
  cacheDir: string,
  source: string,
  entry: RegistryEntry
): Promise<ProviderResult> {
  const started = Date.now();
  const problems: string[] = [];
  const dir = path.join(scratch, source.replace('/', '__'));
  fs.mkdirSync(dir, { recursive: true });
  const dummyEnv: NodeJS.ProcessEnv = Object.fromEntries(
    Object.values(entry.requiredEnvAttrs ?? {}).map((v) => [v, '1234'])
  );
  const tf = generateTfJson({
    machineName: 'schema-gate',
    mapping: { ...entry, source } as ProviderMapping,
    apiToken: 'd'.repeat(64),
    sshPublicKey:
      'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDUMMYDUMMYDUMMYDUMMYDUMMYDUMMYDUMMYDUMMYDUMM gate',
    env: dummyEnv,
  }) as {
    terraform: { required_providers: Record<string, { source?: string; version?: string }> };
  };
  fs.writeFileSync(path.join(dir, 'main.tf.json'), JSON.stringify(tf, null, 2));
  const lock = generateProviderLock(tf.terraform.required_providers);
  if (lock === null) {
    return {
      source,
      problems: [`${source}: no pinned lock block for version ${entry.version}`],
      validated: false,
      seconds: 0,
    };
  }
  fs.writeFileSync(path.join(dir, '.terraform.lock.hcl'), lock);

  const env = {
    ...process.env,
    TF_PLUGIN_CACHE_DIR: cacheDir,
    TF_IN_AUTOMATION: '1',
    TF_INPUT: '0',
  };
  const init = await exec(
    bin,
    ['init', '-input=false', '-no-color', '-lockfile=readonly'],
    dir,
    env
  );
  if (init.rc !== 0) {
    problems.push(
      `${source}: tofu init rc=${init.rc}: ${init.stderr.trim().split('\n').slice(0, 3).join(' | ')}`
    );
    return { source, problems, validated: false, seconds: (Date.now() - started) / 1000 };
  }
  const schemaRun = await exec(bin, ['providers', 'schema', '-json'], dir, env);
  if (schemaRun.rc !== 0) {
    problems.push(
      `${source}: tofu providers schema rc=${schemaRun.rc}: ${schemaRun.stderr.trim().slice(0, 300)}`
    );
  } else {
    problems.push(
      ...schemaProblems(source, entry, JSON.parse(schemaRun.stdout) as ProvidersSchema)
    );
  }
  const validate = await exec(bin, ['validate', '-json', '-no-color'], dir, env);
  const exception = VALIDATE_EXCEPTIONS[source];
  const validated = validate.rc === 0;
  const untested = entry.untested === true;
  const why = validated ? '' : validateErrors(validate.stdout);
  problems.push(...validateProblems(source, validate.rc, why, exception, untested));
  fs.rmSync(dir, { recursive: true, force: true });
  return {
    source,
    problems,
    validated,
    exception,
    untested: untested && !validated ? why : undefined,
    seconds: (Date.now() - started) / 1000,
  };
}

export function pinnedEntries(registry: Record<string, RegistryEntry>): {
  pinned: [string, RegistryEntry][];
  unpinned: string[];
} {
  const pinned: [string, RegistryEntry][] = [];
  const unpinned: string[] = [];
  for (const [source, entry] of Object.entries(registry)) {
    if (entry.version && Object.hasOwn(PROVIDER_PINS, source)) pinned.push([source, entry]);
    else unpinned.push(source);
  }
  return { pinned, unpinned };
}

async function main(argv: string[]): Promise<number> {
  const only: string[] = [];
  for (let i = 0; i < argv.length; i++)
    if (argv[i] === '--only') only.push((argv[++i] ?? '').toLowerCase());
  const registry = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, REGISTRY_REL), 'utf8')
  ) as Record<string, RegistryEntry>;
  const { pinned: allPinned, unpinned } = pinnedEntries(registry);
  const pinned = allPinned.filter(([s]) => only.length === 0 || only.includes(s.toLowerCase()));
  for (const s of unpinned)
    console.log(`${YELLOW}  NOT CHECKED${NC} ${s}: no pinned version, so no schema to judge`);
  if (pinned.length === 0) {
    console.error(
      `${RED}check-tofu-schema: no pinned provider to check; its green would mean nothing${NC}`
    );
    return 1;
  }
  const bin = tofuBinary();
  if (!fs.existsSync(bin)) {
    console.error(
      `${RED}check-tofu-schema: no tofu ${OPENTOFU_PIN.version} at ${bin}${NC}\n  install it: npx tsx packages/cli/scripts/install-pinned-tofu.ts`
    );
    return 1;
  }
  const version = await exec(bin, ['version', '-json'], REPO_ROOT, process.env);
  const reported = (() => {
    try {
      return (JSON.parse(version.stdout) as { terraform_version?: string }).terraform_version;
    } catch {
      return undefined;
    }
  })();
  if (reported !== OPENTOFU_PIN.version) {
    console.error(
      `${RED}check-tofu-schema: ${bin} is tofu ${reported ?? 'unknown'}, the pin is ${OPENTOFU_PIN.version}${NC}\n  install it: npx tsx packages/cli/scripts/install-pinned-tofu.ts`
    );
    return 1;
  }
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tofu-schema-gate-'));
  const cacheDir =
    process.env.TF_PLUGIN_CACHE_DIR ?? path.join(os.tmpdir(), 'rediacc-tofu-schema-plugin-cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const queue = [...pinned];
  const results: ProviderResult[] = [];
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      results.push(await checkProvider(bin, scratch, cacheDir, item[0], item[1]));
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  fs.rmSync(scratch, { recursive: true, force: true });

  results.sort((a, b) => (a.source < b.source ? -1 : 1));
  const failures = results.flatMap((r) => r.problems);
  for (const r of results) {
    if (r.exception !== undefined)
      console.log(`${YELLOW}  EXEMPT validate${NC} ${r.source}: ${r.exception}`);
  }
  for (const r of results) {
    if (r.untested !== undefined)
      console.log(
        `${YELLOW}  UNTESTED${NC} ${r.source}: generated config does not validate: ${r.untested}`
      );
  }
  const untestedCount = results.filter((r) => r.untested !== undefined).length;
  const excepted = results.filter((r) => r.exception !== undefined).length;
  const validated = results.filter((r) => r.validated).length;
  if (failures.length > 0) {
    console.error(`${RED}check-tofu-schema: ${failures.length} finding(s)${NC}`);
    for (const f of failures) console.error(`  - ${f}`);
    console.error(
      '  fix the registry entry (packages/cli/src/services/tofu/provider-registry.json) to the attribute the pinned provider now names, or, when its generated config is known not to validate yet, set "untested": true on it (shrink only: it turns red once the entry validates); do not add it to VALIDATE_EXCEPTIONS unless validate itself needs provider credentials'
    );
    return 1;
  }
  console.log(
    `${GREEN}check-tofu-schema: ${results.length} providers inited under tofu ${OPENTOFU_PIN.version}, ${validated} validated, ${untestedCount} untested (named above), ${excepted} validate-exempt, ${unpinned.length} unpinned not checked, schema walked for all${NC}`
  );
  return 0;
}

// ---------------------------------------------------------------- selftest

function selftest(): number {
  const fails: string[] = [];
  const expect = (name: string, ok: boolean) => {
    if (!ok) fails.push(name);
  };
  const block: SchemaBlock = {
    attributes: {
      name: { type: 'string' },
      zone: { type: 'string' },
      ips: { type: ['list', ['object', { address: 'string', type: 'string' }]] },
      info: {
        nested_type: {
          attributes: { network: { type: ['list', ['object', { ips: ['list', 'string'] }]] } },
        },
      },
    },
    block_types: {
      memory: { block: { attributes: { dedicated: { type: 'number' } } } },
    },
  };
  // must hold
  expect('top-level attribute', pathExists(block, 'name'));
  expect('nested block with index', pathExists(block, 'memory.0.dedicated'));
  expect('list-of-object index', pathExists(block, 'ips.0.address'));
  expect('nested_type then cty', pathExists(block, 'info.0.network.0.ips.0'));
  // must NOT hold (the red-first control: an attribute missing from the schema fails)
  expect('missing attribute', !pathExists(block, 'nope'));
  expect('missing inside block', !pathExists(block, 'memory.0.nope'));
  expect('missing object key', !pathExists(block, 'ips.0.nope'));
  expect('non-index into list', !pathExists(block, 'ips.address'));
  expect('past a scalar', !pathExists(block, 'name.0'));

  const entry: RegistryEntry = {
    version: '1.0.0',
    tokenAttr: 'token',
    resource: 'x_server',
    labelAttr: 'name',
    regionAttr: 'zone',
    sizeAttr: 'memory.0.dedicated',
    imageAttr: 'name',
    ipv4Output: 'ips.0.address',
    sshKey: { attr: 'name', format: 'inline_list' },
    defaults: { zone: 'a' },
  } as RegistryEntry;
  const address = `${PROVIDER_LOCK_HOST}/ns/x`;
  const schema: ProvidersSchema = {
    provider_schemas: { [address]: { resource_schemas: { x_server: { block } } } },
  };
  expect('a matching entry is clean', schemaProblems('ns/x', entry, schema).length === 0);
  const renamed = schemaProblems('ns/x', { ...entry, regionAttr: 'region' }, schema);
  expect(
    'a renamed regionAttr is found',
    renamed.length === 1 && renamed[0].includes('regionAttr')
  );
  const dflt = schemaProblems('ns/x', { ...entry, defaults: { gone: '1' } }, schema);
  expect('a dead defaults key is found', dflt.length === 1 && dflt[0].includes('defaults.gone'));
  expect(
    'a dead ipv4Output is found',
    schemaProblems('ns/x', { ...entry, ipv4Output: 'ips.0.nope' }, schema).length === 1
  );
  expect(
    'an @self expression is not walked',
    schemaProblems('ns/x', { ...entry, ipv4Output: 'one([for a in @self.nope : a])' }, schema)
      .length === 0
  );
  expect(
    'a missing resource is found',
    schemaProblems('ns/x', { ...entry, resource: 'x_gone' }, schema).length === 1
  );
  expect('an absent provider is found', schemaProblems('ns/y', entry, schema).length === 1);

  const { pinned, unpinned } = pinnedEntries({
    'linode/linode': { ...entry },
    kvm: { ...entry, version: undefined },
  });
  expect('a pinned provider is counted', pinned.length === 1 && pinned[0][0] === 'linode/linode');
  expect('an unversioned entry is named, not dropped', unpinned.join() === 'kvm');
  expect('the pinned binary path names the pin', tofuBinary({}).includes(OPENTOFU_PIN.version));
  expect(
    'a failing validate is red',
    validateProblems('ns/x', 1, 'boom', undefined, false).length === 1
  );
  expect(
    'a failing validate is not red for an exception or an untested entry',
    validateProblems('ns/x', 1, 'boom', 'needs creds', false).length === 0 &&
      validateProblems('ns/x', 1, 'boom', undefined, true).length === 0
  );
  expect(
    'a validating untested entry is stale',
    validateProblems('ns/x', 0, '', undefined, true).length === 1
  );
  expect(
    'a validating exception is stale',
    validateProblems('ns/x', 0, '', 'needs creds', false).length === 1
  );
  expect(
    'a clean validate is silent',
    validateProblems('ns/x', 0, '', undefined, false).length === 0
  );
  expect('REDIACC_TOFU wins', tofuBinary({ REDIACC_TOFU: '/x/tofu' }) === '/x/tofu');

  if (fails.length > 0) {
    console.error(`${RED}check-tofu-schema selftest FAILED: ${fails.join(', ')}${NC}`);
    return 1;
  }
  console.log(`${GREEN}check-tofu-schema selftest: ok${NC}`);
  return 0;
}

if (isEntryPoint(import.meta.filename)) {
  const argv = process.argv.slice(2);
  const rc = argv.includes('--selftest') ? selftest() : await main(argv);
  process.exit(rc);
}
