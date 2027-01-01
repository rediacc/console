/**
 * "Who will use this app?" on the form of an install (AN19 of agent/plans/PLAN-apps-on-the-internet.md): one question
 * in plain answers, the app's own proposal first. It is chosen already unless it is "everybody": that a person chooses
 * themselves on the card, neither the app nor the model for them. The state behind an answer is worked out here, so neither
 * the person nor the model has to know the words of the router.
 */
import { ANSWER_PREFIX, type FormAsk } from '@rediacc/shared/ai/form-asks';
import type { ExposureState } from '@rediacc/shared/exposure';

/** What the package of an app says about its reach. */
export interface AppReach {
  proposes: ExposureState;
  /** What does not work when a login stands in front of this app. */
  breaks?: readonly Breakable[];
}

type Breakable = 'phone apps' | 'git' | 'webhooks';

/** The id of the question; no question of an app may have it. */
export const REACH_ID = 'reach';
/** The field of a form that holds its answer. */
export const REACH_FIELD = `${ANSWER_PREFIX}${REACH_ID}`;

const ANSWERS: Readonly<Record<ExposureState, string>> = {
  login: 'Me and people I know, after they sign in',
  public: 'Everybody on the internet',
  private: 'Only people in my own network or VPN',
  closed: 'Nobody yet',
};

/** Without a word of the app: behind a login, never open. */
const DEFAULT_REACH: AppReach = { proposes: 'login' };

/** One sentence for each, so that the page finds the translation of every one (private/account, lib/ai/app-texts.ts). */
const BREAKS: Readonly<Record<Breakable, string>> = {
  'phone apps': 'Phone apps do not work with a sign-in.',
  git: 'Git does not work with a sign-in.',
  webhooks: 'Messages from other services do not arrive with a sign-in.',
};

/** Until a command changes who reaches an app (AN15 of agent/plans/PLAN-apps-on-the-internet.md), which takes this out. */
const STARTS_CLOSED =
  'At first nobody can reach the app. For now it can only be opened to everybody on the internet, in a second step.';

/** The question for one app. */
export function reachAsk({ proposes, breaks = [] }: AppReach = DEFAULT_REACH): FormAsk {
  const states = Object.keys(ANSWERS) as ExposureState[];
  const ordered = [proposes, ...states.filter((state) => state !== proposes)];
  return {
    id: REACH_ID,
    label: 'Who will use this app?',
    hints: [STARTS_CLOSED, ...breaks.map((one) => BREAKS[one])],
    choices: ordered.map((state) => ANSWERS[state]),
    ...(proposes === 'public' ? {} : { default: ANSWERS[proposes] }),
  };
}

/** Said to a model that wrote "everybody" into a form itself. */
export const PUBLIC_IS_THEIRS =
  'leave out who will use the app: only the person opens it to everybody, by their own choice on the form';

/** The state an answer means; undefined for a text that is none of the answers. */
export const reachOfAnswer = (answer: string): ExposureState | undefined =>
  (Object.keys(ANSWERS) as ExposureState[]).find((state) => ANSWERS[state] === answer);
