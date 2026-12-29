import { describe, expect, it } from 'vitest';
import {
  type DigestStep,
  hashedStepDigest,
  hashStep,
  keyedStepDigest,
  RawStepValueError,
} from '../../advisory/step-digest.js';
import { getCommand } from '../../cli-contract/index.js';
import type { ContractCommand } from '../../cli-contract/types.js';
import { canonicalize } from '../../config-crypto/canonical.js';
import { approvalChallenge, newApprovalNonce } from '../../config-crypto/exec-approval.js';
import { toBase64Url } from '../../config-crypto/exec-channel.js';
import { handoffPollVerifier } from '../../config-crypto/handoff.js';
import {
  type ActionReceipt,
  actionMatchCode,
  actionPollVerifier,
  checkActionReceipt,
  gateReasons,
  hashedRaiseStep,
  isGatedRun,
  MATCH_CODE_LENGTH,
  newActionPollSecret,
  perCommandReasons,
  plainValueSlots,
  RaiseActionRequestSchema,
  runStepDigest,
  statedDigestMatches,
  summaryCommandLine,
  summaryTargets,
  windowMayAdmit,
} from '../request.js';

function entry(pathKey: string): ContractCommand {
  const found = getCommand(pathKey);
  if (!found) throw new Error(`no contract entry for ${pathKey}`);
  return found;
}

const KEY = { key: new Uint8Array(32).fill(7), configId: 'cfg-1', configKeyVersion: 1 };
const OTHER_KEY = { key: new Uint8Array(32).fill(9), configId: 'cfg-1', configKeyVersion: 1 };
const STEP_A = { pathKey: 'repo delete', params: {}, positionals: { ref: 'app:t1' } };
const STEP_B = { pathKey: 'repo delete', params: {}, positionals: { ref: 'app:t2' } };

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The unkeyed digest the account server could recompute before AP17: SHA-256 of the canonical step with each value
 * replaced by its domain-separated SHA-256. Computed here only to show it is refused.
 */
async function plainHashDigest(step: DigestStep): Promise<string> {
  const domain = new TextEncoder().encode('rediacc-step-value-v1\0');
  const valueHash = (v: unknown) => {
    const body = canonicalize(v);
    const bytes = new Uint8Array(domain.length + body.length);
    bytes.set(domain, 0);
    bytes.set(body, domain.length);
    return sha256Hex(bytes);
  };
  const slots = async (r: Record<string, unknown> | undefined) =>
    Object.fromEntries(
      await Promise.all(Object.entries(r ?? {}).map(async ([k, v]) => [k, await valueHash(v)]))
    );
  return sha256Hex(
    canonicalize({
      pathKey: step.pathKey,
      params: await slots(step.params),
      positionals: await slots(step.positionals),
    })
  );
}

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
    const a = await keyedStepDigest(STEP_A, KEY);
    const b = await keyedStepDigest(STEP_B, KEY);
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
    const a = await keyedStepDigest(STEP_A, KEY);
    const b = await keyedStepDigest(STEP_B, KEY);
    const forged = { ...(await receiptFor(a)), digest: b };
    expect(
      await checkActionReceipt(forged, { digest: b, requesterId: 'dev-1', now: Date.now() })
    ).toEqual({ ok: false, reason: 'challenge-mismatch' });
  });

  it('a receipt minted for one requester is refused for another, and after its expiry', async () => {
    const a = await keyedStepDigest(STEP_A, KEY);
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
    const a = await keyedStepDigest(STEP_A, KEY);
    expect(
      await checkActionReceipt({ digest: a }, { digest: a, requesterId: 'dev-1', now: 0 })
    ).toEqual({ ok: false, reason: 'malformed' });
  });
});

describe('match code', () => {
  it('is stable for one digest and request id and differs for another', async () => {
    const a = await keyedStepDigest(STEP_A, KEY);
    const b = await keyedStepDigest(STEP_B, KEY);
    const code = await actionMatchCode(a, 'req-1');
    expect(code).toMatch(new RegExp(`^[A-HJ-NP-Z2-9]{${MATCH_CODE_LENGTH}}$`));
    expect(await actionMatchCode(a, 'req-1')).toBe(code);
    expect(await actionMatchCode(b, 'req-1')).not.toBe(code);
    expect(await actionMatchCode(a, 'req-2')).not.toBe(code);
  });
});

describe('raise', () => {
  it('a stated digest must be the recomputed one', async () => {
    const a = await keyedStepDigest(STEP_A, KEY);
    expect(await statedDigestMatches(await hashStep(STEP_A, KEY), a)).toBe(true);
    expect(await statedDigestMatches(await hashStep(STEP_B, KEY), a)).toBe(false);
  });

  it('a step still holding a plain value is refused, never hashed unkeyed (AP17 red-first)', async () => {
    const a = await keyedStepDigest(STEP_A, KEY);
    expect(await statedDigestMatches(STEP_A, a)).toBe(false);
    // The plain-hash digest of the raw step, the one the account server used to recompute, is refused too.
    expect(await statedDigestMatches(STEP_A, await plainHashDigest(STEP_A))).toBe(false);
    expect(plainValueSlots(STEP_A)).toEqual([{ where: 'positionals', key: 'ref' }]);
    await expect(hashedStepDigest(STEP_A)).rejects.toBeInstanceOf(RawStepValueError);
  });

  it('the poll verifier is the relay handoff shape and the schema takes it', async () => {
    const { pollSecret, pollVerifier } = await newActionPollSecret();
    expect(await actionPollVerifier(pollSecret)).toBe(pollVerifier);
    const raw = new Uint8Array(32).fill(7);
    expect(await actionPollVerifier(toBase64Url(raw))).toBe(await handoffPollVerifier(raw));
    const body = {
      requesterKind: 'cli',
      requesterId: 'dev-1',
      step: await hashedRaiseStep(STEP_A, KEY),
      stepDigest: await runStepDigest(STEP_A, KEY),
      summary: {
        command: 'rdc repo delete app:t1',
        machine: null,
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

describe('the readable display class (AP17 display ruling)', () => {
  const SECRET_RUN = {
    pathKey: 'config field rotate',
    params: { pointer: '/db/password', new: 'hunter2' },
    positionals: {},
  };

  it('a resource-bound slot travels as a tagged plain value the digest commits to', async () => {
    const step = await hashedRaiseStep(STEP_A, KEY);
    expect(step.positionals).toEqual({ ref: { $plain: 'app:t1' } });
    expect(plainValueSlots(step)).toEqual([]);
    expect(await hashedStepDigest(step)).toBe(await runStepDigest(STEP_A, KEY));
    // Drawing it hashed is another digest: the readable form is what is approved.
    expect(await runStepDigest(STEP_A, KEY)).not.toBe(await keyedStepDigest(STEP_A, KEY));
  });

  it('a free-form or secret slot stays hashed, and a tagged plain value there is refused', async () => {
    const step = await hashedRaiseStep(SECRET_RUN, KEY);
    expect(JSON.stringify(step)).not.toContain('hunter2');
    expect(JSON.stringify(step)).not.toContain('/db/password');
    const forged = { ...step, params: { ...step.params, new: { $plain: 'hunter2' } } };
    expect(plainValueSlots(forged)).toEqual([{ where: 'params', key: 'new' }]);
  });

  it('the targets come from the wire step: a stated machine, repo or grand it does not name is refused', async () => {
    const step = await hashedRaiseStep(
      { pathKey: 'repo delete', params: {}, positionals: { ref: 'app@m1' } },
      KEY
    );
    expect(summaryTargets(entry('repo delete'), step)).toEqual({
      machine: 'm1',
      repo: 'app',
      grand: true,
    });
    const body = {
      requesterKind: 'cli',
      requesterId: 'dev-1',
      step,
      stepDigest: await hashedStepDigest(step),
      summary: {
        command: 'rdc repo delete app@m1',
        machine: 'm1',
        repo: 'app',
        grand: true,
        requesterLabel: 'laptop',
        deviceLabel: null,
      },
      pollVerifier: (await newActionPollSecret()).pollVerifier,
    };
    expect(RaiseActionRequestSchema.safeParse(body).success).toBe(true);
    for (const summary of [
      { ...body.summary, machine: 'm2' },
      { ...body.summary, repo: 'other' },
      { ...body.summary, grand: false },
    ]) {
      expect(RaiseActionRequestSchema.safeParse({ ...body, summary }).success).toBe(false);
    }
  });

  it('a hashed repo slot fails closed as grand', async () => {
    const step = await hashStep(STEP_A, KEY);
    expect(summaryTargets(entry('repo delete'), step).grand).toBe(true);
  });
});

describe('the summary a raise carries (review 066acae1.3)', () => {
  const ROTATE = { pathKey: 'config field rotate', params: { new: 'hunter2' }, positionals: {} };

  async function raiseBody(step: DigestStep, command: string) {
    return {
      requesterKind: 'cli',
      requesterId: 'dev-1',
      step,
      stepDigest: await keyedStepDigest(step, KEY),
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
    const blind = await hashedRaiseStep(ROTATE, KEY);
    const leaked = await raiseBody(blind, 'rdc config field rotate --new hunter2');
    expect(RaiseActionRequestSchema.safeParse(leaked).success).toBe(false);
    const masked = await raiseBody(blind, 'rdc config field rotate --new __redacted__');
    expect(RaiseActionRequestSchema.safeParse(masked).success).toBe(true);
  });

  it('takes the line with the words as they run, and refuses it in any other form', async () => {
    const pathKey = 'machine add';
    const run = { pathKey, params: { user: '-x', port: '' }, positionals: { name: 'one' } };
    const step = await hashedRaiseStep(run, KEY);
    const line = "rdc machine add one --user=-x --port=''";
    expect(summaryCommandLine(entry(pathKey), step)).toBe(line);
    const body = await raiseBody(step, line);
    const targets = { machine: 'one', ...summaryTargets(entry(pathKey), step) };
    const asked = { ...body, summary: { ...body.summary, ...targets } };
    expect(RaiseActionRequestSchema.safeParse(asked).error?.issues ?? []).toEqual([]);
    expect(await statedDigestMatches(step, await runStepDigest(run, KEY))).toBe(true);
    for (const command of [
      "rdc machine add one --user -x --port ''",
      "rdc machine add one --port='' --user=-x",
      'rdc machine add one',
    ]) {
      const other = { ...asked, summary: { ...asked.summary, command } };
      expect(RaiseActionRequestSchema.safeParse(other).success, command).toBe(false);
    }
  });

  it('refuses a summary command that is not the command of the step the digest covers', async () => {
    // A benign line drawn over the digest of a delete of another repo.
    const swapped = await raiseBody(await hashStep(STEP_A, KEY), 'rdc repo delete app:t2');
    expect(RaiseActionRequestSchema.safeParse(swapped).success).toBe(false);
  });
});

describe('a keyed raise (AP17, R7)', () => {
  const RUN = {
    pathKey: 'config field rotate',
    params: { new: 'hunter2', pointer: '/db/password' },
    positionals: {},
  };
  const LINE = 'rdc config field rotate --new __redacted__ --pointer __redacted__';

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

  it('a raise holds no plain value on the wire, while the structure stays readable', async () => {
    const step = await hashedRaiseStep(RUN, KEY);
    const body = await wireBody(step, await keyedStepDigest(RUN, KEY));
    const wire = JSON.stringify(RaiseActionRequestSchema.parse(body));
    expect(wire).not.toContain('hunter2');
    expect(wire).not.toContain('/db/password');
    expect(Object.keys(step.params ?? {}).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'new',
      'pointer',
    ]);
    expect(body.summary.command).toBe(LINE);
  });

  it('the schema refuses a hashed step that names no config key', async () => {
    const { keyRef, ...unnamed } = await hashedRaiseStep(RUN, KEY);
    expect(keyRef).toBeDefined();
    const parsed = RaiseActionRequestSchema.safeParse(
      await wireBody(unnamed, await keyedStepDigest(RUN, KEY))
    );
    expect(parsed.error?.issues.map((i) => i.path.join('.'))).toContain('step.keyRef');
    expect(await statedDigestMatches(unnamed, await keyedStepDigest(RUN, KEY))).toBe(false);
  });

  it('the schema refuses a plain value, secret or not, even under a masked summary', async () => {
    const body = await wireBody(RUN, await keyedStepDigest(RUN, KEY));
    const parsed = RaiseActionRequestSchema.safeParse(body);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((i) => i.path.join('.'))).toEqual(
      expect.arrayContaining(['step.params.new', 'step.params.pointer'])
    );
    expect(plainValueSlots(RUN)).toEqual([
      { where: 'params', key: 'new' },
      { where: 'params', key: 'pointer' },
    ]);
  });

  it('an unset sensitive flag (null, false) stays absent from the drawn line and the digest (2a4eea79.3)', async () => {
    for (const unset of [null, false]) {
      const run = { ...RUN, params: { ...RUN.params, new: unset } };
      const step = await hashedRaiseStep(run, KEY);
      expect(step.params).not.toHaveProperty('new');
      expect(summaryCommandLine(entry('config field rotate'), step)).toBe(
        'rdc config field rotate --pointer __redacted__'
      );
      expect(plainValueSlots(step)).toEqual([]);
      expect(await hashedStepDigest(step)).toBe(await keyedStepDigest(run, KEY));
    }
  });

  it('the server-side recompute over the hashed step equals the requester digest', async () => {
    const requesterDigest = await keyedStepDigest(RUN, KEY);
    const step = await hashedRaiseStep(RUN, KEY);
    expect(await statedDigestMatches(step, requesterDigest)).toBe(true);
    // A hashed step of another secret does not match the stated digest.
    const other = await hashedRaiseStep({ ...RUN, params: { ...RUN.params, new: 'hunter3' } }, KEY);
    expect(await statedDigestMatches(other, requesterDigest)).toBe(false);
  });

  it('two requesters with different keys fingerprint one weak secret differently', async () => {
    const a = await keyedStepDigest(RUN, KEY);
    const b = await keyedStepDigest(RUN, OTHER_KEY);
    expect(a).not.toBe(b);
  });

  it('a dictionary guess over a server-held step yields no match without the key', async () => {
    // The server holds the hashed step and its digest. It guesses the weak secret from a dictionary with every
    // value it can hash itself (the unkeyed hash, and any key it can invent): none reproduces the stored digest.
    const stored = await keyedStepDigest(RUN, KEY);
    for (const guess of ['hunter1', 'hunter2', 'password', 'letmein']) {
      for (const serverKey of [
        { key: new Uint8Array(32).fill(0), configId: 'cfg-1', configKeyVersion: 1 },
        { key: new Uint8Array(32).fill(1), configId: 'cfg-1', configKeyVersion: 1 },
        OTHER_KEY,
      ]) {
        expect(
          await keyedStepDigest({ ...RUN, params: { ...RUN.params, new: guess } }, serverKey)
        ).not.toBe(stored);
      }
    }
  });

  it('a receipt bound to the keyed digest admits the run the executor recomputes under the same key', async () => {
    const step = await hashedRaiseStep(RUN, KEY);
    const serverDigest = await hashedStepDigest(step);
    const receipt = await receiptFor(serverDigest);
    const executorDigest = await keyedStepDigest(RUN, KEY);
    const admitted = await checkActionReceipt(receipt, {
      digest: executorDigest,
      requesterId: 'dev-1',
      now: Date.now(),
    });
    expect(admitted.ok).toBe(true);
    const otherRun = await keyedStepDigest(
      { ...RUN, params: { ...RUN.params, new: 'hunter3' } },
      KEY
    );
    const refused = await checkActionReceipt(receipt, {
      digest: otherRun,
      requesterId: 'dev-1',
      now: Date.now(),
    });
    expect(refused).toEqual({ ok: false, reason: 'digest-mismatch' });
  });

  it('a receipt bound to a plain-hash digest is refused for the keyed run (AP17 red-first)', async () => {
    // The digest the unkeyed hash gave before AP17.
    const plain = await plainHashDigest(RUN);
    expect(plain).not.toBe(await keyedStepDigest(RUN, KEY));
    const receipt = await receiptFor(plain);
    const refused = await checkActionReceipt(receipt, {
      digest: await keyedStepDigest(RUN, KEY),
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
    const down = entry('repo down');
    const grand = { params: {}, positionals: { ref: 'app' } };
    const fork = { params: {}, positionals: { ref: 'app:t1' } };
    expect(perCommandReasons(down, grand, cli)).toContain('grand');
    expect(isGatedRun(down, fork)).toBe(true);
    expect(perCommandReasons(down, fork, cli)).toEqual([]);
    // An original alone asks nothing, as in the web console.
    expect(isGatedRun(entry('repo up'), grand)).toBe(false);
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
