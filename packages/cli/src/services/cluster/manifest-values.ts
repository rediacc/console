/**
 * The values of a command that stand in a manifest. Each is one plain word or a whole number of its kind.
 */
import { stringify } from 'yaml';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';

const LABEL = '[a-z0-9](?:[-a-z0-9]*[a-z0-9])?';

const WORDS = {
  /** An image: registry, path, tag and digest. */
  image: { flag: '--image', is: /^[a-zA-Z0-9](?:[\w.:/@-]*[a-zA-Z0-9])?$/, max: 512 },
  /** The name of a volume claim, which is a folder on the node as well. */
  pvc: { flag: '--pvc', is: new RegExp(`^${LABEL}(?:\\.${LABEL})*$`), max: 253 },
  /** The name of a Service; without the flag it is the key of the repository, which has a colon for a fork. */
  service: { flag: '--service', is: /^[a-zA-Z0-9](?:[\w.:-]*[a-zA-Z0-9])?$/, max: 253 },
  /** The value of the label `app`; the key of the repository without the flag, as above. */
  primaryApp: { flag: '--primary-app', is: /^[a-zA-Z0-9](?:[\w.:-]*[a-zA-Z0-9])?$/, max: 253 },
} as const;

const NUMBERS = {
  port: { flag: '--port', max: 65535 },
  replicas: { flag: '--replicas', max: 1000 },
} as const;

type ManifestValues = Partial<
  Record<keyof typeof WORDS, string> & Record<keyof typeof NUMBERS, number>
>;

function refuse(flag: string, value: unknown): never {
  throw new ValidationError(
    t('errors.cluster.manifestValue', { flag, value: JSON.stringify(value) })
  );
}

const isWord = (key: keyof typeof WORDS, value: string) =>
  value.length <= WORDS[key].max && WORDS[key].is.test(value);

const isCount = (key: keyof typeof NUMBERS, value: number) =>
  Number.isInteger(value) && value >= 1 && value <= NUMBERS[key].max;

/** @throws ValidationError naming the flag whose value is not a plain word or a whole number of its kind */
export function assertManifestValues(values: ManifestValues): void {
  for (const key of ['image', 'pvc', 'service', 'primaryApp'] as const) {
    const value = values[key];
    if (value !== undefined && !isWord(key, value)) refuse(WORDS[key].flag, value);
  }
  for (const key of ['port', 'replicas'] as const) {
    const value = values[key];
    if (value !== undefined && !isCount(key, value)) refuse(NUMBERS[key].flag, value);
  }
}

/** The objects as one manifest. Kubernetes reads YAML 1.1, where a bare `on` is no text. */
export function manifestText(objects: object[]): string {
  return objects.map((o) => stringify(o, { version: '1.1', lineWidth: 0 })).join('---\n');
}
