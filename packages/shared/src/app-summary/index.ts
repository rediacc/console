/**
 * The one summary that a person confirms before an app outside the ready-made list is installed (PLAN-unknown-apps.md UA5).
 * It is built by code from facts, line by line, and no line comes from a model or from a page of a stranger. The page writes
 * the lines in the person's language. A yes belongs to exactly these facts ({@link summaryMark}): the server builds them again
 * from its own facts, so a page that shows less, or a fact that changed in between, makes the yes void.
 */
import { type AppSummaryFacts, factsOf } from './facts.js';

export * from './facts.js';

/** Names out of a stranger's file, shown as code and never inside a sentence of ours. */
export interface SummaryNames {
  shown: string[];
  /** How many more there are. */
  more: number;
}

export interface SummaryLine {
  /** The key of the text in the catalog `appSummary`. */
  key: string;
  values?: Record<string, string | number>;
  names?: SummaryNames;
  /** `warn` for what a person must not overlook. */
  tone?: 'warn';
}

export type SummaryPart =
  'image' | 'source' | 'place' | 'may' | 'mayNot' | 'notGiven' | 'keeps' | 'afterwards';
/** What the person accepts by a tick of its own, beside the button. */
export const SUMMARY_TICKS = ['image', 'licence'] as const;
export type SummaryTick = (typeof SUMMARY_TICKS)[number];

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

const MAX_NAMES = 10;
/** A line with names behind it; a long list never pushes a warning away. */
const named = (key: string, names: readonly string[], tone?: SummaryLine['tone']): SummaryLine[] =>
  names.length === 0
    ? []
    : [
        {
          ...line(key, undefined, tone),
          names: { shown: names.slice(0, MAX_NAMES), more: Math.max(0, names.length - MAX_NAMES) },
        },
      ];

/** What speaks for a second look. Neither proves anything, and neither does its absence. */
function doubts({ stars, createdAt }: { stars: number; createdAt: string }, today: string) {
  const days = (Date.parse(today) - Date.parse(createdAt)) / DAY_MS;
  return [
    ...(days < YOUNG_DAYS ? [line('image.young', undefined, 'warn')] : []),
    ...(stars < FEW_STARS ? [line('image.fewStars', undefined, 'warn')] : []),
  ];
}

/** Where the setup comes from. */
function sourceLines({ sample, needsSettings }: AppSummaryFacts): SummaryLine[] {
  if (sample.state === 'unclear') {
    return [
      line('source.unclear', undefined, 'warn'),
      ...sample.why.map((why) => line(`source.why.${why}`)),
    ];
  }
  if (sample.state !== 'read') return [line(`source.${sample.state}`)];
  const { repository, file, commit, isOtherVersion, version } = sample;
  return [
    line('source.file', { repository, commit: commit.slice(0, 10) }),
    ...named('source.fileName', [file]),
    ...(version ? [line('source.fileVersion', { version })] : []),
    ...(isOtherVersion ? [line('source.otherVersion', undefined, 'warn')] : []),
    line('source.ownSetup'),
    ...named('source.needsSettings', needsSettings, 'warn'),
  ];
}

/** What the file wanted and does not get, with the plain word that the app may miss it. */
function notGivenLines({
  leftOut,
  missingDatabase,
  otherPrograms,
}: AppSummaryFacts): SummaryLine[] {
  const lines = [
    ...leftOut.filter((what) => what !== 'other_program').map((what) => line(`notGiven.${what}`)),
    ...named('notGiven.other_program', otherPrograms),
    ...(missingDatabase ? [line(`notGiven.database.${missingDatabase}`)] : []),
  ];
  return lines.length === 0 ? [] : [...lines, line('notGiven.mayNotWork', undefined, 'warn')];
}

function projectLines({ image: { project }, today }: AppSummaryFacts): SummaryLine[] {
  if (!project) return [];
  const { repository, stars, createdAt, newerVersion } = project;
  return [
    line('image.project', { repository }),
    line('image.projectFacts', { stars, createdAt }),
    ...(newerVersion ? [line('image.newerVersion', { newerVersion }, 'warn')] : []),
    ...doubts(project, today),
  ];
}

/** What is known of the origin, each as a fact. A missing link has its reason, whatever mark stands beside it. */
const originLines = ({ image: { origin } }: AppSummaryFacts): SummaryLine[] => {
  const { mark, link, why } = origin;
  const isOfficial = mark === 'docker_official';
  return [
    ...(mark || link ? [] : [line('image.unknown', undefined, 'warn')]),
    ...(mark ? [line(`image.mark.${mark}`)] : []),
    ...(link ? [line(`image.link.${link}`)] : []),
    ...(why && !link && !isOfficial ? [line(`image.why.${why}`, undefined, 'warn')] : []),
  ];
};
/** Everybody but Docker's own official images needs the person's own yes; that is judged here and never told from outside. */
const needsOwnYes = ({ image }: AppSummaryFacts): boolean =>
  image.origin.mark !== 'docker_official';

/** The image, its origin, and the plain sentence that nobody has checked it. */
function imageLines(facts: AppSummaryFacts): SummaryLine[] {
  const { name, version = '', digest, otherPlace } = facts.image;
  return [
    line(version === '' ? 'image.name' : 'image.nameAndVersion', { name, version }),
    line(name.startsWith('ghcr.io/') ? 'image.at.github' : 'image.at.docker'),
    line('image.digest', { digest: digest.slice(0, 19) }),
    ...originLines(facts),
    ...projectLines(facts),
    ...(otherPlace ? [line('image.otherPlace', { name: otherPlace })] : []),
    ...(facts.isSearchComplete ? [] : [line('image.searchCut', undefined, 'warn')]),
    ...(facts.hasMoreProjects ? [line('image.moreProjects')] : []),
    ...(needsOwnYes(facts) ? [line('image.notChecked', undefined, 'warn')] : []),
  ];
}

/** What every app may do on a machine, whatever it says of itself. True of all of them, so it bears no sign of a warning. */
const mayLines = ({ memoryGb, diskGb, helpers }: AppSummaryFacts): SummaryLine[] => [
  line('may.internet'),
  line('may.network'),
  line('may.memory', { memoryGb }),
  line('may.disk', { diskGb }),
  ...helpers.map((helper) => line(`may.helper.${helper}`)),
];

const mayNotLines = ({ otherPorts }: AppSummaryFacts): SummaryLine[] => [
  line('mayNot.otherApps'),
  line('mayNot.machine'),
  ...named('mayNot.ports', otherPorts),
];

function keptLines({ keptFolders, testedAt }: AppSummaryFacts): SummaryLine[] {
  if (keptFolders.length > 0)
    return [...named('keeps.folders', keptFolders), line('keeps.mayBeMore')];
  return [line(testedAt ? 'keeps.nothingSeen' : 'keeps.unknown', undefined, 'warn')];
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
  ...named('place.passwords', secretNames),
];

const afterLines = ({ hasOpenSetupPage, licence, testedAt }: AppSummaryFacts): SummaryLine[] => [
  ...(hasOpenSetupPage ? [line('afterwards.setupPage', undefined, 'warn')] : []),
  line('afterwards.signUpNotChecked'),
  line('afterwards.widerIsAnotherStep'),
  ...(licence === 'none' ? [] : [line(`afterwards.licence.${licence}`, undefined, 'warn')]),
  line('afterwards.noUpdates', undefined, 'warn'),
  testedAt
    ? line('afterwards.testIsNoProof', { testedAt })
    : line('afterwards.notTested', undefined, 'warn'),
];

/** The summary of `given`; a SummaryFactError when one fact has no valid form. */
export function summaryOf(given: AppSummaryFacts): AppSummary {
  const facts = factsOf(given);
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
      ...(needsOwnYes(facts) ? (['image'] as const) : []),
      ...(facts.licence === 'none' ? [] : (['licence'] as const)),
    ],
  };
}

/** The mark of one summary, over all of its facts and not only the lines: another fact gives another mark. */
export async function summaryMark(facts: AppSummaryFacts): Promise<string> {
  const said = new TextEncoder().encode(JSON.stringify(factsOf(facts)));
  const hash = await crypto.subtle.digest('SHA-256', said);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Whether every tick is there that the facts ask for. A mark or a tick alone is no yes: the account server keeps that. */
export const hasAllTicks = (facts: AppSummaryFacts, ticked: readonly SummaryTick[]): boolean =>
  summaryOf(facts).ticks.every((tick) => ticked.includes(tick));
