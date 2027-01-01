/**
 * The passkey for one run that a command service carries out (shared approval/relayed.ts): rdc asks the account server for it, prints
 * where to approve, waits for the decision, and answers the pass that the sealed request then carries. It redeems nothing:
 * the command service does, once, for exactly this run.
 *
 * The step is hashed under the key that the run's own slice carries, so the command service works out the same digest.
 */

import type { StepKey } from '@rediacc/shared/advisory';
import {
  type GateReason,
  hashedRaiseStep,
  notRelayedReason,
  questionDigest,
  relayedNotShowable,
  relayedTargets,
} from '@rediacc/shared/approval';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { SealedPass } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { composeRef, parseRef } from '@rediacc/shared/ref';
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { refOfIdIn } from '../addressing/ref-of-id.js';
import { placementViewFromConfig, resolveMachine } from '../addressing/resolve-machine.js';
import type { RelayedRequestServer } from './action-request-client.js';
import {
  announceTap,
  awaitDecision,
  raiseBodyOf,
  type TapDeps,
  TapRefusedError,
  type TapRequester,
} from './tap.js';

/** The values of a command, as they go to the command service. */
export interface RunValues {
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
}

/** A run that needs the passkey of its person. */
export interface RelayedAsk extends RunValues {
  entry: ContractCommand;
  /** The request id of the run, which its requests to the command service have too. */
  runRequestId: string;
  /** The one question of the command, as it was shown, that the person answered with yes. */
  question?: string;
  /** Why it is asked, for the line above the link; by default that the command service wants it. */
  reasons?: readonly GateReason[];
  stepKey: StepKey;
  /** The config that the run goes on: it says on which server an app is. */
  config: RdcConfig;
}

/** What the run is sent with once it was approved: the values that the person read, and the pass for exactly them. */
export interface ApprovedRun extends RunValues {
  pass: SealedPass;
  /** The digest of the question that the approval answers. */
  confirmedQuestion?: string;
}

export interface RelayedTapDeps extends Pick<TapDeps, 'write' | 'qr' | 'sleep' | 'now'> {
  server: RelayedRequestServer;
  requester: Omit<TapRequester, 'kind'>;
}

/** The end of a command whose approval cannot be asked for here, with the reason. */
const notOverProxy = (entry: ContractCommand, reason: string): CliExitError =>
  new CliExitError(
    ERROR_CODES.PERMISSION_DENIED,
    t('errors.approval.notOverProxy', { command: entry.pathKey, reason }),
    { details: ['APPROVAL_NOT_OVER_PROXY'] }
  );

/**
 * The values with the app by its name and with its server written out, `mail` and its id as `mail@web-1`: the page names what a command
 * acts on and where, and the command service then runs exactly what was read. What the config does not know stays as it is, and
 * `unfound` says why.
 */
async function withServer(
  entry: ContractCommand,
  values: RunValues,
  config: RdcConfig
): Promise<{ run: RunValues; unfound?: unknown }> {
  const slot = entry.repoPositional;
  const given = slot ? values.positionals[slot] : undefined;
  const isNamed = entry.machineOption !== null && values.params[entry.machineOption] !== undefined;
  if (!slot || typeof given !== 'string') return { run: values };
  const withRef = (ref: string) => ({
    run: { ...values, positionals: { ...values.positionals, [slot]: ref } },
  });
  try {
    const ref = refOfIdIn(given, config, entry.pathKey);
    const { name, tag, place } = parseRef(ref);
    if (place !== undefined || isNamed) return withRef(ref);
    const { machine } = await resolveMachine(ref, placementViewFromConfig(config));
    return withRef(composeRef(name, tag, machine));
  } catch (unfound) {
    return { run: values, unfound };
  }
}

/** The values with the yes to the command's question in them, or the refusal of a command that has no word for it. */
function withYes(ask: RelayedAsk): RunValues {
  const { entry, params, positionals, question } = ask;
  if (question === undefined) return { params, positionals };
  if (!entry.options.some(({ long }) => long === 'yes')) {
    throw notOverProxy(entry, t('errors.approval.noWordForYes'));
  }
  return { params: { ...params, yes: true }, positionals };
}

/**
 * The refusal of an account server that does not know this kind of request, or a field of it, in words; any other error as it is. This
 * rdc judges a request by the same rules before it sends it, so the server that finds it invalid is of another version.
 */
function olderServer(error: unknown): unknown {
  const { status, code } = (error ?? {}) as { status?: unknown; code?: unknown };
  const isOlder = status === 404 || (status === 400 && code === 'ACTION_REQUEST_INVALID');
  if (!isOlder) return error;
  return new CliExitError(ERROR_CODES.PERMISSION_DENIED, t('errors.approval.olderServer'), {
    details: ['APPROVAL_SERVER_OLDER'],
  });
}

/** Why the page cannot say in full what the run does, in words; undefined when it can. */
function unshowable(
  entry: ContractCommand,
  step: Parameters<typeof relayedNotShowable>[1]
): string | undefined {
  const unseen = relayedNotShowable(entry, step);
  if (!unseen) return undefined;
  if (unseen.reason === 'no-machine') return t('errors.approval.noServerNamed');
  const isPositional = (slot: string) => entry.positionals.some(({ name }) => name === slot);
  const slots = unseen.slots
    .map((slot) => (isPositional(slot) ? `<${slot}>` : `--${slot}`))
    .join(', ');
  if (unseen.reason === 'app-by-id') return t('errors.approval.appById', { slots });
  return t('errors.approval.valueNotShown', { slots });
}

/** Whether the run can be approved for one sending, and the page could show it in full. */
export async function canBeRelayed(
  entry: ContractCommand,
  values: RunValues,
  { stepKey, config }: Pick<RelayedAsk, 'stepKey' | 'config'>
): Promise<boolean> {
  if (notRelayedReason(entry.pathKey) !== null) return false;
  const { run } = await withServer(entry, values, config);
  const step = { pathKey: entry.pathKey, ...run };
  return unshowable(entry, await hashedRaiseStep(step, stepKey)) === undefined;
}

/**
 * Ask for the passkey for one run and wait for it. Throws TapRefusedError for a decline and an expiry, and says why for a
 * command that cannot be approved for one sending, that the page could not show in full, or whose app is not found: then nobody is asked.
 */
export async function askForRun(ask: RelayedAsk, deps: RelayedTapDeps): Promise<ApprovedRun> {
  const { entry, question, runRequestId } = ask;
  const reason = notRelayedReason(entry.pathKey);
  if (reason !== null) throw notOverProxy(entry, reason);
  const { run, unfound } = await withServer(entry, withYes(ask), ask.config);
  const input = { entry, run, requester: deps.requester };
  const { body, pollSecret } = await raiseBodyOf(input, ask.stepKey, relayedTargets);
  const unseen = unshowable(entry, body.step);
  // An app that the config does not know, or knows twice, is the reason why the page could not name it.
  if (unseen !== undefined) throw unfound ?? notOverProxy(entry, unseen);
  const confirmed =
    question === undefined ? {} : { confirmedQuestion: await questionDigest(question) };
  const raised = await deps.server
    .raise({
      ...body,
      runRequestId,
      ...(confirmed.confirmedQuestion ? { question: confirmed.confirmedQuestion } : {}),
    })
    .catch((error: unknown) => {
      throw olderServer(error);
    });
  announceTap(raised, ask.reasons ?? [t('errors.approval.serviceAsks')], deps);
  const { id } = raised.request;
  const answer = await awaitDecision(raised.request, pollSecret, {
    sleep: deps.sleep,
    now: deps.now,
    server: {
      poll: async (requestId) => ({ status: (await deps.server.read(requestId)).status }),
      withdraw: deps.server.withdraw,
    },
  });
  // Used up before it was handed over: whatever took it was not this run.
  if (answer.status !== 'approved') {
    throw new TapRefusedError('not-taken', t('errors.approval.passRefused'), id);
  }
  return { ...run, ...confirmed, pass: { requestId: id, pollSecret } };
}
