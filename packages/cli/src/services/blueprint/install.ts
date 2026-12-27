/**
 * Puts a tested app package on a machine: `rdc blueprint install`.
 *
 * Everything that can be refused is refused before anything is made. Then the engine of the machine does the whole install as one job: it makes the repository, starts the app without an address, tests it and a copy of it, and removes its own work after a failure, whether or not anybody still waits for it. `publish.ts` gives the app its address later.
 */

import { assertOffered, type CatalogueEntry, offeredApp } from './catalogue.js';
import { type ComposedBlueprint, PASSWORD_FILE } from './compose.js';
import { planText } from './install-engine.js';
import {
  appFiles,
  composeApp,
  keptFolders,
  plainAnswers,
  programsOf,
  secretSettings,
} from './install-plan.js';
import { diskSentence, leftCommands } from './install-settle.js';
import { BlueprintRefusal, causeCode, say, type TextKey } from './install-texts.js';
import {
  type InstallDeps,
  type InstallEnd,
  type InstallRequest,
  type InstallResult,
  NO_JOB,
  type RepoTarget,
} from './install-types.js';
import { defaultSizeGb, type Finding, parseSizeGb, preflightFindings } from './preflight.js';

interface InstallPlan {
  app: CatalogueEntry;
  sizeGb: number;
  composed: ComposedBlueprint;
  /** The plan as the engine reads it. */
  text: string;
  /** The settings file with the secret answers; empty without any. */
  settings: string;
}

/** The undo of the engine: it removes the repository. A package that needs more is refused before anything starts. */
const ENGINE_UNDO = 'remove-repository';

/** The engine stops for no step outside the machine, so an app with one is refused as well. */
function assertCarriedOut({ blueprint }: CatalogueEntry): void {
  const { name, undo, steps = [] } = blueprint;
  const isKnown =
    undo.every((step) => step === ENGINE_UNDO) && !steps.some((step) => 'installer' in step);
  if (isKnown) return;
  throw new BlueprintRefusal('NOT_SUPPORTED', say('refused.NOT_SUPPORTED', { app: name }));
}

function sizeOf(app: CatalogueEntry, size: string | undefined): number {
  const sizeGb = size === undefined ? defaultSizeGb(app.blueprint) : parseSizeGb(size);
  if (sizeGb === undefined) throw new BlueprintRefusal('SIZE', say('refused.SIZE'));
  return sizeGb;
}

function planInstall(app: CatalogueEntry, request: InstallRequest): InstallPlan {
  assertOffered(app);
  assertCarriedOut(app);
  const { asks } = app.blueprint;
  const input = { answers: plainAnswers(asks, request.answers), given: { ...request.given } };
  const composed = composeApp(app, input);
  return {
    app,
    sizeGb: sizeOf(app, request.size),
    composed,
    text: planText(
      appFiles(app, composed, input, request.reach),
      programsOf(composed.compose),
      keptFolders(app)
    ),
    settings: secretSettings(asks, composed, request.secrets),
  };
}

async function assertMachine({ machine }: InstallDeps, name: string): Promise<void> {
  const state = await machine.machineState(name);
  if (state === 'unknown') {
    throw new BlueprintRefusal('MACHINE', say('refused.MACHINE'), { as: 'NOT_FOUND' });
  }
  if (state === 'cluster') {
    throw new BlueprintRefusal('MACHINE', say('refused.MACHINE_CLUSTER'));
  }
}

async function findingsOf(
  plan: InstallPlan,
  request: InstallRequest,
  { machine }: InstallDeps
): Promise<Finding[]> {
  // One after the other: each call keeps the services it uses quiet for its own time.
  const facts = await machine.facts(request.machine);
  const name = await machine.nameState(request.repo);
  const planSizeGb = await machine.planSizeGb();
  return preflightFindings({
    blueprint: plan.app.blueprint,
    repo: request.repo,
    machine: request.machine,
    sizeGb: plan.sizeGb,
    planSizeGb,
    name,
    facts,
  });
}

async function preflight(
  plan: InstallPlan,
  request: InstallRequest,
  deps: InstallDeps
): Promise<void> {
  await assertMachine(deps, request.machine);
  let findings: Finding[] = [];
  let isReady: boolean;
  try {
    isReady = await deps.engine.ready(request.machine);
    if (isReady) findings = await findingsOf(plan, request, deps);
  } catch (error) {
    throw notChecked(error);
  }
  // Nothing about the machine matters when no app could be kept private on it.
  if (!isReady) {
    throw new BlueprintRefusal('NOT_SUPPORTED', say('refused.ENGINE_OLD'), {
      next: { key: 'next.update', run: `rdc machine setup ${request.machine}` },
    });
  }
  if (findings.length === 0) return;
  throw new BlueprintRefusal('PREFLIGHT_FAILED', say('failed.preflight'), {
    as: 'STATE_MISMATCH',
    details: findings.map((finding) => finding.message),
    data: { step: 'preflight', findings: findings.map((finding) => finding.code), left: [] },
    next: { key: 'next.again', run: `rdc blueprint show ${plan.app.slug}` },
  });
}

/** The look at the machine failed, so nothing was made. */
function notChecked(error: unknown): BlueprintRefusal {
  const cause = causeCode(error);
  return new BlueprintRefusal('PREFLIGHT_FAILED', say('failed.preflight'), {
    as: 'INFRA_FAILED',
    data: { step: 'preflight', ...(cause ? { cause } : {}), left: [] },
  });
}

type FailedKey = Extract<TextKey, `failed.${string}`> extends `failed.${infer Name}` ? Name : never;
type CheckKey = Extract<TextKey, `check.${string}`> extends `check.${infer Name}` ? Name : never;

/** What a code of the engine or of the start says to a person, and the part of the test that was not passed. */
const FAILURES: Readonly<Record<string, readonly [FailedKey, CheckKey?]>> = {
  no_job: ['begin'],
  no_answer: ['lost'],
  cut_off: ['lost'],
  LICENSE_REQUIRED: ['license'],
  install_plan_refused: ['plan'],
  install_exists: ['create'],
  install_cluster: ['cluster'],
  install_cancelled: ['cancelled'],
  install_create_failed: ['create'],
  install_files_failed: ['files'],
  install_settings_failed: ['settings'],
  install_hold_failed: ['start'],
  install_up_failed: ['start'],
  install_health_failed: ['test', 'health'],
  install_writes_failed: ['test', 'writes'],
  install_copy_failed: ['test', 'copy'],
  install_restart_failed: ['test', 'restart'],
  install_data_failed: ['test', 'data'],
  install_end_failed: ['end'],
};

/** A failed install as fixed sentences: the step, the part of the test, and what became of the repository. */
function failureOf(
  { code, disk, cause, output }: Extract<InstallEnd, { kind: 'failed' }>,
  repo: string
): BlueprintRefusal {
  const [step, check] = Object.hasOwn(FAILURES, code) ? FAILURES[code] : (['other'] as const);
  return new BlueprintRefusal(`${step.toUpperCase()}_FAILED`, say(`failed.${step}`), {
    as: check ? 'HEALTH_GATE_FAILED' : 'INFRA_FAILED',
    details: [
      ...(check ? [say(`check.${check}`)] : []),
      diskSentence(disk, repo),
      ...(output ? [say('undo.output', { file: output })] : []),
    ],
    data: {
      step,
      ...(check ? { check } : {}),
      ...(cause ? { cause } : {}),
      disk,
      left: disk === 'gone' ? [] : [{ repository: repo, command: leftCommands(repo).remove }],
    },
    ...(step === 'begin' || step === 'license'
      ? { next: { key: 'next.license', run: 'rdc subscription status' } }
      : {}),
  });
}

/** An app that the engine does not call closed gets the hold once more, and without a plain yes the person is told to stop it. */
async function assertHeld(target: RepoTarget, { engine }: InstallDeps): Promise<void> {
  const isHeld = await engine.routeHold(target, 'set').then(
    ({ held }) => held,
    () => false
  );
  if (isHeld) return;
  throw new BlueprintRefusal('HOLD_UNSURE', say('failed.unheld'), {
    as: 'INFRA_FAILED',
    next: { key: 'next.stop', run: `rdc repo down ${target.repo}` },
  });
}

/** The end of a job that runs well, or that nobody waits for any more. */
function resultOf(
  { app, composed, sizeGb }: InstallPlan,
  { machine, repo, reach }: InstallRequest,
  end: Exclude<InstallEnd, { kind: 'failed' }>
): InstallResult {
  const { firstAdmin } = composed;
  const isPublic = reach === undefined || reach === 'public';
  return {
    app: app.slug,
    repository: repo,
    machine,
    sizeGb,
    public: false,
    ...(firstAdmin
      ? {
          firstAdmin: {
            user: firstAdmin.user,
            file: PASSWORD_FILE,
            line: firstAdmin.variable,
            command: `rdc repo cat ${repo} --remote-file ${PASSWORD_FILE}`,
          },
        }
      : {}),
    ...(reach ? { reach } : {}),
    ...(isPublic ? { next: `rdc blueprint publish ${repo}` } : {}),
    ...(end.kind === 'running'
      ? { running: { job: end.job, command: `rdc job wait ${end.job}` } }
      : {}),
    ...(end.kind === 'installed' && end.unownedUnits > 0 ? { unownedUnits: end.unownedUnits } : {}),
  };
}

/**
 * Installs an app and leaves it running and private.
 *
 * `app` is a word of `offeredWords()`, or a package read with `readPackages`. A failure throws a `BlueprintRefusal` whose `data.left` names what can still be on the machine; it is empty when nothing is left. A result with `running` means that the job goes on without this command.
 */
export async function installBlueprint(
  app: string | CatalogueEntry,
  request: InstallRequest,
  given?: InstallDeps
): Promise<InstallResult> {
  const deps = given ?? (await import('./install-live.js')).liveInstallDeps();
  const plan = planInstall(typeof app === 'string' ? offeredApp(app) : app, request);
  request.onStep?.('preflight');
  await preflight(plan, request, deps);
  request.onStep?.('install');
  const { machine, repo } = request;
  const { sizeGb, text, settings } = plan;
  let end: InstallEnd;
  try {
    end = await deps.machine.install({ machine, repo, sizeGb, plan: text, settings });
  } catch (error) {
    end = { kind: 'failed', code: NO_JOB, disk: 'gone', cause: causeCode(error) };
  }
  if (end.kind === 'failed') throw failureOf(end, repo);
  if (end.kind === 'installed' && !end.held) await assertHeld(end.target, deps);
  return resultOf(plan, request, end);
}
