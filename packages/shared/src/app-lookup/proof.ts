/**
 * What can be told of where an image comes from. Only what a stranger cannot make counts: the account of an image, a mark of
 * the registry, and a text in the repository of the project. What an image says about itself is free to write, so it only
 * tells where to look. Nothing here says that a project is the app that a person means.
 */
import { imageOfLine } from './docker-line.js';
import { accountOf, type ImageRef, parseImageRef } from './image-ref.js';

export interface ProjectRepository {
  /** `owner/name` as GitHub answers it. */
  fullName: string;
  /** A copy of somebody else's repository, which is never the origin of an image. */
  isFork: boolean;
  /** The README and the sample files of the repository. */
  texts: readonly string[];
}

export interface OriginEvidence {
  image: ImageRef;
  /** The source that the image names in its label. */
  source?: string;
  repository?: ProjectRepository;
  /** The mark of Docker Hub for the account. */
  isVerifiedPublisher?: boolean;
}

export interface ImageOrigin {
  /** What Docker Hub says of the account: an official image, or a publisher whose name it checked. It tells no project. */
  mark?: 'docker_official' | 'docker_verified';
  /** How image and project are tied: one owner has both, or each of the two names the other. */
  link?: 'same_owner' | 'both_directions';
  /** Why there is no link. */
  why?: 'no_source' | 'other_source' | 'not_named' | 'only_named' | 'fork';
  /** The person has to accept the image by a tick of its own: all but an official one, since a link is a fact and no check. */
  needsOwnYes: boolean;
}

const GITHUB_REPOSITORY = /^https:\/\/github\.com\/([\w.-]{1,100}\/[\w.-]{1,100}?)(?:\.git)?\/?$/;
/** A name of dots alone is a step in a path and no repository. */
const DOTS = /(?:^|\/)\.{1,2}(?:\/|$)/;

/** `owner/name` of a link to a repository on GitHub, and undefined for every other link. */
export function githubRepositoryOf(link: string): string | undefined {
  const name = GITHUB_REPOSITORY.exec(link)?.[1];
  return name && !DOTS.test(name) ? name : undefined;
}

const isSameName = (one: string, other: string): boolean =>
  one.toLowerCase() === other.toLowerCase();

/**
 * The places where a text can only mean an image. `owner/name` alone does not count: it is how a project writes its
 * repository, and the account of that name on Docker Hub can belong to anybody.
 */
const IMAGE_PLACES = [
  /\bimage:\s*["']?([^\s"'#]+)/g,
  /\bhub\.docker\.com\/r\/([\w.-]+\/[\w.-]+)/g,
  /(?<![\w./-])((?:docker\.io|ghcr\.io)\/[\w./-]+)/g,
] as const;
/** Up to the end of the line; a line may go on behind a backslash. */
const LINE = /\bdocker\s+(?:(?:image|container)\s+)?(pull|run|create)\s([^\n`]*)/g;

const MAX_WORD = 300;
/** What a project names beyond that is a list of images and no hint to its own. */
const MAX_IMAGES = 200;

/** `${NAME:-text}` as its text, and a tag or digest that is only a variable as none. */
const withoutVariables = (text: string): string =>
  text.replaceAll(/\$\{\w+:?-([^{}\n]*)\}/g, '$1').replaceAll(/[:@]\$(?:\{\w[^{}\n]*\}|\w+)/g, '');

/** The word without the signs of the sentence around it. */
function bare(word: string): string {
  let end = word.length;
  while (end > 0 && '.,;:)/'.includes(word[end - 1])) end -= 1;
  return word.slice(0, end);
}

function* wordsIn(written: string): Generator<string> {
  const text = withoutVariables(written.replaceAll(/\\[ \t]*\n/g, ' '));
  for (const place of IMAGE_PLACES) for (const hit of text.matchAll(place)) yield hit[1];
  for (const [, command, line] of text.matchAll(LINE)) {
    yield imageOfLine(line, command === 'pull' ? 'pull' : 'run') ?? '';
  }
}

/** The images that a text names where only an image can stand, each once and without its tag. */
function imagesIn(text: string): Map<string, ImageRef> {
  const images = new Map<string, ImageRef>();
  for (const word of wordsIn(text)) {
    if (images.size >= MAX_IMAGES) break;
    const image = word.length > MAX_WORD ? undefined : parseImageRef(bare(word));
    if (image) images.set(keyOf(image), { registry: image.registry, repository: image.repository });
  }
  return images;
}

const keyOf = ({ registry, repository }: ImageRef): string => `${registry} ${repository}`;

export const isSameImage = (one: ImageRef, other: ImageRef): boolean =>
  one.registry === other.registry && one.repository === other.repository;

/** The images that a project names, each once and without its tag. */
export function imagesOfProject({ texts }: ProjectRepository): ImageRef[] {
  const images = new Map(texts.flatMap((text) => [...imagesIn(text)]));
  return [...images.values()].slice(0, MAX_IMAGES);
}

/** Letters and digits alone, so that `AdGuard Home` is `adguardhome`. */
export const plainName = (name: string): string =>
  name.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '');

/**
 * Whether nobody but the maker can have put the image there. An account on Docker Hub is free for whoever comes first, so its
 * name says nothing, and only a publisher whom Docker Hub has checked counts; and that one makes images for others too, so the
 * image has to bear the name of the project.
 */
function isMakers({ image, isVerifiedPublisher }: OriginEvidence, fullName: string): boolean {
  const [owner, name] = fullName.split('/');
  if (image.registry === 'github') return isSameName(accountOf(image), owner);
  const last = plainName(image.repository.split('/').at(-1) ?? '');
  return isVerifiedPublisher === true && last === plainName(name);
}

type Link = Pick<ImageOrigin, 'link' | 'why'>;

function linkTo(evidence: OriginEvidence, repository: ProjectRepository): Link {
  const { image, source } = evidence;
  const { fullName, isFork, texts } = repository;
  if (isFork) return { why: 'fork' };
  const isFromHere = source !== undefined && isSameName(githubRepositoryOf(source) ?? '', fullName);
  if (source !== undefined && !isFromHere) return { why: 'other_source' };
  const isNamed = texts.some((text) => imagesIn(text).has(keyOf(image)));
  if (!isMakers(evidence, fullName)) return { why: missingLink(isFromHere, isNamed) };
  if (isFromHere && isNamed) return { link: 'both_directions' };
  // The owner alone can put an image there, so the image does not have to say it.
  return image.registry === 'github'
    ? { link: 'same_owner' }
    : { why: missingLink(isFromHere, isNamed) };
}

function missingLink(isFromHere: boolean, isNamed: boolean): ImageOrigin['why'] {
  if (!isFromHere) return 'no_source';
  return isNamed ? 'only_named' : 'not_named';
}

function markOf({ image, isVerifiedPublisher }: OriginEvidence): ImageOrigin['mark'] {
  if (image.registry !== 'docker') return undefined;
  if (accountOf(image) === 'library') return 'docker_official';
  return isVerifiedPublisher ? 'docker_verified' : undefined;
}

/** What is known of the origin of one image. A mark never makes a link, and a missing link is told with its reason. */
export function originOf(evidence: OriginEvidence): ImageOrigin {
  const { repository } = evidence;
  const mark = markOf(evidence);
  const tie: Link = repository ? linkTo(evidence, repository) : { why: 'no_source' };
  return {
    ...(mark ? { mark } : {}),
    ...tie,
    needsOwnYes: mark !== 'docker_official',
  };
}
