/** The tools of a chat turn that put commands to the person, and what brings several changes to one list. */
import type { ToolSet } from 'ai';
import { buildChangeListTool } from '../ai/change-list.js';
import { type AiFormToolContext, buildFormTool } from '../ai/form-tool.js';
import { ListFirst } from '../ai/list-first.js';
import type { ChatToolHost } from './ai-chat-tools.js';
import { currentRunConfig } from './sliced-config.js';

/** The tools that put commands to the person: the form, and the list of changes where the host offers it. */
export function formToolsOf(host: ChatToolHost, net: ListFirst | null): ToolSet {
  const { handle } = host.session;
  const context: AiFormToolContext = {
    principal: handle.principal,
    // Read at each call: a command of this turn can have made what the form names.
    get config() {
      return currentRunConfig(handle.config);
    },
    agentGrant: handle.overrides,
    ...(handle.grantId === '' ? { askForOriginals: true as const } : {}),
    authorize: host.deps.authorize,
    ...(host.facts ? { facts: host.facts } : {}),
    ...(host.knowsAsks ? { knowsAsks: true } : {}),
  };
  return {
    ...buildFormTool(context),
    ...(net ? buildChangeListTool(context, net) : {}),
  };
}

/** The net under a list, where the chat offers one; it needs a page that can show it. */
export const netOf = ({
  offerForm,
  offerList,
  knowsLists,
  session,
}: ChatToolHost): ListFirst | null =>
  offerForm && offerList && knowsLists
    ? new ListFirst(() => currentRunConfig(session.handle.config))
    : null;
