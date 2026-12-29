/** What gives an app more reach than it was made with, and what a served request has to bring for it. */

import { describe, expect, it } from 'vitest';
import { wideningOptions } from '../../commands/repo-policy-egress.js';
import {
  type CommandRequestContext,
  createOutputState,
  type RequestProof,
  runInRequestContext,
} from '../../services/core/request-context.js';
import { assertReachApproved } from '../approved-run.js';

const APPROVED: RequestProof = { sealed: true, approved: true };
const OPEN: RequestProof = { sealed: true, approved: false };

function served(who: { agent?: boolean; proof?: RequestProof }, options = ['--root']): () => void {
  const context: CommandRequestContext = {
    output: createOutputState(),
    stdout: [],
    stderr: [],
    ...who,
  };
  return () => runInRequestContext(context, () => assertReachApproved('shop:trial', options));
}

describe('more reach for an app', () => {
  it.each([
    ['a person with the passkey', { agent: false, proof: APPROVED }],
    ['the assistant with the passkey of a person', { agent: true, proof: APPROVED }],
  ])('is given in a served request to %s', (_who, request) => {
    expect(served(request)).not.toThrow();
  });

  it.each([
    ['a person without one', { agent: false }],
    ['the assistant without one', { agent: true, proof: OPEN }],
    ['a connected AI, whose request proves nothing', { agent: true }],
    ['a clear request', { agent: false, proof: { sealed: false, approved: true } }],
  ])('is refused in a served request to %s', (_who, request) => {
    expect(served(request)).toThrow(/"shop:trial".*\(--root\).*needs a passkey/);
  });

  it.each([
    ['a person', { agent: false, proof: OPEN }, 'PASSKEY_REQUIRED'],
    ['the assistant', { agent: true, proof: OPEN }, 'PERMISSION_DENIED'],
    ['a clear request', { agent: false, proof: { ...OPEN, sealed: false } }, 'PERMISSION_DENIED'],
    ['a caller that nobody knows', { proof: OPEN }, 'PERMISSION_DENIED'],
  ])('says that a passkey would do only where it would: %s', (_who, request, code) => {
    expect(served(request)).toThrow(expect.objectContaining({ code }));
  });

  it('names every option, and asks for nothing where none is given', () => {
    expect(served({}, ['--root', '--path'])).toThrow('(--root, --path)');
    expect(served({}, [])).not.toThrow();
  });

  it('is left to the rules of the command at a terminal', () => {
    expect(() => assertReachApproved('shop', ['--root'])).not.toThrow();
  });

  it.each([
    [{}, []],
    [{ egress: 'none' }, []],
    [{ egress: ' None ' }, []],
    [{ egress: 'registry' }, ['--egress']],
    [{ egress: '' }, ['--egress']],
    [{ egressShells: 'bound' }, []],
    [{ egressShells: ' Bound' }, []],
    [{ egressShells: ' Exempt' }, ['--egress-shells']],
    [{ egress: 'none', egressShells: 'exempt' }, ['--egress-shells']],
  ])('of `repo policy set` with %o: %o', (options, counted) => {
    expect(wideningOptions(options)).toEqual(counted);
  });
});
