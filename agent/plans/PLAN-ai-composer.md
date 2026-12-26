# PLAN: one claude.ai-style AI composer, a side panel on resource pages, and pinned and recent chats in the sidebar

Status: approved -- operator rulings ASKED:2026-11-30 (one shared box like claude.ai; model choice depends on admin policy and providers; answers in a side panel; a chat history section in the sidebar between the menu and help/user, pinned chats at the top of that section, then recent)
Depends-On: PLAN-console-ai-in-pages.md, PLAN-console-ai-assistant.md
Priority: P1
Concurrency: parallel -- Wave 1 C1 (composer); Wave 2 C2 (panel), C3 (model policy); Wave 3 C4 (sidebar chats, after the settings-dialog writer lands its sidebar), C5 (CI test), C6 (e2e)
Owns: private/account/web/src/components/ai/**, private/account/web/src/pages/console/AiChat.tsx, private/account/web/src/pages/console/MachineDetail.tsx, private/account/web/src/pages/console/RepoDetail.tsx, private/account/web/src/pages/console/ResourceFamilyDetail.tsx, private/account/web/src/components/sidebar/RecentChats*.tsx, private/account/web/src/i18n/locales/*/aiChat.json, private/account/web/src/i18n/locales/*/aiPages.json, private/account/src/routes/console-ai.ts, private/account/src/services/ai-conversation.service.ts, private/account/drizzle/**, private/account/tests/integration/**, private/account/e2e/tests/27-console/**
Live-Proof: bench -- the composer, the panel and the sidebar chats are account-web surfaces on the eu bench
Owner: d778be9d

## Context

Operator 2026-11-30: the in-page AI bar has no general menu and differs from claude.ai in centring, alignment, buttons and look. Today the bar (`components/ai/pages/AskBar.tsx`) is a plain input with a green Ask button that navigates to /console/ai; the chat page and simple view share `components/ai/chat/Composer.tsx`, but the speech engine sits in a separate menu and the composer spans the full width. claude.ai (operator screenshots): a centred greeting, one rounded box with "+" bottom-left, mic with its own menu (device, dictation settings, language) and send bottom-right, model and effort beside the box, recent items below.

## Design

1. One `Composer` is the only AI text entry: a rounded box, an auto-growing textarea, and a bottom row inside the box: "+" (context: the current resource chip, a run's logs, a repo; chosen context shows as removable chips), then on the right effort, the model control (Design 3), the mic with its own menu (engine, device, language), and a round send or stop. Variants: hero (empty chat page, centred), docked (pinned under a conversation), inline (resource pages).
2. Resource pages render the inline Composer; submitting opens a right-side panel with the conversation instead of navigating; Escape and navigation close it through `useDismissable`; "Open full page" carries the conversation id; Mod+J opens the panel on any page with that page as context.
3. Model choice follows policy, not a fixed picker: an org setting (owner or admin) decides whether members may choose the model; the control shows only when the org has more than one usable model (a router or gateway profile, or several provider profiles) and members may choose; with one provider and one model it shows the model name as a label only. The allowed list comes from the provider listing and the org's profiles.
4. The chat page centres one `max-w-3xl` column: an empty state with a greeting and the hero composer, suggestions and recent conversations below; a conversation keeps the docked composer at the bottom.
5. Sidebar chats: a history section fills the space between the menu groups and Help/user; inside that section pinned conversations come first (pin and unpin from the row menu, stored on the conversation row), then the rest by most recent use; a "New chat" entry opens the panel; the section scrolls on its own.
6. CI: a test renders every AI entry point and asserts each holds exactly one composer form with its controls, and a source scan refuses a raw textarea or input under `components/ai/**` outside Composer.

## Boxes

- [x] C1 [writer] Composer reshape and layout: Design 1 and 4 (rounded box, controls inside, variants, mic menu replacing the separate settings menu, centred chat column, greeting empty state, locale strings in 13 locales). Accept: `cd private/account/web && npx vitest run src/components/ai src/pages/console` and the i18n gates
    (ticked) 2026-11-30T09:59:44Z by d778be9d: C1 landed account f5fdab63 commit:307df228ff; web vitest ai+console rc=0 (915) and tsc rc=0 2026-11-30. DEPS-WAIVED: the composer reshape reads only the landed chat shell; the one open box of each prerequisite is a live proof, not code C1 needs
- [x] C2 [writer] Side panel on resource pages: Design 2 (inline Composer in AskBar, panel with the conversation, useDismissable, Mod+J, open full page; the three resource pages register their context). Accept: `cd private/account/web && npx vitest run src/components/ai/drawer src/components/ai/pages` and no `navigate(AI_ROUTE` left in the resource pages
    (ticked) 2026-11-30T10:22:23Z by d778be9d: C2 landed commit:86d0ff4239; drawer+pages vitest rc=0 (114). DEPS-WAIVED: the prerequisites' open boxes are live proofs C2 does not read
- [x] C3 [writer] Model policy: Design 3 (org setting with route, DTO, migration, owner/admin only; the composer's model control from the allowed list; label-only with one model). Accept: `cd private/account && npx vitest run tests/integration/ai-model-policy.test.ts` and the web composer tests
    (ticked) 2026-11-30T11:23:54Z by d778be9d: C3 landed account 68c04c27 + executor cd181539; ai-model-policy rc=0, cli npm test rc=0 commit:669faf0035. DEPS-WAIVED: the prerequisites' open boxes are live proofs or file sequencing this box does not read
- [x] C4 [writer] Sidebar chats: Design 5 (history section, pinned at its top then recent, pin in the row menu, a pinned column on the conversation row with its migration, New chat). Accept: `cd private/account/web && npx vitest run src/components/sidebar` and `cd private/account && npx vitest run tests/integration/console-ai-conversations.test.ts`
    (ticked) 2026-11-30T11:23:55Z by d778be9d: C4 landed account a27341f4 757fbca4 (sidebar sub-items per operator ruling 2026-11-30); conversations rc=0, web rc=0 commit:6be51a9abe. DEPS-WAIVED: the prerequisites' open boxes are live proofs or file sequencing this box does not read
- [x] C5 [writer] The shared-composer CI test and source scan: Design 6, with a control that plants a raw input. Accept: `cd private/account/web && npx vitest run src/components/ai/__tests__/entry-points.test.tsx`
    (ticked) 2026-11-30T14:16:03Z by d778be9d: C5 landed commit:2453bd57b1; accept rc=0. DEPS-WAIVED: the prerequisites' open boxes are live proofs these tests do not read
- [x] C6 [writer] e2e 27-10, 27-11 and 27-40 rewritten for the new controls, the panel and Mod+J. Accept: `cd private/account/e2e && npx playwright test tests/27-console/27-1 tests/27-console/27-4 --project=chromium`
    (ticked) 2026-11-30T14:16:05Z by d778be9d: C6 landed commit:2453bd57b1; accept rc=0. DEPS-WAIVED: the prerequisites' open boxes are live proofs these tests do not read
- [x] LP-bench [live] On the eu bench: ask from a machine page and see the panel with the machine chip, Escape closes it, Mod+J reopens it, pin a chat and see it at the top of the history section, and the model control follows the org setting. Accept: screenshots and `live_proof record`
  Accept: live-proof bench account-smoke
  (corrected 2026-12-06, ASKED:2026-12-06T09:44Z) The model control becomes the chat-settings button (PLAN-chat-surface.md CS7): the check opens it and reads its Model row, which follows the org setting (a submenu when policy allows, a read-only row otherwise).
    (ticked) 2026-12-09T20:42:23Z by d778be9d: live-proof lp-ae2b900cccdb VERIFIED bench account-smoke rc=0 at proof snapshot f465bf956e54. DEPS-WAIVED: this box ran its own live proof VERIFIED; the open prerequisite boxes are operator and live steps it does not read
