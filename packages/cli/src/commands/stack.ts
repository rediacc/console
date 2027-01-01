/**
 * `rdc stack propose <repo-ref>` (PLAN-ai-security-fixes-mobile Design D2-D3, box SL2): reads the repository's running
 * containers (image, processes, installed packages) through the read-only container calls and proposes the stack
 * labels the evidence supports, one evidence line each. No model is called and nothing is stored: the user approves,
 * edits or rejects each label in the portal, where labels are saved.
 */
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import type { ContainerRuntime } from '../services/advisory/probe-engine.js';
import {
  collectStackEvidence,
  proposeFromEvidence,
  type StackProposalResult,
} from '../services/ai/fix-stack-propose.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { getOutputFormat, handleError } from '../utils/errors.js';

export interface StackProposeDeps {
  runtime: (ref: string) => Promise<{ repo: string; runtime: ContainerRuntime }>;
}

async function defaultDeps(): Promise<StackProposeDeps> {
  const { repoRuntime } = await import('../services/advisory/runtime.js');
  return { runtime: repoRuntime };
}

function printProposal(result: StackProposalResult): void {
  if (getOutputFormat() === 'json') {
    outputService.print(result, 'json');
    return;
  }
  if (result.proposals.length === 0) {
    outputService.print(t('stack.proposeNone', { repo: result.repo }));
  } else {
    outputService.print(
      result.proposals.map((p) => ({
        label: p.component,
        evidence: p.evidence.line,
      })),
      'table'
    );
  }
  if (result.ignoredMentions.length > 0) {
    outputService.info(t('stack.proposeIgnored', { labels: result.ignoredMentions.join(', ') }));
  }
  for (const container of result.unreadable) {
    outputService.warn(t('stack.proposeUnreadable', { container }));
  }
  outputService.info(result.explanation);
}

export async function runStackPropose(ref: string, deps?: StackProposeDeps): Promise<void> {
  const { repo, runtime } = await (deps ?? (await defaultDeps())).runtime(ref);
  const result = proposeFromEvidence(repo, await collectStackEvidence(runtime));
  // A container that could not be read leaves the proposal partial.
  if (result.unreadable.length > 0) setExitCode(1);
  printProposal(result);
}

export function registerStackCommand(program: Command): void {
  const stack = program
    .command('stack')
    .summary(t('commands.stack.descriptionShort'))
    .description(t('commands.stack.description'));

  stack
    .command('propose')
    .summary(t('commands.stack.propose.descriptionShort'))
    .description(t('commands.stack.propose.description'))
    .argument('<repo-ref>', t('commands.stack.propose.repoRefArgument'))
    .action(async (ref: string) => {
      try {
        await runStackPropose(ref);
      } catch (error) {
        handleError(error);
      }
    });
}
