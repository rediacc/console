/** The forms that anything out of a maker's file has to fit. What does not fit is left out and never cut to fit. */
import type { SampleLeftOut, SampleUnclear } from '@rediacc/shared/app-summary';

/** Text, numbers and yes or no; undefined for a list, a group of fields and nothing at all. */
export const scalarOf = (value: unknown): string | undefined =>
  ['string', 'number', 'boolean'].includes(typeof value) ? String(value) : undefined;

const FOLDER = /^(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)+$/;
/** The system's own places in a container, and the top ones that hold programs. */
const SYSTEM =
  /^\/(?:(?:proc|sys|dev|run|var\/run)(?:\/.*)?|bin|boot|etc|home|lib|lib64|root|sbin|tmp|usr|var)$/;
const MAX_FOLDER = 200;

/** A plain path without steps back; undefined for every other text. */
export function pathOf(text: string): string | undefined {
  const path = text.replace(/(?<=.)\/$/, '');
  return path.length <= MAX_FOLDER && FOLDER.test(path) ? path : undefined;
}
/** Whether a folder in a container can hold data: it is no place of the system. */
export const holdsData = (path: string): boolean => !SYSTEM.test(path);

const MAX_PORT = 65_535;
const PORT =
  /^(?:(?:(?:\d{1,3}(?:\.\d{1,3}){3}|localhost):)?\d{1,5}:)?([1-9]\d{0,4})(?:\/(tcp|udp))?$/;

/** `80/tcp` for `80`, `8080:80` and `127.0.0.1:8080:80`; undefined for a range and for every other text. */
export function portOf(text: string): string | undefined {
  const [, number, kind = 'tcp'] = PORT.exec(text) ?? [];
  return Number(number) <= MAX_PORT ? `${number}/${kind}` : undefined;
}

export const isSettingName = (text: string): boolean => /^[A-Za-z_][A-Za-z0-9_]{0,99}$/.test(text);

const byName = (one: string, other: string): number => one.localeCompare(other, 'en');

/** Collects what the app does not get and what was not understood, each once. */
export class Notes {
  private readonly out = new Set<SampleLeftOut>();
  private readonly not = new Set<SampleUnclear>();
  private readonly shared = new Set<string>();

  leaveOut(what: SampleLeftOut): void {
    this.out.add(what);
  }
  /** A folder of the machine, or storage of another app, by its plain name. */
  shareFolder(name: string): void {
    this.shared.add(name);
  }
  unclear(what: SampleUnclear): void {
    this.not.add(what);
  }
  get leftOut(): SampleLeftOut[] {
    return [...this.out].sort(byName);
  }
  get hostFolders(): string[] {
    return [...this.shared].sort(byName);
  }
  get why(): SampleUnclear[] {
    return [...this.not].sort(byName);
  }
}
