/** Shapes of `rdc repo import-check`: what a source holds (`SourceFacts`) and what the command reports (`ImportReport`). */

export interface MountFact {
  Type?: string;
  Name?: string;
  Source?: string;
  Destination?: string;
  RW?: boolean;
}

/** One container as the collect script names it; environment names only, never a value. */
export interface ContainerFact {
  id: string;
  name: string;
  state: string;
  image: string;
  imageId: string;
  user: string;
  project: string | null;
  service: string | null;
  workingDir: string | null;
  configFiles: string | null;
  stack: string | null;
  pod: string | null;
  /** Names of the variables that differ from the image's own. */
  env: string[];
  mounts: MountFact[];
  ports: Record<string, { HostIp?: string; HostPort?: string }[] | null>;
  networks: string[];
  restart: string;
  privileged: boolean;
  pid: string;
  ipc: string;
  uts: string;
  capAdd: string[] | null;
  devices: { PathOnHost?: string; PathInContainer?: string }[] | null;
  securityOpt: string[] | null;
  runtime: string;
  networkMode: string;
  /** Whether the container runs another command than its image's; undefined when the image is gone. */
  commandChanged?: boolean;
}

export interface ImageFact {
  id: string;
  os: string;
  architecture: string;
  size: number;
  /** Registry digests; 0 means the image was built or loaded on the source. */
  digests: number;
  user: string;
  env: string[];
}

export interface UnitFact {
  name: string;
  fragment: string;
  workingDirectory: string;
  binary: string;
}

export interface ListenerFact {
  address: string;
  port: number;
  process: string;
  /** The last cgroup line of the process, which names its unit or container. */
  cgroup: string;
}

export interface SourceFacts {
  os: string;
  architecture: string;
  distribution: string;
  /** True when the script could read as root (root login or passwordless sudo). */
  root: boolean;
  docker: { status: 'ok' | 'missing' | 'refused'; version: string; os: string; swarm: boolean };
  others: string[];
  containers: ContainerFact[];
  images: Map<string, ImageFact>;
  /** Disk use in bytes by path; a path without an entry could not be measured. */
  sizes: Map<string, number>;
  /** Mounted paths that are single files. */
  files: Set<string>;
  /** Compose file text by absolute path. Memory only: it can hold secret values. */
  compose: Map<string, string>;
  systemd: boolean;
  units: UnitFact[];
  listenersRead: boolean;
  listeners: ListenerFact[];
}

export type Verdict = 'ready' | 'needs-changes' | 'needs-container' | 'cannot-move' | 'unknown';
export type AppKind = 'compose' | 'container' | 'service' | 'source-tree';

/** A stable code with its text in the CLI's language. */
export interface Note {
  code: string;
  message: string;
}

export interface Change extends Note {
  service: string | null;
}

export interface DataItem {
  kind: 'bind' | 'volume' | 'directory';
  service: string | null;
  source: string;
  target: string | null;
  sizeBytes: number | null;
  /** Inside the compose project directory, so it travels with it. */
  insideProject: boolean;
}

export interface Step extends Note {
  where: 'source' | 'workstation';
  command: string | null;
  /** The step stops or starts something on the source; its owner decides when. */
  changesSource: boolean;
  /** An AI agent needs a human's opt-in for this command. */
  agentOptIn: boolean;
}

export interface Plan {
  repository: string;
  size: string;
  /** False when a data size is unknown, so `size` is a lower bound. */
  sizeComplete: boolean;
  rediaccfile: string;
  /** A drafted compose file, for an app that has none; null when the app's own file is edited. */
  compose: string | null;
  steps: Step[];
}

export interface AppReport {
  name: string;
  kind: AppKind;
  verdict: Verdict;
  reasons: Note[];
  containers: { name: string; service: string | null; state: string }[];
  images: {
    ref: string;
    architecture: string | null;
    sizeBytes: number | null;
    builtLocally: boolean;
  }[];
  data: DataItem[];
  /** `running` is null when only files were read. */
  databases: { service: string; engine: string; running: boolean | null }[];
  ports: {
    service: string;
    hostIp: string;
    hostPort: string;
    containerPort: number;
    protocol: string;
  }[];
  networks: string[];
  environmentNames: string[];
  /** The environment names that look like secrets. Names only. */
  secretNames: string[];
  /** The verdict of the rules a repository applies, before and after `changes`. */
  acceptance: { checked: boolean; refusals: string[]; afterChanges: string[] };
  changes: Change[];
  plan: Plan | null;
}

export interface ImportReport {
  schemaVersion: 1;
  source: {
    kind: 'machine' | 'local' | 'directory';
    name: string;
    os: string;
    architecture: string;
    distribution: string;
    docker: { status: string; version: string };
  };
  apps: AppReport[];
  /** Listening TCP ports no app above explains. */
  listeners: { address: string; port: number; process: string | null }[];
  notSeen: Note[];
  checklist: Note[];
}
