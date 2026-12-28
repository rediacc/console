/**
 * The prompt guidance of the `ask_form` tool (AF7 of agent/plans/PLAN-ai-ask-form.md, D9): the system
 * prompt rule and the tool description. The text lives here so loop.ts and ui-tools.ts carry only a
 * reference to it.
 */

/** The system prompt's rule for the form card; `ask_user` keeps the choices between options. */
export const ASK_FORM_RULE =
  'To set something up (a machine, a sized repository), call ask_form once with every command needed, prefilled from the conversation, not question by question. Never ask for a password or key in chat; after a cancel, follow its reason. Asked for the form again, call ask_form at once with the same commands and look nothing up first.';

/** The `ask_form` tool description the model reads. */
export const ASK_FORM_DESCRIPTION =
  'First write the user one or two sentences in the same step: what the form does, and where they find what it asks for; a form alone says nothing. Then this puts a form to the user for one or several CLI commands (pathKey such as "machine add"), each in its own section, prefilled with the values the conversation already shows (keyed by option long name or positional name). The user edits, skips a section, or cancels with a reason; nothing runs until the user submits, and the submit approves exactly the commands it sends. A secret field (a token, a password) is never prefilled: the user types it, and its value is reported back only as "provided" or "empty". `links` joins fields of different commands that must hold one value, such as the name of `machine add` and of `machine setup`. `machine add` reads and keeps the host key of the server itself, so no `machine scan-keys` goes with it. The form is checked against the contract, the config and the policy before it shows, and a command the CLI keeps away from agents is refused; a refusal lists every problem to correct.';
