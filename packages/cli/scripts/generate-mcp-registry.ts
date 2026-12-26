#!/usr/bin/env tsx
/**
 * MCP Registry Generator (PLAN-rmcp-local-mcp LM1)
 *
 * Writes packages/shared/src/mcp/tools.generated.json, the one tool registry the stdio server and the hosted MCP Worker build `tools/list` from. The source is the tool set `rdc mcp serve` registers plus the CLI contract; see scripts/lib/mcp-registry-build.ts.
 *
 * The written file goes through the repository's biome formatter, because biome's JSON check covers packages/**\/*.json and folds short arrays onto one line, which JSON.stringify does not. `--check` therefore compares the parsed document, not the bytes, so the formatting never decides staleness.
 *
 * Usage (from packages/cli):
 *   npx tsx scripts/generate-mcp-registry.ts           write the file
 *   npx tsx scripts/generate-mcp-registry.ts --check   exit 1 when the committed file is missing or differs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI_CONTRACT_VERSION as DIST_CONTRACT_VERSION } from '@rediacc/shared/cli-contract';
import { CLI_CONTRACT } from '../../shared/src/cli-contract/data/contract.generated.js';
import { CLI_CONTRACT_VERSION } from '../../shared/src/cli-contract/data/contract-version.generated.js';
import { mcpRegistryProblems } from '../../shared/src/mcp/schema.js';
import {
  buildMcpRegistry,
  isRegistryCurrent,
  REGISTRY_REL_PATH,
  serializeMcpRegistry,
  staleSharedDistProblem,
} from './lib/mcp-registry-build.js';

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// REDIACC_MCP_REGISTRY_TARGET lets a test aim the write at a scratch file; the test never plants a stale tail in the tracked registry, which a concurrent land read as a change of the tree (988ee2c4fc).
const target = process.env.REDIACC_MCP_REGISTRY_TARGET
  ? path.resolve(process.env.REDIACC_MCP_REGISTRY_TARGET)
  : path.resolve(cliRoot, REGISTRY_REL_PATH);
const shown = path.relative(process.cwd(), target);
const staleDist = staleSharedDistProblem(CLI_CONTRACT_VERSION, DIST_CONTRACT_VERSION);
if (staleDist) {
  process.stderr.write(`${staleDist}\n`);
  process.exit(1);
}
if (process.env.REDIACC_MCP_REGISTRY_TARGET) {
  const tracked = target === path.resolve(cliRoot, REGISTRY_REL_PATH);
  process.stderr.write(
    `REDIACC_MCP_REGISTRY_TARGET is set: using ${shown}${tracked ? ', which is the tracked registry' : ', not the tracked registry'}\n`
  );
}
const registry = buildMcpRegistry(CLI_CONTRACT);
const problems = mcpRegistryProblems(registry);
if (problems.length > 0) {
  process.stderr.write(`the built MCP registry is malformed:\n  ${problems.join('\n  ')}\n`);
  process.exit(1);
}

/** The nearest `node_modules/.bin/<name>` at or above the tree root; a lease tree resolves its binaries from the main checkout above it. */
function nearestBin(name: string): string {
  let dir = path.resolve(cliRoot, '../..');
  for (;;) {
    const candidate = path.join(dir, 'node_modules', '.bin', name);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`no node_modules/.bin/${name} at or above ${cliRoot}`);
    dir = parent;
  }
}

if (process.argv.includes('--check')) {
  const committed = fs.existsSync(target) ? fs.readFileSync(target, 'utf-8') : null;
  if (committed === null || !isRegistryCurrent(committed, registry)) {
    process.stderr.write(
      `${shown} is ${committed === null ? 'missing' : 'stale'}; run: npm run generate:mcp-registry -w @rediacc/cli\n`
    );
    process.exit(1);
  }
  process.stdout.write(`${shown} is current\n`);
} else {
  // The format runs on stdin before anything is written, so a failing formatter leaves the committed file untouched; writing first left an unformatted registry on disk that `--check` then called current.
  const biome = process.env.REDIACC_BIOME_BIN ?? nearestBin('biome');
  const formatted = spawnSync(biome, ['format', `--stdin-file-path=${target}`], {
    encoding: 'utf-8',
    input: serializeMcpRegistry(registry),
    cwd: path.resolve(cliRoot, '../..'),
  });
  if (formatted.status !== 0 || !formatted.stdout) {
    process.stderr.write(
      `biome format failed on ${shown} (status ${String(formatted.status)}); the file was not written:\n${formatted.stderr ?? ''}${formatted.error ? String(formatted.error) : ''}\n`
    );
    process.exit(1);
  }
  // tree-write: safe the one output of this generator, a committed generated file
  fs.writeFileSync(target, formatted.stdout, 'utf-8');
  process.stdout.write(`wrote ${shown}\n`);
}
