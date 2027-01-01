/**
 * The serve chat's half of the bug-report offer (AF4 of agent/plans/PLAN-console-ai-feedback.md):
 * the `feedback` host `runAiTurn` takes. A chat tool call never opens a row in the run index, so
 * the run the offer reads is the turn's own record of the call (its contract path, exit and error
 * code and the end of what it printed), kept by `ToolRunLog` and never the conversation. The
 * origin rule, the classify-only call for the ambiguous case and the drafting call run in
 * `services/ai/feedback-offer.ts` on the conversation's own model.
 *
 * The draft holds no secret, and it does name machines and apps: a report about a failure is of little use without them.
 * It goes to the person whose machines they are, who reads it, can change it and alone decides whether it is sent.
 */

import { isRediaccProfile, type Profile } from '@rediacc/shared/ai';
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import type { LanguageModel } from 'ai';
import { VERSION } from '../../version.js';
import {
  type FeedbackOfferDeps,
  runFeedbackClassify,
  runFeedbackDraft,
} from '../ai/feedback-offer.js';
import type { FenceRedactor } from '../ai/untrusted.js';
import { type ToolRunLog, toolRequestId } from './ai-chat-tools.js';

/** The two switches the chat request carries; absent means on. */
interface FeedbackOfferFlags {
  readonly offerBugReports?: boolean | undefined;
  readonly offersOff?: boolean | undefined;
}

/** What `runAiTurn` takes as `feedback`. */
export interface ChatFeedbackHost {
  deps: FeedbackOfferDeps;
  runIdOf: (toolCallId: string) => string;
}

export function chatFeedbackHost(input: {
  conversationId: string;
  flags: FeedbackOfferFlags | undefined;
  runLog: ToolRunLog;
  model: LanguageModel;
  profile: Profile;
  abortSignal: AbortSignal;
  redactor: FenceRedactor;
}): ChatFeedbackHost {
  const { conversationId, flags, runLog, model, profile, abortSignal, redactor } = input;
  const options = { model, abortSignal };
  return {
    runIdOf: (toolCallId) => toolRequestId(conversationId, toolCallId),
    deps: {
      errorCodes: CLI_CONTRACT.errorCodes,
      settings: {
        ...(flags?.offerBugReports === undefined ? {} : { offerBugReports: flags.offerBugReports }),
        ...(flags?.offersOff === undefined ? {} : { offersOff: flags.offersOff }),
        // Deciding on an offer asks the model, and on the Rediacc tier the org would pay for a check that serves us.
        ...(isRediaccProfile(profile) ? { offersOff: true } : {}),
      },
      env: { cliVersion: VERSION, os: process.platform, arch: process.arch },
      loadRun: (runId) => {
        const run = runLog.read(runId);
        return Promise.resolve(
          run
            ? {
                runId,
                pathKey: run.pathKey,
                state: run.state,
                exitCode: run.exitCode,
                ...(run.errorCode ? { errorCode: run.errorCode } : {}),
                sealedTail: run.tail,
              }
            : undefined
        );
      },
      // The log holds the tail in the clear, so there is nothing to open.
      openTail: (tail) => Promise.resolve(tail),
      classify: (record) => runFeedbackClassify(profile, record, options),
      draft: (record) => runFeedbackDraft(profile, record, options),
      judged: new Set(),
      redactor,
    },
  };
}
