# Components inventory

Snapshot of 2026-12-04 for the settings-ui program (`agent/programs/settings-ui/`), box SU0 of `agent/plans/PLAN-settings-ui-components.md`. All paths are relative to `private/account/web/src`. Counts come from the grep recorded per pattern in `agent/programs/settings-ui/state/inventory-2026-12-04.json`, which also lists every duplicate path; patterns without a grep were listed by reading the code. Test files (`__tests__`) are excluded and so are `components/ui/*` duplicates.

Raw grep hit counts (lines, whole tree including `components/ui`): `<table` 39, `<select` 68, `type="checkbox"` 34, `<button` 116, `role="tab"` 2, `<dl` 18, date formatting 204.

## Summary

| Pattern | Canonical | Duplicate files |
|---|---|---|
| Dialog shell | components/ui/dialog.tsx (wrapped by Modal in components/ui.tsx:220; settings shell components/settings/SettingsShell.tsx) | 6 |
| Card (hand-rolled containers) | components/ui/card.tsx | 23 |
| Card with a margin class | components/ui/card.tsx | 49 |
| Data table (raw table) | components/data-table/DataTable.tsx | 28 |
| Tab strip | components/ui/tabs.tsx | 2 |
| Key-value list | none | 20 |
| Stat tile | StatCard in components/ui.tsx:77 | 10 |
| Sticky save bar | none | 3 |
| Badge and status pill | components/ui/badge.tsx (wrapper Badge in components/ui.tsx:64; TierBadge, CountChip, IdentityBadge) | 25 |
| Empty state | EmptyState in components/ui.tsx:331 (DataTable emptyMessage for tables) | 41 |
| Skeleton and loading | components/ui/skeleton.tsx (Loading in components/ui.tsx:205) | 50 |
| Locked and unlock prompt | components/config/ConfigLockedNotice.tsx (embeds UnlockPanel, UnlockChoice) | 8 |
| Checkbox | none (no ui/checkbox.tsx) | 25 |
| Switch | components/ui/switch.tsx | 1 |
| Select (native) | components/ui/select.tsx (2 importers) | 45 |
| Button (raw) | components/ui/button.tsx | 64 |
| Identity provider buttons | components/identity/SocialSignIn.tsx | 1 |
| Date formatting | none (lib/format-date.ts does not exist) | 99 |
| Alert and notice | components/ui/alert.tsx (wrapper Alert in components/ui.tsx:145) | 13 |

## Findings that drive the migration

- No shared checkbox exists. `components/ui/select.tsx` has 2 importers while 45 files use a native select.
- `lib/format-date.ts` does not exist; three local formatters exist (`pages/admin/Activity.tsx:32`, `pages/admin/RootApiTokens.tsx:38`, `components/settings/SignInSessions.tsx:51`).
- `components/settings/SignInSessions.tsx:116` renders a raw table, unpaged, outside the bounded-lists gate scope.
- `components/identity/SocialSignIn.tsx:76-90` renders providers as full-width text buttons; `LinkedIdentities.tsx:80` shows the provider name as text.
- Unlock prompts exist in three variants: `components/config/ConfigLockedNotice.tsx` (11 callers), `components/console/ConfigUnlock.tsx` (6 callers) and `components/config/UnlockChoice.tsx` used directly in `pages/ConfigRemote.tsx:640`.
- Two modal APIs exist: `Modal` (`components/ui.tsx:220`, over `ui/dialog`) and `components/CardModal.tsx`.
- Five `pages/partner/offer/sections/*` files and `pages/partner/offer/components/primitives.tsx` repeat the `rounded-lg border bg-card p-4` string.
- `components/ui.tsx` holds `Modal`, `FormField`, `StatCard`, `Badge`, `Alert`, `EmptyState` and `Loading`, beside the `components/ui/*` shadcn set.

## Dialog shell

- Canonical: components/ui/dialog.tsx (wrapped by Modal in components/ui.tsx:220; settings shell components/settings/SettingsShell.tsx)
- Duplicate files: 6
- Note: hand-rolled overlay or role=dialog shells; CardModal is a second modal API.
- Duplicates:
  - `components/CardModal.tsx`
  - `components/config/ConfigLockedNotice.tsx`
  - `components/config/ConfigPicker.tsx`
  - `components/config/UnlockPanel.tsx`
  - `components/console/SessionChip.tsx`
  - `components/data-table/RowMenu.tsx`

## Card (hand-rolled containers)

- Canonical: components/ui/card.tsx
- Duplicate files: 23
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' '(rounded-(lg|md|xl)[^"`]*border[^"`]*bg-card|border[^"`]*rounded-(lg|md|xl)[^"`]*bg-card|bg-card[^"`]*rounded-(lg|md|xl)[^"`]*border)' .` (run from `private/account/web/src`; 46 matching lines)
- Note: hand-rolled bordered rounded bg-card containers.
- Duplicates:
  - `components/config/ApprovalKeySettings.tsx`
  - `components/config/ApproverList.tsx`
  - `components/config/ConfigIsolationSettings.tsx`
  - `components/config/ConfigOrgSettings.tsx`
  - `components/config/ConfigPicker.tsx`
  - `components/config/ConfigSessionSettings.tsx`
  - `components/config/MyMachineAccess.tsx`
  - `components/config/SshPassSettings.tsx`
  - `components/study/ArchitectureDiagram.tsx`
  - `components/study/CodeBlock.tsx`
  - `components/study/FlashcardDeck.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/ConfigStorage.tsx`
  - `pages/admin/ConfigAdmin.tsx`
  - `pages/partner/offer/components/DealBar.tsx`
  - `pages/partner/offer/components/SectionNav.tsx`
  - `pages/partner/offer/proposal/ProposalSections.tsx`
  - `pages/partner/offer/sections/CapacitySection.tsx`
  - `pages/partner/offer/sections/FeatureCutsSection.tsx`
  - `pages/partner/offer/sections/PartnerDiscountSection.tsx`
  - `pages/partner/offer/sections/ServiceSection.tsx`
  - `pages/partner/offer/sections/SetupSection.tsx`
  - `pages/partner/offer/sections/UnlocksSection.tsx`

## Card with a margin class

- Canonical: components/ui/card.tsx
- Duplicate files: 49
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' '<Card[^>]*className="[^"]*\bm[trblxy]?-[0-9]' .` (run from `private/account/web/src`; 90 matching lines)
- Note: Card with a margin class; spacing must come from the parent gap.
- Duplicates:
  - `components/EligibilityCard.tsx`
  - `components/PartnerOffersSection.tsx`
  - `components/PushAlerts.tsx`
  - `components/RedeemCard.tsx`
  - `components/ai-credits/CreditUsageTable.tsx`
  - `components/ai-credits/OrgCreditsPanel.tsx`
  - `components/ai-credits/RecentCallsTable.tsx`
  - `components/ai-credits/UsageSumsTable.tsx`
  - `components/console/ForensicsLevelCard.tsx`
  - `components/console/StepList.tsx`
  - `components/console/TrustClaim.tsx`
  - `components/stack-labels/StackLabelSection.tsx`
  - `pages/Activity.tsx`
  - `pages/AiCredits.tsx`
  - `pages/ApiTokens.tsx`
  - `pages/BackupStorage.tsx`
  - `pages/DelegationCerts.tsx`
  - `pages/MachineSlots.tsx`
  - `pages/Machines.tsx`
  - `pages/Notifications.tsx`
  - `pages/SecurityIncident.tsx`
  - `pages/Settings.tsx`
  - `pages/Subscription.tsx`
  - `pages/Team.tsx`
  - `pages/TutorialSplash.tsx`
  - `pages/VerifyCertificate.tsx`
  - `pages/admin/AiCredits.tsx`
  - `pages/admin/CatalogVersions.tsx`
  - `pages/admin/ContactOverview.tsx`
  - `pages/admin/CustomerDetail.tsx`
  - `pages/admin/FunnelCard.tsx`
  - `pages/admin/NewsletterOverview.tsx`
  - `pages/admin/OnPremiseUpload.tsx`
  - `pages/admin/Overview.tsx`
  - `pages/admin/PartnerDetail.tsx`
  - `pages/admin/QuoteDetail.tsx`
  - `pages/admin/RootApiTokens.tsx`
  - `pages/admin/SecurityIncidents.tsx`
  - `pages/admin/SubscriptionDetail.tsx`
  - `pages/console/Audit.tsx`
  - `pages/console/CommandPage.tsx`
  - `pages/console/Console.tsx`
  - `pages/console/Permissions.tsx`
  - `pages/console/RepoDetail.tsx`
  - `pages/console/ResourceFamilyDetail.tsx`
  - `pages/console/RunDetail.tsx`
  - `pages/partner/CustomerDetail.tsx`
  - `pages/partner/DealDetail.tsx`
  - `pages/partner/Study.tsx`

## Data table (raw table)

- Canonical: components/data-table/DataTable.tsx
- Duplicate files: 28
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' '<table' .` (run from `private/account/web/src`; 39 matching lines)
- Note: raw <table outside ui/table.tsx; crawl-controls fixture excluded.
- Duplicates:
  - `components/PartnerOffersSection.tsx`
  - `components/ai-credits/CreditUsageTable.tsx`
  - `components/ai-credits/LotsTable.tsx`
  - `components/ai-credits/RecentCallsTable.tsx`
  - `components/ai-credits/UsageSumsTable.tsx`
  - `components/ai/timeline/Cards.tsx`
  - `components/config-editor/MergeConflictsDialog.tsx`
  - `components/config-editor/ReviewChangesDialog.tsx`
  - `components/config/RecoveryUsageTable.tsx`
  - `components/console/StepTimingPanel.tsx`
  - `components/forensics/TopDestinations.tsx`
  - `components/settings/SignInSessions.tsx`
  - `pages/ConfigKeySlots.tsx`
  - `pages/Subscription.tsx`
  - `pages/admin/ContactOverview.tsx`
  - `pages/admin/CustomerDetail.tsx`
  - `pages/admin/NewsletterOverview.tsx`
  - `pages/admin/Overview.tsx`
  - `pages/admin/PartnerDetail.tsx`
  - `pages/admin/QuoteDetail.tsx`
  - `pages/admin/SubscriptionDetail.tsx`
  - `pages/partner/offer/components/CashTiming.tsx`
  - `pages/partner/offer/components/TermTable.tsx`
  - `pages/partner/offer/proposal/ProposalSections.tsx`
  - `pages/partner/offer/sections/CapacitySection.tsx`
  - `pages/partner/offer/sections/PartnerDiscountSection.tsx`
  - `pages/partner/offer/sections/ServiceSection.tsx`
  - `pages/partner/offer/sections/SetupSection.tsx`

## Tab strip

- Canonical: components/ui/tabs.tsx
- Duplicate files: 2
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' 'role="tab"' .` (run from `private/account/web/src`; 2 matching lines)
- Note: hand-rolled role=tab; SettingsShell nav is a vertical list.
- Duplicates:
  - `components/console/palette/PaletteTabs.tsx`
  - `components/console/runs/RunPanel.tsx`

## Key-value list

- Canonical: none
- Duplicate files: 20
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' '<dl' .` (run from `private/account/web/src`; 18 matching lines)
- Note: no shared component; raw dl plus local DetailRow, Field, Row, DetailList helpers.
- Duplicates:
  - `components/ai/feedback/ReportBody.tsx`
  - `components/config/RecoveryKit.tsx`
  - `components/console/ConfirmRun.tsx`
  - `components/console/TrustClaim.tsx`
  - `components/console/animations/families/backup-vault.tsx`
  - `components/console/animations/families/destructive.tsx`
  - `components/console/animations/families/health-check.tsx`
  - `components/inventory/detail/MachinePanels.tsx`
  - `components/sidebar/KeyboardShortcutsDialog.tsx`
  - `pages/BackupStorage.tsx`
  - `pages/MachineSlots.tsx`
  - `pages/SecurityIncident.tsx`
  - `pages/Subscription.tsx`
  - `pages/VerifyCertificate.tsx`
  - `pages/admin/PartnerApplications.tsx`
  - `pages/admin/PartnerDetail.tsx`
  - `pages/advisories/CaseDetail.tsx`
  - `pages/approve/ActionApprove.tsx`
  - `pages/approve/FixApprove.tsx`
  - `pages/partner/DealDetail.tsx`

## Stat tile

- Canonical: StatCard in components/ui.tsx:77
- Duplicate files: 10
- Note: local StatBox, Tile, Metric and inline text-2xl or text-3xl tiles.
- Duplicates:
  - `components/inventory/UsageStrip.tsx`
  - `components/inventory/detail/MachinePanels.tsx`
  - `pages/AiCredits.tsx`
  - `pages/ConfigStorage.tsx`
  - `pages/UsageOverview.tsx`
  - `pages/admin/AdminInvoices.tsx`
  - `pages/admin/ConfigAdmin.tsx`
  - `pages/partner/Drill.tsx`
  - `pages/partner/offer/components/Metric.tsx`
  - `pages/partner/offer/proposal/ProposalSections.tsx`

## Sticky save bar

- Canonical: none
- Duplicate files: 3
- Note: three hand-rolled sticky bottom bars.
- Duplicates:
  - `pages/console/ConfigEditor.tsx`
  - `pages/console/Permissions.tsx`
  - `pages/partner/offer/components/DealBar.tsx`

## Badge and status pill

- Canonical: components/ui/badge.tsx (wrapper Badge in components/ui.tsx:64; TierBadge, CountChip, IdentityBadge)
- Duplicate files: 25
- Note: hand-rolled rounded-full pills, raw green/amber colors in ConfigMembers and MemberCodes.
- Duplicates:
  - `components/PageDocsLink.tsx`
  - `components/TierBadge.tsx`
  - `components/ai/chat/AttachPicker.tsx`
  - `components/ai/chat/ChatShell.tsx`
  - `components/ai/chat/FeedbackInterviewChip.tsx`
  - `components/ai/pages/AskBar.tsx`
  - `components/ai/tasks/TaskPills.tsx`
  - `components/config/keys/MemberCodes.tsx`
  - `components/console/runs/RunFilters.tsx`
  - `components/console/runs/RunStatusBar.tsx`
  - `components/machines/IdentityBadge.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/ConfigStorage.tsx`
  - `pages/DelegationCerts.tsx`
  - `pages/admin/Activity.tsx`
  - `pages/admin/ConfigAdmin.tsx`
  - `pages/admin/DelegationCerts.tsx`
  - `pages/partner/offer/components/DealBar.tsx`
  - `pages/partner/offer/components/TermTable.tsx`
  - `pages/partner/offer/components/primitives.tsx`
  - `pages/partner/offer/sections/CapacitySection.tsx`
  - `pages/partner/offer/sections/FeatureCutsSection.tsx`
  - `pages/partner/offer/sections/ServiceSection.tsx`
  - `pages/partner/offer/sections/SetupSection.tsx`
  - `pages/partner/offer/sections/UnlocksSection.tsx`

## Empty state

- Canonical: EmptyState in components/ui.tsx:331 (DataTable emptyMessage for tables)
- Duplicate files: 41
- Note: heuristic: ad-hoc muted paragraphs with no/empty i18n keys; no shared title-plus-action empty state beyond ui.tsx EmptyState.
- Duplicates:
  - `components/NoticeBell.tsx`
  - `components/PushAlerts.tsx`
  - `components/agent-grants/UnattendedAccess.tsx`
  - `components/ai-credits/CreditUsageTable.tsx`
  - `components/ai-credits/RecentCallsTable.tsx`
  - `components/ai-credits/UsageSumsTable.tsx`
  - `components/ai/chat/AttachPicker.tsx`
  - `components/ai/chat/Composer.tsx`
  - `components/ai/chat/UserRunCard.tsx`
  - `components/ai/timeline/RunCardTabs.tsx`
  - `components/config-editor/ConfigOutline.tsx`
  - `components/config-editor/NodeDetail.tsx`
  - `components/config-editor/VersionHistoryDialog.tsx`
  - `components/config/keys/MemberCodes.tsx`
  - `components/console/CommandForm.tsx`
  - `components/console/ResultView.tsx`
  - `components/console/palette/PaletteRuns.tsx`
  - `components/forensics/reports/ReportsPanel.tsx`
  - `components/identity/DomainList.tsx`
  - `components/identity/LinkedIdentities.tsx`
  - `components/inventory/MachineCard.tsx`
  - `components/inventory/detail/MachinePanels.tsx`
  - `components/scope-picker/ScopePicker.tsx`
  - `components/settings/SettingsShell.tsx`
  - `components/settings/SignInSessions.tsx`
  - `components/stack-labels/StackLabelPanel.tsx`
  - `components/stack-labels/StackLabelSection.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/InventoryMachine.tsx`
  - `pages/Subscription.tsx`
  - `pages/UsageOverview.tsx`
  - `pages/advisories/Advisories.tsx`
  - `pages/advisories/settings/MachineKeyCard.tsx`
  - `pages/advisories/settings/TeamChecksCard.tsx`
  - `pages/console/ConfigEditor.tsx`
  - `pages/console/MachineDetail.tsx`
  - `pages/console/RepoDetail.tsx`
  - `pages/console/RunDetail.tsx`
  - `pages/partner/Dashboard.tsx`
  - `pages/partner/DealDetail.tsx`
  - `pages/partner/Study.tsx`

## Skeleton and loading

- Canonical: components/ui/skeleton.tsx (Loading in components/ui.tsx:205)
- Duplicate files: 50
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' 'animate-spin|Loader2|animate-pulse' .` (run from `private/account/web/src`; 22 matching lines)
- Note: hand-rolled loading text (hand list) plus spinner and animate-pulse (grep).
- Duplicates:
  - `components/NoticeBell.tsx`
  - `components/ai-credits/OrgCreditsPanel.tsx`
  - `components/ai/chat/ConversationHistory.tsx`
  - `components/ai/chat/SessionRunsPanel.tsx`
  - `components/ai/speech/SpeechInput.tsx`
  - `components/ai/tasks/TaskPills.tsx`
  - `components/ai/timeline/Cards.tsx`
  - `components/config-editor/VersionHistoryDialog.tsx`
  - `components/config/keys/KeyChangeWizard.tsx`
  - `components/console/Combobox.tsx`
  - `components/console/CommandPalette.tsx`
  - `components/console/ai-providers/ModelField.tsx`
  - `components/console/animations/families/lifecycle.tsx`
  - `components/console/animations/families/traffic.tsx`
  - `components/console/palette/PaletteRuns.tsx`
  - `components/console/runs/RunBlock.tsx`
  - `components/console/runs/RunPanel.tsx`
  - `components/console/runs/RunStatusBar.tsx`
  - `components/inventory/parts.tsx`
  - `components/org-security/LevelPicker.tsx`
  - `components/scope-picker/ScopePicker.tsx`
  - `components/settings/SignInSessions.tsx`
  - `lib/contract-provider.tsx`
  - `pages/AgentGrants.tsx`
  - `pages/BackupStorage.tsx`
  - `pages/ConfigKeySlots.tsx`
  - `pages/ConfigMachineSecrets.tsx`
  - `pages/ConfigMemberAccept.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/ConfigStorage.tsx`
  - `pages/Invoices.tsx`
  - `pages/McpAuthorize.tsx`
  - `pages/Notifications.tsx`
  - `pages/ReportVerify.tsx`
  - `pages/VerifyCertificate.tsx`
  - `pages/admin/AdminInvoices.tsx`
  - `pages/admin/ConfigAdmin.tsx`
  - `pages/admin/FunnelCard.tsx`
  - `pages/admin/OnPremiseUpload.tsx`
  - `pages/admin/advisories/ConsentMarks.tsx`
  - `pages/admin/advisories/SourceHealth.tsx`
  - `pages/advisories/CaseDetail.tsx`
  - `pages/advisories/settings/AdvisorySettingsCard.tsx`
  - `pages/approve/Approve.tsx`
  - `pages/approve/FixApprove.tsx`
  - `pages/console/AiProviders.tsx`
  - `pages/console/ConfigEditor.tsx`
  - `pages/partner/Certificates.tsx`
  - `pages/partner/exam/ExamSession.tsx`
  - `pages/partner/offer/OfferProposal.tsx`

## Locked and unlock prompt

- Canonical: components/config/ConfigLockedNotice.tsx (embeds UnlockPanel, UnlockChoice)
- Duplicate files: 8
- Note: three variants (full-page notice, ConfigUnlock inline, UnlockChoice direct) plus ad-hoc unlock-first text.
- Duplicates:
  - `components/agent-grants/PendingConfigChanges.tsx`
  - `components/agent-grants/UnattendedAccess.tsx`
  - `components/console/ConfigUnlock.tsx`
  - `components/console/SessionChip.tsx`
  - `pages/ConfigIsolation.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/ConfigRemote.tsx`
  - `pages/advisories/settings/MachineKeyCard.tsx`

## Checkbox

- Canonical: none (no ui/checkbox.tsx)
- Duplicate files: 25
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' 'type="checkbox"' .` (run from `private/account/web/src`; 34 matching lines)
- Note: native checkboxes.
- Duplicates:
  - `components/AgentGrantFields.tsx`
  - `components/AttestationModal.tsx`
  - `components/ai/chat/ConversationView.tsx`
  - `components/ai/feedback/ContextNoteCard.tsx`
  - `components/ai/unattended/DangerConsentCheckbox.tsx`
  - `components/ai/unattended/UnattendedWindowOption.tsx`
  - `components/config/ApprovalKeySettings.tsx`
  - `components/config/SetupMethodChooser.tsx`
  - `components/config/keys/KeyChangeWizard.tsx`
  - `components/console/ai-providers/ModelPolicyCard.tsx`
  - `components/forensics/reports/ReportInputsForm.tsx`
  - `components/legal/TermsConsent.tsx`
  - `components/org-security/LevelPicker.tsx`
  - `components/org-security/TtlFloors.tsx`
  - `components/scope-picker/ScopePicker.tsx`
  - `pages/ApiTokens.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/Notifications.tsx`
  - `pages/Settings.tsx`
  - `pages/Team.tsx`
  - `pages/admin/advisories/AdvisoryEditor.tsx`
  - `pages/admin/advisories/ConsentMarks.tsx`
  - `pages/advisories/settings/AdvisorySettingsCard.tsx`
  - `pages/partner/Profile.tsx`
  - `pages/partner/offer/sections/SetupSection.tsx`

## Switch

- Canonical: components/ui/switch.tsx
- Duplicate files: 1
- Note: 15 Switch uses in 10 files; one hand-rolled aria-checked row.
- Duplicates:
  - `components/ai/chat/AttachPicker.tsx`

## Select (native)

- Canonical: components/ui/select.tsx (2 importers)
- Duplicate files: 45
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' '<select' .` (run from `private/account/web/src`; 68 matching lines)
- Note: native selects.
- Duplicates:
  - `components/AgentGrantFields.tsx`
  - `components/AttestationModal.tsx`
  - `components/EligibilityCard.tsx`
  - `components/agent-grants/UnattendedAccess.tsx`
  - `components/ai/chat/ConversationView.tsx`
  - `components/ai/chat/ModelPicker.tsx`
  - `components/ai/chat/ShareDialog.tsx`
  - `components/ai/speech/SpeechInput.tsx`
  - `components/ai/unattended/UnattendedWindowOption.tsx`
  - `components/config-editor/fields.tsx`
  - `components/config/ConfigOrgSettings.tsx`
  - `components/config/ConfigSessionSettings.tsx`
  - `components/console/DangerousAllowBanner.tsx`
  - `components/console/ForensicsLevelCard.tsx`
  - `components/console/ai-providers/EffortField.tsx`
  - `components/console/ai-providers/ProfileForm.tsx`
  - `components/data-table/DataTable.tsx`
  - `components/forensics/DiffPanel.tsx`
  - `components/forensics/reports/ReportInputsForm.tsx`
  - `components/stack-labels/StackLabelPanel.tsx`
  - `pages/Activity.tsx`
  - `pages/ApiTokens.tsx`
  - `pages/Authorize.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/MachineSlots.tsx`
  - `pages/Subscription.tsx`
  - `pages/Support.tsx`
  - `pages/Team.tsx`
  - `pages/admin/Campaigns.tsx`
  - `pages/admin/ContactSubmissions.tsx`
  - `pages/admin/CreateSubscription.tsx`
  - `pages/admin/FeedbackReports.tsx`
  - `pages/admin/FunnelCard.tsx`
  - `pages/admin/PartnerDetail.tsx`
  - `pages/admin/QuestionBank.tsx`
  - `pages/admin/SecurityIncidents.tsx`
  - `pages/admin/SubscriptionDetail.tsx`
  - `pages/admin/advisories/AdvisoryEditor.tsx`
  - `pages/advisories/settings/AdvisorySettingsCard.tsx`
  - `pages/advisories/settings/TeamChecksCard.tsx`
  - `pages/partner/DealRegister.tsx`
  - `pages/partner/Offers.tsx`
  - `pages/partner/Team.tsx`
  - `pages/partner/offer/sections/ServiceSection.tsx`
  - `pages/partner/offer/sections/SetupSection.tsx`

## Button (raw)

- Canonical: components/ui/button.tsx
- Duplicate files: 63
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' '<button' .` (run from `private/account/web/src`; 116 matching lines)
- Note: raw <button; the crawl-controls fixture is excluded.
- Duplicates:
  - `components/AchievementsCard.tsx`
  - `components/NoticeBell.tsx`
  - `components/ProgramChooserModal.tsx`
  - `components/ReauthStep.tsx`
  - `components/SecurityIncidentBanner.tsx`
  - `components/ai/automated/AutomatedSection.tsx`
  - `components/ai/chat/AttachPicker.tsx`
  - `components/ai/chat/Composer.tsx`
  - `components/ai/chat/ConversationHistory.tsx`
  - `components/ai/chat/FeedbackInterviewChip.tsx`
  - `components/ai/chat/SessionRunsPanel.tsx`
  - `components/ai/pages/AskBar.tsx`
  - `components/ai/tasks/TaskPills.tsx`
  - `components/ai/timeline/NextSteps.tsx`
  - `components/ai/timeline/SecretChip.tsx`
  - `components/config-editor/ConfigOutline.tsx`
  - `components/config-editor/NodeDetail.tsx`
  - `components/config-editor/PointerCrumbs.tsx`
  - `components/config-editor/fields.tsx`
  - `components/config/ApproverList.tsx`
  - `components/config/ConfigIsolationSettings.tsx`
  - `components/config/ConfigPicker.tsx`
  - `components/config/SetupMethodChooser.tsx`
  - `components/config/UnlockChoice.tsx`
  - `components/config/keys/MemberCodes.tsx`
  - `components/console/Combobox.tsx`
  - `components/console/FieldInfo.tsx`
  - `components/console/RefBuilder.tsx`
  - `components/console/StepBreakdown.tsx`
  - `components/console/StepTimingPanel.tsx`
  - `components/console/palette/PaletteTabs.tsx`
  - `components/console/runs/RunBlock.tsx`
  - `components/console/runs/RunFilters.tsx`
  - `components/console/runs/RunPanel.tsx`
  - `components/console/runs/RunStatusBar.tsx`
  - `components/data-table/DataTable.tsx`
  - `components/data-table/RowMenu.tsx`
  - `components/header-bar/HeaderBar.tsx`
  - `components/legal/TermsGate.tsx`
  - `components/settings/CodeTooltip.tsx`
  - `components/sidebar/AdminBanner.tsx`
  - `components/study/ArchitectureDiagram.tsx`
  - `components/study/FlashcardDeck.tsx`
  - `components/study/ObjectionRoleplay.tsx`
  - `components/study/SpotTheMistake.tsx`
  - `pages/Authorize.tsx`
  - `pages/ConfigIsolation.tsx`
  - `pages/ConfigMemberAccept.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/ConfigRemote.tsx`
  - `pages/ConfigSetup.tsx`
  - `pages/Login.tsx`
  - `pages/MachineSlots.tsx`
  - `pages/MagicLinkVerify.tsx`
  - `pages/admin/Activity.tsx`
  - `pages/console/AiChat.tsx`
  - `pages/console/ConfigEditor.tsx`
  - `pages/partner/Drill.tsx`
  - `pages/partner/exam/QuestionPalette.tsx`
  - `pages/partner/offer/sections/CapacitySection.tsx`
  - `pages/partner/offer/sections/FeatureCutsSection.tsx`
  - `pages/partner/offer/sections/ServiceSection.tsx`
  - `pages/partner/offer/sections/SetupSection.tsx`

## Identity provider buttons

- Canonical: components/identity/SocialSignIn.tsx
- Duplicate files: 1
- Note: no hand-rolled copies; both render full-width text bars (SocialSignIn.tsx:76-90 outline Button map, LinkedIdentities.tsx:80 text).
- Duplicates:
  - `components/identity/LinkedIdentities.tsx`

## Date formatting

- Canonical: none (lib/format-date.ts does not exist)
- Duplicate files: 99
- Grep: `grep -rlE --include=*.tsx --exclude-dir=__tests__ --exclude='*.test.tsx' 'toLocaleDateString|toLocaleString|Intl\.DateTimeFormat' .` (run from `private/account/web/src`; 204 matching lines)
- Note: 204 hits in 99 files include number toLocaleString; local helpers: pages/admin/Activity.tsx:32, pages/admin/RootApiTokens.tsx:38, components/settings/SignInSessions.tsx:51.
- Duplicates:
  - `components/AchievementsCard.tsx`
  - `components/EligibilityCard.tsx`
  - `components/PartnerOffersSection.tsx`
  - `components/PushAlerts.tsx`
  - `components/RedeemCard.tsx`
  - `components/RedeemForm.tsx`
  - `components/agent-grants/PendingConfigChanges.tsx`
  - `components/agent-grants/UnattendedAccess.tsx`
  - `components/ai-credits/AiUsagePanel.tsx`
  - `components/ai-credits/CreditUsageTable.tsx`
  - `components/ai-credits/LotsTable.tsx`
  - `components/ai-credits/OrgCreditsPanel.tsx`
  - `components/ai-credits/RecentCallsTable.tsx`
  - `components/ai-credits/UsageSumsTable.tsx`
  - `components/ai/automated/AutomatedSection.tsx`
  - `components/ai/chat/ConversationHistory.tsx`
  - `components/ai/chat/CreditsChip.tsx`
  - `components/ai/unattended/UnattendedBanner.tsx`
  - `components/config-editor/VersionHistoryDialog.tsx`
  - `components/config/ConfigPicker.tsx`
  - `components/config/MyMachineAccess.tsx`
  - `components/config/RecoveryUsageTable.tsx`
  - `components/console/palette/PaletteRuns.tsx`
  - `components/inventory/RequestMore.tsx`
  - `components/inventory/UsageStrip.tsx`
  - `components/org-security/TwoFactorRequirement.tsx`
  - `components/settings/SignInSessions.tsx`
  - `pages/AgentGrants.tsx`
  - `pages/AiCredits.tsx`
  - `pages/ApiTokens.tsx`
  - `pages/Authorize.tsx`
  - `pages/BackupStorage.tsx`
  - `pages/ConfigKeySlots.tsx`
  - `pages/ConfigMachineSecrets.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/ConfigStorage.tsx`
  - `pages/Dashboard.tsx`
  - `pages/DelegationCerts.tsx`
  - `pages/EvalLicenses.tsx`
  - `pages/Invoices.tsx`
  - `pages/MachineSlots.tsx`
  - `pages/MagicLinkStepUp.tsx`
  - `pages/Notices.tsx`
  - `pages/SecurityIncident.tsx`
  - `pages/Settings.tsx`
  - `pages/Subscription.tsx`
  - `pages/Team.tsx`
  - `pages/UsageOverview.tsx`
  - `pages/VerifyCertificate.tsx`
  - `pages/admin/Activity.tsx`
  - `pages/admin/AdminInvoices.tsx`
  - `pages/admin/AiCredits.tsx`
  - `pages/admin/Campaigns.tsx`
  - `pages/admin/CatalogVersions.tsx`
  - `pages/admin/CertificatesAdmin.tsx`
  - `pages/admin/ConfigAdmin.tsx`
  - `pages/admin/ContactSubmissions.tsx`
  - `pages/admin/CustomerDetail.tsx`
  - `pages/admin/DealQueue.tsx`
  - `pages/admin/DelegationCerts.tsx`
  - `pages/admin/Eligibility.tsx`
  - `pages/admin/EvalOversight.tsx`
  - `pages/admin/FeedbackReports.tsx`
  - `pages/admin/FunnelCard.tsx`
  - `pages/admin/LeadMagnets.tsx`
  - `pages/admin/LimitRequests.tsx`
  - `pages/admin/NameChangeRequests.tsx`
  - `pages/admin/NewsletterSubscribers.tsx`
  - `pages/admin/OnPremiseUpload.tsx`
  - `pages/admin/Overview.tsx`
  - `pages/admin/PartnerApplications.tsx`
  - `pages/admin/PartnerDetail.tsx`
  - `pages/admin/PartnerRoster.tsx`
  - `pages/admin/QuoteDetail.tsx`
  - `pages/admin/QuoteQueue.tsx`
  - `pages/admin/RootApiTokens.tsx`
  - `pages/admin/SecurityIncidents.tsx`
  - `pages/admin/SubscriptionDetail.tsx`
  - `pages/admin/Subscriptions.tsx`
  - `pages/admin/Upgrades.tsx`
  - `pages/admin/VersionPolicy.tsx`
  - `pages/admin/advisories/AdminAdvisories.tsx`
  - `pages/admin/advisories/ConsentMarks.tsx`
  - `pages/admin/advisories/SourceHealth.tsx`
  - `pages/advisories/Advisories.tsx`
  - `pages/advisories/settings/MachineKeyCard.tsx`
  - `pages/advisories/settings/TeamChecksCard.tsx`
  - `pages/approve/ActionApprove.tsx`
  - `pages/approve/FixApprove.tsx`
  - `pages/console/Audit.tsx`
  - `pages/console/Repositories.tsx`
  - `pages/console/RunDetail.tsx`
  - `pages/partner/Certificates.tsx`
  - `pages/partner/CustomerDetail.tsx`
  - `pages/partner/Customers.tsx`
  - `pages/partner/DealDetail.tsx`
  - `pages/partner/Offers.tsx`
  - `pages/partner/Team.tsx`
  - `pages/partner/exam/ExamSession.tsx`

## Alert and notice

- Canonical: components/ui/alert.tsx (wrapper Alert in components/ui.tsx:145)
- Duplicate files: 13
- Note: hand-rolled tinted bordered boxes.
- Duplicates:
  - `components/ai/unattended/UnattendedBanner.tsx`
  - `components/console/CommandForm.tsx`
  - `components/console/ConfirmRun.tsx`
  - `components/console/DangerousAllowBanner.tsx`
  - `components/forensics/FindingList.tsx`
  - `components/study/ObjectionRoleplay.tsx`
  - `components/study/SpotTheMistake.tsx`
  - `components/study/TerminalSim.tsx`
  - `pages/ConfigMembers.tsx`
  - `pages/ConfigStorage.tsx`
  - `pages/admin/ConfigAdmin.tsx`
  - `pages/partner/exam/ExamResultView.tsx`
  - `pages/partner/offer/components/DealBar.tsx`
