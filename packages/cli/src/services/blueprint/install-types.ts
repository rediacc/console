/**
 * What an install needs of the machine, the config and the engine.
 *
 * `install-live.ts` has the real ones. The install and the publish know only these interfaces, so a test can plant a failure at every call.
 */

import type { ExposureState } from '@rediacc/shared/exposure';
import type { AppDisk } from './install-engine.js';

/** One repository. The GUID says which one it is: a name can come to belong to another one. */
export interface RepoTarget {
  machine: string;
  repo: string;
  guid: string;
}

interface UsedPort {
  protocol: 'tcp' | 'udp';
  port: number;
}

/** What was read of a machine. An absent fact could not be read. */
export interface MachineFacts {
  memoryBytes?: number;
  diskBytes?: number;
  /** Ports that a program or another app of the machine holds, without those of the router. */
  listeners?: UsedPort[];
}

/** What the one job of an install gets. */
export interface InstallOrder {
  machine: string;
  repo: string;
  sizeGb: number;
  /** The plan as the engine reads it (install-engine.ts). */
  plan: string;
  /** The text of the settings file. It holds secrets: it goes into the sealed input of the job and nowhere else. */
  settings: string;
}

/** How the job of an install ended, or that it still runs when nobody waits for it any more. */
export type InstallEnd =
  | {
      kind: 'installed';
      target: RepoTarget;
      /** Whether the engine says that the app has no address. */
      held: boolean;
      /** Services of the machine that belong to no app. */
      unownedUnits: number;
    }
  | { kind: 'running'; job: string }
  | {
      kind: 'failed';
      /** The code of the engine, or one of `NO_JOB`, `NO_ANSWER` and `CUT_OFF`. */
      code: string;
      disk: AppDisk;
      /** The code of a call that failed before there was a job. */
      cause?: string;
      /** The file on the machine in which root reads what the app has said. */
      output?: string;
    };

/** No job was started. */
export const NO_JOB = 'no_job';
/** Nobody knows whether a job was started. */
export const NO_ANSWER = 'no_answer';
/** The job ended without an answer, for example with the machine. */
export const CUT_OFF = 'cut_off';

/** The existing services of rdc, as far as an install uses them. Each call throws when it did not do its work. */
export interface InstallMachine {
  machineState(machine: string): Promise<'ready' | 'unknown' | 'cluster'>;
  nameState(repo: string): Promise<'free' | 'taken' | 'invalid'>;
  /** The largest repository of the plan in GB; undefined when nobody can say, and the engine decides then. */
  planSizeGb(): Promise<number | undefined>;
  facts(machine: string): Promise<MachineFacts>;
  /**
   * Installs and tests the app as one job, and gives back what rdc made when nothing of the app is left. A throw comes only before anything is made.
   */
  install(order: InstallOrder): Promise<InstallEnd>;
  applyFiles(target: RepoTarget, files: Record<string, string>): Promise<void>;
  start(target: RepoTarget): Promise<void>;
  health(target: RepoTarget): Promise<'green' | 'wait'>;
  find(repo: string): Promise<RepoTarget | undefined>;
  readFile(target: RepoTarget, name: string): Promise<string>;
  baseDomain(machine: string): Promise<string | undefined>;
  makeDns(target: RepoTarget): Promise<void>;
}

/** The state of the hold after a call. */
export interface HoldAnswer {
  held: boolean;
  reason?: string;
  /** Said by `certificate` when the certificate is there and a browser may still warn. */
  certificate?: 'unknown_authority';
  /** The names that lead to another machine, so no visitor comes here by them yet. */
  leads_elsewhere?: string[];
  /** The day on which the certificate ends, said only when it is near. */
  certificate_ends?: string;
}

/** What the engine of a machine has to know. */
export interface BlueprintEngine {
  /** Whether rdc and the engine of this machine know the install and the hold. */
  ready(machine: string): Promise<boolean>;
  /**
   * `set` puts the hold on, `status` reads it, `certificate` orders the certificate for `hosts` while the hold stands and waits for it, `lift` takes the hold off. The answer is the state afterwards. An app that a person has closed stays closed after a `lift`, with `person` as its reason.
   */
  routeHold(
    target: RepoTarget,
    action: 'set' | 'status' | 'certificate' | 'lift',
    hosts?: string[]
  ): Promise<HoldAnswer>;
}

export interface InstallDeps {
  machine: InstallMachine;
  engine: BlueprintEngine;
  clock: { now(): number; sleep(ms: number): Promise<void> };
}

/** What rdc can tell while it waits: the engine says nothing before the end of its job. */
export type InstallStep = 'preflight' | 'install';

export interface InstallRequest {
  machine: string;
  repo: string;
  /** Like `10G`; the need of the app when absent. */
  size?: string;
  /** By the id of the question. */
  answers?: Readonly<Record<string, string>>;
  /** Answers to hidden questions, by the id of the question. */
  secrets?: Readonly<Record<string, string>>;
  /** Values the installer worked out, by the name in `{{given:...}}`. */
  given?: Readonly<Record<string, string>>;
  /** Who may reach the app once it is published. It is written down for `publish`; the install itself ends private in any case. */
  reach?: ExposureState;
  onStep?: (step: InstallStep) => void;
}

export interface InstallResult {
  app: string;
  repository: string;
  machine: string;
  sizeGb: number;
  public: false;
  /** Where the first password is. The password itself is in no output. */
  firstAdmin?: { user: string; file: string; line: string; command: string };
  /** The choice that was written down; absent when nobody made one. */
  reach?: ExposureState;
  /** The command that makes the app public; absent when `reach` is another choice. */
  next?: string;
  /** The install still runs on the machine, and this command waits for its end. */
  running?: { job: string; command: string };
  /** Services of the machine that belong to no app; absent without any. */
  unownedUnits?: number;
}
