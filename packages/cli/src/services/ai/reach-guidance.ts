/**
 * "Who will use this app?" on the form of an install (AN19 of agent/plans/PLAN-apps-on-the-internet.md): one question
 * in plain answers, the app's own proposal first. It is chosen already unless it is "everybody": that a person chooses
 * themselves on the card, neither the app nor the model for them. The state behind an answer is worked out here, so neither
 * the person nor the model has to know the words of the router.
 */
import { ANSWER_PREFIX } from '@rediacc/shared/ai/form-asks';
import type { BlueprintAsk } from '@rediacc/shared/blueprint';

/** Who can reach an address, as the install takes it (`--reach`). */
export type ReachState = 'login' | 'public' | 'private' | 'closed';

/** What the package of an app says about its reach. */
export interface AppReach {
  proposes: ReachState;
  /** What does not work when a login stands in front of this app. */
  breaks?: readonly ('phone apps' | 'git' | 'webhooks')[];
}

/** The id of the question; no question of an app may have it. */
export const REACH_ID = 'reach';
/** The field of a form that holds its answer. */
export const REACH_FIELD = `${ANSWER_PREFIX}${REACH_ID}`;

const ANSWERS: Readonly<Record<ReachState, string>> = {
  login: 'Me and people I know, after they sign in',
  public: 'Everybody on the internet',
  private: 'Only people in my own network or VPN',
  closed: 'Nobody yet',
};

/** Without a word of the app: behind a login, never open. */
const DEFAULT_REACH: AppReach = { proposes: 'login' };

const listed = (words: readonly string[]): string =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

/** The question for one app. */
export function reachAsk({ proposes, breaks = [] }: AppReach = DEFAULT_REACH): BlueprintAsk {
  const states = Object.keys(ANSWERS) as ReachState[];
  const ordered = [proposes, ...states.filter((state) => state !== proposes)];
  const [first = '', ...rest] = listed(breaks);
  const warning =
    breaks.length > 0 ? ` ${first.toUpperCase()}${rest.join('')} do not work with a sign-in.` : '';
  return {
    id: REACH_ID,
    label: `Who will use this app?${warning}`,
    choices: ordered.map((state) => ANSWERS[state]),
    ...(proposes === 'public' ? {} : { default: ANSWERS[proposes] }),
  };
}

/** Said to a model that wrote "everybody" into a form itself. */
export const PUBLIC_IS_THEIRS =
  'leave out who will use the app: only the person opens it to everybody, by their own choice on the form';

/** The state an answer means; undefined for a text that is none of the answers. */
export const reachOfAnswer = (answer: string): ReachState | undefined =>
  (Object.keys(ANSWERS) as ReachState[]).find((state) => ANSWERS[state] === answer);
