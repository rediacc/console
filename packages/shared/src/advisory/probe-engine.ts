/**
 * The deterministic exposure check (PLAN-ai-security-fixes-mobile Design F8): runs a verified
 * advisory's probe spec against the containers of one repository and gives each container a verdict,
 * `exposed`, `vulnerable-unreachable`, `unaffected` or `unknown`. No model call is made, and an
 * answer the probes cannot give is `unknown`, never `unaffected`.
 *
 * The engine reads containers through a `ContainerRuntime` (the repository's own Docker daemon in
 * the CLI, a fake in tests, a supplied sample in the account server's draft preview, probe-sample.ts).
 * It lives here so the CLI's `rdc advisory check` and the root preview judge with the same code; the
 * CLI's services/advisory/probe-engine.ts admits only a signature-verified advisory to it. Commands run inside a container are built only from the probe kinds'
 * enums and validated names, each value shell-quoted, so a spec can never carry a command of its own.
 *
 * Version precedence per component: the distribution's package database first (a backported Debian
 * build reads as the fixed build it is, where the upstream binary version would still look
 * vulnerable), then the image environment (distroless images carry the version there), then the
 * binary's own version output.
 */
import { shellQuote } from '../utils/shell-quote.js';
import { isVersionAffected, schemeForEcosystem } from './osv-range.js';
import type { Probe, ProbeVerdict } from './probe.js';
import type { CuratedAdvisory } from './schema.js';

/** Rank of an observation whose kind the table does not list: after every ranked source. */
const UNRANKED = 9;

/** What the engine reads of an advisory: its components, affected ranges and probe spec. */
export interface JudgedAdvisory
  extends Pick<CuratedAdvisory, 'components' | 'affected' | 'probe'> {}

/** A container as the listing names it. */
export interface ContainerSummary {
  name: string;
  image: string;
}

/** One published port of a container. */
export interface PublishedPort {
  containerPort: number;
  hostIp: string;
  hostPort: string;
}

/** What the engine reads from `docker inspect`. */
export interface ContainerDetails {
  image: string;
  env: string[];
  labels: Readonly<Record<string, string | undefined>>;
  ports: PublishedPort[];
}

/** One command run inside a container: `ok` when the dispatch succeeded and the command exited 0. */
export interface ExecOutcome {
  ok: boolean;
  exitCode: number;
  output: string;
}

export interface ContainerRuntime {
  /** The running containers of the repository. */
  listContainers(): Promise<ContainerSummary[]>;
  /** The container's inspect record, or null when it cannot be read. */
  inspect(container: string): Promise<ContainerDetails | null>;
  /** Runs one engine-built command through `/bin/sh -c` in the container. */
  exec(container: string, command: string): Promise<ExecOutcome>;
}

/** The marker a probe command prints when the thing it looks for is definitely not there. */
export const ABSENT_MARKER = 'RDC_PROBE_ABSENT';
/** The prefix a package probe prints before the version it read. */
export const PACKAGE_MARKER = 'RDC_PKG:';
/** At most this many bytes of a config file are read for a `config-match` probe. */
export const CONFIG_READ_LIMIT = 262_144;

type VersionSource = 'dpkg' | 'apk' | 'rpm' | 'upstream';

export type ProbeObservation =
  | {
      probe: string;
      component: string;
      kind: Probe['kind'];
      status: 'found';
      version: string;
      source: VersionSource;
    }
  | { probe: string; component: string; kind: Probe['kind']; status: 'match' | 'no-match' }
  | { probe: string; component: string; kind: Probe['kind']; status: 'reachable'; via: string[] }
  | { probe: string; component: string; kind: Probe['kind']; status: 'unreachable' }
  | { probe: string; component: string; kind: Probe['kind']; status: 'absent' }
  | { probe: string; component: string; kind: Probe['kind']; status: 'error'; detail: string };

/** A component's state in one container. */
export type ComponentState = 'affected' | 'not-affected' | 'absent' | 'unknown';

/** One row of the verdict table (Design F8). */
export interface ContainerVerdict {
  repo: string;
  container: string;
  image: string;
  /** The component that decided the verdict. */
  component: string;
  version: string | null;
  affected: ComponentState;
  /** Whether the vulnerable trigger is configured; null when it could not be read. */
  trigger: boolean | null;
  /** Whether the container is reachable from outside the machine; null when it could not be read. */
  reachable: boolean | null;
  verdict: ProbeVerdict;
  probes: ProbeObservation[];
}

const hasLine = (output: string, line: string): boolean =>
  output.split('\n').some((l) => l.trim() === line);

/** The command a version or config probe runs, or null for the kinds read from `inspect`. */
export function probeCommand(probe: Probe): string | null {
  const absent = `{ echo ${ABSENT_MARKER}; exit 0; }`;
  switch (probe.kind) {
    case 'binary-version':
      return `command -v ${shellQuote(probe.binary)} >/dev/null 2>&1 || ${absent}; ${shellQuote(probe.binary)} ${shellQuote(probe.arg)} 2>&1`;
    case 'package-version': {
      const pkg = shellQuote(probe.package);
      if (probe.manager === 'dpkg') {
        return `command -v dpkg-query >/dev/null 2>&1 || ${absent}; dpkg-query -W -f='${PACKAGE_MARKER}\${Status}|\${Version}\\n' ${pkg} 2>/dev/null || echo ${ABSENT_MARKER}`;
      }
      if (probe.manager === 'apk') {
        return `test -r /lib/apk/db/installed || ${absent}; awk -v p=${pkg} '$0=="P:"p{f=1;next} f&&/^V:/{print "${PACKAGE_MARKER}" substr($0,3); exit} /^$/{f=0}' /lib/apk/db/installed`;
      }
      return `command -v rpm >/dev/null 2>&1 || ${absent}; rpm -q --qf '${PACKAGE_MARKER}%{EPOCH}:%{VERSION}-%{RELEASE}\\n' ${pkg} 2>/dev/null || echo ${ABSENT_MARKER}`;
    }
    case 'config-match': {
      const path = shellQuote(`${probe.root}/${probe.path}`);
      return `test -e ${path} || ${absent}; head -c ${CONFIG_READ_LIMIT} ${path}`;
    }
    default:
      return null;
  }
}

/** Group 1 of the first match, else the whole match. */
function extract(pattern: string, text: string, flags = ''): string | null {
  const m = new RegExp(pattern, flags).exec(text);
  if (!m) return null;
  return (m[1] ?? m[0]).trim() || null;
}

/** The version a package probe printed, or null when the package is not installed. */
function packageVersion(manager: 'dpkg' | 'apk' | 'rpm', output: string): string | null {
  const line = output
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith(PACKAGE_MARKER));
  if (!line) return null;
  let value = line.slice(PACKAGE_MARKER.length);
  if (manager === 'dpkg') {
    const [status, version] = value.split('|');
    if (!status?.endsWith(' installed') || !version) return null;
    value = version;
  }
  if (manager === 'rpm') value = value.replace(/^\(none\):/, '');
  return value.trim() || null;
}

const LOOPBACK = /^(127\.|::1$|localhost$)/;

type ExposureProbe = Extract<Probe, { kind: 'exposure' }>;

const wantedPort = (probe: ExposureProbe, port: number): boolean =>
  probe.ports.length === 0 || probe.ports.includes(port);

/** Published ports on an address other than loopback. */
function portRoutes(probe: ExposureProbe, d: ContainerDetails): string[] {
  return d.ports
    .filter(
      (p) => p.hostPort !== '' && !LOOPBACK.test(p.hostIp) && wantedPort(probe, p.containerPort)
    )
    .map((p) => `port ${p.hostIp || '0.0.0.0'}:${p.hostPort}->${p.containerPort}`);
}

/** Label-driven ports (`rediacc.tcp_ports`, `rediacc.udp_ports`): a comma-separated list. */
function labelPorts(value: string | undefined): number[] {
  return (value ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** Routes the machine's router serves to the container: Traefik labels, the auto-route and TCP/UDP forwards. */
function routerRoutes(probe: ExposureProbe, labels: ContainerDetails['labels']): string[] {
  const via: string[] = [];
  if (labels['traefik.enable']?.toLowerCase() === 'true') via.push('traefik router');
  const servicePort = labels['rediacc.service_port'];
  if (servicePort && labels['rediacc.service_name'] && wantedPort(probe, Number(servicePort))) {
    via.push(`route port ${servicePort}`);
  }
  for (const key of ['rediacc.tcp_ports', 'rediacc.udp_ports'] as const) {
    const ports = labelPorts(labels[key]);
    if (ports.some((p) => wantedPort(probe, p))) {
      via.push(`${key.slice('rediacc.'.length)} ${ports.join(',')}`);
    }
  }
  return via;
}

/** Whether an exposure probe finds the container reachable, and through what. */
function exposureOf(probe: ExposureProbe, d: ContainerDetails): string[] {
  return [...portRoutes(probe, d), ...(probe.traefik ? routerRoutes(probe, d.labels) : [])];
}

type ObservationBase = Pick<ProbeObservation, 'probe' | 'component' | 'kind'>;

/** The two kinds read from the inspect record. */
function inspectProbe(
  probe: Extract<Probe, { kind: 'image-env' | 'exposure' }>,
  base: ObservationBase,
  details: ContainerDetails | null
): ProbeObservation {
  if (!details) return { ...base, status: 'error', detail: 'the container could not be inspected' };
  if (probe.kind === 'exposure') {
    const via = exposureOf(probe, details);
    return via.length > 0
      ? { ...base, status: 'reachable', via }
      : { ...base, status: 'unreachable' };
  }
  const entry = details.env.find((e) => e.startsWith(`${probe.variable}=`));
  if (entry === undefined) return { ...base, status: 'absent' };
  const version = extract(probe.match, entry.slice(probe.variable.length + 1));
  return version
    ? { ...base, status: 'found', version, source: 'upstream' }
    : { ...base, status: 'error', detail: `${probe.variable} does not match the pattern` };
}

/** The observation of a command probe from the command's successful output. */
function readExecOutput(
  probe: Extract<Probe, { kind: 'binary-version' | 'package-version' | 'config-match' }>,
  base: ObservationBase,
  output: string
): ProbeObservation {
  if (probe.kind === 'config-match') {
    return { ...base, status: new RegExp(probe.pattern, 'm').test(output) ? 'match' : 'no-match' };
  }
  if (probe.kind === 'package-version') {
    const version = packageVersion(probe.manager, output);
    return version
      ? { ...base, status: 'found', version, source: probe.manager }
      : { ...base, status: 'absent' };
  }
  const version = extract(probe.match, output);
  return version
    ? { ...base, status: 'found', version, source: 'upstream' }
    : { ...base, status: 'error', detail: 'the version output does not match the pattern' };
}

/** Runs one probe against one container. */
export async function runProbe(
  probe: Probe,
  container: string,
  details: ContainerDetails | null,
  runtime: ContainerRuntime
): Promise<ProbeObservation> {
  const base: ObservationBase = { probe: probe.id, component: probe.component, kind: probe.kind };
  if (probe.kind === 'image-env' || probe.kind === 'exposure') {
    return inspectProbe(probe, base, details);
  }
  const out = await runtime.exec(container, probeCommand(probe) as string);
  if (hasLine(out.output, ABSENT_MARKER)) return { ...base, status: 'absent' };
  if (!out.ok) {
    return { ...base, status: 'error', detail: `the probe command exited ${out.exitCode}` };
  }
  return readExecOutput(probe, base, out.output);
}

/** Whether an affected entry's versions are in the order an observation's version uses. */
function entryFits(source: VersionSource, entry: JudgedAdvisory['affected'][number]): boolean {
  const scheme = schemeForEcosystem(entry.package.ecosystem);
  if (source === 'dpkg' || source === 'apk') return scheme === source;
  if (source === 'rpm') return false;
  return scheme === 'semver' || (entry.ranges ?? []).some((r) => r.type === 'SEMVER');
}

/** One found version against the advisory's entries for its component. */
function judgeVersion(
  advisory: JudgedAdvisory,
  component: string,
  source: VersionSource,
  version: string
): 'affected' | 'not-affected' | 'unknown' {
  const entries = advisory.affected.filter(
    (e) => e.component === component && entryFits(source, e)
  );
  if (entries.length === 0) return 'unknown';
  const verdicts = entries.map((e) => isVersionAffected(version, e));
  if (verdicts.includes('affected')) return 'affected';
  return verdicts.every((v) => v === 'not-affected') ? 'not-affected' : 'unknown';
}

const SOURCE_RANK: Record<string, number> = {
  'package-version': 0,
  'image-env': 1,
  'binary-version': 2,
};

type FoundObservation = Extract<ProbeObservation, { status: 'found' }>;

/** The first found version, in precedence order, that the advisory's entries can decide. */
function decisive(
  advisory: JudgedAdvisory,
  component: string,
  found: FoundObservation[]
): { state: 'affected' | 'not-affected'; version: string } | null {
  for (const o of found) {
    const v = judgeVersion(advisory, component, o.source, o.version);
    if (v !== 'unknown') return { state: v, version: o.version };
  }
  return null;
}

/** A component's state and the version that decided it. */
export function judgeComponent(
  advisory: JudgedAdvisory,
  component: string,
  observations: ProbeObservation[]
): { state: ComponentState; version: string | null } {
  const rank = (o: ProbeObservation): number => SOURCE_RANK[o.kind] ?? UNRANKED;
  const versionObs = observations
    .filter((o) => o.component === component && o.kind in SOURCE_RANK)
    .sort((a, b) => rank(a) - rank(b));
  if (versionObs.length === 0) return { state: 'unknown', version: null };
  const found = versionObs.filter((o): o is FoundObservation => o.status === 'found');
  const decided = decisive(advisory, component, found);
  if (decided) return decided;
  if (found.length > 0) return { state: 'unknown', version: found[0]?.version ?? null };
  const allAbsent = versionObs.every((o) => o.status === 'absent');
  return { state: allAbsent ? 'absent' : 'unknown', version: null };
}

/** Tri-state over a set of observations: any `yes` is true, all `no` is false, else null. */
function triState(obs: ProbeObservation[], yes: string, no: readonly string[]): boolean | null {
  if (obs.some((o) => o.status === yes)) return true;
  return obs.every((o) => no.includes(o.status)) ? false : null;
}

type JudgedComponent = { component: string; state: ComponentState; version: string | null };
type Judgement = Omit<ContainerVerdict, 'repo' | 'container' | 'image' | 'probes'>;

/** Whether the trigger of the affected components is configured. */
function triggerOf(names: Set<string>, observations: ProbeObservation[]): boolean | null {
  const triggers = observations.filter((o) => o.kind === 'config-match' && names.has(o.component));
  // No config-match probe means the advisory names no trigger condition: the vulnerable code runs as installed.
  if (triggers.length === 0) return true;
  return triState(triggers, 'match', ['no-match', 'absent']);
}

/** Whether the container is reachable: the affected components' exposure probes, else any. */
function reachableOf(names: Set<string>, observations: ProbeObservation[]): boolean | null {
  const all = observations.filter((o) => o.kind === 'exposure');
  const own = all.filter((o) => names.has(o.component));
  const exposures = own.length > 0 ? own : all;
  return exposures.length === 0 ? null : triState(exposures, 'reachable', ['unreachable']);
}

function affectedJudgement(
  affected: JudgedComponent[],
  observations: ProbeObservation[]
): Judgement {
  const names = new Set(affected.map((a) => a.component));
  const trigger = triggerOf(names, observations);
  const reachable = reachableOf(names, observations);
  const first = affected[0] as JudgedComponent;
  return {
    component: first.component,
    version: first.version,
    affected: 'affected',
    trigger,
    reachable,
    // An unread trigger or reachability counts against the container: unknown is never shown as safe.
    verdict: trigger === false || reachable === false ? 'vulnerable-unreachable' : 'exposed',
  };
}

/** The verdict of one container from its observations. */
export function judgeContainer(
  advisory: JudgedAdvisory,
  observations: ProbeObservation[]
): Judgement {
  const components = [
    ...new Set([...advisory.components, ...advisory.probe.probes.map((p) => p.component)]),
  ];
  const judged: JudgedComponent[] = components.map((c) => ({
    component: c,
    ...judgeComponent(advisory, c, observations),
  }));
  const affected = judged.filter((j) => j.state === 'affected');
  if (affected.length > 0) return affectedJudgement(affected, observations);
  const decider =
    judged.find((j) => j.state === 'unknown') ??
    judged.find((j) => j.state === 'not-affected') ??
    (judged[0] as JudgedComponent);
  return {
    component: decider.component,
    version: decider.version,
    affected: decider.state,
    trigger: null,
    reachable: null,
    verdict: decider.state === 'unknown' ? 'unknown' : 'unaffected',
  };
}

/** Probes one container and judges it. */
export async function checkContainer(
  advisory: JudgedAdvisory,
  repo: string,
  container: ContainerSummary,
  runtime: ContainerRuntime
): Promise<ContainerVerdict> {
  const needsInspect = advisory.probe.probes.some(
    (p) => p.kind === 'image-env' || p.kind === 'exposure'
  );
  const details = needsInspect ? await runtime.inspect(container.name) : null;
  const probes: ProbeObservation[] = [];
  for (const probe of advisory.probe.probes) {
    probes.push(await runProbe(probe, container.name, details, runtime));
  }
  return {
    repo,
    container: container.name,
    image: details?.image ? details.image : container.image,
    ...judgeContainer(advisory, probes),
    probes,
  };
}

/** Every running container of one repository against one advisory. */
export async function checkRepository(
  advisory: JudgedAdvisory,
  repo: string,
  runtime: ContainerRuntime
): Promise<ContainerVerdict[]> {
  const containers = await runtime.listContainers();
  const rows: ContainerVerdict[] = [];
  for (const c of containers) rows.push(await checkContainer(advisory, repo, c, runtime));
  return rows;
}
