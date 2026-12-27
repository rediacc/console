/**
 * Whether an image is the one of the project it says it comes from. Only what a stranger cannot make counts: the account
 * of an image, a mark of the registry, and a text in the repository of the project. What an image says about itself is
 * free to write, so it only tells where to look.
 */
import { accountOf, type ImageRef, parseImageRef } from './image-ref.js';

export interface ProjectRepository {
  /** `owner/name` as GitHub answers it, so a renamed repository has its new name. */
  fullName: string;
  /** The README and the sample files of the repository. */
  texts: readonly string[];
}

export interface MakerEvidence {
  image: ImageRef;
  /** The source that the image names in its label. */
  source?: string;
  repository?: ProjectRepository;
  /** The mark of Docker Hub for the account. */
  isVerifiedPublisher?: boolean;
}

export type MakerProof =
  | {
      isProven: true;
      by: 'docker_official' | 'docker_verified' | 'same_owner' | 'named_by_project';
    }
  | { isProven: false; why: 'no_source' | 'other_source' | 'not_named_by_project' };

const GITHUB_REPOSITORY = /^https:\/\/github\.com\/([\w.-]{1,100}\/[\w.-]{1,100}?)(?:\.git)?\/?$/;

/** `owner/name` of a link to a repository on GitHub, and undefined for every other link. */
export const githubRepositoryOf = (link: string): string | undefined =>
  GITHUB_REPOSITORY.exec(link)?.[1];

const isSameName = (one: string, other: string): boolean =>
  one.toLowerCase() === other.toLowerCase();

/**
 * The places where a text can only mean an image. `owner/name` alone does not count: it is how a project writes its
 * repository, and the account of that name on Docker Hub can belong to anybody.
 */
const IMAGE_PLACES = [
  /\bimage:\s*["']?([^\s"'#]+)/g,
  /\bdocker(?:\s+image)?\s+pull\s+(?:-\S+\s+)*([^\s`"']+)/g,
  /\bhub\.docker\.com\/r\/([\w.-]+\/[\w.-]+)/g,
  /(?<![\w./-])((?:docker\.io|ghcr\.io)\/[\w./-]+)/g,
] as const;
const RUN = /\bdocker\s+(?:container\s+)?(?:run|create)\s([^`]*?)(?:`|$|\n(?!\s))/g;

/** The command after the image can hold more names, so only the first word that is an image counts. */
function imageOfRun(words: string): string | undefined {
  const all = words.replaceAll(/\\\s*\n/g, ' ').split(/\s+/);
  return all.find((word, at) => {
    const isValue = at > 0 && /^--?[\w-]+$/.test(all[at - 1]);
    return !word.startsWith('-') && !isValue && word.includes('/') && parseImageRef(word);
  });
}

/** `${NAME:-text}` as its text, and a tag or digest that is only a variable as none. */
const withoutVariables = (text: string): string =>
  text.replaceAll(/\$\{\w+:?-([^{}\n]*)\}/g, '$1').replaceAll(/[:@]\$(?:\{\w+[^{}\n]*\}|\w+)/g, '');

/** The images that a text names where only an image can stand. */
function imagesIn(written: string): ImageRef[] {
  const text = withoutVariables(written);
  const named = IMAGE_PLACES.flatMap((place) => [...text.matchAll(place)].map((hit) => hit[1]));
  const run = [...text.matchAll(RUN)].map((hit) => imageOfRun(hit[1]) ?? '');
  return [...named, ...run]
    .map((word) => parseImageRef(word.replace(/[.,;:)/]+$/, '')))
    .filter((image) => image !== undefined);
}

export const isSameImage = (one: ImageRef, other: ImageRef): boolean =>
  one.registry === other.registry && one.repository === other.repository;

const namesImage = (text: string, image: ImageRef): boolean =>
  imagesIn(text).some((named) => isSameImage(named, image));

/** The images that a project names, each once and without its tag. */
export function imagesOfProject({ texts }: ProjectRepository): ImageRef[] {
  const images = texts
    .flatMap(imagesIn)
    .map(({ registry, repository }): ImageRef => ({ registry, repository }));
  return images.filter((image, at) => images.findIndex((one) => isSameImage(one, image)) === at);
}

function markOfDockerHub({ image, isVerifiedPublisher }: MakerEvidence): MakerProof | undefined {
  if (image.registry !== 'docker') return undefined;
  if (accountOf(image) === 'library') return { isProven: true, by: 'docker_official' };
  return isVerifiedPublisher ? { isProven: true, by: 'docker_verified' } : undefined;
}

function linkToProject({ image, source, repository }: MakerEvidence): MakerProof {
  if (!repository) return { isProven: false, why: 'no_source' };
  const isFromHere =
    source !== undefined && isSameName(githubRepositoryOf(source) ?? '', repository.fullName);
  if (source !== undefined && !isFromHere) return { isProven: false, why: 'other_source' };
  const [owner] = repository.fullName.split('/');
  // Nobody but the owner can put an image there, so the image does not have to say it.
  if (image.registry === 'github' && isSameName(accountOf(image), owner)) {
    return { isProven: true, by: 'same_owner' };
  }
  // A project names images of others too. Only the image itself says that it is the one built here.
  if (!isFromHere) return { isProven: false, why: 'no_source' };
  return repository.texts.some((text) => namesImage(text, image))
    ? { isProven: true, by: 'named_by_project' }
    : { isProven: false, why: 'not_named_by_project' };
}

/** Judges one image. Everything that is not proven is said to be so, with the reason. */
export const proveMaker = (evidence: MakerEvidence): MakerProof =>
  markOfDockerHub(evidence) ?? linkToProject(evidence);
