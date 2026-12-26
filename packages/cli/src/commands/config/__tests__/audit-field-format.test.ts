/**
 * `rdc config audit log` prints in the format the global `-o` flag names (reggate debt f7c77b74e892).
 *
 * A hard-coded `json` print passes whenever the default output is table, so these cases drive the command under table and yaml and read the bytes each format produces.
 */

import { appendFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const configHome = mkdtempSync(join(tmpdir(), 'rdc-audit-format-'));
process.env.XDG_CONFIG_HOME = configHome;

const { registerAuditCommands } = await import('../audit.js');
const { setOutputFormat } = await import('../../../utils/errors.js');

const ENTRY = {
  ts: '2026-11-06T10:00:00.000Z',
  actor: { kind: 'human', agentSignals: [] },
  command: 'config edit --apply',
  paths: ['machines/web'],
  outcome: 'applied',
  prevHash: '0'.repeat(64),
};

async function runLog(format: 'table' | 'yaml' | 'json'): Promise<string> {
  const chunks: string[] = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
    chunks.push(String(chunk));
    return true;
  });
  setOutputFormat(format);
  const program = new Command();
  program.exitOverride();
  const config = program.command('config');
  registerAuditCommands(config, program);
  await program.parseAsync(['config', 'audit', 'log'], { from: 'user' });
  return chunks.join('');
}

describe('config audit log output format', () => {
  beforeAll(() => {
    mkdirSync(join(configHome, 'rediacc'), { recursive: true });
    appendFileSync(join(configHome, 'rediacc', 'audit.log.jsonl'), `${JSON.stringify(ENTRY)}\n`);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setOutputFormat('table');
  });

  afterAll(() => {
    rmSync(configHome, { recursive: true, force: true });
  });

  it('prints JSON under -o json (control: the format can be json)', async () => {
    const out = await runLog('json');
    expect(JSON.parse(out).data).toEqual([expect.objectContaining({ command: ENTRY.command })]);
  });

  it('does not print JSON under -o table', async () => {
    const out = await runLog('table');
    expect(() => JSON.parse(out)).toThrow();
    expect(out).toContain('┌');
    expect(out).toContain('Command');
  });

  it('prints YAML under -o yaml, not JSON', async () => {
    const out = await runLog('yaml');
    expect(() => JSON.parse(out)).toThrow();
    expect(out).toMatch(/command: ['"]?config edit --apply/);
  });
});
