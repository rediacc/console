---
title: AI in the Web Portal
description: "The AI chat in the portal: what it can do, when it asks before it changes something and when not, the AI providers, and usage and credits."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 17
language: en
proofs:
  - id: chat-places
    ref: private/account/web/src/components/ai/chat/PlaceButtons.tsx#PlaceButtons
    hash: '361efaadccdc'
  - id: chat-tips
    ref: private/account/web/src/components/ai/chat/SafetyTips.tsx#openPoints
    hash: '01e11b652120'
  - id: chat-changes
    ref: packages/shared/src/ai/portal-changes.ts#PORTAL_CHANGES
    hash: 'ed9a294e12a7'
  - id: chat-stricter
    ref: private/account/web/src/components/ai/chat/TightenCard.tsx#TightenCard
    hash: '7a2bebaf4ed9'
  - id: rediacc-ai-limits
    ref: packages/shared/src/ai/rediacc-tier.ts#CREDIT_REFUSAL_MESSAGES
    hash: 'cf678b7b1483'
  - id: rediacc-ai-consent
    ref: private/account/web/src/components/ai-credits/AiConsentCard.tsx#AiConsentCard
    hash: '3f14567e91f0'
  - id: box-command
    ref: private/account/web/src/components/console/command-line/box-mode.ts#boxModeOf
    hash: '59b6232d0b05'
  - id: box-own-runs
    ref: private/account/web/src/components/ai/chat/user-runs.tsx#UserRunsProvider
    hash: '1550ff65c026'
  - id: box-menu
    ref: private/account/web/src/components/ai/chat/SlashMenu.tsx#useEntries
    hash: '0efb3fa5b3ab'
  - id: run-sign
    ref: private/account/web/src/components/console/runs/RunSign.tsx#RunSign
    hash: '63d01f142ba1'
---

The web portal carries three AI pages: the assistant chat, the provider list the chat draws on, and a page that reports model usage and the Rediacc AI credit balance. The chat reads its AI profile from the encrypted config, so sending is disabled while the config is locked ([Config Storage](/en/docs/config-storage)).

**Does the chat change things without asking?** Some things, yes. It asks before some steps and makes other changes without a question, such as backup snapshots, forks and changes inside a fork. The rules are under [Assistant Chat](#assistant-chat).

## Assistant Chat

The chat at **/account/console/ai** is a conversation with a model that can read and operate the organization's infrastructure through the same commands as the [web console](/en/docs/web-console). It answers questions such as which repositories run, when each backup last ran, or whether anything is unhealthy, and acts on the answer.

1. Open the chat and type a question or an instruction. Stop ends a reply that is still streaming. [Commands](#commands-in-the-text-box) go into the same box.
2. To skip naming a resource, open the chat from a machine or repository page, which attaches it as context.
3. Optionally pick the model and effort. Both default to the provider profile and apply to the next message.
4. Check each command that the chat holds for approval. The chat shows the full command, and an approval runs that command once. Some approvals need a passkey tap. Dangerously allow does not cover commands that the AI proposes ([Approvals](/en/docs/config-storage#approvals)).

The AI can be wrong. It asks before some steps, and other steps can run without a question: it reads logs and files, takes backup snapshots, makes forks, and makes changes in a fork that can be undone. A shell command that is allowed in a fork can delete files there. Have a tested backup before starting.

An edited message keeps the earlier version, and the version arrows move between branches. Conversations are listed by recent use and can be pinned, reopened and deleted. Opening a stored conversation needs the config unlocked. Token counters beside a reply show input and output tokens, and a credit chip shows the balance when the Rediacc AI is the provider.

## Commands in the Text Box
<!-- proof: box-command, box-own-runs, box-menu, run-sign -->

The text box of the chat takes commands as well as words. A command runs directly, and no model is asked. This also works where no AI provider is set up.

1. Type `rdc` and a space. The box turns into a command line with suggestions. Or type `/` for a menu of what the chat can do, such as the commands, the recipes, the runs, a new chat and help. Typing on after it finds a matching command too.
2. Press Enter to run the line. A command that needs an approval asks first, as everywhere in the console. A line with something missing does not run, and **Fill in as a form** opens its form in place.
3. Paste several lines that each start with `rdc` to get one list. It shows every step and what stands in the way before the first one runs, and the first one that fails stops the rest.
4. Press the up arrow in the empty box to bring back the last command.

A known command without `rdc` is only offered as a command. Enter sends it to the assistant as words. **Ask the assistant instead** does the same with a line that begins with `rdc`.

**Does the assistant read these commands?** With the next message, yes: the command and up to 4,000 characters of its output go to the AI provider. Each command says so, and one press keeps it from the assistant. A switch in the settings menu of the chat does this for all commands of one person. Owners and admins can do so for all members on the AI providers page.

Commands that run while no conversation is open have an entry of their own below the recent chats. The assistant never reads them.

**What is running?** While a command runs, has failed without being seen, or waits for an answer, a small sign beside the send button says so. A press on it, or `/runs` in the empty box, opens a short list above the box, from which each run opens. On other pages the sign stands beside the button of the assistant. Every run of the last 30 days is under [Runs](/en/docs/portal-runs).

## Portal Settings in the Chat
<!-- proof: chat-places, chat-tips, chat-changes, chat-stricter -->

The chat can help with the portal itself. It answers with buttons and cards that the page draws, and nothing opens or changes before a click.

1. **Find a setting.** Ask where a setting is, for example "Where are members added?". The answer has a button that opens the page and frames the setting for a moment. When a role cannot open a page, the chat says who can.
2. **Get safety tips.** Ask "What would make us safer?". Owners and admins see at most three open points of the [security checklist](/en/docs/organization-security), each with a button to its page. The browser makes this list, and the AI does not see it.
3. **Change a personal setting.** Ask for another portal language, a dark or light look, or for pop-up notices on or off. A card shows the old and the new value. **Change** sets it, and **Undo** puts the old value back.
4. **Make a rule stricter.** Owners and admins can require two-factor sign-in for everybody, or set a shorter idle time. The card says whom the rule affects first, and each change needs a passkey. A rule is made looser on its own page only.

The chat does not change members, roles, plans, payments, passwords or the vault. It names the page where a person does that. Do not type passwords, keys or recovery codes into the chat, because the chat is stored.

## AI Providers

The list at **/account/console/ai-providers** decides which models the assistant can use. A provider is a profile: a preset (such as Anthropic or a custom endpoint), a base URL, a model, a maximum output size and an optional default effort. Keys are written to the encrypted config, and the account server stores them only in encrypted form. For the chat, the hosted command service opens only the key of the provider in use, in its working memory ([what it opens, and for how long](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). With a self-hosted command service, Rediacc cannot open them.

1. Select **Add provider**, fill in the profile and save. Edit changes an existing profile, and a blank key keeps the stored one.
2. Select **Test**. A real call must use a test tool and answer. The result shows pass or fail with a reason, the HTTP status, the latency and the observed capabilities (streaming, tools).
3. Select **Make default** to set the profile the assistant starts with. **Remove** deletes it from the config.

Providers are scoped to a config. Organization providers apply to every team without its own, and team providers take precedence for that team. Owners and admins manage the organization's providers, and team admins manage their team's. The model policy block on the same page restricts which models members may use.

With each message, the assistant sends the model the language of the portal and the role of the person who writes. An owner or admin can turn on that the person's name, the names of their teams and the name of the organization are sent too. This is off at first. Turning it on needs a passkey. Email addresses are not added. The model can repeat these details in an answer, and answers are saved with the chat.

## Rediacc AI

<!-- proof: rediacc-ai-limits, rediacc-ai-consent -->

Rediacc AI is planned for the Enterprise plan and not available yet. With it, an organization needs no provider key of its own. Rediacc chooses the model, and the calls are paid with credits. It will be offered with the Enterprise plan, in the countries that the provider of the model allows.

1. When it is available, an owner or administrator opens **/account/ai-credits** and accepts the text on Rediacc AI for the organization. Members can read the text.
2. The consent can be withdrawn on the same page or by email to [contact@rediacc.com](mailto:contact@rediacc.com). Rediacc AI then stops for the organization.

Anthropic Ireland, Limited answers the chat, and Cloudflare, Inc. passes it on. They are subprocessors of Rediacc, and the [Data Processing Agreement](/en/data-processing-agreement) names them. Known secrets are masked first; unknown secrets and personal data are not. Secrets with fewer than six characters are not always masked. Do not use Rediacc AI with special categories of personal data (for example health data) or information under professional secrecy. The [Privacy Policy](/en/privacy-policy) says how long text and records are kept.

## AI Usage and Credits

The page at **/account/ai-credits**, shown as the AI tab of the account settings, reports model usage and the Rediacc AI credit balance.

1. Choose a period. It sets the window for every table.
2. Read usage by day, by model and by member: calls, failed calls, and input, output and cached tokens. Owners and admins see every member, and members see only their own.
3. Select **Export CSV** to download the period.

On plans that include the Rediacc AI, the credit lots show what was granted, when each expires and its state (active, expired or refunded). A low balance is flagged, and credits are added through support. The page says so when the Rediacc AI is off for the organization or paused for everyone. Usage on the organization's own provider keys appears here too.

## Related

- [Agentic Operations](/en/docs/agentic-operations)
- [Web console](/en/docs/web-console)
- [Config Storage](/en/docs/config-storage)
