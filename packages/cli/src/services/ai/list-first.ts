/**
 * What brings a model to the checked list (change-list.ts) before the first of several changes runs. Each tool that changes
 * something asks whether the request needs further ones: in the experiment of 2026-12-28 words in the prompt alone hardly
 * ever did it, and this question nearly always. Under it lies a net: once a change ran in a turn, the next one goes through
 * a list. What a list refuses, a delete for example, is asked for on a card of its own: it needs no list, and only waits
 * for one that is still owed.
 */
import { isPreviewRun } from '@rediacc/shared/auth';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { McpToolEntry } from '@rediacc/shared/mcp/registry';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import { ACCOUNT_ASKS_PASSKEY } from '../../config/command-safety.js';
import { deletesWhole } from './approval-card.js';
import { CHANGE_LIST_TOOL, hasOwnCard } from './change-list.js';
import { changesState } from './guards/ledger.js';
import { requestOf } from './tools/request.js';
import type { AiToolResult, AiToolSpec } from './tools/types.js';

/** The question on each changing tool. */
export const MORE_FIELD = 'more_changes';

/** The code of a change that has to go through a list. */
export const AI_LIST_FIRST = 'AI_LIST_FIRST';

/** Whether a list can hold calls of a tool: it changes something, and is no delete or the like, whatever its input. */
function canBeListed({ command }: Pick<AiToolSpec, 'command'>): boolean {
  const entry = getCommand(command);
  if (!entry || !changesState({ entry }) || ACCOUNT_ASKS_PASSKEY.has(command)) return false;
  return !deletesWhole({ entry, command: { pathKey: command, params: {}, positionals: {} } });
}

/** The input of a tool with the question in front, where a list can hold its calls. */
export function askingForMore(
  tool: Pick<AiToolSpec, 'command'>,
  schema: McpToolEntry['inputSchema']
): McpToolEntry['inputSchema'] {
  if (!canBeListed(tool)) return schema;
  const question = {
    type: 'boolean',
    description: `true when the request needs any other changing command besides this one, now or later, a delete not counted; then nothing runs, and ${CHANGE_LIST_TOOL} comes first`,
  };
  const { properties = {}, required = [] } = schema as { properties?: object; required?: string[] };
  return {
    ...schema,
    properties: { [MORE_FIELD]: question, ...properties },
    required: [MORE_FIELD, ...required],
  };
}

/** A call's input without the question, which no command has. */
export const withoutMore = (input: Record<string, unknown>): Record<string, unknown> =>
  MORE_FIELD in input ? omitKey(input, MORE_FIELD) : input;

const refused = (reason: string): AiToolResult => ({
  status: 'refused',
  code: AI_LIST_FIRST,
  reason: `Nothing ran. ${reason}`,
});

/** Says what comes first, with this step as the list takes it, so that nothing of it is lost on the way. */
const listFirst = (tool: string, input: Record<string, unknown>): AiToolResult =>
  refused(
    `Several changes are checked and shown to the user as one list before the first one runs. Call ${CHANGE_LIST_TOOL} now, before any word to the user, with every change that is still to come, in order, this one included: ${JSON.stringify({ tool, input })}`
  );

/** For a call with a card of its own, such as a delete: what was asked for before it has not run yet. */
const afterTheList = (tool: string): AiToolResult =>
  refused(
    `An earlier change of this request still waits for its list, and ${tool} may come only after it. Call ${CHANGE_LIST_TOOL} now with that change, and ${tool} itself once the list has run.`
  );

/** The net of one turn. */
export class ListFirst {
  private changes = 0;
  /** The tools that were sent to a list since the last one was shown: until then nothing else may change anything. */
  private readonly owed = new Set<string>();
  /** The tools a list was sent back for already; a second one without them is what the model means. */
  private readonly askedFor = new Set<string>();

  constructor(private readonly configNow: () => RdcConfig) {}

  /** Runs a call, or answers that a list comes first. A call that was refused or failed is no first change: the next one is. */
  async run(
    tool: AiToolSpec,
    input: Record<string, unknown>,
    work: () => Promise<AiToolResult>
  ): Promise<AiToolResult> {
    const own = withoutMore(input);
    if (!this.isListed(tool, own)) {
      return this.owed.size > 0 && this.isChange(tool, own)
        ? afterTheList(tool.name)
        : await work();
    }
    if (this.changes > 0 || input[MORE_FIELD] === true) {
      this.owed.add(tool.name);
      return listFirst(tool.name, own);
    }
    const result = await work();
    if (result.status !== 'refused' && result.status !== 'failed') this.changes += 1;
    return result;
  }

  /** A list was shown, so what follows it may be asked for. */
  shown(): void {
    this.owed.clear();
  }

  /** The tools whose call was held back for this list and that are not on it: a backup must not get lost on the way. */
  lost(steps: readonly { tool: string }[]): string[] {
    const missing = [...this.owed].filter(
      (name) => !this.askedFor.has(name) && steps.every(({ tool }) => tool !== name)
    );
    for (const name of missing) this.askedFor.add(name);
    return missing;
  }

  private isChange(tool: AiToolSpec, input: Record<string, unknown>): boolean {
    const entry = getCommand(tool.command);
    if (!entry || !changesState({ entry })) return false;
    return !isPreviewRun(entry, requestOf(tool, entry, input).params);
  }

  private isListed(tool: AiToolSpec, input: Record<string, unknown>): boolean {
    const entry = getCommand(tool.command);
    if (!entry || !canBeListed(tool) || !this.isChange(tool, input)) return false;
    const { params, positionals } = requestOf(tool, entry, input);
    return !hasOwnCard(this.configNow(), { pathKey: entry.pathKey, params, positionals });
  }
}
