/** Turn the facts of a source into one report per app. Pure apart from the acceptance check it is handed. */

import path from 'node:path';
import type { Acceptance, AcceptanceCheck } from './accept.js';
import { type ComposeChanges, changeCompose, parseCompose, structureProblems } from './compose.js';
import { engineOf, isAppUnit, looksSecret, slug, uniqueNames } from './names.js';
import { change, reason, unseen } from './notes.js';
import {
  buildPlan,
  draftCompose,
  draftRediaccfile,
  type SourceAddress,
  totalSize,
} from './plan.js';
import type {
  AppReport,
  Change,
  ContainerFact,
  ImageFact,
  ImportReport,
  MountFact,
  Note,
  SourceFacts,
  UnitFact,
  Verdict,
} from './types.js';

export interface CheckOptions {
  source: SourceAddress;
  target?: string;
  accept: AcceptanceCheck;
}

const DEFAULT_COMPOSE = new Set([
  'docker-compose.yml',
  'docker-compose.yaml',
  'compose.yml',
  'compose.yaml',
]);

export function emptyReport(name: string, kind: AppReport['kind']): AppReport {
  return {
    name,
    kind,
    verdict: 'unknown',
    reasons: [],
    containers: [],
    images: [],
    data: [],
    databases: [],
    ports: [],
    networks: [],
    environmentNames: [],
    secretNames: [],
    acceptance: { checked: false, refusals: [], afterChanges: [] },
    changes: [],
    plan: null,
  };
}

const serviceName = (c: ContainerFact): string => c.service ?? c.name;
export const sorted = (names: Iterable<string>): string[] =>
  [...new Set(names)].sort((a, b) => (a < b ? -1 : 1));
const lines = (answer: Acceptance): string[] =>
  answer.denials.map((d) => (d.service === '' ? d.message : `${d.service}: ${d.message}`));

/** Judge the file as it is and with its changes, and set the verdict from renet's answers alone. Its reason goes first: that is the one a summary shows. */
export async function judge(
  report: AppReport,
  original: string,
  changed: ComposeChanges,
  accept: AcceptanceCheck
): Promise<void> {
  const [before, after] = await Promise.all([
    accept(original),
    accept(JSON.stringify(changed.doc), draftRediaccfile()),
  ]);
  if (!before || !after || after.rediaccfileError) {
    report.verdict = 'unknown';
    report.reasons.unshift(reason('checkNotRun'));
    return;
  }
  report.acceptance = { checked: true, refusals: lines(before), afterChanges: lines(after) };
  const grants = after.denials.filter((d) => d.kind === 'needs_device_grant');
  for (const denial of grants) {
    report.changes.push(change('deviceGrant', denial.service || null, { detail: denial.message }));
  }
  if (after.denials.length > grants.length) {
    report.verdict = 'cannot-move';
    report.reasons.unshift(reason('refused'));
  } else if (changed.unresolved.length > 0) {
    report.verdict = 'unknown';
    report.reasons.unshift(
      reason('unresolvedPath', { paths: sorted(changed.unresolved).join(', ') })
    );
  } else if (report.changes.length > 0) {
    report.verdict = 'needs-changes';
    report.reasons.unshift(reason('acceptedAfterChanges', { count: report.changes.length }));
  } else {
    report.verdict = 'ready';
    report.reasons.unshift(reason('accepted'));
  }
}

function publishedPorts(c: ContainerFact): AppReport['ports'] {
  return Object.entries(c.ports).flatMap(([key, bindings]) => {
    const [port, protocol = 'tcp'] = key.split('/');
    return (bindings ?? []).map(({ HostIp = '', HostPort = '' }) => ({
      service: serviceName(c),
      hostIp: HostIp === '' ? '0.0.0.0' : HostIp,
      hostPort: HostPort,
      containerPort: Number(port),
      protocol,
    }));
  });
}

/** What the containers show: images, names, ports, networks and databases. */
function describe(report: AppReport, containers: ContainerFact[], facts: SourceFacts): void {
  report.containers = containers.map((c) => ({
    name: c.name,
    service: c.service,
    state: c.state,
  }));
  const refs = new Map(containers.map((c) => [c.imageId, c.image]));
  report.images = [...refs].map(([id, ref]) => {
    const image = facts.images.get(id);
    return {
      ref,
      architecture: image?.architecture ?? null,
      sizeBytes: image?.size ?? null,
      builtLocally: image?.digests === 0,
    };
  });
  const names: string[] = [];
  for (const c of containers) {
    names.push(...c.env);
    const engine = engineOf(c.image);
    if (engine) {
      report.databases.push({
        service: serviceName(c),
        engine: engine.name,
        running: c.state === 'running',
      });
    }
    report.ports.push(...publishedPorts(c));
  }
  report.networks = sorted(containers.flatMap((c) => c.networks));
  report.environmentNames = sorted(names);
  report.secretNames = report.environmentNames.filter(looksSecret);
}

/** Running containers with the databases last, so nothing writes to one while it stops. */
function stopOrder(containers: ContainerFact[]): string[] {
  const running = containers.filter((c) => c.state === 'running');
  const isDatabase = (c: ContainerFact) => (engineOf(c.image) ? 1 : 0);
  return [...running].sort((a, b) => isDatabase(a) - isDatabase(b)).map((c) => c.name);
}

function dumpTools(containers: ContainerFact[]): string[] {
  return sorted(
    containers.flatMap((c) => {
      const dump = engineOf(c.image)?.dump;
      return c.state === 'running' && dump ? [dump] : [];
    })
  );
}

export const isPlannable = (verdict: Verdict): boolean =>
  verdict === 'ready' || verdict === 'needs-changes';

/** An image that only exists on the source has to be built or pushed before another machine can start it. */
function localImages(report: AppReport, built: Set<string>): Change[] {
  return report.images
    .filter((i) => i.builtLocally && !built.has(i.ref))
    .map((i) => change('localImage', null, { image: i.ref }));
}

const usesWindowsImage = (containers: ContainerFact[], facts: SourceFacts): boolean =>
  containers.some((c) => facts.images.get(c.imageId)?.os === 'windows');

/** The compose file of a project as the source names it, or the reason it cannot be read. */
function projectFile(
  containers: ContainerFact[],
  facts: SourceFacts
): { dir: string; file: string; text: string } | Note {
  const dir = containers[0].workingDir ?? '';
  const files = (containers[0].configFiles ?? '')
    .split(',')
    .filter((f) => f !== '')
    .map((f) => path.posix.resolve(dir, f));
  if (files.length > 1)
    return reason('composeStructure', {
      what: files.map((f) => `-f ${path.posix.relative(dir, f)}`).join(' '),
    });
  const text = files.length === 1 ? facts.compose.get(files[0]) : undefined;
  if (dir === '' || text === undefined) return reason('composeUnreadable');
  if (path.posix.relative(dir, files[0]).startsWith('..')) {
    return reason('composeStructure', { what: `-f ${path.posix.relative(dir, files[0])}` });
  }
  return { dir, file: path.posix.relative(dir, files[0]), text };
}

async function composeApp(
  project: string,
  containers: ContainerFact[],
  facts: SourceFacts,
  options: CheckOptions
): Promise<AppReport> {
  const report = emptyReport(project, 'compose');
  describe(report, containers, facts);
  if (usesWindowsImage(containers, facts)) {
    report.verdict = 'cannot-move';
    report.reasons.push(reason('windowsImage'));
    return report;
  }
  const found = projectFile(containers, facts);
  if ('code' in found) {
    report.reasons.push(found);
    return report;
  }
  const doc = parseCompose(found.text);
  if (!doc) {
    report.reasons.push(reason('composeUnreadable'));
    return report;
  }
  const problems = structureProblems(doc);
  if (problems.length > 0) {
    report.reasons.push(reason('composeStructure', { what: problems.join(', ') }));
    return report;
  }
  const changed = await changeCompose(doc, {
    projectDir: found.dir,
    containers,
    sizes: facts.sizes,
    accept: options.accept,
  });
  report.data = changed.data;
  const services = Object.values(doc.services as Record<string, Record<string, unknown> | null>);
  const built = new Set(
    containers.filter((c) => services.length > 0 && hasBuild(doc, c.service)).map((c) => c.image)
  );
  if (changed.unmounted.length > 0) {
    report.reasons.push(reason('unmounted', { volumes: sorted(changed.unmounted).join(', ') }));
  }
  report.changes = [...changed.changes, ...localImages(report, built)];
  await judge(report, found.text, changed, options.accept);
  if (isPlannable(report.verdict)) {
    const total = totalSize(report, facts.sizes.get(found.dir) ?? null);
    report.plan = buildPlan({
      repository: slug(project),
      target: options.target,
      source: options.source,
      projectDir: found.dir,
      composeFile: DEFAULT_COMPOSE.has(found.file) ? undefined : found.file,
      copies: changed.copies,
      files: facts.files,
      secretFiles: changed.secretFiles,
      running: stopOrder(containers),
      dumps: dumpTools(containers),
      variables: [],
      compose: null,
      knownBytes: total.bytes,
      sizeComplete: total.complete,
    });
  }
  return report;
}

function hasBuild(doc: Record<string, unknown>, service: string | null): boolean {
  const services = doc.services as Record<string, Record<string, unknown> | null>;
  return service !== null && services[service]?.build !== undefined;
}

const RESTART = new Set(['always', 'unless-stopped', 'on-failure']);

/** One mount in compose's short syntax. Docker names a volume nobody named with 64 hex digits; compose writes that as the target alone. */
function volumeSpec(m: MountFact): string | undefined {
  if (m.Type === 'volume' && /^[0-9a-f]{64}$/.test(m.Name ?? '')) return m.Destination;
  const source = m.Type === 'volume' ? m.Name : m.Source;
  return `${source}:${m.Destination}${m.RW === false ? ':ro' : ''}`;
}

/** One `docker run` container as a compose service, from names: a value or a command argument never enters it. */
function draftService(c: ContainerFact, image?: ImageFact): Record<string, unknown> {
  const special = (value: string, usual: string[]) => (usual.includes(value) ? '' : value);
  const service: Record<string, unknown> = {
    image: c.image,
    user: c.user === image?.user ? '' : c.user,
    restart: RESTART.has(c.restart) ? c.restart : '',
    environment: Object.fromEntries(c.env.map((name) => [name, `\${${name}}`])),
    volumes: c.mounts.filter((m) => m.Type === 'volume' || m.Type === 'bind').map(volumeSpec),
    ports: Object.keys(c.ports),
    privileged: c.privileged,
    pid: c.pid,
    ipc: special(c.ipc, ['private', 'shareable']),
    uts: c.uts,
    cap_add: c.capAdd,
    devices: (c.devices ?? []).map((d) => `${d.PathOnHost}:${d.PathInContainer}`),
    // Docker adds label=disable to a privileged container by itself.
    security_opt: (c.securityOpt ?? []).filter((o) => !(c.privileged && o === 'label=disable')),
    runtime: special(c.runtime, ['runc', 'io.containerd.runc.v2']),
    network_mode: /^(container:|none$)/.test(c.networkMode) ? c.networkMode : '',
  };
  // An option docker left at its default is empty here, and compose needs no line for it.
  const isSet = (value: unknown): boolean =>
    typeof value === 'object' && value !== null ? Object.keys(value).length > 0 : Boolean(value);
  return Object.fromEntries(Object.entries(service).filter(([, value]) => isSet(value)));
}

/** Two containers may use one name for two values; the later one then gets its service's prefix. */
function separateNames(services: Record<string, Record<string, unknown>>): string[] {
  const seen = new Set<string>();
  for (const [name, service] of Object.entries(services)) {
    const environment = service.environment as Record<string, string> | undefined;
    for (const key of Object.keys(environment ?? {})) {
      const variable = seen.has(key)
        ? `${name.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_${key}`
        : key;
      seen.add(variable);
      (environment as Record<string, string>)[key] = `\${${variable}}`;
    }
  }
  return [...seen];
}

async function plainApp(
  containers: ContainerFact[],
  facts: SourceFacts,
  options: CheckOptions
): Promise<AppReport> {
  const shared = sharedNetworks(containers);
  const name = containers.length > 1 && shared.length > 0 ? shared[0] : containers[0].name;
  const report = emptyReport(name, 'container');
  describe(report, containers, facts);
  if (usesWindowsImage(containers, facts)) {
    report.verdict = 'cannot-move';
    report.reasons.push(reason('windowsImage'));
    return report;
  }
  const serviceNames = uniqueNames();
  const keyed = containers.map((c) => ({ key: serviceNames(slug(c.name)), container: c }));
  const services: Record<string, Record<string, unknown>> = {};
  for (const { key, container } of keyed) {
    services[key] = draftService(container, facts.images.get(container.imageId));
  }
  const variables = separateNames(services);
  const changed = await changeCompose(
    { services },
    {
      projectDir: '/nonexistent-project',
      containers: keyed.map(({ key, container }) => ({ ...container, service: key })),
      sizes: facts.sizes,
      accept: options.accept,
    }
  );
  report.data = changed.data;
  report.changes = [
    change('newCompose', null),
    ...changed.changes,
    ...localImages(report, new Set()),
    ...keyed
      .filter(({ container }) => container.commandChanged !== false)
      .map(({ key }) => change('command', key)),
  ];
  if (containers.length > 1) {
    report.reasons.push(reason('sharedNetwork', { network: shared.join(', ') }));
  }
  await judge(report, JSON.stringify({ services }), changed, options.accept);
  if (isPlannable(report.verdict)) {
    const total = totalSize(report, undefined);
    report.plan = buildPlan({
      repository: slug(name),
      target: options.target,
      source: options.source,
      copies: changed.copies,
      files: facts.files,
      secretFiles: [],
      running: stopOrder(containers),
      dumps: dumpTools(containers),
      variables,
      compose: draftCompose(changed.doc.services as Record<string, unknown>),
      knownBytes: total.bytes,
      sizeComplete: total.complete,
    });
  }
  return report;
}

const BUILT_IN_NETWORKS = new Set(['bridge', 'host', 'none', 'podman']);
const userNetworks = (c: ContainerFact): string[] =>
  c.networks.filter((n) => !BUILT_IN_NETWORKS.has(n));

function sharedNetworks(containers: ContainerFact[]): string[] {
  const all = containers.flatMap(userNetworks);
  return sorted(all.filter((n, i) => all.indexOf(n) !== i));
}

/** Containers on one user-made network reach each other by name, so they move together. */
function groupByNetwork(containers: ContainerFact[]): ContainerFact[][] {
  const groups: { networks: Set<string>; members: ContainerFact[] }[] = [];
  for (const container of containers) {
    const networks = new Set(userNetworks(container));
    const members = [container];
    for (let i = groups.length - 1; i >= 0; i -= 1) {
      const group = groups[i];
      if (![...networks].some((n) => group.networks.has(n))) continue;
      for (const n of group.networks) networks.add(n);
      members.unshift(...group.members);
      groups.splice(i, 1);
    }
    groups.push({ networks, members });
  }
  return groups.map((g) => g.members);
}

function serviceApp(unit: UnitFact, facts: SourceFacts): AppReport {
  const report = emptyReport(unit.name.replace(/\.service$/, ''), 'service');
  report.verdict = 'needs-container';
  const binary = unit.binary === '' ? '?' : unit.binary;
  report.reasons.push(reason('outsideContainer', { unit: unit.name, binary }));
  const engine = engineOf(report.name.replace(/[@-].*$/, ''));
  if (engine) {
    report.databases.push({ service: report.name, engine: engine.name, running: true });
    report.reasons.push(
      engine.dump === undefined
        ? reason('databaseStop', { engine: engine.name })
        : reason('databaseDump', { engine: engine.name, tool: engine.dump })
    );
  }
  const directory = unit.workingDirectory;
  if (directory.startsWith('/') && directory !== '/') {
    report.data.push({
      kind: 'directory',
      service: report.name,
      source: directory,
      target: null,
      sizeBytes: facts.sizes.get(directory) ?? null,
      insideProject: false,
    });
  }
  report.ports = facts.listeners
    .filter((l) => l.cgroup.includes(`/${unit.name}`))
    .map((l) => ({
      service: report.name,
      hostIp: l.address,
      hostPort: String(l.port),
      containerPort: l.port,
      protocol: 'tcp',
    }));
  return report;
}

const serviceApps = (facts: SourceFacts): AppReport[] =>
  facts.units
    .filter((unit) => isAppUnit(unit.name, unit.fragment))
    .map((unit) => serviceApp(unit, facts));

/** Listening ports no reported app explains: a process started by hand, a user service, or a tool. */
function unexplained(facts: SourceFacts, apps: AppReport[]): ImportReport['listeners'] {
  const units = new Set(apps.filter((a) => a.kind === 'service').map((a) => `/${a.name}.service`));
  const system = facts.units.filter((u) => !units.has(`/${u.name}`)).map((u) => `/${u.name}`);
  const left = facts.listeners.filter((l) => {
    if (l.process === 'docker-proxy' || /docker[-/][0-9a-f]{12}/.test(l.cgroup)) return false;
    return ![...units, ...system].some((u) => l.cgroup.includes(u));
  });
  const seen = new Set<string>();
  return left
    .filter((l) => {
      const key = `${l.port}/${l.process}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((l) => ({ address: l.address, port: l.port, process: l.process || null }))
    .sort((a, b) => a.port - b.port);
}

function blindSpots(facts: SourceFacts, apps: AppReport[], orchestrated: number): Note[] {
  const { docker, others } = facts;
  const hidden = facts.units.length - apps.filter((a) => a.kind === 'service').length;
  const unmeasured = apps.some((a) => a.data.some((d) => d.sizeBytes === null));
  const checks: [boolean, string][] = [
    [docker.status === 'missing', 'dockerMissing'],
    [docker.status === 'refused', 'dockerRefused'],
    [!facts.root, 'notRoot'],
    [others.includes('podman'), 'podman'],
    [others.includes('kubernetes') || docker.swarm || orchestrated > 0, 'orchestrator'],
    [!facts.systemd, 'services'],
    [hidden > 0, 'systemServices'],
    [!facts.listenersRead, 'listeners'],
    [unmeasured, 'sizes'],
    [true, 'always'],
  ];
  return checks.filter(([applies]) => applies).map(([, code]) => unseen(code, { count: hidden }));
}

export async function checkFacts(
  facts: SourceFacts,
  options: CheckOptions
): Promise<Pick<ImportReport, 'apps' | 'listeners' | 'notSeen'>> {
  const own = facts.containers.filter((c) => c.stack === null && c.pod === null);
  const projects = new Map<string, ContainerFact[]>();
  for (const c of own.filter((x) => x.project !== null)) {
    // Two directories can hold projects of one name; each is its own app.
    const key = `${c.project}\n${c.workingDir}`;
    projects.set(key, [...(projects.get(key) ?? []), c]);
  }
  const apps: AppReport[] = [];
  for (const [key, members] of projects) {
    apps.push(await composeApp(key.split('\n')[0], members, facts, options));
  }
  for (const group of groupByNetwork(own.filter((c) => c.project === null))) {
    apps.push(await plainApp(group, facts, options));
  }
  apps.push(...serviceApps(facts));
  return {
    apps,
    listeners: unexplained(facts, apps),
    notSeen: blindSpots(facts, apps, facts.containers.length - own.length),
  };
}
