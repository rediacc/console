import { describe, expect, it } from 'vitest';
import {
  FINDING_TABLE,
  type FindingRow,
  isKnownFindingCode,
} from '../../services/machine/findings.js';
import { getMachineHealth } from '../../services/machine/parsing-health.js';
import {
  autoClassCodes,
  BACKUP_REASON_CODES,
  FINDING_CODES_BY_SOURCE,
  FINDING_SOURCES,
  isBackupReasonCode,
  sourceOfCode,
  toAgenticFinding,
  toFindingReport,
} from '../index.js';

type Machine = Parameters<typeof getMachineHealth>[0];

/** A machine listing that raises several health producers at once. */
const MACHINE = {
  machineName: 'm1',
  vaultStatus: JSON.stringify({
    network: {},
    system: {
      memory: { use_percent: '92%' },
      disk: { use_percent: '90%' },
      datastore: { use_percent: '10%' },
      uptime: '1d',
    },
    services: {
      services: [
        {
          name: 'rediacc-docker-5',
          service_name: 'rediacc-docker-5.service',
          active_state: 'failed',
          sub_state: 'failed',
          restart_count: 0,
          repository: 'g1',
        },
      ],
    },
    containers: {
      containers: [
        {
          name: 'job',
          repository: 'g1',
          state: 'restarting',
          status: 'Restarting (1) 5 seconds ago',
        },
      ],
    },
    system_containers: [],
    block_devices: [{ name: 'sda', smart_health: 'FAILED', temperature: 70 }],
    repositories: [],
    license_statuses: [{ status: 'expired', runtimeValid: false }],
  }),
} as unknown as Machine;

const ALL_CODES = Object.values(FINDING_CODES_BY_SOURCE).flat() as string[];

describe('agentic findings (Design A1-A2)', () => {
  it('puts every producer code in the table', () => {
    for (const source of FINDING_SOURCES) {
      for (const code of FINDING_CODES_BY_SOURCE[source]) {
        expect(isKnownFindingCode(code), `${source}: ${code} is not in FINDING_TABLE`).toBe(true);
      }
    }
  });

  it('gives each table code exactly one source, with no orphan row', () => {
    expect(new Set(ALL_CODES).size, 'a code is listed under two sources').toBe(ALL_CODES.length);
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect([...ALL_CODES].sort(byName)).toEqual(Object.keys(FINDING_TABLE).sort(byName));
  });

  it('carries the new advisory, backup, forensics and feedback codes', () => {
    expect(FINDING_CODES_BY_SOURCE.advisory).toEqual([
      'advisory.exposed',
      'advisory.vulnerable-unreachable',
      'advisory.unknown',
    ]);
    expect(sourceOfCode('backup.failed')).toBe('backup');
    expect(sourceOfCode('backup.missed')).toBe('backup');
    expect(sourceOfCode('container.exited')).toBe('forensics');
    expect(sourceOfCode('service.stopped')).toBe('forensics');
    expect(sourceOfCode('agent.stopped')).toBe('forensics');
    expect(sourceOfCode('feedback.crash')).toBe('feedback');
    expect(sourceOfCode('container.restart-loop')).toBe('health');
    expect(sourceOfCode('no.such.code')).toBeUndefined();
  });

  it('lets no advisory code carry an auto class', () => {
    expect(autoClassCodes(FINDING_TABLE, FINDING_CODES_BY_SOURCE.advisory)).toEqual([]);
  });

  it('flags an advisory row given an auto class (control)', () => {
    const tampered: Record<string, FindingRow> = {
      ...FINDING_TABLE,
      'advisory.exposed': {
        description: 'tampered',
        fix: { action: 'restart-container', class: 'auto-safe', window_only: false },
      },
      'advisory.unknown': {
        description: 'tampered',
        fix: { action: 'run-backup', class: 'auto-with-backup', window_only: false },
      },
    };
    expect(autoClassCodes(tampered, FINDING_CODES_BY_SOURCE.advisory)).toEqual([
      'advisory.exposed',
      'advisory.unknown',
    ]);
  });

  it('attaches the fix class from the table to the new codes', () => {
    const f = (source: 'backup' | 'forensics' | 'feedback', code: string) =>
      toAgenticFinding(source, { code, severity: 'error', subject: 's', detail: 'd' });
    expect(f('backup', 'backup.failed').fix).toEqual({
      action: 'run-backup',
      class: 'operator-only',
      window_only: false,
    });
    expect(f('forensics', 'container.exited').fix?.class).toBe('auto-safe');
    expect(f('forensics', 'service.stopped').fix?.class).toBe('operator-only');
    expect(f('forensics', 'agent.stopped').fix).toBeUndefined();
    expect(f('feedback', 'feedback.crash').fix).toBeUndefined();
  });

  it('accepts every finding the machine health producer raises as a health finding', () => {
    const findings = getMachineHealth(MACHINE).findings;
    expect(findings.length).toBeGreaterThan(3);
    for (const finding of findings) {
      const agentic = toAgenticFinding('health', finding);
      expect(agentic.source).toBe('health');
      expect(agentic.code).toBe(finding.code);
    }
  });

  it('refuses a code outside the table or under another source', () => {
    const base = { severity: 'warning' as const, subject: 's', detail: '' };
    expect(() => toAgenticFinding('health', { ...base, code: 'made.up' })).toThrow(
      /not in FINDING_TABLE/
    );
    expect(() => toAgenticFinding('advisory', { ...base, code: 'backup.failed' })).toThrow(
      /belongs to source backup/
    );
  });

  it('reports codes and status to the server, never the subject or the detail', () => {
    const agentic = toAgenticFinding('advisory', {
      code: 'advisory.exposed',
      severity: 'critical',
      subject: 'shop/nginx',
      detail: 'nginx 1.25.2 behind traefik',
      target: { repository: 'g1', container: 'nginx' },
    });
    const report = toFindingReport(agentic);
    expect(report).toEqual({ source: 'advisory', code: 'advisory.exposed', severity: 'critical' });
    expect(JSON.stringify(report)).not.toMatch(/shop|nginx|g1/);
  });

  it('knows the backup reason codes and nothing else', () => {
    expect(BACKUP_REASON_CODES).toContain('store-unreachable');
    expect(BACKUP_REASON_CODES).toHaveLength(9);
    expect(isBackupReasonCode('timeout')).toBe(true);
    expect(isBackupReasonCode('connection refused to backup.example.com')).toBe(false);
  });
});
