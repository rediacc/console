/**
 * Puts a tested app package on a machine: `rdc blueprint install`.
 *
 * Everything that can be refused is refused before anything is made. From the first record on, a failure at any step runs the undo, which knows only what this run has made. The app gets no address here: a hold stands on its routes from before the first start, and `publish.ts` takes it off.
 */

import { assertOffered, type CatalogueEntry, offeredApp } from './catalogue.js';
import { type ComposedBlueprint, PASSWORD_FILE } from './compose.js';
import {
  appFiles,
  composeApp,
  type PlannedProgram,
  plainAnswers,
  programsOf,
  secretSettings,
} from './install-plan.js';
import { BlueprintRefusal, causeCode, say } from './install-texts.js';
import type {
  InstallDeps,
  InstallRequest,
  InstallResult,
  InstallStep,
  RepoTarget,
} from './install-types.js';
import { defaultSizeGb, type Finding, parseSizeGb, preflightFindings } from './preflight.js';
import { TestStartError, testStart } from './test-start.js';
import { type Made, undoInstall, undoSentences, unknownUndoSteps } from './undo.js';

interface InstallPlan {
  app: CatalogueEntry;
  sizeGb: number;
  composed: ComposedBlueprint;
  programs: PlannedProgram[];
  files: Record<string, string>;
  /** The settings file with the secret answers; empty without any. */
  settings: string;
}

/** Steps and undo entries nobody can carry out would only show in the middle of an install. */
function assertCarriedOut(app: CatalogueEntry, deps: InstallDeps): void {
  const { name, undo, steps = [] } = app.blueprint;
  const isKnown = steps.every(
    (step) => !('installer' in step) || Object.hasOwn(deps.installerSteps, step.installer)
  );
  if (isKnown && unknownUndoSteps(undo).length === 0) return;
  throw new BlueprintRefusal('NOT_SUPPORTED', say('refused.NOT_SUPPORTED', { app: name }));
}

function sizeOf(app: CatalogueEntry, size: string | undefined): number {
  const sizeGb = size === undefined ? defaultSizeGb(app.blueprint) : parseSizeGb(size);
  if (sizeGb === undefined) throw new BlueprintRefusal('SIZE', say('refused.SIZE'));
  return sizeGb;
}

function planInstall(app: CatalogueEntry, request: InstallRequest, deps: InstallDeps): InstallPlan {
  assertOffered(app);
  assertCarriedOut(app, deps);
  const { asks } = app.blueprint;
  const input = { answers: plainAnswers(asks, request.answers), given: { ...request.given } };
  const composed = composeApp(app, input);
  return {
    app,
    sizeGb: sizeOf(app, request.size),
    composed,
    programs: programsOf(composed.compose),
    files: appFiles(app, composed, input, request.reach),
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
    throw stepFailure('preflight', error, []);
  }
  // Nothing about the machine matters when no app could be kept private on it.
  if (!isReady) throw new BlueprintRefusal('NOT_SUPPORTED', say('refused.ENGINE_OLD'));
  if (findings.length === 0) return;
  throw new BlueprintRefusal('PREFLIGHT_FAILED', say('failed.preflight'), {
    as: 'STATE_MISMATCH',
    details: findings.map((finding) => finding.message),
    data: { step: 'preflight', findings: findings.map((finding) => finding.code), left: [] },
    next: { key: 'next.again', run: `rdc blueprint show ${plan.app.slug}` },
  });
}

/** The failure of a step as fixed sentences: the step, the part of the test, and what became of the repository. */
function stepFailure(
  step: InstallStep,
  error: unknown,
  sentences: string[],
  data: Record<string, unknown> = {}
): BlueprintRefusal {
  const check = error instanceof TestStartError ? error.check : undefined;
  const cause = causeCode(check ? (error as Error).cause : error);
  return new BlueprintRefusal(`${step.toUpperCase()}_FAILED`, say(`failed.${step}`), {
    as: check ? 'HEALTH_GATE_FAILED' : 'INFRA_FAILED',
    details: [...(check ? [say(`check.${check}`)] : []), ...sentences],
    data: { step, ...(check ? { check } : {}), ...(cause ? { cause } : {}), left: [], ...data },
  });
}

/** The hold first, then the app. An answer that does not say "held" counts as no hold. */
async function startHeld(target: RepoTarget, { machine, engine }: InstallDeps): Promise<void> {
  const { held } = await engine.routeHold(target, 'set');
  if (!held) throw new Error('The engine did not confirm the hold.');
  await machine.start(target);
}

/** The steps outside the machine. The app stops before each one, waits for its mark and goes on at the next start. */
async function installerSteps(
  { composed }: InstallPlan,
  target: RepoTarget,
  deps: InstallDeps
): Promise<void> {
  for (const { installer, mark } of composed.installerSteps) {
    await deps.installerSteps[installer](target);
    await deps.machine.leaveMark(target, mark);
    await deps.machine.start(target);
  }
}

/** The kept folders of an app, by their names in `data/`. */
const keptFolders = ({ app }: InstallPlan): string[] => [
  ...new Set(
    app.blueprint.blocks.flatMap((block) => {
      if (block.use === 'postgresql' || block.use === 'mariadb' || block.use === 'redis') {
        return [block.id];
      }
      return 'kept' in block ? (block.kept ?? []).map((kept) => kept.folder) : [];
    })
  ),
];

function resultOf(
  { app, composed, sizeGb }: InstallPlan,
  { machine, repo }: RepoTarget,
  reach: InstallRequest['reach']
): InstallResult {
  const { firstAdmin } = composed;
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
    ...(reach === undefined || reach === 'public' ? { next: `rdc blueprint publish ${repo}` } : {}),
  };
}

/** Everything from the first record on. `made` and `at` tell an undo what there is and where it stopped. */
async function runSteps(
  plan: InstallPlan,
  request: InstallRequest,
  deps: InstallDeps,
  run: { made: Made; enter: (step: InstallStep) => void }
): Promise<RepoTarget> {
  const { machine } = deps;
  const { made, enter } = run;
  enter('create');
  await machine.create(
    { machine: request.machine, repo: request.repo, sizeGb: plan.sizeGb },
    (target) => {
      made.repo = target;
    }
  );
  const target = made.repo;
  if (!target) throw new Error('The repository was made without a record.');
  enter('files');
  await machine.applyFiles(target, plan.files);
  enter('settings');
  if (plan.settings !== '') await machine.writeSettings(target, plan.settings);
  enter('start');
  await startHeld(target, deps);
  enter('steps');
  await installerSteps(plan, target, deps);
  enter('test');
  await testStart({ target, programs: plan.programs, folders: keptFolders(plan), made }, deps);
  return target;
}

/**
 * Installs an app and leaves it running and private.
 *
 * `app` is a word of `offeredWords()`, or a package read with `readPackages`. A failure throws a `BlueprintRefusal` whose `data.left` names what could not be removed; it is empty when nothing is left.
 */
export async function installBlueprint(
  app: string | CatalogueEntry,
  request: InstallRequest,
  given?: InstallDeps
): Promise<InstallResult> {
  const deps = given ?? (await import('./install-live.js')).liveInstallDeps();
  const plan = planInstall(typeof app === 'string' ? offeredApp(app) : app, request, deps);
  request.onStep?.('preflight');
  await preflight(plan, request, deps);

  const made: Made = {};
  let at: InstallStep = 'create';
  const enter = (step: InstallStep) => {
    at = step;
    request.onStep?.(step);
  };
  let target: RepoTarget;
  try {
    target = await runSteps(plan, request, deps, { made, enter });
  } catch (error) {
    const left = await undoInstall(plan.app.blueprint.undo, made, deps.machine);
    throw stepFailure(at, error, undoSentences(left), { left });
  }
  // The app runs and is tested, so a backup plan that could not be renewed takes nothing back.
  await deps.machine.settle(target).catch(() => undefined);
  return resultOf(plan, target, request.reach);
}
