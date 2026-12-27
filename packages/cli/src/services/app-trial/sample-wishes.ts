/** What a program in a maker's file asks of the machine: what refuses the file, and what it does not get. */
import { folderOf, textOf, type Wishes } from './sample-forms.js';
import { isObject, type Json, listOf } from './sample-text.js';

/** Read elsewhere, or without a meaning for the setup that our own code writes. */
const SAYS_NOTHING = new Set(
  `image ports volumes environment env_file depends_on restart container_name networks healthcheck expose tty stdin_open
  logging labels init hostname pids_limit mem_limit memswap_limit mem_reservation cpus shm_size read_only tmpfs
  stop_grace_period stop_signal platform pull_policy build cap_drop dns extra_hosts profiles annotations attach
  oom_score_adj scale`.split(/\s+/)
);
const LEFT_OUT: Readonly<Record<string, Parameters<Wishes['leaveOut']>[0]>> = {
  ...{ command: 'command', entrypoint: 'command', post_start: 'command', pre_stop: 'command' },
  ...{ cap_add: 'extra_rights', security_opt: 'extra_rights', sysctls: 'extra_rights' },
  ...{ ulimits: 'extra_rights', group_add: 'extra_rights', cgroup_parent: 'extra_rights' },
  ...{ devices: 'device', gpus: 'device', device_cgroup_rules: 'device', runtime: 'device' },
  ...{ deploy: 'device', user: 'user', secrets: 'secret_file', configs: 'secret_file' },
  ...{ extends: 'other_file', volumes_from: 'special_volume', working_dir: 'command' },
};
type Fill = (value: unknown) => string;

/** Said of a field that is not known here. */
const OTHER = 'unknown_setting';
/** Fields that share something of the machine when they say so. */
const SHARES = new Set(['network_mode', 'pid', 'ipc', 'uts', 'userns_mode', 'cgroup']);

/** The word for a field; a name that every object has, like `constructor`, is not known either. */
const wordOf = (field: string) => (Object.hasOwn(LEFT_OUT, field) ? LEFT_OUT[field] : OTHER);

function judgeShare(field: string, shared: string, wishes: Wishes): void {
  if (shared === 'host') wishes.refuse(field === 'network_mode' ? 'host_network' : 'privileged');
  else if (field === 'network_mode' && !['bridge', 'default', ''].includes(shared)) {
    wishes.leaveOut('network');
  }
}

/** A part of `deploy` asks for a graphics card or another device; the rest of it is for clusters. */
const asksDevice = (deploy: unknown): boolean =>
  isObject(deploy) && JSON.stringify(deploy).includes('"devices"');

/** A value is filled before it is judged: `"${P:-host}"` is `host`. */
function judgeField(field: string, value: unknown, fill: Fill, wishes: Wishes): void {
  if (SAYS_NOTHING.has(field) || field.startsWith('x-')) return;
  if (field === 'privileged') {
    if (value !== false && fill(value) !== 'false') wishes.refuse('privileged');
  } else if (SHARES.has(field)) judgeShare(field, fill(value), wishes);
  else if (field !== 'deploy' || asksDevice(value)) {
    wishes.leaveOut(wordOf(field));
  }
}

export function judgeFields(service: Json, fill: Fill, wishes: Wishes): void {
  for (const [field, value] of Object.entries(service)) judgeField(field, value, fill, wishes);
}

const TOP_SAYS_NOTHING = new Set(['name', 'version', 'networks', 'volumes']);

/** A network of the file that is the machine's own, by its name or by its kind. */
function hasHostNetwork(networks: unknown, fill: Fill): boolean {
  const isHosts = ([name, network]: [string, unknown]) =>
    isObject(network) &&
    [fill(network.name) || (network.external ? name : ''), fill(network.driver)].includes('host');
  return isObject(networks) && Object.entries(networks).some(isHosts);
}

/** The fields at the top: other files, secrets, and volumes that are a folder of the machine in disguise. */
export function judgeTop(top: Json, fill: Fill, wishes: Wishes): void {
  for (const field of Object.keys(top)) {
    if (TOP_SAYS_NOTHING.has(field) || field.startsWith('x-')) continue;
    if (field === 'include') wishes.leaveOut('other_file');
    else wishes.leaveOut(wordOf(field));
  }
  if (hasHostNetwork(top.networks, fill)) wishes.refuse('host_network');
  const volumes = isObject(top.volumes) ? Object.values(top.volumes) : [];
  const isSpecial = (volume: unknown) =>
    isObject(volume) && (volume.driver_opts !== undefined || volume.driver !== undefined);
  if (volumes.some(isSpecial)) wishes.refuse('host_folder');
}

const SOCKET = /docker\.sock|containerd\.sock|podman\.sock/;
const CLOCK = /^\/etc\/(?:localtime|timezone)$/;
/** Folders of the machine that no app may see, the whole disk first. */
/** Written, not filled: the home of whoever runs the file, and what lies hidden there. */
const HOME =
  /^~|\$\{?(?:HOME|USER|PWD|XDG_)|(?:^|\/)\.(?:ssh|aws|kube|docker|config|gnupg)(?:\/|$)/;
const MACHINE =
  /^(?:\/|~|\/(?:bin|boot|dev|etc|home|lib|lib64|proc|root|run|sbin|sys|usr|var)(?:\/.*)?)$/;

interface Mount {
  /** As the file writes it, before any variable is filled. */
  written: string;
  source: string;
  target: string;
  isReadOnly: boolean;
}

function mountsOf(volumes: unknown, fill: Fill): Mount[] {
  return listOf(volumes).map((volume) => {
    if (isObject(volume)) {
      const isReadOnly = volume.read_only === true;
      const written = textOf(volume.source);
      return { written, source: fill(volume.source), target: fill(volume.target), isReadOnly };
    }
    const [first = '', second, mode = ''] = fill(volume).split(':');
    const isReadOnly = mode.split(',').includes('ro');
    const written = textOf(volume);
    return {
      written,
      source: second === undefined ? '' : first,
      target: second ?? first,
      isReadOnly,
    };
  });
}

/** Whether a folder asks for something of the machine that no app gets; the wish is noted. */
function asksMachine({ written, source, target, isReadOnly }: Mount, wishes: Wishes): boolean {
  if (SOCKET.test(source) || SOCKET.test(target)) wishes.refuse('docker_socket');
  else if (CLOCK.test(source) && isReadOnly) wishes.leaveOut('host_time');
  else if (MACHINE.test(source) || HOME.test(written)) wishes.refuse('host_folder');
  else return false;
  return true;
}

/** The folder in the container that keeps data; undefined with the wish noted for everything else. */
function keptFolder(mount: Mount, wishes: Wishes): string | undefined {
  if (asksMachine(mount, wishes)) return undefined;
  const { source, target, isReadOnly } = mount;
  const isOwn = source === '' || /^[A-Za-z0-9][\w.-]*$/.test(source);
  // A folder beside the file, or a place like /path/to/data: the app gets the folder, and what lies there on the machine it does not get.
  if (isReadOnly || !isOwn) wishes.leaveOut('host_folder');
  const folder = folderOf(target);
  if (!folder) wishes.leaveOut('system_folder');
  return isReadOnly ? undefined : folder;
}

export function keptFolders(volumes: unknown, fill: Fill, wishes: Wishes): string[] {
  const folders = mountsOf(volumes, fill).map((mount) => keptFolder(mount, wishes));
  return [...new Set(folders.filter((folder) => folder !== undefined))];
}
