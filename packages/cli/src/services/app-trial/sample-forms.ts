/** The forms that anything out of a maker's file has to fit. What does not fit is left out and never cut to fit. */

/** Text and numbers alone; every other value of a parsed file is an empty text. */
export const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const FOLDER = /^(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)+$/;
/** The system's own places in a container, and the top ones that hold programs. */
const SYSTEM =
  /^\/(?:(?:proc|sys|dev|run|var\/run)(?:\/.*)?|bin|boot|etc|home|lib|lib64|root|sbin|tmp|usr|var)$/;
const MAX_FOLDER = 200;

/** A folder in a container that can hold data: a plain path without steps back, and no place of the system. */
export function folderOf(text: string): string | undefined {
  const folder = text.replace(/(?<=.)\/$/, '');
  const isPlain = folder.length <= MAX_FOLDER && FOLDER.test(folder);
  return isPlain && !SYSTEM.test(folder) ? folder : undefined;
}

const PORT = /^([1-9]\d{0,4})(?:\/(tcp|udp))?$/;
const MAX_PORT = 65_535;

/** `80/tcp` for `80`; undefined for a range and for every other text. */
export function portOf(text: string, protocol = 'tcp'): string | undefined {
  const [, number, own] = PORT.exec(text) ?? [];
  const kind = own ?? protocol;
  const isPort = Number(number) <= MAX_PORT && (kind === 'tcp' || kind === 'udp');
  return isPort ? `${number}/${kind}` : undefined;
}

export const isSettingName = (text: string): boolean => /^[A-Za-z_][A-Za-z0-9_]{0,99}$/.test(text);

/** What a file asks for and does not get. Only these words come out, never a word of the file. */
export type LeftOutWhat =
  | 'command'
  | 'device'
  | 'extra_rights'
  | 'host_folder'
  | 'host_time'
  | 'network'
  | 'other_file'
  | 'other_program'
  | 'port'
  | 'secret_file'
  | 'special_volume'
  | 'system_folder'
  | 'unknown_setting'
  | 'user';
/** What ends the reading of a file: a program that asks for it is not the one to set up from this file. */
export type RefusedWhat =
  'docker_socket' | 'host_folder' | 'host_network' | 'privileged' | 'unknown_option';

/** Collects what is left out, each once, and what refuses the file. */
export class Wishes {
  private readonly out = new Set<LeftOutWhat>();
  private readonly no = new Set<RefusedWhat>();

  leaveOut(what: LeftOutWhat): void {
    this.out.add(what);
  }
  refuse(what: RefusedWhat): void {
    this.no.add(what);
  }
  get leftOut(): LeftOutWhat[] {
    return [...this.out].sort((one, other) => one.localeCompare(other, 'en'));
  }
  get refused(): RefusedWhat[] {
    return [...this.no].sort((one, other) => one.localeCompare(other, 'en'));
  }
}
