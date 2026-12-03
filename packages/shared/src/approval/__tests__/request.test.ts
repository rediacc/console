import { describe, expect, it } from 'vitest';
import { type DigestStep, stepDigest } from '../../advisory/step-digest.js';
import { getCommand } from '../../cli-contract/index.js';
import type { ContractCommand } from '../../cli-contract/types.js';
import { approvalChallenge, newApprovalNonce } from '../../config-crypto/exec-approval.js';
import { toBase64Url } from '../../config-crypto/exec-channel.js';
import { handoffPollVerifier } from '../../config-crypto/handoff.js';
import {
  type ActionReceipt,
  actionMatchCode,
  actionPollVerifier,
  blindSensitiveStep,
  checkActionReceipt,
  gateReasons,
  isGatedRun,
  MATCH_CODE_LENGTH,
  newActionPollSecret,
  perCommandReasons,
  plainSecretSlots,
  RaiseActionRequestSchema,
  statedDigestMatches,
  summaryCommandLine,
  windowMayAdmit,
} from '../request.js';

function entry(pathKey: string): ContractCommand {
  const found = getCommand(pathKey);
  if (!found) throw new Error(`no contract entry for ${pathKey}`);
  return found;
}

const STEP_A = { pathKey: 'repo delete', params: {}, positionals: { ref: 'app:t1' } };
const STEP_B = { pathKey: 'repo delete', params: {}, positionals: { ref: 'app:t2' } };

async function receiptFor(
  digest: string,
  over: Partial<ActionReceipt> = {}
): Promise<ActionReceipt> {
  const nonce = newApprovalNonce();
  const challenge = toBase64Url(await approvalChallenge(digest, nonce));
  const clientData = toBase64Url(
    new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge }))
  );
  return {
    requestId: 'req-1',
    digest,
    userId: 'u-1',
    requesterId: 'dev-1',
    nonce,
    assertion: {
      id: 'cred-1',
      response: { clientDataJSON: clientData, authenticatorData: 'AA', signature: 'AA' },
    },
    expiresAt: Date.now() + 60_000,
    ...over,
  };
}

describe('receipts (D2)', () => {
  it('a receipt for digest A admits A and fails against digest B', async () => {
    const a = await stepDigest(STEP_A);
    const b = await stepDigest(STEP_B);
    const receipt = await receiptFor(a);
    const ok = await checkActionReceipt(receipt, {
      digest: a,
      requesterId: 'dev-1',
      now: Date.now(),
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.approval.nonce).toBe(receipt.nonce);
    expect(
      await checkActionReceipt(receipt, { digest: b, requesterId: 'dev-1', now: Date.now() })
    ).toEqual({ ok: false, reason: 'digest-mismatch' });
  });

  it('a receipt whose stated digest was rewritten fails the challenge recompute', async () => {
    const a = await stepDigest(STEP_A);
    const b = await stepDigest(STEP_B);
    const forged = { ...(await receiptFor(a)), digest: b };
    expect(
      await checkActionReceipt(forged, { digest: b, requesterId: 'dev-1', now: Date.now() })
    ).toEqual({ ok: false, reason: 'challenge-mismatch' });
  });

  it('a receipt minted for one requester is refused for another, and after its expiry', async () => {
    const a = await stepDigest(STEP_A);
    const receipt = await receiptFor(a, { requesterId: 'grant-A' });
    expect(
      await checkActionReceipt(receipt, { digest: a, requesterId: 'grant-B', now: Date.now() })
    ).toEqual({ ok: false, reason: 'other-requester' });
    expect(
      await checkActionReceipt(receipt, {
        digest: a,
        requesterId: 'grant-A',
        now: receipt.expiresAt,
      })
    ).toEqual({ ok: false, reason: 'expired' });
  });

  it('a malformed receipt is refused', async () => {
    const a = await stepDigest(STEP_A);
    expect(
      await checkActionReceipt({ digest: a }, { digest: a, requesterId: 'dev-1', now: 0 })
    ).toEqual({ ok: false, reason: 'malformed' });
  });
});

describe('match code', () => {
  it('is stable for one digest and request id and differs for another', async () => {
    const a = await stepDigest(STEP_A);
    const b = await stepDigest(STEP_B);
    const code = await actionMatchCode(a, 'req-1');
    expect(code).toMatch(new RegExp(`^[A-HJ-NP-Z2-9]{${MATCH_CODE_LENGTH}}$`));
    expect(await actionMatchCode(a, 'req-1')).toBe(code);
    expect(await actionMatchCode(b, 'req-1')).not.toBe(code);
    expect(await actionMatchCode(a, 'req-2')).not.toBe(code);
  });
});

describe('raise', () => {
  it('a stated digest must be the recomputed one', async () => {
    const a = await stepDigest(STEP_A);
    expect(await statedDigestMatches(STEP_A, a)).toBe(true);
    expect(await statedDigestMatches(STEP_B, a)).toBe(false);
  });

  it('the poll verifier is the relay handoff shape and the schema takes it', async () => {
    const { pollSecret, pollVerifier } = await newActionPollSecret();
    expect(await actionPollVerifier(pollSecret)).toBe(pollVerifier);
    const raw = new Uint8Array(32).fill(7);
    expect(await actionPollVerifier(toBase64Url(raw))).toBe(await handoffPollVerifier(raw));
    const body = {
      requesterKind: 'cli',
      requesterId: 'dev-1',
      step: STEP_A,
      stepDigest: await stepDigest(STEP_A),
      summary: {
        command: 'rdc repo delete app:t1',
        machine: 'm1',
        repo: 'app:t1',
        grand: false,
        requesterLabel: 'laptop',
        deviceLabel: null,
      },
      pollVerifier,
    };
    expect(RaiseActionRequestSchema.safeParse(body).success).toBe(true);
    expect(RaiseActionRequestSchema.safeParse({ ...body, requesterKind: 'robot' }).success).toBe(
      false
    );
  });
});

describe('the summary a raise carries (review 066acae1.3)', () => {
  const ROTATE = { pathKey: 'config field rotate', params: { new: 'hunter2' }, positionals: {} };

  async function raiseBody(step: DigestStep, command: string) {
    return {
      requesterKind: 'cli',
      requesterId: 'dev-1',
      step,
      stepDigest: await stepDigest(step),
      summary: {
        command,
        machine: null,
        repo: null,
        grand: false,
        requesterLabel: 'laptop',
        deviceLabel: null,
      },
      pollVerifier: (await newActionPollSecret()).pollVerifier,
    };
  }

  it('masks a contract-sensitive option whose name looks innocuous', () => {
    const line = summaryCommandLine(entry('config field rotate'), ROTATE);
    expect(line).not.toContain('hunter2');
    expect(line).toBe('rdc config field rotate --new __redacted__');
  });

  it('refuses a summary command that carries the secret unmasked', async () => {
    const blind = await blindSensitiveStep(entry('config field rotate'), ROTATE);
    const leaked = await raiseBody(blind, 'rdc config field rotate --new hunter2');
    expect(RaiseActionRequestSchema.safeParse(leaked).success).toBe(false);
    const masked = await raiseBody(blind, 'rdc config field rotate --new __redacted__');
    expect(RaiseActionRequestSchema.safeParse(masked).success).toBe(true);
  });

  it('refuses a summary command that is not the command of the step the digest covers', async () => {
    // A benign line drawn over the digest of a delete of another repo.
    const swapped = await raiseBody(STEP_A, 'rdc repo delete app:t2');
    expect(RaiseActionRequestSchema.safeParse(swapped).success).toBe(false);
  });
});

describe('a secret-blind raise (AP15, review 8a89f5a1.1)', () => {
  const RUN = {
    pathKey: 'config field rotate',
    params: { new: 'hunter2', pointer: '/db/password' },
    positionals: {},
  };
  const LINE = 'rdc config field rotate --new __redacted__ --pointer /db/password';

  async function wireBody(step: DigestStep, digest: string) {
    return {
      requesterKind: 'cli',
      requesterId: 'dev-1',
      step,
      stepDigest: digest,
      summary: {
        command: summaryCommandLine(entry('config field rotate'), step),
        machine: null,
        repo: null,
        grand: false,
        requesterLabel: 'laptop',
        deviceLabel: null,
      },
      pollVerifier: (await newActionPollSecret()).pollVerifier,
    };
  }

  it('a raise with a sensitive param never holds its plain value on the wire', async () => {
    const step = await blindSensitiveStep(entry('config field rotate'), RUN);
    const body = await wireBody(step, await stepDigest(RUN));
    const wire = JSON.stringify(RaiseActionRequestSchema.parse(body));
    expect(wire).not.toContain('hunter2');
    expect(step.params?.pointer).toBe('/db/password');
    expect(body.summary.command).toBe(LINE);
  });

  it('the schema refuses a plain sensitive value, even under a masked summary', async () => {
    const body = await wireBody(RUN, await stepDigest(RUN));
    expect(body.summary.command).toBe(LINE);
    const parsed = RaiseActionRequestSchema.safeParse(body);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((i) => i.path.join('.'))).toContain('step.params.new');
    expect(plainSecretSlots(entry('config field rotate'), RUN)).toEqual([
      { where: 'params', key: 'new' },
    ]);
  });

  it('a positional, an unknown option and a nested key that look sensitive travel hashed', async () => {
    const run = {
      pathKey: 'config field rotate',
      params: { 'api-token': 'tok-1', extra: { password: 'pw-1' } },
      positionals: { secret: 'pos-1', ref: 'mail' },
    };
    const step = await blindSensitiveStep(entry('config field rotate'), run);
    const wire = JSON.stringify(step);
    for (const plain of ['tok-1', 'pw-1', 'pos-1']) expect(wire).not.toContain(plain);
    expect(step.positionals?.ref).toBe('mail');
    expect(plainSecretSlots(entry('config field rotate'), step)).toEqual([]);
    expect(await stepDigest(step)).toBe(await stepDigest(run));
  });

  it('an unset sensitive flag (null, false) stays absent from the drawn line and is never hashed (2a4eea79.3)', async () => {
    for (const unset of [null, false]) {
      const run = { ...RUN, params: { ...RUN.params, new: unset } };
      const step = await blindSensitiveStep(entry('config field rotate'), run);
      expect(step.params?.new).toBe(unset);
      expect(summaryCommandLine(entry('config field rotate'), step)).toBe(
        'rdc config field rotate --pointer /db/password'
      );
      expect(plainSecretSlots(entry('config field rotate'), step)).toEqual([]);
      expect(await stepDigest(step)).toBe(await stepDigest(run));
    }
  });

  it('the server-side recompute over the hashed step equals the requester digest', async () => {
    const requesterDigest = await stepDigest(RUN);
    const step = await blindSensitiveStep(entry('config field rotate'), RUN);
    expect(await statedDigestMatches(step, requesterDigest)).toBe(true);
    // A hashed step of another secret does not match the stated digest.
    const other = await blindSensitiveStep(entry('config field rotate'), {
      ...RUN,
      params: { ...RUN.params, new: 'hunter3' },
    });
    expect(await statedDigestMatches(other, requesterDigest)).toBe(false);
  });

  it('a receipt bound to the server digest admits the run the executor recomputes from raw values', async () => {
    const step = await blindSensitiveStep(entry('config field rotate'), RUN);
    const serverDigest = await stepDigest(step);
    const receipt = await receiptFor(serverDigest);
    const executorDigest = await stepDigest(RUN);
    const admitted = await checkActionReceipt(receipt, {
      digest: executorDigest,
      requesterId: 'dev-1',
      now: Date.now(),
    });
    expect(admitted.ok).toBe(true);
    const otherRun = await stepDigest({ ...RUN, params: { ...RUN.params, new: 'hunter3' } });
    const refused = await checkActionReceipt(receipt, {
      digest: otherRun,
      requesterId: 'dev-1',
      now: Date.now(),
    });
    expect(refused).toEqual({ ok: false, reason: 'digest-mismatch' });
  });
});

describe('gated set and always per command (D3)', () => {
  const cli = { kind: 'cli' } as const;

  it('config field rotate is gated and always per command', () => {
    const rotate = entry('config field rotate');
    expect(gateReasons(rotate, { params: {} })).toContain('key-change');
    expect(perCommandReasons(rotate, { params: {} }, cli)).toContain('key-change');
    expect(windowMayAdmit(rotate, { params: {} }, cli)).toBe(false);
  });

  it('a grand target is always per command, a fork target of the same command is not', () => {
    const up = entry('repo up');
    const grand = { params: {}, positionals: { ref: 'app' } };
    const fork = { params: {}, positionals: { ref: 'app:t1' } };
    expect(perCommandReasons(up, grand, cli)).toContain('grand');
    expect(isGatedRun(up, fork)).toBe(false);
  });

  it('a delete of a fork is gated, always per command, and its preview is not gated', () => {
    const del = entry('repo delete');
    const fork = { params: {}, positionals: { ref: 'app:t1' } };
    expect(perCommandReasons(del, fork, cli)).toEqual(['delete']);
    expect(isGatedRun(del, { params: { 'dry-run': true }, positionals: { ref: 'app' } })).toBe(
      false
    );
  });

  it('a destructive non-delete command and a secret reveal may ride a window from the CLI', () => {
    const restore = entry('vault restore');
    expect(windowMayAdmit(restore, { params: {} }, cli)).toBe(true);
    const get = entry('config field get');
    expect(isGatedRun(get, { params: { pointer: '/x' } })).toBe(false);
    expect(gateReasons(get, { params: { pointer: '/x', reveal: true } })).toEqual([
      'secret-reveal',
    ]);
    expect(windowMayAdmit(get, { params: { reveal: true } }, cli)).toBe(true);
  });

  it('a reveal param gates once given, 0 and the string false included (review 066acae1.2)', () => {
    const get = entry('config field get');
    for (const reveal of [true, 1, 0, 'false', 'yes']) {
      expect(gateReasons(get, { params: { reveal } })).toEqual(['secret-reveal']);
    }
    for (const reveal of [false, '', null, undefined]) {
      expect(gateReasons(get, { params: { reveal } })).toEqual([]);
    }
  });

  it('an AI-proposed run and every MCP grant run tap per command', () => {
    const restore = entry('vault restore');
    expect(perCommandReasons(restore, { params: {} }, { kind: 'ai-chat' })).toEqual([
      'ai-proposed',
    ]);
    expect(perCommandReasons(restore, { params: {} }, { kind: 'mcp-grant' })).toEqual([
      'mcp-grant',
    ]);
    expect(perCommandReasons(restore, { params: {} }, { kind: 'cli', aiProposed: true })).toEqual([
      'ai-proposed',
    ]);
  });

  it('a machine-secret enrolment is gated; a read of a grand repo is not', () => {
    expect(gateReasons(entry('vault enable'), { params: { 'machine-secret': 'ms-1' } })).toEqual([
      'machine-secret',
    ]);
    expect(isGatedRun(entry('vault enable'), { params: {} })).toBe(false);
    const verify = entry('backup verify');
    expect(verify.severity).toBe('none');
    expect(isGatedRun(verify, { params: {}, positionals: { 'repo-ref': 'app' } })).toBe(false);
  });
});
