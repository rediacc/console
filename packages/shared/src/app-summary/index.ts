/**
 * The one summary that a person confirms before an app outside the ready-made list is installed (PLAN-unknown-apps.md UA5).
 * It is built by code from facts, line by line, and no line comes from a model or from a page of a stranger. The page writes
 * the lines in the person's language. A yes belongs to exactly these lines ({@link summaryMark}): the server builds them again
 * from its own facts, so a page that shows less, or a fact that changed in between, makes the yes void.
 */
import type { ImageOrigin } from '../app-lookup/index.js';

/** Who may reach the app once it opens. The widest is a later step of its own with the passkey. */
export type AppAudience = 'nobody' | 'signed_in';

export type SampleLeftOut =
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
  | 'settings'
  | 'special_volume'
  | 'system_folder'
  | 'unknown_setting'
  | 'user';

export interface AppSummaryFacts {
  app: string;
  image: {
    name: string;
    version?: string;
    digest: string;
    origin: ImageOrigin;
    project?: { repository: string; stars: number; createdAt: string; website?: string };
    /** The name of the same app at Docker Hub, which was not looked at. */
    otherPlace?: string;
  };
  /** False when the search for the app was cut short. */
  isSearchComplete: boolean;
  /** The day of the summary, as `2026-12-28`, to tell a young project. */
  today: string;
  /** The maker's sample file: where it was read, `refused` when it asks for the machine itself, `none` when there is none. */
  sample:
    | { state: 'read'; repository: string; file: string; commit: string; isOtherVersion: boolean }
    | { state: 'refused' | 'none' };
  /** What the sample file wanted and does not get, by the fixed words of its reader. */
  leftOut: readonly SampleLeftOut[];
  /** Names of the settings that get a password; never a value. */
  secretNames: readonly string[];
  webPort?: number;
  machine: string;
  repository: string;
  address?: string;
  audience: AppAudience;
  /** The most memory the app may take. */
  memoryGb: number;
  diskGb: number;
  /** Folders of the app that outlast a restart. Empty when the test start saw it write to none. */
  keptFolders: readonly string[];
  /** Programs beside the app: a database, a store for passing data. */
  helpers: readonly ('postgresql' | 'mariadb' | 'redis')[];
  /** Ports beside the web page, as `22000/tcp`; they stay closed. */
  otherPorts: readonly string[];
  licence: 'none' | 'terms' | 'paid' | 'unknown';
  /** The first visitor becomes the administrator. */
  hasOpenSetupPage: boolean;
}

export interface SummaryLine {
  /** The key of the text in the catalog `appSummary`. */
  key: string;
  values?: Record<string, string | number>;
  /** `warn` for what a person must not overlook. */
  tone?: 'warn';
}

export type SummaryPart =
  'image' | 'source' | 'place' | 'may' | 'mayNot' | 'notGiven' | 'keeps' | 'afterwards';
/** What the person accepts by a tick of its own, beside the button. */
export type SummaryTick = 'image' | 'licence';

export interface AppSummary {
  parts: { id: SummaryPart; lines: SummaryLine[] }[];
  ticks: SummaryTick[];
}

const line = (
  key: string,
  values?: SummaryLine['values'],
  tone?: SummaryLine['tone']
): SummaryLine => ({ key, ...(values ? { values } : {}), ...(tone ? { tone } : {}) });

const YOUNG_DAYS = 365;
const FEW_STARS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What speaks for a second look. Neither proves anything, and neither does its absence. */
function doubts({ stars, createdAt }: { stars: number; createdAt: string }, today: string) {
  const days = (Date.parse(today) - Date.parse(createdAt)) / DAY_MS;
  return [
    ...(days < YOUNG_DAYS ? [line('image.young', undefined, 'warn')] : []),
    ...(stars < FEW_STARS ? [line('image.fewStars', undefined, 'warn')] : []),
  ];
}

/** Where the setup comes from. */
function sourceLines({ sample }: AppSummaryFacts): SummaryLine[] {
  if (sample.state !== 'read') return [line(`source.${sample.state}`)];
  const { repository, file, commit, isOtherVersion } = sample;
  return [
    line('source.file', { repository, file, commit: commit.slice(0, 10) }),
    ...(isOtherVersion ? [line('source.otherVersion', undefined, 'warn')] : []),
    line('source.ownSetup'),
  ];
}

/** What the file wanted and does not get, with the plain word that the app may miss it. */
const notGivenLines = ({ leftOut }: AppSummaryFacts): SummaryLine[] =>
  leftOut.length === 0
    ? []
    : [
        ...leftOut.map((what) => line(`notGiven.${what}`)),
        line('notGiven.mayNotWork', undefined, 'warn'),
      ];

function projectLines({ image: { project }, today }: AppSummaryFacts): SummaryLine[] {
  if (!project) return [];
  const { repository, stars, createdAt } = project;
  return [
    line('image.project', { repository }),
    line('image.projectFacts', { stars, createdAt }),
    ...doubts(project, today),
  ];
}

/** What is known of the origin, each as a fact. */
const originLines = ({ image: { origin } }: AppSummaryFacts): SummaryLine[] => {
  const { mark, link } = origin;
  if (!mark && !link) return [line('image.unknown', undefined, 'warn')];
  return [
    ...(mark ? [line(`image.mark.${mark}`)] : []),
    ...(link ? [line(`image.link.${link}`)] : []),
  ];
};

/** The image, its origin, and the plain sentence that nobody has checked it. */
function imageLines(facts: AppSummaryFacts): SummaryLine[] {
  const { name, version = '', digest, origin, otherPlace } = facts.image;
  return [
    line(version === '' ? 'image.name' : 'image.nameAndVersion', { name, version }),
    line(name.startsWith('ghcr.io/') ? 'image.at.github' : 'image.at.docker'),
    line('image.digest', { digest: digest.slice(0, 19) }),
    ...originLines(facts),
    ...projectLines(facts),
    ...(otherPlace ? [line('image.otherPlace', { name: otherPlace })] : []),
    ...(facts.isSearchComplete ? [] : [line('image.searchCut', undefined, 'warn')]),
    ...(origin.needsOwnYes ? [line('image.notChecked', undefined, 'warn')] : []),
  ];
}

/** What every app may do on a machine, whatever it says of itself. */
const mayLines = ({ memoryGb, diskGb, helpers }: AppSummaryFacts): SummaryLine[] => [
  line('may.internet', undefined, 'warn'),
  line('may.network', undefined, 'warn'),
  line('may.memory', { memoryGb }),
  line('may.disk', { diskGb }),
  ...helpers.map((helper) => line(`may.helper.${helper}`)),
];

const mayNotLines = ({ otherPorts }: AppSummaryFacts): SummaryLine[] => [
  line('mayNot.otherApps'),
  line('mayNot.machine'),
  ...(otherPorts.length > 0 ? [line('mayNot.ports', { ports: otherPorts.join(', ') })] : []),
];

function keptLines({ keptFolders }: AppSummaryFacts): SummaryLine[] {
  if (keptFolders.length === 0) return [line('keeps.nothingSeen', undefined, 'warn')];
  return [line('keeps.folders', { folders: keptFolders.join(', ') }), line('keeps.mayBeMore')];
}

const placeLines = ({
  machine,
  repository,
  address,
  audience,
  webPort,
  secretNames,
}: AppSummaryFacts): SummaryLine[] => [
  line('place.machine', { machine, repository }),
  ...(address ? [line('place.address', { address })] : []),
  line(`place.audience.${audience}`),
  ...(webPort ? [line('place.webPort', { port: webPort })] : []),
  ...(secretNames.length > 0 ? [line('place.passwords', { names: secretNames.join(', ') })] : []),
];

const afterLines = ({ hasOpenSetupPage, licence }: AppSummaryFacts): SummaryLine[] => [
  ...(hasOpenSetupPage ? [line('afterwards.setupPage', undefined, 'warn')] : []),
  line('afterwards.signUpNotChecked'),
  line('afterwards.widerIsAnotherStep'),
  ...(licence === 'none' ? [] : [line(`afterwards.licence.${licence}`, undefined, 'warn')]),
  line('afterwards.testIsNoProof'),
];

export function summaryOf(facts: AppSummaryFacts): AppSummary {
  const parts: AppSummary['parts'] = [
    { id: 'image', lines: imageLines(facts) },
    { id: 'source', lines: sourceLines(facts) },
    { id: 'place', lines: placeLines(facts) },
    { id: 'may', lines: mayLines(facts) },
    { id: 'mayNot', lines: mayNotLines(facts) },
    { id: 'notGiven', lines: notGivenLines(facts) },
    { id: 'keeps', lines: keptLines(facts) },
    { id: 'afterwards', lines: afterLines(facts) },
  ];
  return {
    parts: parts.filter(({ lines }) => lines.length > 0),
    ticks: [
      ...(facts.image.origin.needsOwnYes ? (['image'] as const) : []),
      ...(facts.licence === 'none' ? [] : (['licence'] as const)),
    ],
  };
}

/** The mark of one summary: the whole digest of the image and every line. Another fact gives another mark. */
export async function summaryMark(facts: AppSummaryFacts): Promise<string> {
  const said = JSON.stringify([facts.image.digest, summaryOf(facts)]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(said));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** What the person answered, to the summary with this mark. */
export interface SummaryYes {
  mark: string;
  ticked: readonly SummaryTick[];
}

/** Whether every tick is there that the facts ask for. */
export const hasAllTicks = (facts: AppSummaryFacts, ticked: readonly SummaryTick[]): boolean =>
  summaryOf(facts).ticks.every((tick) => ticked.includes(tick));

/** Whether the yes was given to exactly these facts, with every tick they ask for. */
export const mayInstall = async (facts: AppSummaryFacts, yes: SummaryYes): Promise<boolean> =>
  hasAllTicks(facts, yes.ticked) && yes.mark === (await summaryMark(facts));
