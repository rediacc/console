/**
 * What an install needs of the machine, the config and the engine.
 *
 * `install-live.ts` has the real ones. The order of the steps, the undo and the test start know only these interfaces, so a test can plant a failure at every call.
 */

import type { ExposureState } from '@rediacc/shared/exposure';
import type { TextKey } from './install-texts.js';

/** One repository. The GUID says which one it is: a name can come to belong to another one. */
export interface RepoTarget {
  machine: string;
  /** `name`, or `name:tag` for a copy. */
  repo: string;
  guid: string;
  /** Of a copy: the GUID of the repository it was made from. */
  grand?: string;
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

export interface ProgramState {
  service: string;
  /** `running` is a program without a health check; `stopped` one that somebody stopped. */
  state: 'healthy' | 'running' | 'starting' | 'unhealthy' | 'stopped';
}

/** What is kept, for the comparison before and after a restart. */
export interface KeptData {
  /** A digest of the settings file, compared and never shown. */
  settings: string;
  /** Files in each kept folder. */
  folders: Record<string, number>;
}

/** The existing services of rdc, as far as an install uses them. Each call throws when it did not do its work. */
export interface InstallMachine {
  machineState(machine: string): Promise<'ready' | 'unknown' | 'cluster'>;
  nameState(repo: string): Promise<'free' | 'taken' | 'invalid'>;
  /** The largest repository of the plan in GB; undefined when nobody can say, and the engine decides then. */
  planSizeGb(): Promise<number | undefined>;
  facts(machine: string): Promise<MachineFacts>;
  /** `onMade` is called with the new record before anything reaches the machine. */
  create(
    request: { machine: string; repo: string; sizeGb: number },
    onMade: (target: RepoTarget) => void
  ): Promise<void>;
  applyFiles(target: RepoTarget, files: Record<string, string>): Promise<void>;
  /** The text holds secrets: it goes over the standard input of the connection and nowhere else. */
  writeSettings(target: RepoTarget, text: string): Promise<void>;
  start(target: RepoTarget): Promise<void>;
  /** Stops the app and deletes its containers. */
  stop(target: RepoTarget): Promise<void>;
  health(target: RepoTarget): Promise<'green' | 'wait'>;
  programs(target: RepoTarget): Promise<ProgramState[]>;
  kept(target: RepoTarget, folders: string[]): Promise<KeptData>;
  /** The state a backup would hold, as a repository of its own that is not started. */
  copy(target: RepoTarget, tag: string, onMade: (copy: RepoTarget) => void): Promise<RepoTarget>;
  /** Removes data, licence and record. Refuses when the name belongs to another GUID by now. */
  remove(target: RepoTarget): Promise<void>;
  leaveMark(target: RepoTarget, mark: string): Promise<void>;
  /** After a good install: the backup plan of the machine takes the new repository in. */
  settle(target: RepoTarget): Promise<void>;
  find(repo: string): Promise<RepoTarget | undefined>;
  readFile(target: RepoTarget, name: string): Promise<string>;
  baseDomain(machine: string): Promise<string | undefined>;
  makeDns(target: RepoTarget): Promise<void>;
}

/** What a container wrote, outside the folders the call named. */
export interface ContainerWrite {
  service: string;
  path: string;
  change: 'added' | 'changed' | 'deleted';
}

/** The two calls of the engine an install stands on. */
export interface BlueprintEngine {
  /** Whether rdc and the engine of this machine know both calls. */
  ready(machine: string): Promise<boolean>;
  /**
   * `set` puts the hold on, `status` reads it, `certificate` orders the certificate for `hosts` while the hold stands and waits for it, `lift` takes the hold off. The answer is the state afterwards. An app that a person has closed stays closed after a `lift`, with `person` as its reason.
   */
  routeHold(
    target: RepoTarget,
    action: 'set' | 'status' | 'certificate' | 'lift',
    hosts?: string[]
  ): Promise<{ held: boolean; reason?: string }>;
  /** Every write of a container outside `kept`, the paths by the name of the service, nameless volumes included. */
  writesOutside(target: RepoTarget, kept: Record<string, string[]>): Promise<ContainerWrite[]>;
}

/** A step outside the machine, by the name a package gives it. */
export type InstallerStepRunner = (target: RepoTarget) => Promise<void>;

export interface InstallDeps {
  machine: InstallMachine;
  engine: BlueprintEngine;
  installerSteps: Record<string, InstallerStepRunner>;
  clock: { now(): number; sleep(ms: number): Promise<void> };
}

export const INSTALL_STEPS = [
  'preflight',
  'create',
  'files',
  'settings',
  'start',
  'steps',
  'test',
] as const;
export type InstallStep = (typeof INSTALL_STEPS)[number];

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
}

/** What the undo could not remove, with the one command that does. */
export interface Leftover {
  repository: string;
  command: string;
}

export type TestCheck =
  Extract<TextKey, `check.${string}`> extends `check.${infer Name}` ? Name : never;
