import { describe, expect, it } from 'vitest';
import { MCP_LAYER_ERROR_CODES } from '../../mcp/errors.js';
import { MCP_REGISTRY } from '../../mcp/registry.js';
import { CLASSIFIED_CODES, classifyError } from '../classify.js';

describe('classifyError', () => {
  it.each([
    'contract_version_mismatch',
    'SERVER_ERROR',
    'UNCAUGHT_EXCEPTION',
    'EXECUTOR_FAILED',
  ])('%s is a bug', (code) => {
    expect(classifyError(code)).toBe('bug');
  });

  it.each([
    'NETWORK_ERROR',
    'EGRESS_UNREACHABLE',
    'TIMEOUT',
    'SSH_HANDSHAKE_TIMEOUT',
    'AUTH_REQUIRED',
    'SSH_AUTH_FAILED',
    'REDIACC_GRANT_EXPIRED',
    'LICENSE_REQUIRED',
    'AI_TASK_LIMIT',
    'FEEDBACK_DAILY_LIMIT',
    'VALIDATION_ERROR',
  ])('%s is not a bug', (code) => {
    expect(classifyError(code)).toBe('not-bug');
  });

  it('answers unknown for an unlisted code, empty and inherited names included', () => {
    expect(classifyError('SOMETHING_NEW')).toBe('unknown');
    expect(classifyError('')).toBe('unknown');
    expect(classifyError('constructor')).toBe('unknown');
    expect(classifyError('timeout')).toBe('unknown');
  });

  it('classifies every code in the generated registry and the MCP layer', () => {
    const codes = [...MCP_REGISTRY.contractErrorCodes, ...MCP_LAYER_ERROR_CODES];
    expect(codes.length).toBeGreaterThan(0);
    const missing = codes.filter((code) => classifyError(code) === 'unknown');
    expect(missing).toEqual([]);
  });

  it('holds no stale entry for a code that left the registry', () => {
    const known = new Set<string>([
      ...MCP_REGISTRY.contractErrorCodes,
      ...MCP_LAYER_ERROR_CODES,
      'contract_version_mismatch',
    ]);
    expect([...CLASSIFIED_CODES].filter((code) => !known.has(code))).toEqual([]);
  });
});
