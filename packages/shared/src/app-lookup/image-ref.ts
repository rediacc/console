/** The name of an image in one of the two registries that a lookup reads. */

export interface ImageRef {
  registry: 'docker' | 'github';
  /** Account and image, `library/` in front of an official one. */
  repository: string;
  tag?: string;
  digest?: string;
}

const NAME = /^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*$/;
const TAG = /^\w[\w.-]{0,127}$/;
const DIGEST = /^sha256:[a-f0-9]{64}$/;
const MAX_LENGTH = 300;

/** A first part with a dot, a port or the word localhost is a host. */
const isHost = (part: string): boolean => /[.:]/.test(part) || part === 'localhost';

function placeOf(name: string): Pick<ImageRef, 'registry' | 'repository'> | undefined {
  const parts = name.split('/');
  const host = parts.length > 1 && isHost(parts[0]) ? parts.shift() : 'docker.io';
  if (!parts.every((part) => NAME.test(part))) return undefined;
  if (host === 'ghcr.io') {
    return parts.length > 1 ? { registry: 'github', repository: parts.join('/') } : undefined;
  }
  if (host !== 'docker.io' && host !== 'index.docker.io') return undefined;
  if (parts.length > 2) return undefined;
  return {
    registry: 'docker',
    repository: parts.length === 1 ? `library/${parts[0]}` : parts.join('/'),
  };
}

/** The digest behind the `@`; an empty text for none, undefined for what is no digest. */
function digestOf(parts: readonly string[]): string | undefined {
  if (parts.length === 0) return '';
  return parts.length === 1 && DIGEST.test(parts[0]) ? parts[0] : undefined;
}

/** `text` as an image; undefined for another registry and for what is no name of an image. */
export function parseImageRef(text: string): ImageRef | undefined {
  if (text.length > MAX_LENGTH) return undefined;
  const [named, ...behind] = text.split('@');
  const digest = digestOf(behind);
  const colon = named.lastIndexOf(':');
  const end = colon > named.lastIndexOf('/') ? colon : named.length;
  const tag = named.slice(end + 1);
  if (digest === undefined || (end < named.length && !TAG.test(tag))) return undefined;
  const place = placeOf(named.slice(0, end));
  return place && { ...place, ...(tag ? { tag } : {}), ...(digest ? { digest } : {}) };
}

/** The account that alone can push the image. */
export const accountOf = ({ repository }: ImageRef): string => repository.split('/')[0];
