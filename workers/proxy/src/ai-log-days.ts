/**
 * How long an entry of an AI gateway's log matters. The two stand side by side because one eats into the other: what the
 * clean-up deletes, no check of the costs can read any more.
 */

/** The oldest day a company may ask for (ai-costs.ts): its nightly check takes the day before and, when it missed some, the seven before that. */
export const READ_BACK_DAYS = 10;

/** The clean-up deletes what is older (ai-log-cleanup.ts). We promise at most 30 days; the rest is time to repair it. */
export const KEEP_DAYS = 21;

export const DAY_MS = 86_400_000;
