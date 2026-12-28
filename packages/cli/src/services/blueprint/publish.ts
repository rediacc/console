/**
 * Makes an installed app public: `rdc blueprint publish`.
 *
 * The certificate comes first and the hold goes last, so nobody reaches an app without a certificate or one that has not started with its address. After a failure the hold is read again and put back when it is gone.
 */

import type { Blueprint } from '@rediacc/shared/blueprint';
import type { ExposureState } from '@rediacc/shared/exposure';
import { type CatalogueEntry, catalogue } from './catalogue.js';
import {
  appFiles,
  composeApp,
  plainAnswers,
  programsOf,
  RECORD_FILE,
  readRecord,
} from './install-plan.js';
import { BlueprintRefusal, causeCode, certificateCause, NOT_PUBLIC, say } from './install-texts.js';
import type { HoldAnswer, InstallDeps, RepoTarget } from './install-types.js';
import { startLimitSeconds, waitFor } from './wait.js';

export interface PublishResult {
  repository: string;
  machine: string;
  public: true;
  /** Absent for an app that is reached by its ports only. */
  address?: string;
  /** A browser may warn: the certificate is of an authority that the machine does not know. */
  browserMayWarn?: true;
  /** The name of the app leads to another machine, so nobody comes here by it yet. */
  leadsElsewhere?: true;
  /** The certificate that is there ends within days. */
  certificateEnds?: string;
}

const noSuchApp = (): BlueprintRefusal =>
  new BlueprintRefusal('REPOSITORY', say('refused.REPOSITORY'), { as: 'NOT_FOUND' });

/** The address the router gives a program with a public web page: program, repository, machine, domain. */
function hostOf(blueprint: Blueprint, { machine, repo }: RepoTarget, domain: string) {
  const web = blueprint.blocks.find((block) => block.use === 'web' && block.public);
  return web && 'id' in web ? `${web.id}.${repo}.${machine}.${domain}` : undefined;
}

/** Only the choice `public` opens an app. Without a choice a person who runs the command makes it; nobody else can. */
function assertPublic(reach: ExposureState | undefined, isByPerson: boolean): void {
  if (reach === 'public' || (reach === undefined && isByPerson)) return;
  throw new BlueprintRefusal(
    reach ? 'REACH' : 'REACH_OPEN',
    say(reach ? NOT_PUBLIC[reach] : 'refused.REACH_OPEN'),
    { as: 'STATE_MISMATCH', data: { public: false, ...(reach ? { reach } : {}) } }
  );
}

const refuseClosed = ({ held, reason }: { held: boolean; reason?: string }): void => {
  if (held && reason === 'person') {
    throw new BlueprintRefusal('CLOSED_BY_PERSON', say('refused.CLOSED_BY_PERSON'), {
      as: 'STATE_MISMATCH',
    });
  }
};

/** Reads the hold and puts it on when it is gone. True only when the engine says that it stands. */
async function isPrivate(target: RepoTarget, { engine }: InstallDeps): Promise<boolean> {
  try {
    if ((await engine.routeHold(target, 'status')).held) return true;
  } catch {
    // Not known, so it is put on again.
  }
  try {
    return (await engine.routeHold(target, 'set')).held;
  } catch {
    return false;
  }
}

async function failure(
  target: RepoTarget,
  deps: InstallDeps,
  error: unknown
): Promise<BlueprintRefusal> {
  const cause = causeCode(error);
  const data = cause ? { cause } : {};
  // Somebody else opened or closed the app meanwhile. What they did stays: the hold is read and never put on again.
  if (cause === 'CERT_NOT_HELD') {
    return new BlueprintRefusal('PUBLISH_OVERTAKEN', say('publish.CERT_NOT_HELD'), {
      as: 'STATE_MISMATCH',
      data,
      next: { key: 'next.status', run: `rdc repo status ${target.repo}` },
    });
  }
  if (await isPrivate(target, deps)) {
    return new BlueprintRefusal('PUBLISH_FAILED', say('publish.failed'), {
      as: 'INFRA_FAILED',
      details: certificateCause(error),
      data: { ...data, public: false },
      next: { key: 'next.status', run: `rdc repo status ${target.repo}` },
    });
  }
  return new BlueprintRefusal('PUBLISH_UNSURE', say('publish.unsure'), {
    as: 'INFRA_FAILED',
    data,
    next: { key: 'next.stop', run: `rdc repo down ${target.repo}` },
  });
}

async function publishHeld(
  target: RepoTarget,
  deps: InstallDeps,
  { apps, isByPerson }: { apps: readonly CatalogueEntry[]; isByPerson: boolean }
): Promise<PublishResult> {
  const { machine, engine, clock } = deps;
  const record = readRecord(await machine.readFile(target, RECORD_FILE));
  const app = record && apps.find((one) => one.slug === record.app);
  if (!app) throw noSuchApp();
  assertPublic(record.reach, isByPerson);
  const domain = await machine.baseDomain(target.machine);
  if (!domain) {
    throw new BlueprintRefusal('NO_DOMAIN', say('refused.NO_DOMAIN'), {
      as: 'STATE_MISMATCH',
      next: { key: 'next.domain', run: `rdc machine infra set ${target.machine}` },
    });
  }
  const host = hostOf(app.blueprint, target, domain);
  const input = {
    answers: plainAnswers(app.blueprint.asks, record.answers),
    given: record.given,
  };
  const composed = composeApp(app, { ...input, publicHost: host });

  let ordered: HoldAnswer | undefined;
  if (host) {
    await machine.makeDns(target);
    // Once and never again by itself: the authority counts the failed orders of a name.
    ordered = await engine.routeHold(target, 'certificate', [host]);
  }
  await machine.applyFiles(target, appFiles(app, composed, input, record.reach));
  await machine.start(target);
  const limit = startLimitSeconds(programsOf(composed.compose));
  const isGreen = async () => (await machine.health(target)) === 'green';
  if (!(await waitFor(isGreen, limit, clock))) throw new Error('The app is not healthy.');
  const after = await engine.routeHold(target, 'lift');
  refuseClosed(after);
  if (after.held) throw new Error('The hold still stands.');
  return {
    repository: target.repo,
    machine: target.machine,
    public: true,
    ...(host ? { address: `https://${host}` } : {}),
    ...(ordered?.certificate ? { browserMayWarn: true as const } : {}),
    ...(ordered?.leads_elsewhere?.length ? { leadsElsewhere: true as const } : {}),
    ...(ordered?.certificate_ends ? { certificateEnds: ordered.certificate_ends } : {}),
  };
}

/** `isByPerson` says that a person runs the command at a terminal. For a served request or an AI, the choice has to be written down already. */
export async function publishBlueprint(
  repo: string,
  isByPerson: boolean,
  given?: InstallDeps,
  apps: readonly CatalogueEntry[] = catalogue()
): Promise<PublishResult> {
  const deps = given ?? (await import('./install-live.js')).liveInstallDeps();
  const target = await deps.machine.find(repo);
  if (!target) throw noSuchApp();
  if (!(await deps.engine.ready(target.machine))) {
    throw new BlueprintRefusal('NOT_SUPPORTED', say('refused.ENGINE_OLD'));
  }
  const hold = await deps.engine.routeHold(target, 'status');
  refuseClosed(hold);
  if (!hold.held) {
    throw new BlueprintRefusal('PUBLIC_ALREADY', say('refused.PUBLIC_ALREADY'), {
      as: 'STATE_MISMATCH',
    });
  }
  try {
    return await publishHeld(target, deps, { apps, isByPerson });
  } catch (error) {
    if (error instanceof BlueprintRefusal) throw error;
    throw await failure(target, deps, error);
  }
}
