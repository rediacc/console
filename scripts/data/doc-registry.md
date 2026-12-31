# Derived registry (generated)

Every table below is rewritten from the tree by `scripts/gen/gen-docs.ts`. Nothing in a region is typed by hand, and `npx tsx scripts/gen/gen-docs.ts` (no flags) fails if any of it has drifted.

`npm run gen:docs` runs VERIFY mode, not the writer. Regenerating is `npx tsx scripts/gen/gen-docs.ts --write`, spelled out rather than given a key, because a one-word way to overwrite every generated region is a way to overwrite them without reading the diff. The gate that runs all of this in CI is `check:ci-pytest`, through
`.ci/rediacc_ci/tests/gates/test_gate_docs_gen.py`, which drives the generator in both directions: green on the tree as it stands, and red over a single perturbed row.

This file is the phase 0 home for those regions. It is deliberately NOT one of the documents a reader is sent to: `CLAUDE.md`, `docs/agent-reference/ci-gates.md`, `docs/agent-reference/suppressions.md` and `docs/agent-reference/TRAPS.md` each have exactly one writer during the tooling transformation, and phase 0 is not that writer. Those documents opt in later by carrying the same
markers, which needs no change to the generator: targets are discovered by scanning for the marker, not from a list.

The frozen companion to this file is `scripts/data/doc-registry-preport.json`, which records the row SET of every provider as it stood before the ports began. A count floor cannot catch a silent drop -- a floor of 300 still passes after 88 of 388 rows vanish, and count equality still passes when 88 are swapped for 88 others -- so membership is the only instrument that names what
was lost, and it only works if it was recorded first.

## Gates

<!-- >>> gen-docs: gates -->
<!-- Derived from the COMMITTED LOCK, never from scripts/ci-runner/manifest.ts. That file is a -->
<!-- single-writer file behind the root driver's merge queue for this whole program, and every -->
<!-- extra reader of it is one more thing the registry workstream has to carry across; two -->
<!-- readers were drained onto the lock the same day this provider was switched onto it. The -->
<!-- swap was proved a no-op on content: same row set, same count, no duplicates either side. -->

Scans: scripts/ci-runner/gates.lock.json, the committed projection of the manifest that `check:ci-gen-gates` keeps faithful.

| Gate | Runs in CI as | Is gate | Slow |
|---|---|---|---|
| build:cli | local-only | no | no |
| build:packages | local-only | no | no |
| build:www | quality-www-build / Build www (produces dist/route-manifest.json) | no | yes |
| check:actions | quality-code / Action freshness | yes | no |
| check:ci-account-backup | quality-account / Run account backup tests | yes | yes |
| check:ci-account-boot-matrix | quality-account / Account boot matrix | yes | yes |
| check:ci-account-bounded-lists | quality-account / Account pages render fetched lists through DataTable | yes | no |
| check:ci-account-client-routes | quality-account / Account portal request paths have a server route | yes | no |
| check:ci-account-config-auth | quality-account / Check config token auth requires org membership | yes | no |
| check:ci-account-env-retired | quality-security / Account env files retired | yes | no |
| check:ci-account-layer-isolation | quality-code / Check account route layer isolation | yes | yes |
| check:ci-account-live-state-leases | quality-account / Account live states carry a lease and a reconciler | yes | no |
| check:ci-account-no-admin-role | quality-account / Check no admin user role (must be root) | yes | no |
| check:ci-account-no-node-env-routes | quality-account / Assert no NODE_ENV branching in account routes | yes | no |
| check:ci-account-no-raw-fetch | quality-account / Account portal requests go through deadlineFetch | yes | no |
| check:ci-account-onboarding | quality-content / Validate account onboarding splash against canonical tutorials | yes | no |
| check:ci-account-page-docs | quality-account / Every account page links its docs | yes | yes |
| check:ci-account-page-reachability | quality-account / Account pages reachable from the menu or another page | yes | no |
| check:ci-account-portal | quality-packages / Check account portal (typecheck + build) | yes | yes |
| check:ci-account-probes | quality-static / Dev-stack liveness probes | yes | no |
| check:ci-account-provider-assets | quality-account / Check account provider logo assets | yes | no |
| check:ci-account-raw-keys | quality-i18n / Account raw i18n keys | yes | no |
| check:ci-account-scope-audit | quality-account / Check scope registry audit | yes | no |
| check:ci-account-server | quality-account / Run account integration tests | yes | yes |
| check:ci-actionlint | quality-code / Workflow lint (actionlint) | yes | no |
| check:ci-actions-allowlist | quality-static / Actions allowlist | yes | no |
| check:ci-actions-vars | quality-security / GitHub Actions variables | yes | no |
| check:ci-advisory-watch | local-only | yes | no |
| check:ci-agent-browser-exit | quality-static / agent-browser exit status | yes | no |
| check:ci-agent-hint-liveness | quality-content / Agent hints can actually fire | yes | no |
| check:ci-agent-model-roster | quality-content / Agent model roster matches its documented reasons | yes | no |
| check:ci-agent-session-archival | quality-branch / Agent session archival | yes | no |
| check:ci-ai-command-cards | quality-code / AI command cards cover every proxy-capable command | yes | no |
| check:ci-ai-lab | quality-ai-lab / Run ai-lab lint, format, typecheck and tests | yes | yes |
| check:ci-ai-scenarios-tier0 | quality-ai-lab / Run the ai-lab tier-0 scenarios | yes | yes |
| check:ci-allowlist-key-matching | quality-static / Allowlist key matching | yes | no |
| check:ci-anchor-integrity | quality-www-build / Redirects | yes | yes |
| check:ci-app-admin-perm | quality-code / App admin permission | yes | no |
| check:ci-astro-compiles | quality-content / Every Astro file compiles | yes | no |
| check:ci-audit-coverage | quality-static / Check audit logging coverage for CLI operations | yes | no |
| check:ci-aws-credential-bridge | quality-code / AWS credential bridge | yes | no |
| check:ci-aws-resolver | quality-static / aws resolver | yes | no |
| check:ci-backup-bucket-conformance | quality-code / Backup bucket conformance | yes | no |
| check:ci-backup-credential-isolation | quality-security / Backup credential isolation | yes | no |
| check:ci-backup-manifest-shape-parity | quality-code / Backup manifest shape parity | yes | no |
| check:ci-backup-protocol-conformance | quality-code / Backup protocol conformance | yes | no |
| check:ci-bao-map | quality-security / OpenBao secret map | yes | no |
| check:ci-baseline-key-semantics | quality-content / Baseline key semantics | yes | no |
| check:ci-bash-lib-ported | quality-static / Bash-lib port completeness | yes | no |
| check:ci-blog-frontmatter | quality-content / Blog posts carry the reader contract | yes | no |
| check:ci-blueprint-manifests | quality-code / Blueprint manifests | yes | no |
| check:ci-bootstrap-idempotency | quality-code / Bootstrap paths install through the dependency stamp | yes | no |
| check:ci-breakpoint-drift | quality-code / Breakpoint drift | yes | no |
| check:ci-brochures | quality-content / Brochures are sourced and current | yes | no |
| check:ci-browser-smoke | quality-www-build / Browser smoke | yes | yes |
| check:ci-budget-freshness | quality-security / CI time budget freshness | yes | yes |
| check:ci-builder-env-contract | quality-code / Builder env contract | yes | no |
| check:ci-bws-map | quality-security / Bitwarden secret map | yes | no |
| check:ci-bws-map-live | local-only | yes | no |
| check:ci-bws-pr-path | quality-security / Bitwarden PR-path credentials | yes | no |
| check:ci-bws-rotation-notice | quality-security / BWS rotation notice | yes | no |
| check:ci-bws-step-scope | quality-security / Bitwarden step-scoped secrets | yes | no |
| check:ci-captcha-recovery | quality-www-build / Captcha recovery | yes | no |
| check:ci-ceph-image-pin | quality-code / Ceph image pin freshness | yes | no |
| check:ci-cf-inventory | quality-security / Cloudflare inventory | yes | yes |
| check:ci-cf-inventory-readonly | quality-security / Cloudflare inventory (read-only) | yes | yes |
| check:ci-changed-selection | quality-code / Changed-file selection contract | yes | no |
| check:ci-checkout-cone | quality-static / Checkout cone covers what steps run | yes | no |
| check:ci-cli-contract | quality-packages / CLI contract | yes | no |
| check:ci-cli-contract-coverage | quality-packages / CLI contract coverage | yes | no |
| check:ci-cli-doc-coverage | quality-code / CLI docs stay in sync with their scripts' real flags | yes | no |
| check:ci-cli-proxy-safe-output | quality-static / CLI proxy-safe output | yes | no |
| check:ci-client-bundle-budget | quality-www-build / SEO | yes | yes |
| check:ci-client-i18n | quality-i18n / Client i18n freshness | yes | no |
| check:ci-command-planes | quality-code / Command planes | yes | no |
| check:ci-command-tree | quality-code / Command tree | yes | no |
| check:ci-commit-citations | quality-branch / Commit citations | yes | no |
| check:ci-compose-env | quality-static / Compose env | yes | no |
| check:ci-config-migrations | quality-packages / Check config-migration runner + fixtures | yes | no |
| check:ci-config-parity | quality-static / Account config parity | yes | no |
| check:ci-config-server-key-constant | quality-security / Config server key constant confined | yes | no |
| check:ci-container-build-context | quality-static / Container build context | yes | no |
| check:ci-content-quality | quality-content / Check content for AI slop patterns | yes | no |
| check:ci-control-in-string | quality-code / Controls are not written inside string literals | yes | no |
| check:ci-control-vacuity | quality-code / Control-first gates prove their plant landed | yes | no |
| check:ci-css-dom-refs | quality-content / CSS DOM references | yes | no |
| check:ci-cta-bolt | quality-www-build / CTA bolt | yes | yes |
| check:ci-de-orthography | quality-content / German orthography | yes | no |
| check:ci-dead-bash | quality-code / Dead bash | yes | yes |
| check:ci-dead-case-arms | test: .ci/rediacc_ci/tests/gates/test_gate_dead_case_arms.py | yes | no |
| check:ci-dead-css | quality-content / Dead CSS | yes | no |
| check:ci-dead-python | quality-static / Dead Python | yes | yes |
| check:ci-dead-service-methods | quality-content / Dead service methods | yes | no |
| check:ci-dead-translation-keys | quality-i18n / Dead translation keys | yes | no |
| check:ci-decision-ids | quality-branch / Decision ids | yes | no |
| check:ci-deploy-inventory | local-only | yes | yes |
| check:ci-deploy-inventory-static | quality-security / Deploy inventory (static half) | yes | no |
| check:ci-design-tree | quality-code / Design tree | yes | no |
| check:ci-destructive-migrations | quality-account / Destructive account migrations declare a prerequisite or a reason | yes | no |
| check:ci-detect-wasm | quality-go / Check the detector WASM rebuilds from the renet gitlink | yes | no |
| check:ci-devbox-exec | quality-code / Devbox exec invocation | yes | no |
| check:ci-devcontainer-scripts | quality-code / Devcontainer script stderr visibility | yes | no |
| check:ci-disclosure | quality-content / Published content discloses no internals | yes | no |
| check:ci-dist-raw-translation-keys | quality-www-build / Raw translation keys | yes | yes |
| check:ci-dist-solution-videos | quality-www-build / Solution videos point at the CDN | yes | yes |
| check:ci-dkim-notify | quality-content / DKIM notify DNS | yes | no |
| check:ci-docker-image-freshness | quality-content / Docker image freshness | yes | no |
| check:ci-docker-npm-pins | quality-code / Dockerfile npm pins | yes | no |
| check:ci-dockerfile-mirror-resilience | quality-static / Dockerfile mirror resilience | yes | no |
| check:ci-docs-browse-invariants | quality-content / Docs browse invariants | yes | no |
| check:ci-docs-copy-units | quality-content / Docs code-block copy units | yes | no |
| check:ci-docs-frontmatter | quality-content / Docs front matter matches the content schema | yes | no |
| check:ci-docs-proofs | quality-content / Docs sections still match their code proofs | yes | yes |
| check:ci-docs-render-parity | quality-www-build / Docs render parity | yes | yes |
| check:ci-docs-structure-parity | quality-i18n / Docs structure parity | yes | no |
| check:ci-docs-thumb-coverage | quality-content / Docs thumbnail coverage | yes | no |
| check:ci-domain-partition | quality-code / scripts/ domain partition | yes | no |
| check:ci-drill-verdicts | quality-static / Drill verdict logic | yes | no |
| check:ci-durable-paths-tracked | quality-static / Durable paths are not gitignored | yes | no |
| check:ci-e2e-case-blind | quality-content / E2E case-blind assertions | yes | no |
| check:ci-e2e-coverage | quality-content / Check E2E test coverage for all renet functions | yes | no |
| check:ci-e2e-skip-hygiene | quality-content / Check E2E skip hygiene (no collected-then-skipped suites) | yes | no |
| check:ci-editorconfig | quality-static / EditorConfig | yes | yes |
| check:ci-em-dash-surfaces | quality-i18n / Em dash surfaces | yes | no |
| check:ci-embed-arch-parity | quality-go / Check embed arch parity | yes | no |
| check:ci-embed-asset-freshness | quality-go / Check embed-asset upstream freshness | yes | yes |
| check:ci-embed-asset-versions | quality-go / Check embedded asset versions match their pins | yes | no |
| check:ci-embed-credits | quality-go / Check embed credits consistency | yes | no |
| check:ci-enumeration-vacuity | quality-code / Enumeration vacuity | yes | no |
| check:ci-env-file-adoption | quality-static / Env file adoption | yes | no |
| check:ci-env-registry | quality-static / Env registry | yes | yes |
| check:ci-environment-names | quality-static / Environment names | yes | no |
| check:ci-external-links | quality-content / External links | yes | yes |
| check:ci-fetch-integrity | quality-code / CI fetch integrity | yes | no |
| check:ci-fetch-retry | quality-code / Fetch retry | yes | no |
| check:ci-fixture-event-timestamps | quality-code / Fixture event timestamps | yes | no |
| check:ci-form-validation | test: .ci/rediacc_ci/tests/gates/test_gate_form_validation.py | yes | no |
| check:ci-format-scope | quality-code / Format command covers its config's scope | yes | yes |
| check:ci-gate-argv | quality-static / Gate argv | yes | no |
| check:ci-gate-contract | quality-code / Gate contract | yes | no |
| check:ci-gate-cwd-independence | quality-code / Gate cwd independence | yes | no |
| check:ci-gate-mutations | quality-code / Gate mutations | yes | no |
| check:ci-gate-paths-honest | quality-i18n / Gate paths are honest | yes | yes |
| check:ci-gate-prerequisites | quality-code / Gate prerequisites | yes | no |
| check:ci-gate-reachability-coverage | quality-static / Gate-reachability probe agrees with registrations | yes | no |
| check:ci-gate-test-real-file-plants | quality-code / Gate-test real-file plants | yes | yes |
| check:ci-gate-tree-writes | quality-code / Gates that write the real tree declare it | yes | yes |
| check:ci-gen-gates | quality-code / Gate declarations agree | yes | yes |
| check:ci-generated-artifacts | quality-code / Generated artifacts registry | yes | yes |
| check:ci-gh-retry-reads | quality-static / GitHub reads retry transient faults | yes | no |
| check:ci-git-history-depth | quality-static / Git history depth | yes | no |
| check:ci-git-op-conditionals | quality-code / Git-op conditional guards | yes | no |
| check:ci-git-tool-safety | quality-code / Mediated git tool stays lease-only and dry-run by default | yes | no |
| check:ci-glossary | quality-i18n / Glossary | yes | no |
| check:ci-go-deps | quality-go / Check Go dependency freshness | yes | yes |
| check:ci-go-module-sync | quality-go / Check Go module sync against the renet worktree | yes | no |
| check:ci-go-tool-path | quality-code / Go tool PATH | yes | no |
| check:ci-greenlight-closures | quality-code / Greenlight closure paths | yes | no |
| check:ci-guard-mention-anchoring | quality-code / Guard mention anchoring | yes | yes |
| check:ci-guard-mutations | quality-packages / Guard mutations | yes | yes |
| check:ci-guard-mutations-hooks | quality-packages / Guard mutations (hook guards) | yes | yes |
| check:ci-health-coverage | quality-static / Health probe coverage | yes | no |
| check:ci-hint-corpus | quality-content / Behavioral hints can actually fire | yes | no |
| check:ci-hook-cross-os | quality-static / Hook cross-OS seams | yes | no |
| check:ci-hook-exec-baseline | quality-static / Hook exec baseline | yes | no |
| check:ci-hook-integrity | quality-code / Hook integrity | yes | no |
| check:ci-hooks-resolvable | quality-static / Hooks resolvable | yes | no |
| check:ci-host-toolchain-coverage | quality-code / Host toolchain runtime coverage | yes | no |
| check:ci-hydration-clean | test: .ci/rediacc_ci/tests/gates/test_gate_hydration_clean.py | yes | no |
| check:ci-i18n-account-email-templates | quality-i18n / Account email templates | yes | no |
| check:ci-i18n-account-key-usage | quality-i18n / Account i18n key usage | yes | no |
| check:ci-i18n-cli-help-render | quality-i18n / CLI i18n help render | yes | no |
| check:ci-i18n-cli-key-usage | quality-i18n / CLI i18n key usage | yes | no |
| check:ci-i18n-completeness | quality-i18n / Translation completeness | yes | no |
| check:ci-i18n-cross-locale-core | quality-i18n / i18n cross-locale | yes | no |
| check:ci-i18n-docs-inline | quality-i18n / Docs inline translations | yes | no |
| check:ci-i18n-docs-untranslated | quality-i18n / Docs untranslated text | yes | no |
| check:ci-i18n-english-only | quality-i18n / English-only edits | yes | no |
| check:ci-i18n-hardcoded-strings | quality-i18n / Component hardcoded strings | yes | no |
| check:ci-i18n-hashes | quality-i18n / Translation hashes | yes | no |
| check:ci-i18n-ledger-growth | quality-i18n / i18n ledger growth | yes | no |
| check:ci-i18n-locale-only | quality-i18n / Locale-only edits | yes | no |
| check:ci-i18n-media | quality-i18n / Tutorial media | yes | no |
| check:ci-i18n-naturalization | quality-i18n / i18n naturalization | yes | no |
| check:ci-i18n-value-types | quality-content / i18n value types match English | yes | no |
| check:ci-i18n-www-cli-docs | quality-i18n / www CLI docs | yes | no |
| check:ci-i18n-www-comparison-refs | quality-i18n / www comparison refs | yes | no |
| check:ci-i18n-www-content | quality-i18n / www content | yes | no |
| check:ci-i18n-www-content-accuracy | quality-i18n / www content accuracy | yes | no |
| check:ci-i18n-www-docs-cli-usage | quality-i18n / www docs CLI usage | yes | no |
| check:ci-i18n-www-landing-cli-usage | quality-i18n / www landing CLI usage | yes | no |
| check:ci-i18n-www-translation-freshness | quality-i18n / www translation freshness | yes | no |
| check:ci-illustration-contract | quality-content / Dead CSS | yes | no |
| check:ci-import-order | quality-code / Import order | yes | no |
| check:ci-inline-suppressions | quality-code / Inline suppression markers | yes | yes |
| check:ci-inner-timeout-reachable | quality-code / Inner kill timers are reachable | yes | no |
| check:ci-install-sh-config | quality-static / install.sh config tests | yes | no |
| check:ci-install-table | quality-static / Install table | yes | no |
| check:ci-job-aggregation | quality-code / CI job aggregation | yes | no |
| check:ci-jq-boolean-default | quality-code / jq boolean defaults | yes | no |
| check:ci-judged-rule-wiring | quality-code / Judged rule wiring | yes | no |
| check:ci-knip-blockers | quality-code / knip BLOCKER reasons | yes | no |
| check:ci-label-inventory | test: .ci/rediacc_ci/tests/gates/test_gate_label_inventory.py | yes | no |
| check:ci-label-refs | test: .ci/rediacc_ci/tests/gates/test_gate_label_references.py | yes | no |
| check:ci-landmarks | quality-www-build / Landmarks | yes | yes |
| check:ci-lane-budget | quality-code / Lane budget | yes | yes |
| check:ci-language-policy | quality-static / Language policy | yes | no |
| check:ci-layout-overflow | test: .ci/rediacc_ci/tests/gates/test_gate_layout_overflow.py | yes | no |
| check:ci-legal-translations | quality-i18n / Legal translations | yes | no |
| check:ci-lint-rule-liveness | quality-content / Enabled lint rules can actually fire | yes | no |
| check:ci-lint-rule-units | quality-content / Lint rule unit specs | yes | no |
| check:ci-lint-scope-coverage | quality-code / Every source file reaches a linter | yes | yes |
| check:ci-literal-sources | quality-static / Literal sources | yes | no |
| check:ci-locale-config-divergence | quality-i18n / Locale config divergence | yes | no |
| check:ci-locale-de-contamination | quality-i18n / Locale German contamination | yes | no |
| check:ci-locale-sources | quality-i18n / Locale sources | yes | no |
| check:ci-locale-tutorial-assets | quality-content / Validate per-locale tutorial video assets exist | yes | no |
| check:ci-locale-values | quality-i18n / i18n locale values | yes | no |
| check:ci-lockfile | quality-code / Lockfile | yes | yes |
| check:ci-market-facts | quality-content / Vendor facts are sourced and dated | yes | no |
| check:ci-max-lines | quality-code / No source file exceeds the line-count budget | yes | no |
| check:ci-mcp-docs-parity | quality-content / Check MCP docs parity | yes | no |
| check:ci-mcp-logging-guard | quality-security / MCP credentials never reach a log or a URL | yes | no |
| check:ci-merge-method-prose | quality-code / Instruction files do not prescribe a rejected merge method | yes | no |
| check:ci-model-invocable-commands | quality-code / Model-invocable commands | yes | no |
| check:ci-mutate-check | quality-static / Mutation runner self-test | yes | no |
| check:ci-native-rebuild | quality-code / Native modules rebuilt after every root install | yes | no |
| check:ci-naturalization-model-policy | quality-code / Naturalization model policy | yes | no |
| check:ci-nis2-quotes | quality-content / Verify NIS2 directive quotations match the official source | yes | no |
| check:ci-no-client-key-composition | quality-code / No client-side key composition | yes | no |
| check:ci-no-inline-python | quality-static / No inline Python in JS/TS | yes | no |
| check:ci-no-otlp-creds | build-renet / Assert no OTLP credentials baked into the built binaries | yes | no |
| check:ci-no-rclone-embedded | build-renet / Assert no rclone payload in the embed lockfile, staged assets or built binaries | yes | no |
| check:ci-npmrc | quality-code / Block legacy-peer-deps workarounds | yes | no |
| check:ci-operator-rulings | quality-static / Operator rulings | yes | no |
| check:ci-ops-health | quality-go / Off-box ops health | yes | no |
| check:ci-org-gate-sites | quality-account / Org selection lives in the org gate only | yes | no |
| check:ci-override-ranges | quality-code / Override ranges | yes | no |
| check:ci-overrides-reasons | quality-security / BLOCKER validator — package.json overrides | yes | no |
| check:ci-package-key-budget | quality-code / Package key budget | yes | no |
| check:ci-page-density | quality-www-build / Page density | yes | yes |
| check:ci-page-locale-imports | quality-i18n / Page locale imports | yes | no |
| check:ci-page-title-labels | quality-code / Settings page titles equal their menu labels | yes | no |
| check:ci-paths-origin | quality-code / Paths-origin provenance | yes | yes |
| check:ci-pathspec-scope | quality-static / Pathspec scope | yes | no |
| check:ci-peer-deps | quality-code / Verify no peer dependency conflicts | yes | no |
| check:ci-pin-freshness | quality-code / Pin upstream freshness | yes | yes |
| check:ci-pin-registry | quality-code / Pin registry covers every pin | yes | no |
| check:ci-pipefail-grep-q | quality-code / No racing pipefail/grep -q detectors | yes | no |
| check:ci-plan-bindings | quality-static / Plan bindings | yes | no |
| check:ci-plan-boxes | quality-branch / Plan checkbox ledger | yes | no |
| check:ci-plan-citations | quality-branch / Plan citations | yes | yes |
| check:ci-plan-deps | quality-branch / Plan dependencies | yes | no |
| check:ci-plan-feedback | quality-static / Plan feedback links | yes | no |
| check:ci-plan-folders | quality-branch / Plan folders and retention | yes | yes |
| check:ci-plan-groups | plan-groups / Judge the plan groups | yes | no |
| check:ci-plan-housekeeping | quality-i18n / Plan file housekeeping | yes | yes |
| check:ci-plan-implementation | quality-branch / Plan implementation clock | yes | yes |
| check:ci-plan-live-proof | quality-branch / Plan live proof | yes | yes |
| check:ci-plan-record | quality-branch / Plan records | yes | yes |
| check:ci-plant-proofs | quality-static / Control plant proofs | yes | no |
| check:ci-player-css-scope | quality-www-build / Player CSS scope | yes | yes |
| check:ci-policy-inventory | quality-static / Policy inventory | yes | no |
| check:ci-pool-writer-safety | quality-static / Pool-registered tests do not write the real tree | yes | no |
| check:ci-portal-sitekey-guard | quality-static / Portal site-key guard | yes | no |
| check:ci-pr-condition-ledger | quality-security / PR-condition ledger is current | yes | no |
| check:ci-pr-head-ref-completeness | quality-code / PR_HEAD_REF completeness | yes | no |
| check:ci-pr-task-trailers | quality-code / Every commit names its epic | yes | yes |
| check:ci-pricing-consistency | quality-content / Pricing consistency | yes | no |
| check:ci-probe-parity | quality-static / Capability-probe parity | yes | no |
| check:ci-profiler-coverage | test: .ci/rediacc_ci/tests/gates/test_gate_profiler_coverage.py | yes | no |
| check:ci-prose-duplication | quality-content / PR loop docs carry no duplicated passage | yes | no |
| check:ci-prose-style | quality-content / Check prose style (the work, not the person) | yes | yes |
| check:ci-proxy-cli-manifest | local-only | yes | no |
| check:ci-proxy-configs | quality-static / Proxy configs | yes | no |
| check:ci-proxy-cost-guard | quality-static / Proxy cost guard | yes | no |
| check:ci-proxy-deploy-dry-run | quality-static / Proxy deploy dry run | yes | yes |
| check:ci-proxy-docker-prepull | local-only | yes | yes |
| check:ci-proxy-ensure-nfpm | local-only | yes | no |
| check:ci-proxy-go-unit | local-only | yes | yes |
| check:ci-proxy-image-smoke | proxy-image-smoke / Proxy image smoke | yes | yes |
| check:ci-proxy-license-e2e | local-only | yes | yes |
| check:ci-proxy-linux-packages | local-only | yes | no |
| check:ci-proxy-ops-host-check | local-only | yes | no |
| check:ci-proxy-rdc-update | local-only | yes | no |
| check:ci-proxy-wrangler-dev-e2e | proxy-wrangler-dev / Proxy wrangler dev e2e | yes | yes |
| check:ci-pytest | quality-pytest / Python package tests | yes | yes |
| check:ci-python-control-plants | quality-static / Python control plants | yes | no |
| check:ci-python-gate-deps | quality-static / Python gate deps | yes | no |
| check:ci-python-lint | quality-static / Python lint + format (ruff) | yes | no |
| check:ci-python-types | quality-static / Python types (mypy) | yes | yes |
| check:ci-quality-complete | quality-wiring / Quality shard aggregation | yes | no |
| check:ci-rdc-native | quality-static / rdc.sh wrapper budget and --native arms | yes | no |
| check:ci-rdc-sh-env | quality-static / rdc.sh env tests | yes | no |
| check:ci-record-paths | quality-static / Record paths and fixed widths | yes | yes |
| check:ci-recovery-context | quality-go / Check recovery functions get an uncancellable context | yes | no |
| check:ci-redirect-integrity | quality-www-build / Redirects | yes | yes |
| check:ci-redirects | quality-www-build / Redirects | no | yes |
| check:ci-reggate-debt | quality-branch / Reggate debt | yes | no |
| check:ci-region-consistency | quality-static / Region consistency | yes | no |
| check:ci-regions-sync | test: .ci/rediacc_ci/tests/gates/test_gate_regions_sync.py | yes | no |
| check:ci-release-bump-skip | test: .ci/rediacc_ci/tests/gates/test_gate_dispatch_release.py | yes | no |
| check:ci-release-key-canonical | quality-security / Release key canonical | yes | no |
| check:ci-release-note-trailers | quality-submodule-branches / Release-Note trailers | yes | no |
| check:ci-release-signing-coverage | quality-security / Release signing coverage | yes | no |
| check:ci-removed-env-vars | quality-code / Removed env vars stay removed | yes | no |
| check:ci-renet | quality-renet / Run renet quality | yes | yes |
| check:ci-renet-govulncheck | quality-go / Renet govulncheck | yes | yes |
| check:ci-renet-test-map | quality-go / Renet test map and mapped Go tests | yes | yes |
| check:ci-renet-tiers | local-only | yes | no |
| check:ci-renet-types | quality-go / Check renet types freshness | yes | yes |
| check:ci-retention-knob-parity | quality-code / Retention knob parity | yes | no |
| check:ci-retired-commands | quality-content / Retired commands in docs | yes | no |
| check:ci-retired-terms | quality-code / Retired terms | yes | no |
| check:ci-review-resolutions | quality-branch / Review resolutions | yes | yes |
| check:ci-rubric-calibration | quality-code / Rubric calibration | yes | no |
| check:ci-rule-registry | quality-content / Licensing rules agree in every language | yes | yes |
| check:ci-run-animation-coverage | quality-code / Check run animation overlays against the contract, renet and the console keys | yes | no |
| check:ci-runner-advice | quality-static / Runner sizing advice | yes | no |
| check:ci-runner-selftest | quality-code / CI runner selftest | yes | yes |
| check:ci-runtime-imports-are-deps | quality-code / Runtime imports are dependencies | yes | no |
| check:ci-scans-tracked-paths | quality-static / CI executes only tracked paths | yes | no |
| check:ci-scenario-replay-coverage | quality-packages / Scenario replay covers every chat message field | yes | no |
| check:ci-schema-call-sites | quality-static / Schema call sites | yes | no |
| check:ci-schema-coverage | quality-code / Schema coverage | yes | no |
| check:ci-scope-completeness | quality-security / Scope completeness | yes | no |
| check:ci-scope-mirrors | quality-content / PR scope rules agree with their CLAUDE.md source | yes | no |
| check:ci-scope-scripts-reachability | quality-security / Scope map, reachable scripts/ paths force full CI | yes | no |
| check:ci-script-exec-bit | quality-code / Block non-executable invoked scripts | yes | no |
| check:ci-search-index | quality-i18n / Search index | yes | no |
| check:ci-secret-reachability | quality-code / Secret reachability | yes | no |
| check:ci-secret-scope | quality-security / Secret scope | yes | no |
| check:ci-secret-supply | quality-static / Secret supply | yes | no |
| check:ci-security-audit | quality-security / Audit | yes | yes |
| check:ci-security-levels | quality-account / Org security levels match the account schema | yes | no |
| check:ci-selftest-reachability | quality-code / Selftest entry points are CI-reachable | yes | no |
| check:ci-sentence-wrapping | quality-content / Sentence wrapping | yes | no |
| check:ci-seo | quality-www-build / SEO | no | yes |
| check:ci-seo-core | quality-www-build / SEO | yes | yes |
| check:ci-settings-registry | quality-static / Settings registry | yes | no |
| check:ci-settings-ui-lint-exclusions | quality-account / Settings-UI lint exclusions carry a reason and only shrink | yes | yes |
| check:ci-setup-idempotency | quality-code / Setup path idempotency | yes | no |
| check:ci-setup-port-parity | quality-static / Setup port parity | yes | no |
| check:ci-shape-duplication | quality-code / Shape duplication | yes | no |
| check:ci-shard-manifest-coverage | quality-go / Shard manifest coverage | yes | no |
| check:ci-shared-constant-duplication | quality-code / Shared constant duplication | yes | no |
| check:ci-shared-esm-resolvable | quality-packages / Shared ESM resolvable | yes | no |
| check:ci-shell-commands | quality-static / Shell commands exist on the runner image | yes | no |
| check:ci-shell-format | quality-static / Shell format | yes | no |
| check:ci-shell-lint | quality-static / Shell lint | yes | yes |
| check:ci-shell-size | quality-code / Shell file size | yes | no |
| check:ci-silent-failures | quality-static / Silent-failure patterns | yes | no |
| check:ci-skill-size | quality-content / Self-improving skill size | yes | no |
| check:ci-skip-constructs | quality-code / Test skip constructs need an operator ruling | yes | yes |
| check:ci-solution-video-engine | quality-content / Validate solution narration engine is current | yes | no |
| check:ci-solution-videos | quality-content / Validate localized solution videos exist | yes | no |
| check:ci-source-rules | quality-code / Source-authored lint rules, host-run | yes | yes |
| check:ci-ssr-locale | quality-www-build / SSR locale | yes | yes |
| check:ci-staging-tag-guard | quality-security / Staging tag guard | yes | no |
| check:ci-standalone-selftests | quality-code / Standalone selftests | yes | yes |
| check:ci-subscription-schema | quality-go / Check subscription schema consistency | yes | no |
| check:ci-suppression-liveness | quality-security / Suppression liveness — are our allowlist entries still needed? | yes | no |
| check:ci-svg-theme-reach | quality-content / SVG theme reach | yes | no |
| check:ci-swallowed-failures | quality-code / Swallowed failures | yes | no |
| check:ci-syncpack-reasons | quality-security / BLOCKER validator — syncpack versionGroups | yes | no |
| check:ci-syncpack-sources | quality-code / syncpack source coverage | yes | no |
| check:ci-terms-version | quality-content / Terms version | yes | no |
| check:ci-test-account-web | quality-packages / Account portal unit tests | yes | yes |
| check:ci-test-file-orphans | quality-security / Test-file orphan check | yes | no |
| check:ci-test-gate-wiring | quality-content / Test-gate wiring | yes | no |
| check:ci-test-scripts-reachable | quality-code / Test suites are CI-reachable | yes | no |
| check:ci-texts-in-code | quality-code / Texts in code | yes | no |
| check:ci-theme-contrast | quality-account / Theme styles and default tokens keep their contrast | yes | no |
| check:ci-timeout-headroom | quality-static / CI job timeout headroom | yes | no |
| check:ci-tmpfs-health | quality-code / Tmpfs health | yes | no |
| check:ci-tofu-schema | quality-packages / OpenTofu provider schema | yes | yes |
| check:ci-toolchain-env-dockerfile-sync | quality-code / Toolchain env/Dockerfile sync | yes | no |
| check:ci-toolchain-pins | quality-code / Toolchain pins | yes | no |
| check:ci-tracked-credentials | quality-code / Tracked credentials | yes | no |
| check:ci-tracked-sidecars | quality-static / Tracked runtime sidecars | yes | no |
| check:ci-trap-registry | quality-code / Trap registry dispositions | yes | no |
| check:ci-tree-shape | quality-static / Tree shape | yes | yes |
| check:ci-turnstile-drift | quality-static / Turnstile widget drift | yes | no |
| check:ci-tutorial-caption-sync | quality-content / Validate published tutorial word-timing sync (real ASR alignment, not estimated) | yes | no |
| check:ci-tutorial-card-fonts | quality-content / Validate tutorial card fonts cover every locale | yes | yes |
| check:ci-tutorial-casts | quality-content / Block fallback hacks and error output in tutorial recordings | yes | no |
| check:ci-tutorial-cli-validity | quality-content / Tutorial CLI validity | yes | no |
| check:ci-tutorial-commands | quality-content / Validate tutorial commands against the live CLI and for non-interactive runs | yes | no |
| check:ci-tutorial-healthcheck-headroom | quality-packages / Tutorial healthcheck headroom | yes | no |
| check:ci-tutorial-no-skips | quality-content / Tutorials cannot skip themselves | yes | no |
| check:ci-tutorial-parity | quality-content / Validate tutorial cast/storyboard/transcript/mdx parity | yes | no |
| check:ci-tutorial-render-queue | test: .ci/rediacc_ci/tests/gates/test_gate_tutorial_render_queue.py | yes | no |
| check:ci-typecheck-scope-coverage | quality-code / Typecheck scope coverage | yes | yes |
| check:ci-unsatisfiable-pid-wait | quality-code / Wait loops can exit | yes | no |
| check:ci-unverified-downloads | quality-code / Check every Dockerfile download is cryptographically verified | yes | no |
| check:ci-vendored-blocker-derivation | quality-static / Vendored blocker derivation | yes | no |
| check:ci-video-player-invariants | quality-content / Video player invariants | yes | no |
| check:ci-viewport-unit-mixing | quality-content / Dead CSS | yes | no |
| check:ci-visual-kit | quality-account / Product pictures draw from the visual kit | yes | no |
| check:ci-vocabulary-parity | quality-account / Portal and CLI share one vocabulary | yes | no |
| check:ci-watch-recipe | quality-code / CI-watch recipe has one source | yes | no |
| check:ci-windows-image-expiry | quality-static / Windows evaluation image expiry | yes | no |
| check:ci-worker-observability-budget | quality-static / Worker observability budget | yes | no |
| check:ci-worker-secret-names | quality-code / Worker secret names | yes | no |
| check:ci-workflow-env-provision | quality-static / Workflow env provision | yes | no |
| check:ci-workflow-gates | quality-code / Workflow structural gates | yes | no |
| check:ci-workflow-invariants | test: .ci/rediacc_ci/tests/gates/test_gate_ci_workflow_invariants.py | yes | no |
| check:ci-workflow-submodule-deps | quality-code / Workflow submodule deps | yes | yes |
| check:ci-workflows | quality-code / Workflow banned patterns | yes | no |
| check:ci-worklist-event-builders | quality-code / Worklist event builders | yes | no |
| check:ci-worklist-path-resolution | quality-code / Worklist path resolution | yes | no |
| check:ci-www-build-token | quality-code / www build token | yes | no |
| check:cli-docs | quality-i18n / CLI docs | yes | no |
| check:cli-examples | quality-code / CLI examples | yes | yes |
| check:deps | quality-content / External dependency freshness | yes | yes |
| check:format | quality-code / Format | yes | no |
| check:i18n:key-usage | quality-i18n / Translation key usage | yes | yes |
| check:lint | quality-code / Lint | yes | yes |
| check:test-cli | quality-packages / Run CLI unit tests | yes | yes |
| check:test-e2e-unit | quality-packages / Run e2e-tests unit suite | yes | no |
| check:test-provisioning | quality-packages / Run provisioning unit tests | yes | no |
| check:test-shared | quality-packages / Run shared package tests | yes | no |
| check:test-shared-pq-node | quality-packages / PQ known answers on Node 26 | yes | no |
| check:test-workers | quality-www-build / Worker unit tests (workers/www, proxy, ops-health, mcp, account, signer) | yes | yes |
| check:test-www | quality-packages / Run www unit tests | yes | no |
| check:test:tutorial-player | quality-packages / Tutorial player release gate | yes | yes |
| check:types | quality-code / TypeScript | yes | yes |
| check:types:incremental | local-only | yes | yes |
| check:version | quality-code / Versions | yes | no |
| docs:proof | local-only | no | no |
| env:register | local-only | no | no |
| gen:docs | local-only | no | no |
| gen:gates | local-only | no | no |
| gen:gates-lock | local-only | no | no |
| legal:translations | local-only | no | no |
| lint:unused | quality-code / Unused exports (knip) | yes | no |
| login:bench | local-only | no | no |
| mobile | local-only | no | no |
| pins | local-only | no | no |
| release:local | local-only | no | no |
| settings | local-only | no | no |
| shard:place | local-only | no | no |
| test:install-script | quality-static / Install-script tests | yes | no |
| test:onprem | local-only | no | no |
| test:write-once-guard | quality-static / Write-once guard tests | yes | no |
| vm:check | local-only | no | no |

446 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## Hook guards

<!-- >>> gen-docs: hook-guards -->
<!-- Chains come from the `hooks` wiring in .claude/settings.json, not from a hand-kept chain -->
<!-- list: check-hook-integrity.sh's own comment records post-bash missing from its array -->
<!-- until 2026-08-28, which left two registered guards outside every inventory. A guard in a -->
<!-- wired directory that no event names is listed here with Reached = (nothing), which is the -->
<!-- interesting residue: a file beside the live guards that nothing can reach. -->

Scans: the `hooks` wiring in .claude/settings.json, closed transitively over the tracked files under .claude/hooks/ and .claude/rediacc_hooks/.

| Hook file | Events | Reached | Language |
|---|---|---|---|
| .claude/hooks/chain-head.sh | PostToolUse, PreToolUse | settings.json | sh |
| .claude/hooks/context/band-notice.py | (none) | via .claude/hooks/context/test-context-bands.py | py |
| .claude/hooks/context/ctx_budget.py | (none) | via .claude/hooks/context/band-notice.py | py |
| .claude/hooks/context/epoch-reset.py | (none) | via .claude/hooks/context/ctx_budget.py | py |
| .claude/hooks/context/onboard.py | (none) | via .claude/hooks/context/ctx_budget.py | py |
| .claude/hooks/context/precompact-floor.py | PreCompact | settings.json | py |
| .claude/hooks/context/stop-hook-edit-check.py | (none) | via .claude/rediacc_hooks/lifecycle.py | py |
| .claude/hooks/context/test-context-bands.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/context/test-onboard-treemap.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/lib/sanctioned.py | (none) | via .claude/hooks/stop/test-adhoc-watch.py | py |
| .claude/hooks/post-bash/arm_ci_watch.py | (none) | via .claude/hooks/post-bash/test-two-tree.py | py |
| .claude/hooks/post-bash/cancel_old_ci.py | (none) | via .claude/hooks/post-bash/arm_ci_watch.py | py |
| .claude/hooks/post-bash/github_status_note.py | (none) | via .claude/rediacc_hooks/lifecycle.py | py |
| .claude/hooks/post-bash/loop_speed_note.py | (none) | via .claude/rediacc_hooks/lifecycle.py | py |
| .claude/hooks/post-bash/refresh_pr_body.py | (none) | via .claude/hooks/post-bash/test-two-tree.py | py |
| .claude/hooks/post-bash/review_commit.py | (none) | via .claude/hooks/post-bash/test-two-tree.py | py |
| .claude/hooks/post-bash/test-two-tree.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/post-bash/test-writers-now-note.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/post-bash/writers_now_note.py | (none) | via .claude/hooks/post-bash/test-writers-now-note.py | py |
| .claude/hooks/post-tool/agent_spawn.py | (none) | via .claude/hooks/stop/test-oneagent-oneitem.py | py |
| .claude/hooks/post-tool/commit_remind.py | (none) | via .claude/hooks/post-tool/agent_spawn.py | py |
| .claude/hooks/profile/bash_env.sh | (none) | via .claude/rediacc_hooks/tests/test_bash_env_lease_tmpdir.py | sh |
| .claude/hooks/stop/calibrate-judge-rules.py | (none) | (nothing) | py |
| .claude/hooks/stop/test-adhoc-watch.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-always-tier.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-autolease.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-backlog.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-bgsweep.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-branch-sync-floor.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-ci-carried.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-ci-fixing.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-ci-rerun.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-completion-evidence.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-deadsession-cited.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-defer-settle.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-deflect.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-depgate.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-epic-budget.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-hosttemp.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-judge-schema.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-landclaim.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-landing-loopnext.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-landing-scope.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-landing-stack.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-landing-store.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-landing-wiring.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-landwait.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-lease-quoted-until.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-oneagent-oneitem.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-opshealth.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-plan-boxes-items.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-plan-status-parse.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-plandeps.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-planenforce.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-planfile.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-planindex.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-planrec.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-pollwait.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-popup.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-rebase-consistency.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-red-unrouted.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-reggate-ledger.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-release-hold.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-resume-held.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-review-existence.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-review-mark.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-stategen.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-teammate-idle.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-unknown-flag.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_deployinv.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_previewsmoke.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_review-security.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_reviewsec.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_roster_liveness.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_spawntrack.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_wake.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_worktrees.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/test-wl_writersnow-refill.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/hooks/stop/wl_admit.py | (none) | via .claude/rediacc_hooks/guards/block_plan_without_depends.py | py |
| .claude/hooks/stop/wl_agents.py | (none) | via .claude/rediacc_hooks/guards/block_settled_questions.py | py |
| .claude/hooks/stop/wl_armed.py | (none) | via .claude/hooks/stop/test-wl_writersnow-refill.py | py |
| .claude/hooks/stop/wl_away.py | (none) | via .claude/rediacc_hooks/guards/block_away_questions.py | py |
| .claude/hooks/stop/wl_backlog.py | (none) | via .claude/hooks/stop/test-backlog.py | py |
| .claude/hooks/stop/wl_benchblock.py | (none) | via .claude/rediacc_hooks/lifecycle.py | py |
| .claude/hooks/stop/wl_bgsweep.py | (none) | via .claude/hooks/stop/test-bgsweep.py | py |
| .claude/hooks/stop/wl_boxaudit.py | (none) | via .claude/hooks/context/test-onboard-treemap.py | py |
| .claude/hooks/stop/wl_boxjudge.py | (none) | via .claude/rediacc_hooks/tests/test_wl_box_judge_verb.py | py |
| .claude/hooks/stop/wl_boxready.py | (none) | via .claude/hooks/post-bash/test-writers-now-note.py | py |
| .claude/hooks/stop/wl_bravedefault.py | (none) | via .claude/hooks/stop/test-judge-schema.py | py |
| .claude/hooks/stop/wl_checklist.py | (none) | via .claude/hooks/stop/test-always-tier.py | py |
| .claude/hooks/stop/wl_checks.py | (none) | via .claude/hooks/post-tool/commit_remind.py | py |
| .claude/hooks/stop/wl_ci.py | (none) | via .claude/hooks/post-bash/cancel_old_ci.py | py |
| .claude/hooks/stop/wl_cipresence.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_civerdict.py | (none) | via .claude/hooks/post-bash/arm_ci_watch.py | py |
| .claude/hooks/stop/wl_claimcheck.py | (none) | via .claude/hooks/stop/test-completion-evidence.py | py |
| .claude/hooks/stop/wl_classsweep.py | (none) | via .claude/hooks/stop/test-completion-evidence.py | py |
| .claude/hooks/stop/wl_cli.py | (none) | via .claude/hooks/stop/test-defer-settle.py | py |
| .claude/hooks/stop/wl_common.py | (none) | via .claude/hooks/stop/wl_admit.py | py |
| .claude/hooks/stop/wl_core.py | (none) | via .claude/hooks/context/ctx_budget.py | py |
| .claude/hooks/stop/wl_defersettle.py | (none) | via .claude/hooks/stop/test-defer-settle.py | py |
| .claude/hooks/stop/wl_deflect.py | (none) | via .claude/hooks/stop/test-deflect.py | py |
| .claude/hooks/stop/wl_deployinv.py | (none) | via .claude/hooks/stop/test-wl_deployinv.py | py |
| .claude/hooks/stop/wl_effort.py | (none) | via .claude/hooks/stop/test-landing-wiring.py | py |
| .claude/hooks/stop/wl_effort_tune.py | (none) | via .claude/hooks/stop/test-wl_worktrees.py | py |
| .claude/hooks/stop/wl_epic.py | (none) | via .claude/hooks/stop/test-epic-budget.py | py |
| .claude/hooks/stop/wl_feedback_triage.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_floor.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_gatecontract.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_gh.py | (none) | via .claude/hooks/post-bash/arm_ci_watch.py | py |
| .claude/hooks/stop/wl_git.py | (none) | via .claude/hooks/context/ctx_budget.py | py |
| .claude/hooks/stop/wl_handover.py | (none) | via .claude/hooks/stop/test-landing-wiring.py | py |
| .claude/hooks/stop/wl_hints.py | (none) | via .claude/hooks/stop/test-wl_worktrees.py | py |
| .claude/hooks/stop/wl_histfirst.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_hookreport.py | (none) | via .claude/rediacc_hooks/tests/test_githook_timing.py | py |
| .claude/hooks/stop/wl_hosttemp.py | (none) | via .claude/hooks/stop/test-hosttemp.py | py |
| .claude/hooks/stop/wl_judge.py | (none) | via .claude/hooks/stop/test-defer-settle.py | py |
| .claude/hooks/stop/wl_landclaim.py | (none) | via .claude/hooks/stop/test-landclaim.py | py |
| .claude/hooks/stop/wl_landqueue.py | (none) | via .claude/hooks/stop/test-landwait.py | py |
| .claude/hooks/stop/wl_leasehelp.py | (none) | via .claude/hooks/post-bash/writers_now_note.py | py |
| .claude/hooks/stop/wl_lessons.py | (none) | via .claude/hooks/stop/wl_cli.py | py |
| .claude/hooks/stop/wl_lineage.py | (none) | via .claude/hooks/stop/wl_cli.py | py |
| .claude/hooks/stop/wl_liveness.py | (none) | via .claude/hooks/post-bash/writers_now_note.py | py |
| .claude/hooks/stop/wl_liveproof.py | (none) | via .claude/hooks/stop/test-wl_worktrees.py | py |
| .claude/hooks/stop/wl_lkg.py | (none) | via .claude/hooks/stop/worklist.py | py |
| .claude/hooks/stop/wl_longred.py | (none) | via .claude/hooks/stop/test-ci-carried.py | py |
| .claude/hooks/stop/wl_loopspeed.py | (none) | via .claude/hooks/post-bash/loop_speed_note.py | py |
| .claude/hooks/stop/wl_master.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_models.py | (none) | via .claude/hooks/stop/wl_boxjudge.py | py |
| .claude/hooks/stop/wl_opshealth.py | (none) | via .claude/hooks/stop/test-opshealth.py | py |
| .claude/hooks/stop/wl_outcomes.py | (none) | via .claude/hooks/stop/test-wl_worktrees.py | py |
| .claude/hooks/stop/wl_parallel.py | (none) | via .claude/rediacc_hooks/tests/test_wl_stop_parallel.py | py |
| .claude/hooks/stop/wl_plainwords.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_planbind.py | (none) | via .claude/rediacc_hooks/tests/test_wl_planbind.py | py |
| .claude/hooks/stop/wl_planbox.py | (none) | via .claude/hooks/stop/wl_boxaudit.py | py |
| .claude/hooks/stop/wl_planconc.py | (none) | via .claude/hooks/stop/test-plandeps.py | py |
| .claude/hooks/stop/wl_plandeps.py | (none) | via .claude/hooks/stop/test-depgate.py | py |
| .claude/hooks/stop/wl_planenforce.py | (none) | via .claude/hooks/stop/test-depgate.py | py |
| .claude/hooks/stop/wl_planfid.py | (none) | via .claude/hooks/stop/test-planenforce.py | py |
| .claude/hooks/stop/wl_planfile.py | (none) | via .claude/hooks/stop/test-depgate.py | py |
| .claude/hooks/stop/wl_planindex.py | (none) | via .claude/hooks/stop/test-planindex.py | py |
| .claude/hooks/stop/wl_planorder.py | (none) | via .claude/hooks/stop/test-depgate.py | py |
| .claude/hooks/stop/wl_planpreflight.py | (none) | via .claude/hooks/stop/wl_boxaudit.py | py |
| .claude/hooks/stop/wl_planqueue.py | (none) | via .claude/hooks/post-bash/test-writers-now-note.py | py |
| .claude/hooks/stop/wl_planrec.py | (none) | via .claude/hooks/stop/test-depgate.py | py |
| .claude/hooks/stop/wl_pollwait.py | (none) | via .claude/hooks/stop/test-pollwait.py | py |
| .claude/hooks/stop/wl_popup.py | (none) | via .claude/hooks/stop/test-popup.py | py |
| .claude/hooks/stop/wl_previewsmoke.py | (none) | via .claude/hooks/stop/test-wl_previewsmoke.py | py |
| .claude/hooks/stop/wl_proc.py | (none) | via .claude/hooks/stop/test-defer-settle.py | py |
| .claude/hooks/stop/wl_proofcheck.py | (none) | via .claude/hooks/stop/test-judge-schema.py | py |
| .claude/hooks/stop/wl_prreview.py | (none) | via .claude/hooks/post-bash/github_status_note.py | py |
| .claude/hooks/stop/wl_prscope.py | (none) | via .claude/hooks/stop/test-branch-sync-floor.py | py |
| .claude/hooks/stop/wl_prsignals.py | (none) | via .claude/hooks/stop/wl_prreview.py | py |
| .claude/hooks/stop/wl_rebase.py | (none) | via .claude/hooks/stop/test-landing-loopnext.py | py |
| .claude/hooks/stop/wl_reggate.py | (none) | via .claude/hooks/stop/test-judge-schema.py | py |
| .claude/hooks/stop/wl_renettests.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_report.py | SubagentStop | settings.json | py |
| .claude/hooks/stop/wl_reportfold.py | (none) | via .claude/hooks/stop/test-oneagent-oneitem.py | py |
| .claude/hooks/stop/wl_ressample.py | (none) | via .claude/hooks/stop/wl_common.py | py |
| .claude/hooks/stop/wl_retire.py | (none) | via .claude/hooks/stop/wl_cli.py | py |
| .claude/hooks/stop/wl_retro.py | (none) | via .claude/hooks/context/ctx_budget.py | py |
| .claude/hooks/stop/wl_review.py | (none) | via .claude/hooks/post-bash/review_commit.py | py |
| .claude/hooks/stop/wl_reviewclass.py | (none) | via .claude/hooks/stop/test-wl_review-security.py | py |
| .claude/hooks/stop/wl_reviewsec.py | (none) | via .claude/hooks/stop/test-wl_review-security.py | py |
| .claude/hooks/stop/wl_roster.py | (none) | via .claude/hooks/post-bash/test-writers-now-note.py | py |
| .claude/hooks/stop/wl_roster_resume.py | (none) | via .claude/hooks/stop/test-always-tier.py | py |
| .claude/hooks/stop/wl_roundlog.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_rules.py | (none) | via .claude/hooks/stop/test-completion-evidence.py | py |
| .claude/hooks/stop/wl_ruling.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_schedred.py | (none) | via .claude/hooks/stop/test-always-tier.py | py |
| .claude/hooks/stop/wl_scratch.py | (none) | via .claude/hooks/stop/test-judge-schema.py | py |
| .claude/hooks/stop/wl_shapedup.py | (none) | via .claude/hooks/stop/test-judge-schema.py | py |
| .claude/hooks/stop/wl_snapshot.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_soakedpins.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_spawntrack.py | (none) | via .claude/hooks/post-tool/agent_spawn.py | py |
| .claude/hooks/stop/wl_stack.py | (none) | via .claude/hooks/stop/test-landing-stack.py | py |
| .claude/hooks/stop/wl_standdown.py | (none) | via .claude/hooks/stop/test-landing-wiring.py | py |
| .claude/hooks/stop/wl_starve.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_stategen.py | (none) | via .claude/hooks/context/precompact-floor.py | py |
| .claude/hooks/stop/wl_stopregistry.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/hooks/stop/wl_store.py | (none) | via .claude/hooks/context/ctx_budget.py | py |
| .claude/hooks/stop/wl_storestatus.py | (none) | via .claude/hooks/stop/test-wl_writersnow-refill.py | py |
| .claude/hooks/stop/wl_stuckshell.py | (none) | via .claude/hooks/stop/test-always-tier.py | py |
| .claude/hooks/stop/wl_stucksub.py | (none) | via .claude/hooks/post-bash/writers_now_note.py | py |
| .claude/hooks/stop/wl_survey.py | (none) | via .claude/hooks/stop/wl_boxjudge.py | py |
| .claude/hooks/stop/wl_tickproven.py | (none) | via .claude/hooks/stop/wl_boxjudge.py | py |
| .claude/hooks/stop/wl_trapfires.py | (none) | via .claude/hooks/stop/test-always-tier.py | py |
| .claude/hooks/stop/wl_uncommitted.py | (none) | via .claude/hooks/post-tool/commit_remind.py | py |
| .claude/hooks/stop/wl_wake.py | (none) | via .claude/hooks/stop/test-always-tier.py | py |
| .claude/hooks/stop/wl_worktrees.py | (none) | via .claude/hooks/post-bash/writers_now_note.py | py |
| .claude/hooks/stop/wl_writersnow.py | (none) | via .claude/hooks/post-bash/test-writers-now-note.py | py |
| .claude/hooks/stop/worklist.py | Stop, TeammateIdle | settings.json | py |
| .claude/hooks/stop/worklist_messages.py | (none) | via .claude/hooks/post-bash/loop_speed_note.py | py |
| .claude/hooks/trapguard/dispatch.py | (none) | via .claude/hooks/chain-head.sh | py |
| .claude/hooks/trapguard/shapes.py | (none) | via .claude/hooks/lib/sanctioned.py | py |
| .claude/hooks/why-on-edit.py | (none) | via .claude/hooks/stop/test-planrec.py | py |
| .claude/rediacc_hooks/__init__.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/_gitmemo.py | (none) | via .claude/hooks/stop/worklist.py | py |
| .claude/rediacc_hooks/commit_policy.py | (none) | via .claude/hooks/post-bash/arm_ci_watch.py | py |
| .claude/rediacc_hooks/dispatch.py | (none) | via .claude/hooks/chain-head.sh | py |
| .claude/rediacc_hooks/execcount.py | (none) | (nothing) | py |
| .claude/rediacc_hooks/git/artifacts.py | (none) | via .claude/hooks/context/onboard.py | py |
| .claude/rediacc_hooks/git/githooks.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/rediacc_hooks/git/hotfix_push.py | (none) | via .claude/rediacc_hooks/git/githooks.py | py |
| .claude/rediacc_hooks/git/release_run.py | (none) | via .claude/rediacc_hooks/git/githooks.py | py |
| .claude/rediacc_hooks/guards/__init__.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/guards/_backup_push.py | (none) | via .claude/rediacc_hooks/guards/block_backup_unverified_push.py | py |
| .claude/rediacc_hooks/guards/_cf_create.py | (none) | via .claude/rediacc_hooks/guards/block_cf_create_outside_inventory.py | py |
| .claude/rediacc_hooks/guards/_deploy_rows.py | (none) | via .claude/rediacc_hooks/guards/_cf_create.py | py |
| .claude/rediacc_hooks/guards/_edit_suite.py | (none) | via .claude/rediacc_hooks/guards/test-block_agent_store_shell_write.py | py |
| .claude/rediacc_hooks/guards/_git_target.py | (none) | via .claude/rediacc_hooks/commit_policy.py | py |
| .claude/rediacc_hooks/guards/_harness.py | (none) | via .claude/rediacc_hooks/guards/_edit_suite.py | py |
| .claude/rediacc_hooks/guards/_hookpath.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/guards/_live_proof_ledger_suite.py | (none) | via .claude/rediacc_hooks/guards/_edit_suite.py | py |
| .claude/rediacc_hooks/guards/_push_receipts.py | (none) | via .claude/rediacc_hooks/guards/block_backup_unverified_push.py | py |
| .claude/rediacc_hooks/guards/_repo_scope.py | (none) | via .claude/rediacc_hooks/guards/_git_target.py | py |
| .claude/rediacc_hooks/guards/_review_file_suite.py | (none) | via .claude/rediacc_hooks/guards/_edit_suite.py | py |
| .claude/rediacc_hooks/guards/_vm_receipt.py | (none) | via .claude/rediacc_hooks/guards/block_admin_merge.py | py |
| .claude/rediacc_hooks/guards/_write_rules.py | (none) | via .claude/rediacc_hooks/guards/block_agent_store_shell_write.py | py |
| .claude/rediacc_hooks/guards/block_adhoc_sanctioned.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_admin_merge.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_agent_browser_repo_output.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_agent_state_shape.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_agent_store_shell_write.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_away_questions.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_backup_unverified_push.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_bash_write_to_running_script.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_binary_deploy.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_blanket_git_add.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_cf_create_outside_inventory.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_cf_create_outside_inventory_shell.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_ci_polling.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_ci_reverse_poll.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_ci_skip_token.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_cli_bundle.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_commit_meta.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_commit_of_live_writer_file.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_commit_on_main.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_compacted_plan_edit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_deploy_target_without_row.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_deploy_target_without_row_shell.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_destructive_git_restore.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_edit_of_running_script.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_effort_line_edit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_effort_line_shell_write.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_gate_contract_edit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_gate_contract_shell_write.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_git_amend.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_git_empty_commit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_git_force_push.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_git_hook_bypass.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_guarded_path_edit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_host_toolchain_run.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_idle_with_ready_work.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_inline_python.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_inline_workflow_run.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_isolated_resume.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_issue_create.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_land_scripts.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_landing_one_way.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_lease_boundary.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_live_proof_ledger_shell_write.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_long_sleep.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_merge_with_unpushed.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_missing_npm_script.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_no_review_ineligible.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_nondraft_pr_create.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_nonstandard_branch_name.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_origin_clone.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_pathspecless_git_commit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_plan_box_rewrite.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_plan_concurrency.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_plan_without_depends.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_plan_without_tasks.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_pr_freeze_commit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_premature_ready.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_prose_style_commit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_prose_style_edit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_protected_files.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_protected_files_edit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_push_to_protected_branch.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_push_with_unrecorded_reviews.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_raw_ci_read.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_raw_pr_body_edit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_rebase_over_foreign_dirt.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_renet_untested_push.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_review_file_shell_write.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_roundlog_truncate.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_second_branch.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_second_open_pr.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_self_matching_pgrep.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_session_kill.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_settled_questions.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_shape_lessons.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_short_wake_timeout.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_ssh_docker.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_ssh_file_write.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_stale_pr_branch_date.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_suppressions.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_suppressions_shell_write.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_unasked_release.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_uncapped_heavy_run.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_unlinked_commit_author.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_unproven_bulk_transform.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_unpushed_submodule_pin.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_unsatisfiable_pid_wait.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_unscoped_formatter_run.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_untagged_commit.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_unverified_push.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_user_only_command.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_user_only_command_shell_write.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_vm_unverified_push.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_worktree_add.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_wrapped_bench_wipe.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/block_writer_brief.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/test-_repo_scope.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_admin_merge.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_agent_store_shell_write.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_away_questions.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_backup_unverified_push.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_cf_create_outside_inventory.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_cf_create_outside_inventory_shell.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_ci_skip_token.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_cli_bundle.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_commit_meta.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_commit_of_live_writer_file.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_commit_on_main.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_deploy_target_without_row.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_deploy_target_without_row_shell.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_destructive_git_restore.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_effort_line_edit.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_effort_line_shell_write.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_gate_contract_edit.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_gate_contract_shell_write.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_git_amend.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_git_hook_bypass.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_guarded_path_edit.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_host_toolchain_run.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_idle_with_ready_work.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_isolated_resume.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_issue_create.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_land_scripts.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_landing_one_way.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_lease_boundary.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_live_proof_ledger_shell_write.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_long_sleep.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_merge_with_unpushed.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_missing_npm_script.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_no_review_ineligible.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_origin_clone.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_plan_box_rewrite.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_plan_concurrency.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_plan_without_depends.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_pr_freeze_commit.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_premature_ready.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_prose_style_commit.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_prose_style_edit.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_protected_files_edit.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_push_to_protected_branch.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_push_with_unrecorded_reviews.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_raw_ci_read.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_rebase_over_foreign_dirt.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_renet_untested_push.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_review_file_shell_write.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_roundlog_truncate.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_second_branch.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_second_open_pr.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_self_matching_pgrep.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_session_kill.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_shape_lessons.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_short_wake_timeout.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_suppressions.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_suppressions_shell_write.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_unasked_release.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_uncapped_heavy_run.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_unlinked_commit_author.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_unproven_bulk_transform.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_unpushed_submodule_pin.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_unsatisfiable_pid_wait.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_unscoped_formatter_run.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_untagged_commit.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_unverified_push.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_user_only_command.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_user_only_command_shell_write.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_vm_unverified_push.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_worktree_add.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_worktree_add_store.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_wrapped_bench_wipe.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-block_writer_brief.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-two-tree-scope.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-warn_staged_shape_duplication.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/test-warn_writer_brief.py | (none) | via test_hooks_delegates.py (glob) | py |
| .claude/rediacc_hooks/guards/warn_hook_change.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/warn_remote_drift.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/warn_staged_shape_duplication.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/warn_stale_index.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/warn_submodule_deletions.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/guards/warn_writer_brief.py | (none) | via dispatch.py (glob) | py |
| .claude/rediacc_hooks/hookio.py | (none) | via .claude/hooks/context/ctx_budget.py | py |
| .claude/rediacc_hooks/lib/__init__.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/lib/source_escape.py | (none) | via .claude/rediacc_hooks/guards/block_worktree_add.py | py |
| .claude/rediacc_hooks/lib/survey_rows.py | (none) | via .claude/hooks/stop/test-wl_writersnow-refill.py | py |
| .claude/rediacc_hooks/lib/wrapper_trust.py | (none) | via .claude/rediacc_hooks/guards/block_uncapped_heavy_run.py | py |
| .claude/rediacc_hooks/lifecycle.py | PostCompact, PostToolUse, SessionStart | settings.json | py |
| .claude/rediacc_hooks/model_invocation.py | (none) | via .claude/rediacc_hooks/guards/block_user_only_command.py | py |
| .claude/rediacc_hooks/plan_gate.py | (none) | via .claude/hooks/post-bash/refresh_pr_body.py | py |
| .claude/rediacc_hooks/pr_freeze.py | (none) | via .claude/rediacc_hooks/git/githooks.py | py |
| .claude/rediacc_hooks/proc.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/run_tests.py | (none) | via .claude/rediacc_hooks/hookio.py | py |
| .claude/rediacc_hooks/runningscript.py | (none) | via .claude/rediacc_hooks/guards/block_bash_write_to_running_script.py | py |
| .claude/rediacc_hooks/shellscan.py | (none) | via .claude/hooks/lib/sanctioned.py | py |
| .claude/rediacc_hooks/syspath.py | (none) | via .claude/hooks/context/onboard.py | py |
| .claude/rediacc_hooks/tests/__init__.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/tests/ci_status_world.py | (none) | via .claude/hooks/stop/test-wl_worktrees.py | py |
| .claude/rediacc_hooks/tests/conftest.py | (none) | via .claude/rediacc_hooks/hookio.py | py |
| .claude/rediacc_hooks/tests/corpus.py | (none) | via .claude/hooks/context/onboard.py | py |
| .claude/rediacc_hooks/tests/fixtures/__init__.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/tests/fixtures/guards/__init__.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/tests/fixtures/guards/git.py | (none) | via .claude/hooks/chain-head.sh | py |
| .claude/rediacc_hooks/tests/fixtures/guards/loader.py | (none) | via .claude/hooks/context/ctx_budget.py | py |
| .claude/rediacc_hooks/tests/goldenio.py | (none) | via .claude/rediacc_hooks/tests/test_block_commit_meta_env_expand.py | py |
| .claude/rediacc_hooks/tests/guard_cases/__init__.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_adhoc_sanctioned.py | (none) | via .claude/rediacc_hooks/guards/block_adhoc_sanctioned.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_admin_merge.py | (none) | via .claude/hooks/stop/wl_checks.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_agent_browser_repo_output.py | (none) | via .claude/rediacc_hooks/guards/block_agent_browser_repo_output.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_agent_state_shape.py | (none) | via .claude/hooks/stop/wl_store.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_agent_store_shell_write.py | (none) | via .claude/hooks/stop/wl_reggate.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_away_questions.py | (none) | via .claude/hooks/stop/wl_away.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_backup_unverified_push.py | (none) | via .claude/hooks/stop/test-wl_worktrees.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_bash_write_to_running_script.py | (none) | via .claude/rediacc_hooks/guards/_harness.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_binary_deploy.py | (none) | via .claude/rediacc_hooks/guards/block_bash_write_to_running_script.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_blanket_git_add.py | (none) | via .claude/rediacc_hooks/guards/_repo_scope.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_cf_create_outside_inventory.py | (none) | via .claude/rediacc_hooks/guards/_cf_create.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_cf_create_outside_inventory_shell.py | (none) | via .claude/rediacc_hooks/guards/_cf_create.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_ci_polling.py | (none) | via .claude/rediacc_hooks/guards/block_ci_polling.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_ci_reverse_poll.py | (none) | via .claude/rediacc_hooks/guards/block_ci_polling.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_ci_skip_token.py | (none) | via .claude/rediacc_hooks/commit_policy.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_cli_bundle.py | (none) | via .claude/rediacc_hooks/guards/block_cli_bundle.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_commit_meta.py | (none) | via .claude/rediacc_hooks/commit_policy.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_commit_of_live_writer_file.py | (none) | via .claude/hooks/stop/wl_roster.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_commit_on_main.py | (none) | via .claude/rediacc_hooks/commit_policy.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_compacted_plan_edit.py | (none) | via .claude/hooks/stop/wl_planrec.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_deploy_target_without_row.py | (none) | via .claude/rediacc_hooks/guards/_deploy_rows.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_deploy_target_without_row_shell.py | (none) | via .claude/rediacc_hooks/guards/_deploy_rows.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_destructive_git_restore.py | (none) | via .claude/rediacc_hooks/guards/block_destructive_git_restore.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_edit_of_running_script.py | (none) | via .claude/rediacc_hooks/guards/_harness.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_effort_line_edit.py | (none) | via .claude/hooks/stop/worklist.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_effort_line_shell_write.py | (none) | via .claude/hooks/stop/worklist.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_gate_contract_edit.py | (none) | via .claude/hooks/stop/wl_gatecontract.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_gate_contract_shell_write.py | (none) | via .claude/rediacc_hooks/guards/block_gate_contract_edit.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_git_amend.py | (none) | via .claude/rediacc_hooks/dispatch.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_git_empty_commit.py | (none) | via .claude/rediacc_hooks/guards/_repo_scope.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_git_force_push.py | (none) | via .claude/hooks/stop/wl_git.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_git_hook_bypass.py | (none) | via .claude/rediacc_hooks/commit_policy.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_guarded_path_edit.py | (none) | via .claude/rediacc_hooks/guards/__init__.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_host_toolchain_run.py | (none) | via .claude/rediacc_hooks/guards/block_gate_contract_edit.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_idle_with_ready_work.py | (none) | via .claude/hooks/stop/wl_wake.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_inline_python.py | (none) | via .claude/rediacc_hooks/guards/block_inline_python.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_inline_workflow_run.py | (none) | via .claude/rediacc_hooks/guards/block_inline_workflow_run.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_isolated_resume.py | (none) | via .claude/hooks/post-tool/agent_spawn.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_issue_create.py | (none) | via .claude/rediacc_hooks/guards/block_issue_create.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_land_scripts.py | (none) | via .claude/rediacc_hooks/guards/block_land_scripts.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_landing_one_way.py | (none) | via .claude/hooks/stop/wl_stack.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_lease_boundary.py | (none) | via .claude/hooks/stop/wl_review.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_live_proof_ledger_shell_write.py | (none) | via .claude/rediacc_hooks/guards/_live_proof_ledger_suite.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_long_sleep.py | (none) | via .claude/hooks/lib/sanctioned.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_merge_with_unpushed.py | (none) | via .claude/rediacc_hooks/guards/block_merge_with_unpushed.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_missing_npm_script.py | (none) | via .claude/hooks/stop/wl_judge.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_no_review_ineligible.py | (none) | via .claude/rediacc_hooks/commit_policy.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_nondraft_pr_create.py | (none) | via .claude/hooks/stop/test-review-existence.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_nonstandard_branch_name.py | (none) | via .claude/rediacc_hooks/commit_policy.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_origin_clone.py | (none) | via .claude/rediacc_hooks/guards/_harness.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_pathspecless_git_commit.py | (none) | via .claude/rediacc_hooks/dispatch.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_plan_box_rewrite.py | (none) | via .claude/rediacc_hooks/guards/block_plan_box_rewrite.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_plan_concurrency.py | (none) | via .claude/hooks/stop/test-always-tier.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_plan_without_depends.py | (none) | via .claude/hooks/stop/wl_plandeps.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_plan_without_tasks.py | (none) | via .claude/rediacc_hooks/guards/block_plan_without_tasks.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_pr_freeze_commit.py | (none) | via .claude/rediacc_hooks/guards/_repo_scope.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_premature_ready.py | (none) | via .claude/rediacc_hooks/guards/_vm_receipt.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_prose_style_commit.py | (none) | via .claude/hooks/context/stop-hook-edit-check.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_prose_style_edit.py | (none) | via .claude/rediacc_hooks/guards/__init__.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_protected_files.py | (none) | via .claude/rediacc_hooks/guards/block_destructive_git_restore.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_protected_files_edit.py | (none) | via .claude/rediacc_hooks/guards/_edit_suite.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_push_to_protected_branch.py | (none) | via .claude/rediacc_hooks/commit_policy.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_push_with_unrecorded_reviews.py | (none) | via .claude/hooks/stop/wl_review.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_raw_ci_read.py | (none) | via .claude/hooks/lib/sanctioned.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_raw_pr_body_edit.py | (none) | via .claude/rediacc_hooks/guards/block_admin_merge.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_rebase_over_foreign_dirt.py | (none) | via .claude/hooks/stop/wl_git.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_renet_untested_push.py | (none) | via .claude/hooks/stop/wl_renettests.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_review_file_shell_write.py | (none) | via .claude/rediacc_hooks/guards/_review_file_suite.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_roundlog_truncate.py | (none) | via .claude/rediacc_hooks/guards/__init__.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_second_branch.py | (none) | via .claude/hooks/stop/wl_prscope.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_second_open_pr.py | (none) | via .claude/rediacc_hooks/guards/_harness.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_self_matching_pgrep.py | (none) | via .claude/rediacc_hooks/guards/_harness.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_session_kill.py | (none) | via .claude/rediacc_hooks/guards/block_session_kill.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_settled_questions.py | (none) | via .claude/hooks/stop/wl_admit.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_shape_lessons.py | (none) | via .claude/hooks/trapguard/dispatch.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_short_wake_timeout.py | (none) | via .claude/rediacc_hooks/guards/block_short_wake_timeout.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_ssh_docker.py | (none) | via .claude/rediacc_hooks/guards/block_ssh_docker.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_ssh_file_write.py | (none) | via .claude/rediacc_hooks/guards/block_ssh_file_write.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_suppressions.py | (none) | via .claude/rediacc_hooks/guards/block_inline_python.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_suppressions_shell_write.py | (none) | via .claude/rediacc_hooks/guards/_write_rules.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_unasked_release.py | (none) | via .claude/rediacc_hooks/guards/block_admin_merge.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_uncapped_heavy_run.py | (none) | via .claude/rediacc_hooks/guards/block_uncapped_heavy_run.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_unlinked_commit_author.py | (none) | via .claude/rediacc_hooks/git/githooks.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_unproven_bulk_transform.py | (none) | via .claude/rediacc_hooks/guards/_repo_scope.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_unpushed_submodule_pin.py | (none) | via .claude/rediacc_hooks/git/githooks.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_unsatisfiable_pid_wait.py | (none) | via .claude/rediacc_hooks/guards/block_unsatisfiable_pid_wait.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_unscoped_formatter_run.py | (none) | via .claude/rediacc_hooks/guards/block_unscoped_formatter_run.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_untagged_commit.py | (none) | via .claude/hooks/stop/wl_epic.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_unverified_push.py | (none) | via .claude/hooks/stop/test-review-mark.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_user_only_command.py | (none) | via .claude/rediacc_hooks/guards/_edit_suite.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_user_only_command_shell_write.py | (none) | via .claude/rediacc_hooks/guards/_write_rules.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_vm_unverified_push.py | (none) | via .claude/hooks/stop/wl_armed.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_worktree_add.py | (none) | via .claude/hooks/stop/test-landing-stack.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_wrapped_bench_wipe.py | (none) | via .claude/rediacc_hooks/guards/block_wrapped_bench_wipe.py | py |
| .claude/rediacc_hooks/tests/guard_cases/block_writer_brief.py | (none) | via .claude/hooks/stop/wl_boxaudit.py | py |
| .claude/rediacc_hooks/tests/guard_cases/warn_hook_change.py | (none) | via .claude/rediacc_hooks/guards/block_protected_files_edit.py | py |
| .claude/rediacc_hooks/tests/guard_cases/warn_remote_drift.py | (none) | via .claude/rediacc_hooks/guards/warn_remote_drift.py | py |
| .claude/rediacc_hooks/tests/guard_cases/warn_staged_shape_duplication.py | (none) | via .claude/hooks/stop/wl_shapedup.py | py |
| .claude/rediacc_hooks/tests/guard_cases/warn_stale_index.py | (none) | via .claude/rediacc_hooks/guards/warn_staged_shape_duplication.py | py |
| .claude/rediacc_hooks/tests/guard_cases/warn_submodule_deletions.py | (none) | via .claude/rediacc_hooks/guards/warn_submodule_deletions.py | py |
| .claude/rediacc_hooks/tests/guard_cases/warn_writer_brief.py | (none) | via .claude/hooks/stop/wl_reviewclass.py | py |
| .claude/rediacc_hooks/tests/guardcorpus.py | (none) | via .claude/rediacc_hooks/tests/corpus.py | py |
| .claude/rediacc_hooks/tests/hookblocks.py | (none) | via .claude/rediacc_hooks/tests/test_hooks_fixtures.py | py |
| .claude/rediacc_hooks/tests/hookcases.py | (none) | via .claude/rediacc_hooks/guards/_harness.py | py |
| .claude/rediacc_hooks/tests/hooklabels.py | (none) | via .claude/rediacc_hooks/tests/hookblocks.py | py |
| .claude/rediacc_hooks/tests/prloop_world.py | (none) | via .claude/hooks/stop/test-wl_worktrees.py | py |
| .claude/rediacc_hooks/tests/regolden.py | (none) | via .claude/rediacc_hooks/tests/goldenio.py | py |
| .claude/rediacc_hooks/tests/test_backup_push_predicate.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_bash_env_lease_tmpdir.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_bash_semantics.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_binary_deploy_recursive.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_block_admin_merge_label.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_block_agent_store_lease_copy.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_block_commit_meta_env_expand.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_block_origin_clone_path_words.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_block_prose_style_edit_lease.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_block_settled_questions.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_block_short_wake_timeout_form.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_bound_trees_scope.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_bulk_review_records.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_carry_from_at.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_commit_policy_landing.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_commit_policy_trees.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_conftest_no_ambient_git_config.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_dispatch.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_dispatch_ledger.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_dispatch_unread.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_docs_sync_status.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_gh_flag_spellings.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_git_commit_during_land.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_git_optional_locks_hooks.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_backup_receipt.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_backup_ref.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_coauthor.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_core_slot.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_fixture_ident.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_gen_docs.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_generated_artifacts.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_hotfix_push_protected_branch.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_land_pick_commit.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_lease_generated.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_lease_landing_owned.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_lease_message_paths.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_lease_trailers.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_plan_box.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_pr_freeze.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_python_lint.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_reference_transaction_landing.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_release_note.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_release_run.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githook_timing.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_githooks_pr_task.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_gitmemo.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_golden_drift.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_goldenio_idempotent_mark.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guard_cases.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guard_chained_state.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guard_event_cwd.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guard_stdin_procfs_seams.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guard_subdir_cwd.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guard_unverified_push_runner_data.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guarded_path_edit.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guards_differential.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_guards_process_table.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_harness_file_targets.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hookio_unrun_preamble.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hookio_world_symlink.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hooks_boundary.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hooks_delegates.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hooks_fixtures.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hooks_procs.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hooks_static.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hooks_trapguard.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_hooks_wiring.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_intake_command.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_landing.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_lifecycle_compaction_route.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_lifecycle_inprocess.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_output_landings.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_pid_alive_hooks.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_plan_gate.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_plan_gate_ceiling.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_post_bash_commit_landed.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_post_bash_differential.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_pr_body_guards_repo_scope.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_pr_body_reader.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_proc.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_project_dir_containment.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_project_dir_fallback.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_protected_files_unset_word.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_push_elsewhere.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_push_receipt_table.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_rebase_standdown.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_reformats_python_folder.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_refresh_pr_body_plan_call.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_refusal_names_unrun_writes.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_regolden_bootstrap.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_regolden_shrink.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_review_commit_hook.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_review_file_suite_speed.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_review_fix_in_lease.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_runningscript_target.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_settings_collapse.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_sf7_cd_done.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_clone_identity.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_differential.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_feed_stages.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_python_writes.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_script_operand.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_subst_name.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_temp_rooted.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_unknown_redirect.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_wrap_launchers.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_writer_names.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_shellscan_writes.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_stop_hook_edit_check.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_stop_hook_speed.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_store_guard_parity.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_unverified_push_speed_and_pin.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_add_id_only.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_add_many.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_admit_announce.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_advisories_rotation.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_agent_docs_and_focus.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_agent_session_archival.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_agent_state_keyed.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_apply_ticks_submodule.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_archival_due.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_area_deferred_direct.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_armed_cli.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_armed_model.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_armed_seeds.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_armed_standdown.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_armed_stop.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_background_wait.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_background_waits.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_benchblock.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_bgsweep_detached_waiter.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_bgsweep_livework.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_bgsweep_stop.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_box_judge_verb.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_box_notes.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_box_trigger.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_boxaudit.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_boxaudit_never_land.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_boxjudge.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_boxready.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_boxready_cache.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_branch_sync_floor.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_cadence.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_cap_wait.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_checklists.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_checks_context_marker.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_checks_duty_reach.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_checks_git_route.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_checks_gitlab_backup.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_checks_land.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_checks_review_controls.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_checks_silent_failure.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_ci_category.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_ci_queue_and_mail.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_ci_status.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_ci_verdict_surface.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_cite_extensions.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_claimcheck_format.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_cli_plan_boxes_items.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_cli_project_root.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_commit_remind.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_common_dir_parity.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_continuity_surface.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_core_blocking.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_covered_direct.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_cwd_roots.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_data_hotpath.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_drift_loops_freshness.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_effort.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_effort_advise.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_effort_tune.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_epic_plan.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_epic_render.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_event_store.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_feedback_triage.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_first_touch.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_floor_lanes.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_gatecontract.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_gh.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_guide_and_deferrals.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_handover.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_hints.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_hookreport.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_hookreport_stop.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_identity.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_idle_and_evidence.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_interim_reports.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_effort.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_facts.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_fixset_scope.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_held.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_local_batch.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_log_upgrade.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_receipt_inflight.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_staffing.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_judge_state.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_kept_ticks.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_land_holder_landed.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_land_holder_shared.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_land_trigger.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_landing_loop.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_landqueue.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lease_replace.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lease_takeover.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_leases.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lessons.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lessons_registry_failure.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lessons_weekly.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lineage.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_liveproof.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_liveproof_transcript_root.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lkg.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lkg_export_ignore.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_lkg_failures.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_longred.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_loop_next.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_loopspeed.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_master.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_message_catalogue.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_messaging_removed.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_migrate.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_models.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_named_reads_cli.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_named_reads_core.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_named_reads_git.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_named_reads_stack.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_outcomes.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_part4_wiring.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plainwords.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plan_boxes.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plan_deps.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plan_fidelity.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plan_preflight.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plan_priority.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plan_tracked_enumeration.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plan_verbs.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_planbind.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_planbox.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_planconc_narrow.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_planconc_works_in.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plandeps_box_edges.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_plandeps_live_targets.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_planfile_match.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_planfile_owner.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_planqueue_progress_detail.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_planrec_prompt_stdin.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_pr_scope_stop.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_priority_ladder.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_promote.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_proofcheck_discharge.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_prreview.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_prreview_transcript_root.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_prscope.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_queue_progress.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_queue_retire.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_queue_settings.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_queue_slots.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_ready_ticks_refused.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_receipt_hold.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_redact.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_reggate.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_reggate_diff_tree.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_regression_gate.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_remaining_bank.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_repair_order.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_report_inbox.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_report_queue.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_report_scope.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_report_tick.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_reportfold.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_retire.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_retro.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_check.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_deferrals.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_diff.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_history.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_land_marker.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_lease_root.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_lock.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_mark_follow.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_prompt_stdin.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_review_two_trees.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_reviewclass.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_roster.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_roster_cache.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_roster_lexer_failure.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_rulings.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_schedred.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_scratch.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_session_start_cache.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_set_aside_sweep.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_silent_a.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_silent_b.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_silent_waivers.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_silent_waivers2.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_snapshot.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_soakedpins.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_standdown_class.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_standdown_red_unrouted.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_standdown_resume_dead.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_starve.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_state_document.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stop_off_fast.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stop_parallel.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stop_speed_gh.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stop_speed_git.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stop_speed_metas.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stop_speed_planfile.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stop_speed_reads.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stop_speed_registry.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_store_brief.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_store_journal.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_store_status.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stuck_and_blockers.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stuckshell.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_stucksub.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_subagent_ticks_resume.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_survey.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_tick_commit_ref.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_tick_evidence_shapes.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_tickproven.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_triage_and_plans.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_unlanded_line.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_waiter_controls.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_wake.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_wake_ready_read.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_wisdom.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_worktrees_review_fixes_land_items.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_writersnow.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_writersnow_failures.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_writersnow_ready.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_wl_writersnow_speed.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_write_guard_hole_sweep.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_write_rules.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_writer_brief_works_in_hold.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_writer_commit_verbs.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_writers_now_note_budget.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/test_writers_now_note_liveness.py | (none) | via pytest (testpaths) | py |
| .claude/rediacc_hooks/tests/wlfix.py | (none) | via .claude/hooks/stop/test-landing-scope.py | py |
| .claude/rediacc_hooks/wellknown.py | (none) | via .claude/hooks/post-bash/cancel_old_ci.py | py |
| run.sh | WorktreeCreate, WorktreeRemove | settings.json | sh |

869 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## Suppression mechanisms

<!-- >>> gen-docs: suppressions -->
<!-- The predicate is "carries a BLOCKER: line and is not source or prose", so a new allowlist -->
<!-- appears here the moment it exists. There is deliberately no Readers column: a grep-derived -->
<!-- one was built and observed flipping mid-run when a peer session staged an unrelated file, -->
<!-- and this record has to stay diffable across waves in a shared checkout. -->

Scans: every tracked non-source, non-prose file carrying a `BLOCKER:` line.

| Mechanism | BLOCKER lines | Comment form |
|---|---|---|
| .ci/breakpoint/.breakpoint-drift-accept | 1 | prose only (no live entry) |
| .ci/config/account-bounded-lists.json | 136 | JSON value |
| .ci/config/actions-vars.json | 1 | JSON value |
| .ci/config/bws-pr-path.json | 286 | JSON value |
| .ci/config/bws-step-scoped.json | 4 | JSON value |
| .ci/config/destructive-migrations-baseline.json | 40 | JSON value |
| .ci/config/directive-quotes-allowlist.txt | 2 | prose only (no live entry) |
| .ci/config/docker-npm-pin-exclusions.json | 1 | JSON value |
| .ci/config/live-state-tables.json | 16 | JSON value |
| .ci/config/override-range-exceptions.json | 13 | JSON value |
| .ci/config/pins.json | 26 | JSON value |
| .ci/config/prose-style-rules.json | 13 | JSON value |
| .ci/config/retired-terms.json | 15 | JSON value |
| .ci/config/secret-supply.json | 16 | JSON value |
| .ci/config/settings-ui-lint-exclusions.json | 135 | JSON value |
| .ci/config/syncpack-source-exclusions.json | 11 | JSON value |
| .ci/config/theme-contrast-baseline.json | 1 | JSON value |
| .ci/config/vocabulary-retired-paths.json | 1 | JSON value |
| .ci/policy/.audit-allowlist | 3 | # comment |
| .ci/policy/.audit-prod-allowlist | 1 | prose only (no live entry) |
| .ci/policy/.ci-parity-exempt | 8 | # comment |
| .ci/policy/.cli-i18n-orphan-allowlist | 20 | inline |
| .ci/policy/.dead-bash-allowlist | 5 | # comment |
| .ci/policy/.deps-upgrade-blocklist | 11 | inline |
| .ci/policy/.devcontainer-upgrade-blocklist | 2 | prose only (no live entry) |
| .ci/policy/.e2e-coverage-allowlist | 12 | # comment |
| .ci/policy/.embed-assets-upgrade-blocklist | 1 | prose only (no live entry) |
| .ci/policy/.go-deps-upgrade-blocklist | 2 | inline |
| .ci/policy/.host-toolchain-exceptions | 1 | prose only (no live entry) |
| .ci/policy/.language-policy-allowlist | 42 | # comment |
| .ci/policy/.pins-upgrade-blocklist | 27 | inline |
| .ci/policy/.plan-housekeeping-allowlist | 8 | # comment |
| .ci/policy/.profiler-coverage-allowlist | 5 | # comment |
| .ci/policy/.runner-advice-allowlist | 1 | prose only (no live entry) |
| .ci/policy/.unverified-download-allowlist | 4 | # comment |
| .ci/policy/cf-leftovers-baseline.json | 1 | JSON value |
| .ci/policy/deploy-inventory-baseline.json | 1 | JSON value |
| .ci/policy/gate-contract-baseline.json | 78 | JSON value |
| .ci/policy/hook-exec-baseline.json | 1 | JSON value |
| .ci/policy/reggate-debt-legacy.json | 1 | JSON value |
| .github/workflows/ci-quality.yml | 1 | prose only (no live entry) |
| .hadolint.yaml | 1 | # comment |
| .shellcheckrc | 2 | # comment |
| .syncpackrc-reasons.json | 9 | JSON value |
| agent/ledgers/plan-investigation.jsonl | 12 | inline |
| agent/plans/PLAN-retire-bash-oracles.inventory.tsv | 35 | prose only (no live entry) |
| biome-plugins/no-raw-button.grit | 1 | prose only (no live entry) |
| biome-plugins/no-raw-checkbox.grit | 1 | prose only (no live entry) |
| biome-plugins/no-raw-select.grit | 1 | prose only (no live entry) |
| biome-plugins/no-raw-table.grit | 1 | prose only (no live entry) |
| knip.jsonc | 39 | // comment |
| package.json | 26 | JSON value |
| pyproject.toml | 67 | # comment |
| scripts/ci-runner/gates.lock.json | 40 | JSON value |
| scripts/data/shape-duplication-seed-advisory.json | 47 | JSON value |
| scripts/data/shape-duplication-seed.json | 7 | JSON value |

56 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## The .ci tree

<!-- >>> gen-docs: ci-tree -->
<!-- Tracked paths only. An untracked file is not yet part of the repository's contract, and a -->
<!-- record other waves diff against must not move when someone's scratch file appears. -->

Scans: every tracked path under .ci/, grouped by directory.

| Directory | Files | Extensions |
|---|---|---|
| .ci | 2 | .md 1, .sh 1 |
| .ci/breakpoint | 5 | (none) 1, .conf 1, .md 1, .sh 1, .sha256 1 |
| .ci/breakpoint/docker | 1 | (none) 1 |
| .ci/breakpoint/lib | 2 | .sh 2 |
| .ci/breakpoint/scripts | 20 | .sh 20 |
| .ci/breakpoint/workflow | 1 | .yml 1 |
| .ci/config | 126 | .json 113, .txt 5, .sh 2, .cfg 1, .conf 1, .env 1, .jsonl 1, .md 1, .yaml 1 |
| .ci/config/bao-policies/policies | 11 | .hcl 11 |
| .ci/config/bao-policies/roles | 5 | .json 5 |
| .ci/config/bao-policies/token-roles | 3 | .json 3 |
| .ci/config/shards | 6 | .json 6 |
| .ci/docker | 1 | .sh 1 |
| .ci/docker/ci | 1 | .yml 1 |
| .ci/docker/render | 1 | (none) 1 |
| .ci/docker/service | 2 | .sh 1, .yml 1 |
| .ci/docker/web | 4 | .conf 2, (none) 1, .sh 1 |
| .ci/docs | 2 | .md 2 |
| .ci/keys | 1 | .asc 1 |
| .ci/media | 12 | .sh 11, .json 1 |
| .ci/media/tools | 2 | .sh 2 |
| .ci/media/tts | 3 | (none) 1, .toml 1, .txt 1 |
| .ci/policy | 32 | (none) 18, .json 13, .md 1 |
| .ci/prompts | 1 | .md 1 |
| .ci/rediacc_ci | 22 | .py 22 |
| .ci/rediacc_ci/advisory_watch | 8 | .py 8 |
| .ci/rediacc_ci/build | 20 | .py 20 |
| .ci/rediacc_ci/catalog | 3 | .py 3 |
| .ci/rediacc_ci/ci | 38 | .py 38 |
| .ci/rediacc_ci/ci_signal | 2 | .py 2 |
| .ci/rediacc_ci/core | 48 | .py 48 |
| .ci/rediacc_ci/deploy | 57 | .py 57 |
| .ci/rediacc_ci/dev | 44 | .py 44 |
| .ci/rediacc_ci/diagnostics | 3 | .py 3 |
| .ci/rediacc_ci/docker | 5 | .py 5 |
| .ci/rediacc_ci/drills | 30 | .py 30 |
| .ci/rediacc_ci/drills/privdrop-probe | 1 | (none) 1 |
| .ci/rediacc_ci/drills/windows | 10 | .ps1 9, .cmd 1 |
| .ci/rediacc_ci/enterprise | 20 | .py 20 |
| .ci/rediacc_ci/env | 2 | .py 2 |
| .ci/rediacc_ci/feedback | 9 | .py 9 |
| .ci/rediacc_ci/housekeeping | 10 | .py 10 |
| .ci/rediacc_ci/infra | 24 | .py 24 |
| .ci/rediacc_ci/lab | 3 | .py 3 |
| .ci/rediacc_ci/legal | 2 | .py 2 |
| .ci/rediacc_ci/ops | 99 | .py 99 |
| .ci/rediacc_ci/pr | 2 | .py 2 |
| .ci/rediacc_ci/private | 10 | .py 10 |
| .ci/rediacc_ci/proof | 7 | .py 7 |
| .ci/rediacc_ci/proxies | 10 | .py 10 |
| .ci/rediacc_ci/quality | 219 | .py 219 |
| .ci/rediacc_ci/release | 48 | .py 48 |
| .ci/rediacc_ci/review | 8 | .py 8 |
| .ci/rediacc_ci/review/prompts | 2 | .md 2 |
| .ci/rediacc_ci/security | 11 | .py 11 |
| .ci/rediacc_ci/setup | 17 | .py 17 |
| .ci/rediacc_ci/spikes | 2 | .py 2 |
| .ci/rediacc_ci/testrun | 19 | .py 19 |
| .ci/rediacc_ci/testrun/onprem_suites | 10 | .py 10 |
| .ci/rediacc_ci/tests | 917 | .py 917 |
| .ci/rediacc_ci/tests/data | 2 | .json 1, .yml 1 |
| .ci/rediacc_ci/tests/enterprise | 3 | .py 3 |
| .ci/rediacc_ci/tests/fixtures | 2 | .json 2 |
| .ci/rediacc_ci/tests/fixtures/api_smoke_stub | 1 | .py 1 |
| .ci/rediacc_ci/tests/fixtures/budget_drift | 1 | .json 1 |
| .ci/rediacc_ci/tests/fixtures/ci_diagnose | 25 | .json 16, .log 9 |
| .ci/rediacc_ci/tests/fixtures/export_seal | 1 | .json 1 |
| .ci/rediacc_ci/tests/fixtures/gate_model/20261008 | 3 | .json 2, .jsonl 1 |
| .ci/rediacc_ci/tests/gates | 221 | .py 220, .fixture 1 |
| .ci/rediacc_ci/tests/goldens/actionlint | 17 | .golden 17 |
| .ci/rediacc_ci/tests/goldens/allowlist/bash-pairs | 17 | .golden 17 |
| .ci/rediacc_ci/tests/goldens/allowlist/corpus | 17 | .list 17 |
| .ci/rediacc_ci/tests/goldens/allowlist/reasons | 2 | .golden 2 |
| .ci/rediacc_ci/tests/goldens/allowlist/ts-records | 17 | .golden 17 |
| .ci/rediacc_ci/tests/goldens/announce-gate-skips | 13 | .golden 13 |
| .ci/rediacc_ci/tests/goldens/app-admin-perm | 7 | .golden 7 |
| .ci/rediacc_ci/tests/goldens/assert-channel-for-event | 27 | .golden 27 |
| .ci/rediacc_ci/tests/goldens/assert-install-methods-complete | 12 | .golden 12 |
| .ci/rediacc_ci/tests/goldens/branch | 2 | .golden 2 |
| .ci/rediacc_ci/tests/goldens/build-json | 11 | .golden 11 |
| .ci/rediacc_ci/tests/goldens/build-linux-packages | 14 | .golden 14 |
| .ci/rediacc_ci/tests/goldens/build-server | 16 | .golden 16 |
| .ci/rediacc_ci/tests/goldens/build-www | 9 | .golden 9 |
| .ci/rediacc_ci/tests/goldens/buildx-push-web | 18 | .golden 18 |
| .ci/rediacc_ci/tests/goldens/bws-env | 10 | .golden 10 |
| .ci/rediacc_ci/tests/goldens/cancel-older-runs | 28 | .golden 28 |
| .ci/rediacc_ci/tests/goldens/check-commands | 12 | .golden 12 |
| .ci/rediacc_ci/tests/goldens/ci-stop | 7 | .golden 7 |
| .ci/rediacc_ci/tests/goldens/ci-workflow-invariants | 19 | .golden 19 |
| .ci/rediacc_ci/tests/goldens/claude-attribution | 2 | .golden 2 |
| .ci/rediacc_ci/tests/goldens/claude-hooks | 2 | .golden 2 |
| .ci/rediacc_ci/tests/goldens/cleanup-cf-preview | 22 | .golden 22 |
| .ci/rediacc_ci/tests/goldens/cleanup-github-deployments | 14 | .golden 14 |
| .ci/rediacc_ci/tests/goldens/cleanup-pr-environments | 17 | .golden 17 |
| .ci/rediacc_ci/tests/goldens/cleanup-staging | 20 | .golden 20 |
| .ci/rediacc_ci/tests/goldens/cleanup-stale-d1 | 19 | .golden 19 |
| .ci/rediacc_ci/tests/goldens/collect-drill-diagnostics | 5 | .golden 5 |
| .ci/rediacc_ci/tests/goldens/compose-healthcheck-smoke-test | 62 | .golden 62 |
| .ci/rediacc_ci/tests/goldens/create-complete | 12 | .golden 12 |
| .ci/rediacc_ci/tests/goldens/create-e2e-env | 98 | .golden 98 |
| .ci/rediacc_ci/tests/goldens/create-manifest | 22 | .golden 22 |
| .ci/rediacc_ci/tests/goldens/decide-release-mode | 4 | .golden 4 |
| .ci/rediacc_ci/tests/goldens/derive-image-tag | 40 | .golden 40 |
| .ci/rediacc_ci/tests/goldens/derive-shadow-pass-list | 15 | .golden 15 |
| .ci/rediacc_ci/tests/goldens/dev-www | 9 | .golden 9 |
| .ci/rediacc_ci/tests/goldens/dispatch-watchdog | 48 | .golden 48 |
| .ci/rediacc_ci/tests/goldens/docker-prepull | 13 | .golden 13 |
| .ci/rediacc_ci/tests/goldens/docker-pull-ghcr | 20 | .golden 20 |
| .ci/rediacc_ci/tests/goldens/docker-run-in-image | 28 | .golden 28 |
| .ci/rediacc_ci/tests/goldens/gate-controls | 7 | .golden 7 |
| .ci/rediacc_ci/tests/goldens/gate-controls-tally | 5 | .golden 5 |
| .ci/rediacc_ci/tests/goldens/generate-cli-manifest | 36 | .golden 36 |
| .ci/rediacc_ci/tests/goldens/git-op-conditionals | 10 | .golden 10 |
| .ci/rediacc_ci/tests/goldens/hook-integrity | 3 | .golden 3 |
| .ci/rediacc_ci/tests/goldens/install-cli-global | 15 | .golden 15 |
| .ci/rediacc_ci/tests/goldens/install-script | 9 | .golden 9 |
| .ci/rediacc_ci/tests/goldens/label-inventory | 13 | .golden 13 |
| .ci/rediacc_ci/tests/goldens/label-references | 6 | .golden 6 |
| .ci/rediacc_ci/tests/goldens/pack-cli-npm | 15 | .golden 15 |
| .ci/rediacc_ci/tests/goldens/profiler-panel | 22 | .golden 22 |
| .ci/rediacc_ci/tests/goldens/proxy-cli-manifest | 2 | .golden 2 |
| .ci/rediacc_ci/tests/goldens/proxy-docker-prepull | 2 | .golden 2 |
| .ci/rediacc_ci/tests/goldens/python-lint | 8 | .golden 8 |
| .ci/rediacc_ci/tests/goldens/resolve-backfill-commit | 5 | .golden 5 |
| .ci/rediacc_ci/tests/goldens/resolved-threads | 6 | .golden 6 |
| .ci/rediacc_ci/tests/goldens/retag-image | 32 | .golden 32 |
| .ci/rediacc_ci/tests/goldens/retry-failed-runs | 19 | .golden 19 |
| .ci/rediacc_ci/tests/goldens/review-comments | 11 | .golden 11 |
| .ci/rediacc_ci/tests/goldens/run-account | 24 | .golden 24 |
| .ci/rediacc_ci/tests/goldens/run-renet | 19 | .golden 19 |
| .ci/rediacc_ci/tests/goldens/scope-scripts-reachability | 7 | .golden 7 |
| .ci/rediacc_ci/tests/goldens/scope-shadow | 11 | .golden 11 |
| .ci/rediacc_ci/tests/goldens/set-image-tags | 10 | .golden 10 |
| .ci/rediacc_ci/tests/goldens/shellcheck | 17 | .golden 17 |
| .ci/rediacc_ci/tests/goldens/shfmt | 11 | .golden 11 |
| .ci/rediacc_ci/tests/goldens/staging-tag-guard | 12 | .golden 12 |
| .ci/rediacc_ci/tests/goldens/standing-orders-brief | 16 | .golden 16 |
| .ci/rediacc_ci/tests/goldens/twins | 122 | .jsonl 122 |
| .ci/rediacc_ci/tests/goldens/validate-stage-artifacts | 3 | .golden 3 |
| .ci/rediacc_ci/tests/goldens/verify-ssh | 16 | .golden 16 |
| .ci/rediacc_ci/tests/goldens/version-bump | 28 | .golden 28 |
| .ci/rediacc_ci/tests/goldens/w7p5-go-deps-probe-failure | 6 | .golden 6 |
| .ci/rediacc_ci/tests/goldens/wait-for-vm-ssh | 16 | .golden 16 |
| .ci/rediacc_ci/tests/goldens/write-once-guard | 7 | .golden 7 |
| .ci/rediacc_ci/tests/proof | 4 | .py 4 |
| .ci/rediacc_ci/version | 5 | .py 5 |
| .ci/scripts/build/sea-inject | 7 | .mjs 7 |
| .ci/scripts/ci | 8 | .cjs 7, .py 1 |
| .ci/scripts/ci/profiler | 3 | .py 2, .awk 1 |
| .ci/scripts/deploy | 1 | .sh 1 |
| .ci/scripts/docker | 4 | .py 4 |
| .ci/scripts/docs | 2 | .mjs 2 |
| .ci/scripts/housekeeping | 1 | .py 1 |
| .ci/scripts/infra | 3 | .sh 3 |
| .ci/scripts/lib | 1 | .sh 1 |
| .ci/scripts/ops | 1 | .ts 1 |
| .ci/scripts/private/license-mint | 3 | .go 1, .mod 1, .sum 1 |
| .ci/scripts/quality | 184 | .py 181, .mjs 2, .json 1 |
| .ci/scripts/quality/lib | 1 | .py 1 |
| .ci/scripts/security | 2 | .py 2 |
| .ci/scripts/test | 2 | .sh 1, .ts 1 |
| .ci/scripts/test/fixtures/mutate-check | 2 | .py 1, .sh 1 |
| .ci/scripts/test/lib | 1 | .sh 1 |
| .ci/tutorials | 21 | .sh 20, .md 1 |
| .ci/tutorials/apps/demo-pgadmin | 2 | (none) 1, .yml 1 |
| .ci/tutorials/apps/heartbeat | 2 | (none) 1, .yaml 1 |
| .ci/tutorials/apps/heartbeat/app | 2 | .json 1, .mjs 1 |
| .ci/tutorials/apps/secrets-demo | 2 | (none) 1, .yml 1 |
| .ci/tutorials/lib | 5 | .sh 5 |

168 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->
## Hook wiring, folded

The per-file detail is the `hook-guards` table above; this is the same wiring folded to one row per event. It moved here from CLAUDE.md in W11 P5b: the detail and the summary belong beside each other, and CLAUDE.md keeps a pointer rather than a second table.

<!-- >>> gen-docs: hook-summary -->

Scans: the `hooks` wiring in .claude/settings.json, folded to one row per event, with the unreached residue.

| Hook event | Matchers | Hook files |
|---|---|---|
| PostCompact | 1 | 1 |
| PostToolUse | 2 | 2 |
| PreCompact | 1 | 1 |
| PreToolUse | 5 | 1 |
| SessionStart | 1 | 1 |
| Stop | 1 | 1 |
| SubagentStop | 1 | 1 |
| TeammateIdle | 1 | 1 |
| WorktreeCreate | 1 | 1 |
| WorktreeRemove | 1 | 1 |
| (all events) | 15 | 6 |
| (tracked hook files nothing reaches) | - | 2 |

12 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## Entry points

Which implementation serves which `./run.sh` verb. `PORTED_VERBS` is the seam the tooling port moves a verb across, so this table is the port's progress and prose would be stale within a week of the first move.

<!-- >>> gen-docs: bootstrap -->

Scans: `run.sh`, the `VERBS` table of `.ci/rediacc_ci/__main__.py` and the pins `.ci/bootstrap.sh` installs, folded to one row per entry point.

| Entry point | Serves | Count | Names |
|---|---|---|---|
| `./run.sh` | router arms (bash, in the router itself) | 2 | `provision`, `www` |
| `python3 -m rediacc_ci` | verbs in its `VERBS` table (every verb the router does not serve itself) | 19 | `account`, `advisory`, `backup-ref`, `clean`, `dev`, `devbox`, `drill`, `enterprise`, `escrow`, `fix`, `help`, `i18n`, `legal-entity`, `quality`, `rotation`, `service`, `setup`, `side`, `worktree` |
| `.ci/bootstrap.sh` | pinned tools, from `.devcontainer/toolchain.env` | 8 | `AGG_VERSION=1.9.0`, `AWSCLI_VERSION=2.44.10`, `COSIGN_VERSION=3.1.7`, `PYTEST_VERSION=9.2.0`, `PYTEST_XDIST_VERSION=3.9.0`, `PYYAML_VERSION=6.0.5`, `RUFF_VERSION=0.17.8`, `UV_VERSION=0.14.0` |

3 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## The CI/CD job graph

Every non-reusable workflow that calls a reusable one, folded to one row per topological stage of its `needs:` graph. This is the chain CLAUDE.md used to draw by hand.

<!-- >>> gen-docs: job-graph -->

Scans: every `.github/workflows/*.yml` that calls a reusable workflow, folded to one row per topological stage of its `needs:` graph.

| Workflow | Stage | Jobs | Calls |
|---|---|---|---|
| `cd-release-edge.yml` | 0 | `init` | - |
| `cd-release-edge.yml` | 1 | `publish` | - |
| `cd-release-edge.yml` | 2 | `deploy-account-edge`, `deploy-marketing-edge` | `cd-deploy-account.yml`, `cd-deploy-worker.yml` |
| `cd-release-edge.yml` | 3 | `smoke-test` | - |
| `cd-release-edge.yml` | 4 | `validate-install-published` | `ct-install-methods.yml` |
| `cd-release-edge.yml` | 5 | `tag-and-release` | - |
| `cd-release-edge.yml` | 6 | `edge-record` | - |
| `ci.yml` | 0 | `duplicate-run` | - |
| `ci.yml` | 1 | `initialize` | - |
| `ci.yml` | 2 | `breakpoint-lifecycle`, `build-devcontainer`, `build-renet`, `cancel-watchdog`, `cd-preflight`, `check-release-state`, `label-guide`, `mobile`, `plan-groups`, `quality`, `run-sh-tests` | `ci-build-docker.yml`, `ci-build-renet.yml`, `ci-mobile.yml`, `ci-quality.yml` |
| `ci.yml` | 3 | `build-cli`, `build-docker-fast`, `e2e-dependency-probe`, `ops-tests`, `package-tests`, `review-gate`, `tests`, `windows-lane` | `ci-build-cli.yml`, `ci-build-docker.yml`, `ci-ops-test.yml`, `ci-windows.yml`, `ct-e2e-probe.yml`, `ct-tests.yml` |
| `ci.yml` | 4 | `build-docker`, `elite-run-test`, `update-flow-test` | `ci-build-docker.yml`, `ct-update-flow.yml` |
| `ci.yml` | 5 | `stage-artifacts`, `stage-artifacts-release` | `cd-stage.yml` |
| `ci.yml` | 6 | `deploy-preview`, `validate-install`, `validate-promote` | `ct-install-methods.yml` |
| `ci.yml` | 7 | `smoke-test-preview` | - |
| `ci.yml` | 8 | `ci-complete` | - |
| `ci.yml` | 9 | `finalize-release-sentinel`, `pr-labels`, `report-schedule` | - |
| `ci.yml` | 10 | `pipeline-sentinel` | - |

18 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## Media directories and their R2 prefixes

The union of both sync scripts and `packages/www/.gitignore`. A directory that is gitignored and named by NEITHER script is the row to read: it is in no checkout and in no bucket.

<!-- >>> gen-docs: media -->

Scans: the two R2 sync scripts and `packages/www/.gitignore`, one row per media directory in their union.

| Local path | R2 prefix | Push | Restore | Tracked files |
|---|---|---|---|---|
| `packages/www/public/assets/tutorials/audio/` | `tutorials/audio/` | yes | yes | 0 |
| `packages/www/public/assets/tutorials/video/` | `tutorials/video/` | yes | yes | 0 |
| `packages/www/public/assets/videos/solutions/` | (mirrored nowhere) | no | no | 0 |
| `packages/www/public/media/` | (mirrored nowhere) | no | no | 0 |

4 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## The `.json` inventory

Requirement 15 asked for the `.json` files to be "organised", which is unfalsifiable until somebody says what organised means. `docs/ci-overhaul/08-driver-contract.md` supplied a predicate and three counts, and two of the three counts were wrong within a day. The counts below are derived, so they cannot be.

`Discovered by` is the highest-priority non-prose file that WRITES the path down, in a fixed order, not the full reader set: `suppressions` above records why a grep-derived reader column was removed. `(convention)` is the interesting residue and the driver contract's KEEP case -- nothing in the tree names the file, so the only thing that can be finding it is a third-party tool's
own convention.

<!-- >>> gen-docs: json-inventory -->
<!-- Prose is excluded from the namer corpus, and so are the three data homes themselves: a -->
<!-- plan that mentions biome.json cannot open it, and .ci/config/bws-unrequested.json naming -->
<!-- regions.json is a policy list voting on its neighbour rather than a thing that reads it. -->
<!-- scripts/ci-runner/gates.lock.json is excluded BY NAME: it is generated, so "repoint it -->
<!-- there" is advice the next `gen:gates-lock` undoes. Globs and template literals count as -->
<!-- names, or all seven nis2 manifests read as (convention) when a template literal builds -->
<!-- them -- a false (convention) is the reading that says "nothing will break if you move it". -->

Scans: every tracked `.json`/`.jsonc` file in the four homes the driver contract names (the repository root, `.ci/config`, `scripts/data`, `.ci/policy`), against the non-prose files that write its path down, globs and template literals included.

| File | Home | Discovered by | Configurable path? |
|---|---|---|---|
| `.syncpackrc-reasons.json` | root | code: `.ci/scripts/ci/scope-map.cjs` | no -- hardcoded in `.ci/scripts/ci/scope-map.cjs` |
| `.syncpackrc.json` | root | wiring: `package.json` | yes -- repoint in `package.json` |
| `biome.json` | root | wiring: `.github/workflows/ci-quality.yml` | yes -- repoint in `.github/workflows/ci-quality.yml` |
| `css-custom-data.json` | root | wiring: `.vscode/settings.json` | yes -- repoint in `.vscode/settings.json` |
| `knip.jsonc` | root | code: `.ci/scripts/ci/scope-map.cjs` | no -- hardcoded in `.ci/scripts/ci/scope-map.cjs` |
| `package-lock.json` | root | wiring: `.github/actions/setup-workspace/action.yml` | yes -- repoint in `.github/actions/setup-workspace/action.yml` |
| `package.json` | root | wiring: `.github/workflows/ci-quality.yml` | yes -- repoint in `.github/workflows/ci-quality.yml` |
| `regions.json` | root | wiring: `.github/workflows/cd-deploy-account.yml` | yes -- repoint in `.github/workflows/cd-deploy-account.yml` |
| `tsconfig.json` | root | wiring: `.github/workflows/ci.yml` | yes -- repoint in `.github/workflows/ci.yml` |
| `.ci/config/account-bounded-lists.json` | .ci/config | code: `scripts/gates/check-account-bounded-lists.ts` | no -- hardcoded in `scripts/gates/check-account-bounded-lists.ts` |
| `.ci/config/account-client-routes.json` | .ci/config | code: `scripts/gates/check-account-client-routes.ts` | no -- hardcoded in `scripts/gates/check-account-client-routes.ts` |
| `.ci/config/account-env-retired-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/account_env_retired.py` | no -- hardcoded in `.ci/rediacc_ci/quality/account_env_retired.py` |
| `.ci/config/account-i18n-casing.json` | .ci/config | code: `.ci/rediacc_ci/quality/prose_style.py` | no -- hardcoded in `.ci/rediacc_ci/quality/prose_style.py` |
| `.ci/config/account-page-docs.json` | .ci/config | code: `scripts/gates/check-account-page-docs.ts` | no -- hardcoded in `scripts/gates/check-account-page-docs.ts` |
| `.ci/config/account-page-reachability.json` | .ci/config | code: `scripts/gates/check-account-page-reachability.ts` | no -- hardcoded in `scripts/gates/check-account-page-reachability.ts` |
| `.ci/config/account-raw-fetch.json` | .ci/config | code: `scripts/gates/check-account-no-raw-fetch.ts` | no -- hardcoded in `scripts/gates/check-account-no-raw-fetch.ts` |
| `.ci/config/account-raw-key-allowlist.json` | .ci/config | code: `scripts/gates/check-account-raw-keys.ts` | no -- hardcoded in `scripts/gates/check-account-raw-keys.ts` |
| `.ci/config/account-style-tokens.json` | .ci/config | code: `scripts/gates/check-account-style-tokens.ts` | no -- hardcoded in `scripts/gates/check-account-style-tokens.ts` |
| `.ci/config/account-ui-crawl.json` | .ci/config | (convention: nothing non-prose names it) | no -- fixed tool convention |
| `.ci/config/actions-allowlist.json` | .ci/config | code: `.ci/rediacc_ci/quality/actions_allowlist.py` | no -- hardcoded in `.ci/rediacc_ci/quality/actions_allowlist.py` |
| `.ci/config/actions-retention.json` | .ci/config | wiring: `.github/workflows/ops-claude-review.yml` | yes -- repoint in `.github/workflows/ops-claude-review.yml` |
| `.ci/config/actions-vars.json` | .ci/config | code: `.ci/rediacc_ci/quality/actions_vars.py` | no -- hardcoded in `.ci/rediacc_ci/quality/actions_vars.py` |
| `.ci/config/agent-session-archival.json` | .ci/config | code: `.ci/rediacc_ci/quality/agent_session_archival.py` | no -- hardcoded in `.ci/rediacc_ci/quality/agent_session_archival.py` |
| `.ci/config/ai-check.json` | .ci/config | (convention: nothing non-prose names it) | no -- fixed tool convention |
| `.ci/config/ai-command-cards-baseline.json` | .ci/config | code: `scripts/gates/check-ai-command-cards.ts` | no -- hardcoded in `scripts/gates/check-ai-command-cards.ts` |
| `.ci/config/ai-command-cards-stale.json` | .ci/config | code: `scripts/gates/check-ai-command-cards.ts` | no -- hardcoded in `scripts/gates/check-ai-command-cards.ts` |
| `.ci/config/ai-gateway.json` | .ci/config | code: `.ci/rediacc_ci/ops/cf_ai_gateway.py` | no -- hardcoded in `.ci/rediacc_ci/ops/cf_ai_gateway.py` |
| `.ci/config/bao-secret-map.json` | .ci/config | wiring: `.github/actions/bao-secrets/action.yml` | yes -- repoint in `.github/actions/bao-secrets/action.yml` |
| `.ci/config/bench-access-pinned.json` | .ci/config | code: `.ci/rediacc_ci/dev/land_migrations.py` | no -- hardcoded in `.ci/rediacc_ci/dev/land_migrations.py` |
| `.ci/config/bench-production.json` | .ci/config | code: `.ci/rediacc_ci/dev/land_migrations.py` | no -- hardcoded in `.ci/rediacc_ci/dev/land_migrations.py` |
| `.ci/config/bench-store-orgs.json` | .ci/config | code: `.ci/rediacc_ci/dev/land_migrations.py` | no -- hardcoded in `.ci/rediacc_ci/dev/land_migrations.py` |
| `.ci/config/bulk-transform-proof-baseline.json` | .ci/config | code: `.claude/hooks/stop/wl_classsweep.py` | no -- hardcoded in `.claude/hooks/stop/wl_classsweep.py` |
| `.ci/config/bws-pr-path.json` | .ci/config | wiring: `.github/workflows/cd-stage.yml` | yes -- repoint in `.github/workflows/cd-stage.yml` |
| `.ci/config/bws-secret-map.json` | .ci/config | wiring: `.github/actions/bws-secrets/action.yml` | yes -- repoint in `.github/actions/bws-secrets/action.yml` |
| `.ci/config/bws-step-scoped.json` | .ci/config | wiring: `.github/actions/bws-scrub/action.yml` | yes -- repoint in `.github/actions/bws-scrub/action.yml` |
| `.ci/config/bws-unrequested.json` | .ci/config | code: `.ci/rediacc_ci/quality/bws_map_live.py` | no -- hardcoded in `.ci/rediacc_ci/quality/bws_map_live.py` |
| `.ci/config/carried-reds.json` | .ci/config | code: `.claude/hooks/stop/wl_ci.py` | no -- hardcoded in `.claude/hooks/stop/wl_ci.py` |
| `.ci/config/cf-spend-guard.json` | .ci/config | wiring: `.github/workflows/ops-cf-usage-report.yml` | yes -- repoint in `.github/workflows/ops-cf-usage-report.yml` |
| `.ci/config/cf-waf-rules.json` | .ci/config | code: `.ci/rediacc_ci/ops/apply_cf_waf_rules.py` | no -- hardcoded in `.ci/rediacc_ci/ops/apply_cf_waf_rules.py` |
| `.ci/config/cloud-inventory.json` | .ci/config | code: `.ci/rediacc_ci/housekeeping/cf_inventory.py` | no -- hardcoded in `.ci/rediacc_ci/housekeeping/cf_inventory.py` |
| `.ci/config/commit-attributions.json` | .ci/config | code: `scripts/gates/check-pr-task-trailers.ts` | no -- hardcoded in `scripts/gates/check-pr-task-trailers.ts` |
| `.ci/config/commit-citations-baseline.json` | .ci/config | code: `.ci/scripts/quality/check_commit_citations.py` | no -- hardcoded in `.ci/scripts/quality/check_commit_citations.py` |
| `.ci/config/commit-identity.json` | .ci/config | code: `.ci/rediacc_ci/quality/commit_identity.py` | no -- hardcoded in `.ci/rediacc_ci/quality/commit_identity.py` |
| `.ci/config/commit-policy.json` | .ci/config | code: `.claude/rediacc_hooks/commit_policy.py` | no -- hardcoded in `.claude/rediacc_hooks/commit_policy.py` |
| `.ci/config/commit-review.json` | .ci/config | code: `.ci/rediacc_ci/quality/agent_session_archival.py` | no -- hardcoded in `.ci/rediacc_ci/quality/agent_session_archival.py` |
| `.ci/config/config-parity-allowlist.json` | .ci/config | code: `.ci/scripts/quality/check_config_parity.py` | no -- hardcoded in `.ci/scripts/quality/check_config_parity.py` |
| `.ci/config/d1-export-recipients.json` | .ci/config | code: `.ci/rediacc_ci/ops/export_seal.py` | no -- hardcoded in `.ci/rediacc_ci/ops/export_seal.py` |
| `.ci/config/deps-major-allow.json` | .ci/config | code: `scripts/lib/deps/shared.ts` | no -- hardcoded in `scripts/lib/deps/shared.ts` |
| `.ci/config/destructive-migrations-baseline.json` | .ci/config | code: `scripts/gates/check-destructive-migrations.ts` | no -- hardcoded in `scripts/gates/check-destructive-migrations.ts` |
| `.ci/config/devcontainer-image.json` | .ci/config | code: `.ci/rediacc_ci/core/devbox.py` | no -- hardcoded in `.ci/rediacc_ci/core/devbox.py` |
| `.ci/config/disclosure-terms.json` | .ci/config | code: `scripts/gates/check-disclosure.ts` | no -- hardcoded in `scripts/gates/check-disclosure.ts` |
| `.ci/config/dmarc-known-sources.json` | .ci/config | code: `.ci/rediacc_ci/ops/dmarc_reports.py` | no -- hardcoded in `.ci/rediacc_ci/ops/dmarc_reports.py` |
| `.ci/config/docker-npm-pin-exclusions.json` | .ci/config | code: `.ci/rediacc_ci/quality/allowlist_key_matching.py` | no -- hardcoded in `.ci/rediacc_ci/quality/allowlist_key_matching.py` |
| `.ci/config/docs-proof-coverage.json` | .ci/config | code: `scripts/gates/check-docs-proofs.ts` | no -- hardcoded in `scripts/gates/check-docs-proofs.ts` |
| `.ci/config/docs-sync-state.json` | .ci/config | code: `.claude/rediacc_hooks/tests/test_docs_sync_status.py` | no -- hardcoded in `.claude/rediacc_hooks/tests/test_docs_sync_status.py` |
| `.ci/config/env-manifest.json` | .ci/config | code: `.ci/rediacc_ci/quality/env_doc.py` | no -- hardcoded in `.ci/rediacc_ci/quality/env_doc.py` |
| `.ci/config/free-mail-domains.json` | .ci/config | code: `.ci/rediacc_ci/ops/enterprise_lookup.py` | no -- hardcoded in `.ci/rediacc_ci/ops/enterprise_lookup.py` |
| `.ci/config/freshness.json` | .ci/config | wiring: `.github/workflows/ops-housekeeping.yml` | yes -- repoint in `.github/workflows/ops-housekeeping.yml` |
| `.ci/config/gate-costs.json` | .ci/config | wiring: `.github/workflows/ci-quality.yml` | yes -- repoint in `.github/workflows/ci-quality.yml` |
| `.ci/config/generated-artifacts.json` | .ci/config | wiring: `knip.jsonc` | yes -- repoint in `knip.jsonc` |
| `.ci/config/gh-retry-reads-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/gh_retry_reads.py` | no -- hardcoded in `.ci/rediacc_ci/quality/gh_retry_reads.py` |
| `.ci/config/git-bounded-baseline.json` | .ci/config | code: `.claude/hooks/stop/wl_classsweep.py` | no -- hardcoded in `.claude/hooks/stop/wl_classsweep.py` |
| `.ci/config/health-coverage-allowlist.json` | .ci/config | code: `.ci/scripts/quality/check_health_coverage.py` | no -- hardcoded in `.ci/scripts/quality/check_health_coverage.py` |
| `.ci/config/hook-ledger.json` | .ci/config | code: `.claude/hooks/stop/wl_hookreport.py` | no -- hardcoded in `.claude/hooks/stop/wl_hookreport.py` |
| `.ci/config/land-resolvers.json` | .ci/config | code: `.ci/rediacc_ci/dev/land_resolvers.py` | no -- hardcoded in `.ci/rediacc_ci/dev/land_resolvers.py` |
| `.ci/config/lane-durations.json` | .ci/config | wiring: `.github/workflows/ci-quality.yml` | yes -- repoint in `.github/workflows/ci-quality.yml` |
| `.ci/config/legal-documents.json` | .ci/config | code: `scripts/gates/check-legal-translations.ts` | no -- hardcoded in `scripts/gates/check-legal-translations.ts` |
| `.ci/config/legal-texts.json` | .ci/config | code: `.ci/rediacc_ci/release/legal_dates.py` | no -- hardcoded in `.ci/rediacc_ci/release/legal_dates.py` |
| `.ci/config/legal-translations.json` | .ci/config | code: `scripts/lib/legal-texts.ts` | no -- hardcoded in `scripts/lib/legal-texts.ts` |
| `.ci/config/live-state-tables.json` | .ci/config | code: `scripts/gates/check-account-live-state-leases.ts` | no -- hardcoded in `scripts/gates/check-account-live-state-leases.ts` |
| `.ci/config/mcp-surface.json` | .ci/config | code: `packages/cli/src/config/command-metadata.ts` | no -- hardcoded in `packages/cli/src/config/command-metadata.ts` |
| `.ci/config/merge-loop.json` | .ci/config | wiring: `.github/workflows/ops-auto-merge.yml` | yes -- repoint in `.github/workflows/ops-auto-merge.yml` |
| `.ci/config/merged-prs.json` | .ci/config | code: `scripts/lib/suppression-liveness.ts` | no -- hardcoded in `scripts/lib/suppression-liveness.ts` |
| `.ci/config/model-invocation-exceptions.json` | .ci/config | code: `.claude/rediacc_hooks/model_invocation.py` | no -- hardcoded in `.claude/rediacc_hooks/model_invocation.py` |
| `.ci/config/ops-health.json` | .ci/config | code: `.ci/rediacc_ci/ops/ops_health.py` | no -- hardcoded in `.ci/rediacc_ci/ops/ops_health.py` |
| `.ci/config/org-gate-sites.json` | .ci/config | code: `scripts/gates/check-org-gate-sites.ts` | no -- hardcoded in `scripts/gates/check-org-gate-sites.ts` |
| `.ci/config/override-range-exceptions.json` | .ci/config | code: `scripts/gates/check-override-ranges.ts` | no -- hardcoded in `scripts/gates/check-override-ranges.ts` |
| `.ci/config/pin-major-grace.json` | .ci/config | code: `scripts/lib/pins/status.ts` | no -- hardcoded in `scripts/lib/pins/status.ts` |
| `.ci/config/pins.json` | .ci/config | wiring: `.github/workflows/ops-claude-review.yml` | yes -- repoint in `.github/workflows/ops-claude-review.yml` |
| `.ci/config/plan-boxes.json` | .ci/config | wiring: `.claude/config/shared-generated.json` | yes -- repoint in `.claude/config/shared-generated.json` |
| `.ci/config/plan-groups.json` | .ci/config | code: `.ci/rediacc_ci/quality/plan_groups.py` | no -- hardcoded in `.ci/rediacc_ci/quality/plan_groups.py` |
| `.ci/config/plan-implementation.json` | .ci/config | code: `.ci/rediacc_ci/quality/plan_implementation.py` | no -- hardcoded in `.ci/rediacc_ci/quality/plan_implementation.py` |
| `.ci/config/plan-lifecycle.json` | .ci/config | code: `.ci/rediacc_ci/quality/plan_housekeeping.py` | no -- hardcoded in `.ci/rediacc_ci/quality/plan_housekeeping.py` |
| `.ci/config/plan-priority-seed-baseline.json` | .ci/config | code: `.ci/scripts/quality/check_plan_record.py` | no -- hardcoded in `.ci/scripts/quality/check_plan_record.py` |
| `.ci/config/plant-proof-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/plant_proofs.py` | no -- hardcoded in `.ci/rediacc_ci/quality/plant_proofs.py` |
| `.ci/config/preview-account.json` | .ci/config | wiring: `.github/workflows/ci.yml` | yes -- repoint in `.github/workflows/ci.yml` |
| `.ci/config/proof-tiers.json` | .ci/config | code: `.ci/rediacc_ci/proof/protected.py` | no -- hardcoded in `.ci/rediacc_ci/proof/protected.py` |
| `.ci/config/prose-style-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/prose_style.py` | no -- hardcoded in `.ci/rediacc_ci/quality/prose_style.py` |
| `.ci/config/prose-style-rules.json` | .ci/config | code: `.ci/rediacc_ci/quality/prose_style.py` | no -- hardcoded in `.ci/rediacc_ci/quality/prose_style.py` |
| `.ci/config/python-types-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/python_types.py` | no -- hardcoded in `.ci/rediacc_ci/quality/python_types.py` |
| `.ci/config/rediacc-ai.json` | .ci/config | wiring: `workers/account/enterprise.template.toml` | yes -- repoint in `workers/account/enterprise.template.toml` |
| `.ci/config/release-age.json` | .ci/config | code: `.ci/rediacc_ci/quality/go_deps.py` | no -- hardcoded in `.ci/rediacc_ci/quality/go_deps.py` |
| `.ci/config/release-note-reasons.json` | .ci/config | code: `.ci/scripts/quality/check_release_note_trailers.py` | no -- hardcoded in `.ci/scripts/quality/check_release_note_trailers.py` |
| `.ci/config/release-notes.json` | .ci/config | code: `.ci/rediacc_ci/release/release_notes.py` | no -- hardcoded in `.ci/rediacc_ci/release/release_notes.py` |
| `.ci/config/release-requires.json` | .ci/config | code: `.ci/rediacc_ci/release/order.py` | no -- hardcoded in `.ci/rediacc_ci/release/order.py` |
| `.ci/config/removed-env-vars.json` | .ci/config | code: `.ci/scripts/quality/check_removed_env_vars.py` | no -- hardcoded in `.ci/scripts/quality/check_removed_env_vars.py` |
| `.ci/config/renet-test-map.json` | .ci/config | code: `.claude/hooks/stop/wl_renettests.py` | no -- hardcoded in `.claude/hooks/stop/wl_renettests.py` |
| `.ci/config/retired-terms.json` | .ci/config | code: `.ci/rediacc_ci/housekeeping/cf_retire.py` | no -- hardcoded in `.ci/rediacc_ci/housekeeping/cf_retire.py` |
| `.ci/config/root-grants.json` | .ci/config | code: `.ci/rediacc_ci/ops/root_grants.py` | no -- hardcoded in `.ci/rediacc_ci/ops/root_grants.py` |
| `.ci/config/rubric-calibration.json` | .ci/config | code: `.ci/rediacc_ci/quality/rubric_calibration.py` | no -- hardcoded in `.ci/rediacc_ci/quality/rubric_calibration.py` |
| `.ci/config/run-animation-coverage-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/run_animation_coverage.py` | no -- hardcoded in `.ci/rediacc_ci/quality/run_animation_coverage.py` |
| `.ci/config/scenario-replay-not-shown.json` | .ci/config | code: `packages/www/src/components/scenario-replay/render.ts` | no -- hardcoded in `packages/www/src/components/scenario-replay/render.ts` |
| `.ci/config/scope-mirrors-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/scope_mirrors.py` | no -- hardcoded in `.ci/rediacc_ci/quality/scope_mirrors.py` |
| `.ci/config/scope-mirrors.json` | .ci/config | code: `.ci/rediacc_ci/quality/scope_mirrors.py` | no -- hardcoded in `.ci/rediacc_ci/quality/scope_mirrors.py` |
| `.ci/config/secret-reachability.json` | .ci/config | code: `.ci/rediacc_ci/quality/secret_reachability.py` | no -- hardcoded in `.ci/rediacc_ci/quality/secret_reachability.py` |
| `.ci/config/secret-scope-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/language_policy.py` | no -- hardcoded in `.ci/rediacc_ci/quality/language_policy.py` |
| `.ci/config/secret-store.json` | .ci/config | code: `.ci/rediacc_ci/core/bao_env.py` | no -- hardcoded in `.ci/rediacc_ci/core/bao_env.py` |
| `.ci/config/secret-supply.json` | .ci/config | wiring: `.github/workflows/cd-deploy-account.yml` | yes -- repoint in `.github/workflows/cd-deploy-account.yml` |
| `.ci/config/settings-ui-lint-exclusions.json` | .ci/config | wiring: `.github/workflows/ci-quality.yml` | yes -- repoint in `.github/workflows/ci-quality.yml` |
| `.ci/config/settings.json` | .ci/config | wiring: `pyproject.toml` | yes -- repoint in `pyproject.toml` |
| `.ci/config/side-areas.json` | .ci/config | code: `.ci/rediacc_ci/dev/side_session.py` | no -- hardcoded in `.ci/rediacc_ci/dev/side_session.py` |
| `.ci/config/skip-constructs-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/skip_constructs.py` | no -- hardcoded in `.ci/rediacc_ci/quality/skip_constructs.py` |
| `.ci/config/swallowed-except-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/swallowed_failures.py` | no -- hardcoded in `.ci/rediacc_ci/quality/swallowed_failures.py` |
| `.ci/config/syncpack-source-exclusions.json` | .ci/config | code: `.ci/rediacc_ci/quality/language_policy.py` | no -- hardcoded in `.ci/rediacc_ci/quality/language_policy.py` |
| `.ci/config/theme-contrast-baseline.json` | .ci/config | code: `scripts/gates/check-theme-contrast.ts` | no -- hardcoded in `scripts/gates/check-theme-contrast.ts` |
| `.ci/config/tracked-credentials-baseline.json` | .ci/config | code: `.ci/rediacc_ci/quality/language_policy.py` | no -- hardcoded in `.ci/rediacc_ci/quality/language_policy.py` |
| `.ci/config/translations-still-right.json` | .ci/config | code: `scripts/gates/check-english-only-edits.ts` | no -- hardcoded in `scripts/gates/check-english-only-edits.ts` |
| `.ci/config/tree-write-mutators.json` | .ci/config | code: `.ci/rediacc_ci/quality/gate_tree_writes.py` | no -- hardcoded in `.ci/rediacc_ci/quality/gate_tree_writes.py` |
| `.ci/config/visual-kit.json` | .ci/config | code: `scripts/gates/check-visual-kit.ts` | no -- hardcoded in `scripts/gates/check-visual-kit.ts` |
| `.ci/config/vocabulary-retired-paths.json` | .ci/config | code: `scripts/gates/check-vocabulary-parity.ts` | no -- hardcoded in `scripts/gates/check-vocabulary-parity.ts` |
| `.ci/config/windows-image.json` | .ci/config | code: `.ci/rediacc_ci/ops/windows_image.py` | no -- hardcoded in `.ci/rediacc_ci/ops/windows_image.py` |
| `.ci/config/zaraz-config.json` | .ci/config | code: `.ci/rediacc_ci/ops/zaraz_config.py` | no -- hardcoded in `.ci/rediacc_ci/ops/zaraz_config.py` |
| `scripts/data/blog-frontmatter-baseline.json` | scripts/data | code: `scripts/gates/check-blog-frontmatter.ts` | no -- hardcoded in `scripts/gates/check-blog-frontmatter.ts` |
| `scripts/data/css-dom-refs-baseline.json` | scripts/data | code: `.claude/hooks/stop/wl_classsweep.py` | no -- hardcoded in `.claude/hooks/stop/wl_classsweep.py` |
| `scripts/data/dead-css-baseline.json` | scripts/data | code: `.claude/hooks/stop/wl_classsweep.py` | no -- hardcoded in `.claude/hooks/stop/wl_classsweep.py` |
| `scripts/data/dead-translation-keys-baseline.json` | scripts/data | code: `scripts/gates/check-dead-translation-keys.ts` | no -- hardcoded in `scripts/gates/check-dead-translation-keys.ts` |
| `scripts/data/doc-registry-preport.json` | scripts/data | code: `scripts/gen/gen-docs.ts` | no -- hardcoded in `scripts/gen/gen-docs.ts` |
| `scripts/data/docker-image-freshness-baseline.json` | scripts/data | code: `.claude/hooks/stop/wl_classsweep.py` | no -- hardcoded in `.claude/hooks/stop/wl_classsweep.py` |
| `scripts/data/domain-layout-baseline.json` | scripts/data | code: `scripts/gates/check-domain-partition.ts` | no -- hardcoded in `scripts/gates/check-domain-partition.ts` |
| `scripts/data/domains.json` | scripts/data | wiring: `knip.jsonc` | yes -- repoint in `knip.jsonc` |
| `scripts/data/em-dash-surfaces-baseline.json` | scripts/data | code: `scripts/gates/check-em-dash-surfaces.ts` | no -- hardcoded in `scripts/gates/check-em-dash-surfaces.ts` |
| `scripts/data/enumeration-vacuity-baseline.json` | scripts/data | code: `.claude/hooks/stop/wl_classsweep.py` | no -- hardcoded in `.claude/hooks/stop/wl_classsweep.py` |
| `scripts/data/hook-audit-scope.json` | scripts/data | code: `.ci/rediacc_ci/quality/hook_integrity.py` | no -- hardcoded in `.ci/rediacc_ci/quality/hook_integrity.py` |
| `scripts/data/hook-coverage-baseline.json` | scripts/data | code: `.ci/rediacc_ci/quality/hook_integrity.py` | no -- hardcoded in `.ci/rediacc_ci/quality/hook_integrity.py` |
| `scripts/data/hook-inventory-baseline.json` | scripts/data | code: `.ci/rediacc_ci/quality/hook_integrity.py` | no -- hardcoded in `.ci/rediacc_ci/quality/hook_integrity.py` |
| `scripts/data/language-samples.json` | scripts/data | code: `scripts/lib/language-samples.ts` | no -- hardcoded in `scripts/lib/language-samples.ts` |
| `scripts/data/literal-sources.json` | scripts/data | code: `.ci/rediacc_ci/quality/literal_sources.py` | no -- hardcoded in `.ci/rediacc_ci/quality/literal_sources.py` |
| `scripts/data/locale-de-contamination-baseline.json` | scripts/data | code: `scripts/gates/check-locale-de-contamination.ts` | no -- hardcoded in `scripts/gates/check-locale-de-contamination.ts` |
| `scripts/data/nis2-directive-2022-2555-de.manifest.json` | scripts/data | code: `scripts/gates/check-directive-quotes.ts` | no -- hardcoded in `scripts/gates/check-directive-quotes.ts` |
| `scripts/data/nis2-directive-2022-2555-en.manifest.json` | scripts/data | code: `scripts/gates/check-directive-quotes.ts` | no -- hardcoded in `scripts/gates/check-directive-quotes.ts` |
| `scripts/data/nis2-directive-2022-2555-es.manifest.json` | scripts/data | code: `scripts/gates/check-directive-quotes.ts` | no -- hardcoded in `scripts/gates/check-directive-quotes.ts` |
| `scripts/data/nis2-directive-2022-2555-et.manifest.json` | scripts/data | code: `scripts/gates/check-directive-quotes.ts` | no -- hardcoded in `scripts/gates/check-directive-quotes.ts` |
| `scripts/data/nis2-directive-2022-2555-fr.manifest.json` | scripts/data | code: `scripts/gates/check-directive-quotes.ts` | no -- hardcoded in `scripts/gates/check-directive-quotes.ts` |
| `scripts/data/nis2-directive-2022-2555-it.manifest.json` | scripts/data | code: `scripts/gates/check-directive-quotes.ts` | no -- hardcoded in `scripts/gates/check-directive-quotes.ts` |
| `scripts/data/nis2-directive-2022-2555-pt.manifest.json` | scripts/data | code: `scripts/gates/check-directive-quotes.ts` | no -- hardcoded in `scripts/gates/check-directive-quotes.ts` |
| `scripts/data/package-key-budget-baseline.json` | scripts/data | code: `.ci/rediacc_ci/quality/docker_npm_pins.py` | no -- hardcoded in `.ci/rediacc_ci/quality/docker_npm_pins.py` |
| `scripts/data/sentence-wrapping-baseline.json` | scripts/data | code: `.claude/hooks/stop/wl_classsweep.py` | no -- hardcoded in `.claude/hooks/stop/wl_classsweep.py` |
| `scripts/data/shape-duplication-seed-advisory.json` | scripts/data | code: `.claude/hooks/stop/wl_shapedup.py` | no -- hardcoded in `.claude/hooks/stop/wl_shapedup.py` |
| `scripts/data/shape-duplication-seed.json` | scripts/data | code: `.ci/rediacc_ci/quality/plan_citations.py` | no -- hardcoded in `.ci/rediacc_ci/quality/plan_citations.py` |
| `scripts/data/static-nowrap-baseline.json` | scripts/data | code: `scripts/gates/check-layout-overflow.ts` | no -- hardcoded in `scripts/gates/check-layout-overflow.ts` |
| `.ci/policy/carry-exempt.json` | .ci/policy | code: `.claude/rediacc_hooks/guards/block_gate_contract_edit.py` | no -- hardcoded in `.claude/rediacc_hooks/guards/block_gate_contract_edit.py` |
| `.ci/policy/cf-leftovers-baseline.json` | .ci/policy | code: `.ci/rediacc_ci/housekeeping/cf_leftovers.py` | no -- hardcoded in `.ci/rediacc_ci/housekeeping/cf_leftovers.py` |
| `.ci/policy/deploy-inventory-baseline.json` | .ci/policy | code: `.ci/rediacc_ci/quality/deploy_inventory.py` | no -- hardcoded in `.ci/rediacc_ci/quality/deploy_inventory.py` |
| `.ci/policy/deps-major-exceptions.json` | .ci/policy | code: `.ci/rediacc_ci/policy_paths.py` | no -- hardcoded in `.ci/rediacc_ci/policy_paths.py` |
| `.ci/policy/fixed-widths.json` | .ci/policy | code: `.ci/rediacc_ci/policy_paths.py` | no -- hardcoded in `.ci/rediacc_ci/policy_paths.py` |
| `.ci/policy/gate-contract-baseline.json` | .ci/policy | code: `.ci/rediacc_ci/policy_paths.py` | no -- hardcoded in `.ci/rediacc_ci/policy_paths.py` |
| `.ci/policy/hook-exec-baseline.json` | .ci/policy | code: `.ci/rediacc_ci/quality/hook_exec_baseline.py` | no -- hardcoded in `.ci/rediacc_ci/quality/hook_exec_baseline.py` |
| `.ci/policy/import-order-exemptions.json` | .ci/policy | code: `.ci/rediacc_ci/policy_paths.py` | no -- hardcoded in `.ci/rediacc_ci/policy_paths.py` |
| `.ci/policy/pytest-impact.json` | .ci/policy | code: `.ci/rediacc_ci/policy_paths.py` | no -- hardcoded in `.ci/rediacc_ci/policy_paths.py` |
| `.ci/policy/pytest-slow-allow.json` | .ci/policy | code: `.ci/rediacc_ci/quality/pytest_slow_ratchet.py` | no -- hardcoded in `.ci/rediacc_ci/quality/pytest_slow_ratchet.py` |
| `.ci/policy/record-paths.json` | .ci/policy | code: `.ci/rediacc_ci/dev/land_queue.py` | no -- hardcoded in `.ci/rediacc_ci/dev/land_queue.py` |
| `.ci/policy/reggate-debt-legacy.json` | .ci/policy | code: `.ci/rediacc_ci/policy_paths.py` | no -- hardcoded in `.ci/rediacc_ci/policy_paths.py` |
| `.ci/policy/tree-shape.json` | .ci/policy | code: `.ci/rediacc_ci/quality/tree_shape.py` | no -- hardcoded in `.ci/rediacc_ci/quality/tree_shape.py` |

163 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## Environment variables

Every environment variable this repository reads or supplies, and which shard it belongs to. The shards are keyed on WHO SUPPLIES THE VALUE and WHO MAY READ IT. Their definitions run to a paragraph apiece and stay in `.ci/config/env-manifest.json` rather than being copied into a column that would repeat one of them on every row.

The manifest is not typed by hand either: `check:ci-env-manifest` re-derives the union from five sources (tracked env files, workflow and action `KEY:` maps, `process.env`, `os.environ` by AST rather than by regex, and the Bitwarden secret map) and reds when the file and the tree disagree in either direction. So this table is a projection of a projection, and neither hop has a
hand-kept list in it.

One row per NAME, never a value. A row per shard carrying that shard's count would be smaller and would go blind to exactly the change worth catching: one variable leaving as another arrives keeps every count identical.

`Also recorded` is the manifest's residue, hung off the variable it is about: a collision (two variables that share one spelling), a note recording a contradiction the gate cannot resolve, and the test files that hold a tombstone down. A `-` means the manifest says nothing further.

<!-- >>> gen-docs: env-manifest -->
<!-- Names, shards and residue only. Not one value is read or printed: the secret shard is -->
<!-- names supplied by a vault, and a table of names is a map of the seams while a table of -->
<!-- values would be the leak. -->

Scans: the shard classification in `.ci/config/env-manifest.json`, the committed projection `check:ci-env-manifest` re-derives from five sources and holds faithful in both directions, one row per variable NAME and never a value.

| Variable | Shard | Also recorded |
|---|---|---|
| `ABAD_KEPT` | gate-seam | - |
| `ABAD_NEW` | gate-seam | - |
| `ACCOUNT_AE_READ_TOKEN` | secret | - |
| `ACCOUNT_API_PORT` | harness | - |
| `ACCOUNT_BACKUP_R2_GRANT_PARENT_SECRET` | machine-local | - |
| `ACCOUNT_BACKUP_S3_ACCESS_KEY_ID` | secret | - |
| `ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_BENCH_ASIA` | secret | - |
| `ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_BENCH_EU` | secret | - |
| `ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_BENCH_US` | secret | - |
| `ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_EDGE` | secret | - |
| `ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_STABLE` | secret | - |
| `ACCOUNT_BACKUP_S3_BUCKET` | machine-local | - |
| `ACCOUNT_BACKUP_S3_ENDPOINT` | secret | - |
| `ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY` | secret | - |
| `ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_BENCH_ASIA` | secret | - |
| `ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_BENCH_EU` | secret | - |
| `ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_BENCH_US` | secret | - |
| `ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_EDGE` | secret | - |
| `ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_STABLE` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_ASIA_EDGE` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_ASIA_STABLE` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_BENCH_ASIA` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_BENCH_EU` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_BENCH_US` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_EU_EDGE` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_EU_STABLE` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_US_EDGE` | secret | - |
| `ACCOUNT_BACKUP_STORE_KEK_US_STABLE` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_ASIA_EDGE` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_ASIA_STABLE` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_BENCH_ASIA` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_BENCH_EU` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_BENCH_US` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_EU_EDGE` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_EU_STABLE` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_US_EDGE` | secret | - |
| `ACCOUNT_CONFIG_SERVER_KEY_US_STABLE` | secret | - |
| `ACCOUNT_DEV_ORIGIN` | harness | - |
| `ACCOUNT_ED25519_PRIVATE_KEY` | secret | - |
| `ACCOUNT_ED25519_PRIVATE_KEY_DEV` | secret | - |
| `ACCOUNT_ED25519_PUBLIC_KEY` | secret | - |
| `ACCOUNT_ED25519_PUBLIC_KEY_DEV` | secret | - |
| `ACCOUNT_ENTRY` | ci-runner | - |
| `ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID` | secret | - |
| `ACCOUNT_FORENSICS_S3_ENDPOINT` | secret | - |
| `ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY` | secret | - |
| `ACCOUNT_I18N_CASING_BASELINE` | gate-seam | - |
| `ACCOUNT_JWT_SECRET` | secret | - |
| `ACCOUNT_JWT_SECRET_DEV` | secret | - |
| `ACCOUNT_PAGE_DOCS_CONTENT` | gate-seam | - |
| `ACCOUNT_PAGE_DOCS_EXEMPTIONS` | gate-seam | - |
| `ACCOUNT_PAGE_DOCS_WWW` | gate-seam | - |
| `ACCOUNT_PAGE_REACHABILITY_EXEMPTIONS` | gate-seam | - |
| `ACCOUNT_RAW_KEY_ALLOWLIST` | gate-seam | - |
| `ACCOUNT_SERVER_API_KEY` | secret | - |
| `ACCOUNT_SERVER_API_KEY_DEV` | secret | - |
| `ACCOUNT_X25519_PRIVATE_KEY` | secret | - |
| `ACCOUNT_X25519_PRIVATE_KEY_DEV` | secret | - |
| `ACCOUNT_X25519_PUBLIC_KEY` | secret | - |
| `ACCOUNT_X25519_PUBLIC_KEY_DEV` | secret | - |
| `ACTIONLINT_VERSION` | toolchain | - |
| `ACTIONS_ALLOWLIST_MIN` | gate-seam | - |
| `ACTIONS_ALLOWLIST_ROOT` | gate-seam | - |
| `ACTIONS_API_BASE` | gate-seam | - |
| `ACTIONS_ID_TOKEN_REQUEST_TOKEN` | ci-runner | - |
| `ACTIONS_ID_TOKEN_REQUEST_URL` | ci-runner | - |
| `ACTION_REFS_MIN_FILES` | gate-seam | - |
| `ADD_TEST_PW` | harness | - |
| `ADMIN_PASSWORD` | product-runtime | - |
| `AGENT_BROWSER_SESSION` | harness | - |
| `AGENT_SESSION_ARCHIVAL_ROOT` | gate-seam | - |
| `AGE_FAIL_DAYS` | gate-seam | - |
| `AGE_WARN_DAYS` | gate-seam | - |
| `AGG_BIN` | toolchain | - |
| `AGG_SHA256_DARWIN_AARCH64` | toolchain | - |
| `AGG_SHA256_DARWIN_X86_64` | toolchain | - |
| `AGG_SHA256_LINUX_AARCH64` | toolchain | - |
| `AGG_SHA256_LINUX_X86_64` | toolchain | - |
| `AGG_VERSION` | toolchain | - |
| `AI_API_KEY` | product-runtime | - |
| `AI_COMMAND_CARDS_ROOT` | gate-seam | - |
| `AI_CTX` | product-runtime | - |
| `AI_GATEWAY_LOGS_TOKEN` | secret | - |
| `AI_GATEWAY_TOKEN` | secret | - |
| `AI_KV` | product-runtime | - |
| `AI_LOG_CLEANUP_TOKEN` | secret | - |
| `AI_MODE` | product-runtime | - |
| `AI_MODEL` | product-runtime | - |
| `AI_QUANT` | product-runtime | - |
| `AI_SLOTS` | product-runtime | - |
| `ALERTS_FROM_EMAIL` | secret | - |
| `ALERTS_NOTIFY_EMAIL` | secret | - |
| `ALLOW_STALE` | ci-runner | - |
| `ANDROID_BUILD_TOOLS_VERSION` | toolchain | - |
| `ANDROID_CMDLINE_TOOLS_SHA256_LINUX` | toolchain | - |
| `ANDROID_CMDLINE_TOOLS_VERSION` | toolchain | - |
| `ANDROID_PLATFORM` | toolchain | - |
| `ANDROID_SYSTEM_IMAGE_TAG` | toolchain | - |
| `ANSWERS` | harness | - |
| `ANTHROPIC_API_KEY` | secret | - |
| `ANTHROPIC_API_KEY_BENCH` | secret | - |
| `ANTHROPIC_API_KEY_PRODUCTION` | secret | - |
| `ANTHROPIC_CLAUDE_CODE_OAUTH_TOKEN` | secret | - |
| `API_SMOKE_STUB_RED` | gate-seam | - |
| `APK_RSA_PRIVATE_KEY` | secret | - |
| `APPDATA` | machine-local | - |
| `APPLY_RC` | ci-runner | - |
| `APP_ADDRESS` | product-runtime | - |
| `APP_TOKEN` | tombstone | - |
| `APP_TOKEN_ACTION_FILE` | gate-seam | - |
| `APP_TOKEN_OWNER` | ci-runner | - |
| `APP_TOKEN_PERMS` | ci-runner | - |
| `APP_TOKEN_PERMS_FILE` | gate-seam | - |
| `APP_TOKEN_PROBE` | ci-runner | - |
| `APP_TOKEN_REPOS` | ci-runner | - |
| `APP_VERSION` | ci-runner | - |
| `ARG_BUNDLE` | ci-runner | - |
| `ARG_CONNECT_TIMEOUT` | ci-runner | - |
| `ARG_VERIFY` | ci-runner | - |
| `ARTIFACTS_DIR` | harness | - |
| `ARTIFACT_DIR` | ci-runner | - |
| `ASTRO_PORT` | harness | - |
| `ATTEMPTS` | ci-runner | - |
| `AUTOPILOT_ALLOW_PUSH` | tombstone | - |
| `AUTOPILOT_ALLOW_STATE` | tombstone | - |
| `AUTOPILOT_ALLOW_SUBMODULES` | tombstone | - |
| `AUTOPILOT_APPLIER_ALLOWLIST` | tombstone | - |
| `AUTOPILOT_AUTHOR_ALLOWLIST` | tombstone | - |
| `AUTOPILOT_BP_ALIGN_AUTOPILOT_FILE` | tombstone | - |
| `AUTOPILOT_BP_ALIGN_BREAKPOINT_FILE` | tombstone | - |
| `AUTOPILOT_EFFORT` | tombstone | - |
| `AUTOPILOT_ENABLED` | tombstone | - |
| `AUTOPILOT_GIT_EMAIL` | tombstone | - |
| `AUTOPILOT_GIT_NAME` | tombstone | - |
| `AUTOPILOT_LABEL` | tombstone | - |
| `AUTOPILOT_MAX_ROUNDS` | tombstone | - |
| `AWSCLI_SHA256_DARWIN` | toolchain | - |
| `AWSCLI_SHA256_LINUX_AARCH64` | toolchain | - |
| `AWSCLI_SHA256_LINUX_X86_64` | toolchain | - |
| `AWSCLI_VERSION` | toolchain | - |
| `AWS_ACCESS_KEY_ID` | secret | - |
| `AWS_BIN` | toolchain | - |
| `AWS_CONFIG_FILE` | well-known | - |
| `AWS_DEFAULT_REGION` | ci-runner | - |
| `AWS_MAX_ATTEMPTS` | ci-runner | - |
| `AWS_OPS_ACCESS_KEY_ID` | secret | - |
| `AWS_OPS_SECRET_ACCESS_KEY` | secret | - |
| `AWS_RETRY_MODE` | ci-runner | - |
| `AWS_SECRET_ACCESS_KEY` | secret | - |
| `AWS_SES_ACCESS_KEY_ID` | secret | - |
| `AWS_SES_ACCESS_KEY_ID_ASIA` | secret | - |
| `AWS_SES_ACCESS_KEY_ID_BENCH` | secret | - |
| `AWS_SES_ACCESS_KEY_ID_EU` | secret | - |
| `AWS_SES_ACCESS_KEY_ID_US` | secret | - |
| `AWS_SES_ADMIN_KEY_ID` | machine-local | - |
| `AWS_SES_ADMIN_REGION` | machine-local | - |
| `AWS_SES_ADMIN_SECRET` | machine-local | - |
| `AWS_SES_CONFIGURATION_SET` | secret | - |
| `AWS_SES_FROM` | secret | - |
| `AWS_SES_HOST` | secret | - |
| `AWS_SES_REGION` | secret | - |
| `AWS_SES_REGION_EU` | secret | - |
| `AWS_SES_SECRET_ACCESS_KEY` | secret | - |
| `AWS_SES_SECRET_ACCESS_KEY_ASIA` | secret | - |
| `AWS_SES_SECRET_ACCESS_KEY_BENCH` | secret | - |
| `AWS_SES_SECRET_ACCESS_KEY_EU` | secret | - |
| `AWS_SES_SECRET_ACCESS_KEY_US` | secret | - |
| `AWS_SES_SMTP_PASSWORD_EU` | secret | - |
| `BACKUP_BROWSE_AT_SUITE` | harness | - |
| `BACKUP_BUCKET_EDGE` | ci-runner | - |
| `BACKUP_BUCKET_NAME` | harness | - |
| `BACKUP_BUCKET_STABLE` | ci-runner | - |
| `BACKUP_CHECK_PUSH_REASON` | harness | - |
| `BACKUP_LARGE_REPO_SUITE` | harness | - |
| `BACKUP_STORAGE_SUITE` | harness | - |
| `BAKED_IMAGE_KEY` | harness | - |
| `BAO_ACTION_DIR` | harness | - |
| `BAO_ADDR` | ci-runner | - |
| `BAO_ENV_ROOT` | harness | - |
| `BAO_FETCH` | ci-runner | - |
| `BAO_INPUT_TOKEN` | ci-runner | - |
| `BAO_MAP_ROOT` | gate-seam | - |
| `BAO_RETRY_DELAYS` | harness | - |
| `BAO_ROLE` | ci-runner | - |
| `BAO_TOKEN_ROLE` | ci-runner | - |
| `BAO_TTL_SECONDS` | ci-runner | - |
| `BASE_REF` | ci-runner | - |
| `BASE_SHA` | ci-runner | - |
| `BASHCOV_CALL` | tombstone | - |
| `BEFORE_SHA` | ci-runner | - |
| `BENCH` | ci-runner | - |
| `BENCH_GRANT_MEMBER_EMAIL_EU` | secret | - |
| `BENCH_GRANT_MEMBER_PASSWORD_EU` | secret | - |
| `BENCH_GRANT_MEMBER_RECOVERY_CODE_EU` | secret | - |
| `BENCH_GRANT_MEMBER_TOTP_SEED_EU` | secret | - |
| `BENCH_LOCK_WAIT_S` | harness | - |
| `BENCH_LOGIN_NO_FANOUT` | harness | - |
| `BENCH_ROOT_PASSWORD` | secret | - |
| `BENCH_ROOT_PASSWORD_ASIA` | secret | - |
| `BENCH_ROOT_PASSWORD_EU` | secret | - |
| `BENCH_ROOT_PASSWORD_US` | secret | - |
| `BENCH_ROOT_TOTP_SEED` | secret | - |
| `BENCH_ROOT_TOTP_SEED_ASIA` | secret | - |
| `BENCH_ROOT_TOTP_SEED_EU` | secret | - |
| `BENCH_ROOT_TOTP_SEED_US` | secret | - |
| `BENCH_STORE_RECOVERY_CODE_ASIA` | secret | - |
| `BENCH_STORE_RECOVERY_CODE_EU` | secret | - |
| `BENCH_STORE_RECOVERY_CODE_US` | secret | - |
| `BENCH_WIPE_R2_ACCESS_KEY_ID` | secret | - |
| `BENCH_WIPE_R2_SECRET_ACCESS_KEY` | secret | - |
| `BINARY_PATH` | ci-runner | - |
| `BOT` | tombstone | - |
| `BP_ACCESS_EMAILS` | harness | - |
| `BP_ACTOR` | harness | - |
| `BP_DESKTOP` | harness | - |
| `BP_DURATION` | harness | - |
| `BP_LABEL` | harness | - |
| `BP_MODE` | harness | - |
| `BP_ORIGIN` | harness | - |
| `BP_RUNNER` | harness | - |
| `BP_SEND_EMAIL` | harness | - |
| `BP_SERVICES` | harness | - |
| `BP_TUNNEL_MODE` | harness | - |
| `BRANCH` | gate-seam | - |
| `BRANCH_MAX_AGE_DAYS` | ci-runner | - |
| `BREAKPOINT_DEBUG_SHELL` | harness | - |
| `BREAKPOINT_DESKTOP` | harness | - |
| `BRIDGE_HOST` | harness | - |
| `BRIDGE_TEST_SKIP_RESET` | harness | - |
| `BRIDGE_TIMEOUT` | harness | - |
| `BUCKET` | ci-runner | - |
| `BUMP_TYPE` | ci-runner | - |
| `BWS_ACCESS_TOKEN` | secret | - |
| `BWS_ACCESS_TOKEN_FILE` | harness | - |
| `BWS_BIN` | toolchain | - |
| `BWS_ENV_ROOT` | gate-seam | - |
| `BWS_FETCH` | ci-runner | - |
| `BWS_MAP_ROOT` | gate-seam | - |
| `BWS_MIN_CALLERS` | gate-seam | - |
| `BWS_MIN_MAP_ENTRIES` | gate-seam | - |
| `BWS_PREWARM` | ci-runner | - |
| `BWS_RELEASE_TOKEN_FILE` | harness | - |
| `BWS_RESOLVE` | ci-runner | - |
| `BWS_ROTATE_GITMODULES` | harness | - |
| `BWS_ROTATE_MIN_SECRETS` | harness | - |
| `BWS_ROTATE_SECRET_MAP` | harness | - |
| `BWS_ROTATE_TARGET_FILE` | harness | - |
| `BWS_SCRUB` | ci-runner | - |
| `BWS_SERVER_URL` | ci-runner | - |
| `BWS_STEP_SCOPED_CONFIG` | gate-seam | - |
| `BWS_STEP_SCOPE_MIN_WINDOWS` | gate-seam | - |
| `CAMPAIGN` | tombstone | - |
| `CANARY_DATASTORE` | harness | - |
| `CANARY_DATASTORE_SIZE` | harness | - |
| `CANARY_IMAGE` | harness | - |
| `CANARY_MARKER` | harness | - |
| `CANARY_POLL_ATTEMPTS` | harness | - |
| `CANARY_POLL_SECONDS` | harness | - |
| `CANARY_PORT` | harness | - |
| `CANARY_REPO` | harness | - |
| `CANARY_REQUESTS` | harness | - |
| `CANARY_SERVICE` | harness | - |
| `CAPTURE_DIR` | gate-seam | - |
| `CAPTURE_EXTRA_ARGS` | gate-seam | - |
| `CAPTURE_NIGHT` | gate-seam | - |
| `CC_MUTABLE` | harness | - |
| `CD_STAGE_WORKFLOW_FILE` | gate-seam | - |
| `CD_WORKFLOW_FILE` | gate-seam | - |
| `CELL_BYTES` | harness | - |
| `CEPH_IMAGE_PIN_ROOT` | gate-seam | - |
| `CEPH_MODE` | harness | - |
| `CEPH_OSD_MEMORY_TARGET` | harness | - |
| `CEPH_POOL_PG_NUM` | harness | - |
| `CF_BREAK_GLASS` | machine-local | - |
| `CF_EMAIL` | secret | - |
| `CF_GLOBAL_API_KEY` | secret | - |
| `CF_JOB_TOKEN` | machine-local | - |
| `CF_MANAGEMENT_TOKEN` | machine-local | - |
| `CHANNEL` | ci-runner | - |
| `CHANNEL_SNAPSHOTS` | ci-runner | - |
| `CHECKS_TOKEN` | secret | - |
| `CHECK_DEPS_DRAIN_PROBE` | gate-seam | - |
| `CHECK_DEPS_FORCE_PROBE_FAILURE` | gate-seam | - |
| `CHECK_DEPS_MUTANT` | gate-seam | - |
| `CHECK_DEPS_ROOT` | gate-seam | - |
| `CHECK_NAME` | gate-seam | - |
| `CHOWN_PATH` | ci-runner | - |
| `CI` | ci-runner | - |
| `CI_ARCH` | ci-runner | - |
| `CI_COMPLETE_RESULT` | ci-runner | - |
| `CI_CORE_LEASE_HELD` | ci-runner | - |
| `CI_DOCKER_DIR` | ci-runner | - |
| `CI_JOBS` | ci-runner | - |
| `CI_JOB_AGGREGATION_ASSERT` | gate-seam | - |
| `CI_JOB_AGGREGATION_WORKFLOW` | gate-seam | - |
| `CI_MODE` | ci-runner | - |
| `CI_OS` | ci-runner | - |
| `CI_PARITY_MANIFEST` | gate-seam | - |
| `CI_PARITY_ROOT` | gate-seam | - |
| `CI_PROFILE` | ci-runner | - |
| `CI_PROFILE_DIR` | ci-runner | - |
| `CI_PROFILE_RUN` | ci-runner | - |
| `CI_QUICK_CLONE_DIR` | machine-local | - |
| `CI_RUNNER_BASE` | ci-runner | - |
| `CI_RUNNER_CACHE` | ci-runner | - |
| `CI_RUNNER_CORES` | ci-runner | - |
| `CI_RUNNER_HEAVY_WAIT_S` | ci-runner | - |
| `CI_RUNNER_IMAGE` | ci-runner | - |
| `CI_RUNNER_MANIFEST` | ci-runner | - |
| `CI_RUNNER_SELFTEST_FORCE` | gate-seam | - |
| `CI_RUN_ID` | ci-runner | - |
| `CI_SCHED` | ci-runner | - |
| `CI_SHA` | ci-runner | - |
| `CI_STEP_ENV_PARITY_ROOT` | gate-seam | - |
| `CI_TEMP` | ci-runner | - |
| `CI_TRACE_HEAD_LAG_POLL_S` | ci-runner | - |
| `CI_TRACE_HEAD_LAG_S` | ci-runner | - |
| `CI_TRACE_MAX_READ_FAILURES` | ci-runner | - |
| `CI_TRACE_NOCI_GRACE_S` | ci-runner | - |
| `CI_TRACE_NO_FOLD` | ci-runner | - |
| `CI_TRACE_POLL_S` | ci-runner | - |
| `CI_TRACE_SIGNALS_POLL_S` | ci-runner | - |
| `CI_TRACE_TIMEOUT_S` | ci-runner | - |
| `CI_UNIT_CARRY` | gate-seam | - |
| `CLAUDECODE` | product-runtime | - |
| `CLAUDE_AGENT_TYPE` | harness | - |
| `CLAUDE_ARGS_SENT` | ci-runner | - |
| `CLAUDE_CODE_AUTO_COMPACT_WINDOW` | harness | - |
| `CLAUDE_CODE_OAUTH_TOKEN` | secret | - |
| `CLAUDE_CODE_SESSION_ID` | harness | - |
| `CLAUDE_CODE_TMPDIR` | harness | - |
| `CLAUDE_CODE_VERSION` | toolchain | - |
| `CLAUDE_CONFIG_DIR` | harness | - |
| `CLAUDE_PID` | harness | - |
| `CLAUDE_PROJECT_DIR` | harness | - |
| `CLAUDE_SESSION_ID` | harness | - |
| `CLAUDE_TRANSCRIPT_PATH` | harness | - |
| `CLI_SUITE` | harness | - |
| `CLI_VERSION` | ci-runner | - |
| `CLOSED_OUTPUT_DONE` | harness | - |
| `CLOUDFLARE_ACCOUNT_ID` | secret | - |
| `CLOUDFLARE_ACCOUNT_ID_PR_PREVIEW` | secret | - |
| `CLOUDFLARE_API_TOKEN` | secret | - |
| `CLOUDFLARE_API_TOKEN_PREVIEW` | secret | - |
| `CLOUDFLARE_API_TOKEN_PR_PREVIEW` | secret | - |
| `CLOUDFLARE_BREAKPOINT_TUNNEL_TOKEN` | secret | - |
| `CLOUDFLARE_INVENTORY_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_AI_GATEWAY_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_BACKUP_D1_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_BENCH_ACCESS_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_D1_EXPORT_READ_ACCESS_KEY_ID` | secret | - |
| `CLOUDFLARE_JOB_D1_EXPORT_READ_SECRET_ACCESS_KEY` | secret | - |
| `CLOUDFLARE_JOB_D1_EXPORT_WRITE_ACCESS_KEY_ID` | secret | - |
| `CLOUDFLARE_JOB_D1_EXPORT_WRITE_SECRET_ACCESS_KEY` | secret | - |
| `CLOUDFLARE_JOB_DEPLOY_BENCH_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_MIRROR_CONFIG_STORE_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_NOTIFICATIONS_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_OPS_HEALTH_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_R2_LIFECYCLE_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_RESET_BENCH_TOKEN` | secret | - |
| `CLOUDFLARE_JOB_USAGE_REPORT_TOKEN` | secret | - |
| `CLOUDFLARE_PREVIEW_WORKERS_SUBDOMAIN` | harness | - |
| `CLOUDFLARE_R2_ACCESS_KEY_ID` | secret | - |
| `CLOUDFLARE_R2_ENDPOINT` | secret | - |
| `CLOUDFLARE_R2_MEDIA_ACCESS_KEY_ID` | secret | - |
| `CLOUDFLARE_R2_MEDIA_ENDPOINT` | secret | - |
| `CLOUDFLARE_R2_MEDIA_SECRET_ACCESS_KEY` | secret | - |
| `CLOUDFLARE_R2_MIGRATION_ACCESS_KEY_ID` | secret | - |
| `CLOUDFLARE_R2_MIGRATION_API_TOKEN` | secret | - |
| `CLOUDFLARE_R2_MIGRATION_SECRET_ACCESS_KEY` | secret | - |
| `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | secret | - |
| `CLOUDFLARE_TURNSTILE_SECRET_KEY` | secret | - |
| `CLOUDFLARE_TURNSTILE_SECRET_KEY_BENCH` | secret | - |
| `CLOUDFLARE_ZONE_ID` | secret | - |
| `CLUSTER_LICENSING_SUITE` | harness | - |
| `CLUSTER_NAME` | harness | - |
| `CLUSTER_POOLS` | harness | - |
| `CMD` | harness | - |
| `COLUMNS` | machine-local | - |
| `COMMENT_ID` | tombstone | - |
| `COMMIT_ATTRIBUTIONS_LEDGER` | harness | - |
| `COMMIT_AUTHOR` | ci-runner | - |
| `COMMIT_IDENTITY_FILE` | gate-seam | - |
| `COMMIT_POLICY_OK` | harness | - |
| `COMMIT_REVIEW_CHILD` | harness | - |
| `COMMIT_SHA` | ci-runner | - |
| `COMPANY` | ci-runner | - |
| `CONFIG_R2_ACCESS_KEY_ID` | harness | - |
| `CONFIG_R2_BUCKET` | harness | - |
| `CONFIG_R2_ENDPOINT` | harness | - |
| `CONFIG_R2_SECRET_ACCESS_KEY` | harness | - |
| `CONFIG_RUSTFS_PORT` | harness | - |
| `CONFIRMATION` | ci-runner | - |
| `CONSOLE_ROOT_DIR` | gate-seam | - |
| `CONTACT_FROM_EMAIL` | secret | - |
| `CONTACT_NOTIFY_EMAIL` | secret | - |
| `COPILOT_CLI` | product-runtime | - |
| `COSIGN_SHA256_LINUX_AMD64` | toolchain | - |
| `COSIGN_SHA256_LINUX_ARM64` | toolchain | - |
| `COSIGN_VERSION` | toolchain | - |
| `COST_CAP_USD` | harness | - |
| `CRAWL_TITLES` | ci-runner | - |
| `CRIU_EXPECTED` | harness | - |
| `CROSSDC_HOURS` | harness | - |
| `CROSSDC_MARKER_CONTAINER` | harness | - |
| `CROSSDC_MARKER_REPO` | harness | - |
| `CROSSDC_MARKER_SQL` | harness | - |
| `CROSSDC_MARKER_VALUE` | harness | - |
| `CROSSDC_SOURCE` | harness | - |
| `CSI_SANITY_BASE` | harness | - |
| `CSI_SANITY_IMG` | harness | - |
| `CTX_BAND_DUMP` | harness | - |
| `CTX_BAND_STATE_DIR` | harness | - |
| `CURSOR_TRACE_ID` | product-runtime | - |
| `D1_EXPORT_RECORD` | harness | - |
| `DATABASE_PATH` | harness | - |
| `DATASTORE` | harness | - |
| `DATE_TAG` | ci-runner | - |
| `DBUS_SESSION_BUS_ADDRESS` | machine-local | - |
| `DB_HOST` | product-runtime | - |
| `DB_PORT` | product-runtime | - |
| `DEAD_BASH_ROOT` | gate-seam | - |
| `DEAD_CASE_CODE_DIRS` | gate-seam | - |
| `DEAD_CASE_MEDIA_DIRS` | gate-seam | - |
| `DEAD_CASE_TEST_DIRS` | gate-seam | - |
| `DEBUG` | harness | collision: dead in the rdc CLI, live in .ci/rediacc_ci/env/create_e2e_env.py |
| `DECISION_IDS_BASE` | gate-seam | - |
| `DECISION_IDS_REGISTER` | gate-seam | - |
| `DECISION_IDS_ROOT` | gate-seam | - |
| `DEFAULT_BRANCH` | ci-runner | - |
| `DEPLOY_RECORD_BRANCH` | ci-runner | - |
| `DEPLOY_RECORD_OUT` | gate-seam | - |
| `DEPLOY_RECORD_VERSION` | gate-seam | - |
| `DEPLOY_SCRIPT` | ci-runner | - |
| `DEPLOY_WORKERS_ONLY` | ci-runner | - |
| `DESKTOP_RESOLUTION` | harness | - |
| `DETECT_BUMP_MAX_COMMITS` | ci-runner | - |
| `DEVBOX_OFFSET_STUDIO` | harness | - |
| `DISKS_PATH` | harness | - |
| `DISPATCH_ACTOR` | tombstone | - |
| `DISPATCH_MAX_ROUNDS` | tombstone | - |
| `DISPATCH_MODEL` | tombstone | - |
| `DISPATCH_PR` | tombstone | - |
| `DISPATCH_REF` | ci-runner | - |
| `DISPATCH_RELEASE_DRY_RUN` | ci-runner | - |
| `DKIM_MANIFEST_FILE` | gate-seam | - |
| `DKIM_RESOLVERS` | gate-seam | - |
| `DOCKERHUB_PASSWORD` | secret | - |
| `DOCKERHUB_TOKEN` | secret | - |
| `DOCKERHUB_USERNAME` | secret | - |
| `DOCKER_FRESHNESS_ROOT` | gate-seam | - |
| `DOCKER_HOST` | machine-local | - |
| `DOCKER_HUB_API_BASE` | gate-seam | - |
| `DOCKER_NPM_PINS_MIN` | gate-seam | - |
| `DOCKER_NPM_PINS_MIN_WORKFLOWS` | gate-seam | - |
| `DOCKER_NPM_PINS_ROOT` | gate-seam | - |
| `DOCKER_REGISTRY` | product-runtime | - |
| `DOCKER_TAG` | ci-runner | - |
| `DOCS_FRONTMATTER_CONTENT_DIR` | gate-seam | - |
| `DOCS_PROOF_BASE` | gate-seam | - |
| `DOCS_PROOF_MODEL_CMD` | harness | - |
| `DOCS_RENDER_PARITY_ROOT` | gate-seam | - |
| `DOMAIN_PARTITION_ROOT` | gate-seam | - |
| `DRILL_EXPECT_NO_KEYRING` | harness | - |
| `DRILL_FLEET_WAIT_S` | harness | - |
| `DRILL_HOST` | harness | - |
| `DRILL_KEEP_WORK` | harness | - |
| `DRILL_RENET_BIN` | harness | - |
| `DRILL_RENET_PATH` | harness | - |
| `DRILL_REPO_REF` | harness | - |
| `DRILL_STORE_BUCKET` | harness | - |
| `DRILL_STORE_ENDPOINT` | harness | - |
| `DRILL_STORE_KEY` | harness | - |
| `DRILL_STORE_REGION` | harness | - |
| `DRILL_STORE_SECRET` | harness | - |
| `DRY_RUN` | ci-runner | - |
| `DST_PREFIX` | ci-runner | - |
| `DUAL_GROUP` | harness | - |
| `E2E_ACCOUNT_API_TOKEN` | secret | - |
| `E2E_BASE_URL` | harness | - |
| `E2E_CLI_BIN` | harness | - |
| `E2E_CLUSTER_NAME` | harness | - |
| `E2E_CLUSTER_REPO` | harness | - |
| `E2E_COV_ALLOWLIST` | gate-seam | - |
| `E2E_COV_BRIDGE_FLOOR` | gate-seam | - |
| `E2E_COV_DARK_SUITES` | gate-seam | - |
| `E2E_COV_E2E_DIR` | gate-seam | - |
| `E2E_COV_FUNCTIONS_FILE` | gate-seam | - |
| `E2E_COV_REGISTRY` | gate-seam | - |
| `E2E_COV_WORKFLOWS_DIR` | gate-seam | - |
| `E2E_EXPECT_NO_CLUSTER_VMS` | harness | - |
| `E2E_FLEET_WAIT_S` | harness | - |
| `E2E_HYGIENE_ROOT` | gate-seam | - |
| `E2E_JSON_REPORT_FILE` | harness | - |
| `E2E_PORT` | harness | - |
| `E2E_SSH_KEY` | secret | - |
| `E2E_SSH_USER` | harness | - |
| `EDGE_DATE` | ci-runner | - |
| `EDGE_RELEASES` | ci-runner | - |
| `EDGE_RETRIES` | ci-runner | - |
| `EDGE_RETRY_SLEEP` | ci-runner | - |
| `EDGE_VERSION` | ci-runner | - |
| `EDITOR` | machine-local | - |
| `EFFORT` | tombstone | - |
| `ELITE_DOMAIN` | product-runtime | - |
| `ELITE_S3_PROBE_BUCKET` | ci-runner | - |
| `ELITE_S3_PROBE_SCRIPT` | gate-seam | - |
| `ELITE_STORE_DOMAIN` | product-runtime | - |
| `ELITE_TLS` | product-runtime | - |
| `EMBED_BLOCKLIST_FILE` | gate-seam | - |
| `EMBED_CREDITS_DOCKERFILE` | gate-seam | - |
| `EMBED_CREDITS_GO_FILE` | gate-seam | - |
| `EMBED_CREDITS_JSON_FILE` | gate-seam | - |
| `EMBED_FRESHNESS_FIXTURE` | gate-seam | - |
| `EMBED_PARITY_LOCKFILE` | gate-seam | - |
| `EMBED_UPSTREAM_BASE` | gate-seam | - |
| `ENABLE_HTTPS` | harness | - |
| `ENABLE_OUTCOME` | ci-runner | - |
| `ENROL_TEST_PW` | harness | - |
| `ENTERPRISE_LOOKUP_PEPPER` | secret | - |
| `ENTERPRISE_PROOF_CONFIG` | harness | - |
| `ENTERPRISE_PROOF_PROTECTED_STOP_ASKED` | harness | - |
| `ENTERPRISE_PROOF_REF` | harness | - |
| `ENUM_VACUITY_MIN` | gate-seam | - |
| `ENV_NAMES_MIN` | gate-seam | - |
| `ENV_NAMES_ROOT` | gate-seam | - |
| `ENV_REGISTRY_OVERRIDE_FILE` | gate-seam | - |
| `EVENT_NAME` | ci-runner | - |
| `EXECUTION_FILE` | ci-runner | - |
| `EXECUTOR_CERT_ROOT_ASIA` | secret | - |
| `EXECUTOR_CERT_ROOT_BENCH_ASIA` | secret | - |
| `EXECUTOR_CERT_ROOT_BENCH_EU` | secret | - |
| `EXECUTOR_CERT_ROOT_BENCH_US` | secret | - |
| `EXECUTOR_CERT_ROOT_EU` | secret | - |
| `EXECUTOR_CERT_ROOT_US` | secret | - |
| `EXECUTOR_IDENTITY_KEY_ASIA` | secret | - |
| `EXECUTOR_IDENTITY_KEY_BENCH_ASIA` | secret | - |
| `EXECUTOR_IDENTITY_KEY_BENCH_EU` | secret | - |
| `EXECUTOR_IDENTITY_KEY_BENCH_US` | secret | - |
| `EXECUTOR_IDENTITY_KEY_EU` | secret | - |
| `EXECUTOR_IDENTITY_KEY_US` | secret | - |
| `EXPORT_ENV` | ci-runner | - |
| `EXTERNAL_CALLERS_FILE` | gate-seam | - |
| `EXTERNAL_LINKS_FIXTURE_ROOT` | gate-seam | - |
| `EXTERNAL_LINKS_SITE_ORIGIN` | gate-seam | - |
| `EXTERNAL_QUALITY` | ci-runner | - |
| `FAKE_BIN_DIR` | gate-seam | - |
| `FAKE_BIN_RECORDS` | gate-seam | - |
| `FAKE_SSH_LOG` | harness | - |
| `FFMPEG_BIN` | toolchain | - |
| `FFPROBE_BIN` | toolchain | - |
| `FLASK_DEBUG` | product-runtime | - |
| `FORCE` | ci-runner | - |
| `FORCE_FULL_CI` | ci-runner | - |
| `FORMAT_SCOPE_ROOT` | gate-seam | - |
| `FREE_BUDGET_KEY` | secret | - |
| `FREE_DISK_SPACE` | ci-runner | - |
| `FREE_LICENSE_HMAC_KEY` | secret | - |
| `FROM_IMAGE` | ci-runner | - |
| `FULL_CI` | secret | - |
| `FULL_CI_LABEL` | ci-runner | - |
| `FULL_INTEGRATION` | harness | - |
| `FULL_SUITE` | ci-runner | - |
| `FX_GH_PRS` | harness | - |
| `GATEWAY_PORT` | harness | - |
| `GATE_ARGV_SCAN_ROOT` | gate-seam | - |
| `GATE_HARNESS_LEDGER` | gate-seam | - |
| `GATE_HARNESS_PROBE` | gate-seam | - |
| `GATE_PATHS_SCAN_FLOOR` | gate-seam | - |
| `GATE_SKIP_MODE` | ci-runner | - |
| `GATE_SKIP_WORKFLOW` | gate-seam | - |
| `GATE_STEP_LOCK_MAP` | ci-runner | - |
| `GEMINI_CLI` | product-runtime | - |
| `GENERATION` | ci-runner | - |
| `GEN_DOCS_OVERRIDE_FILE` | gate-seam | - |
| `GEN_DOCS_PRECOMMIT_VERBOSE` | harness | - |
| `GEN_MANIFEST_DEBUG` | ci-runner | - |
| `GH_APP_TOKEN` | secret | - |
| `GH_BIN` | toolchain | - |
| `GH_REPO` | ci-runner | - |
| `GH_TOKEN` | secret | - |
| `GITHUB_ACTIONS` | ci-runner | - |
| `GITHUB_ACTOR` | ci-runner | - |
| `GITHUB_APP_CLIENT_SECRET` | secret | - |
| `GITHUB_APP_ID` | secret | - |
| `GITHUB_APP_PRIVATE_KEY` | secret | - |
| `GITHUB_BASE_REF` | ci-runner | - |
| `GITHUB_ENV` | ci-runner | - |
| `GITHUB_EVENT_NAME` | ci-runner | - |
| `GITHUB_EVENT_PATH` | ci-runner | - |
| `GITHUB_HEAD_REF` | ci-runner | - |
| `GITHUB_JOB` | ci-runner | - |
| `GITHUB_OUTPUT` | ci-runner | - |
| `GITHUB_PAT` | secret | - |
| `GITHUB_PATH` | ci-runner | - |
| `GITHUB_REF` | ci-runner | - |
| `GITHUB_REF_NAME` | ci-runner | - |
| `GITHUB_REF_TYPE` | ci-runner | - |
| `GITHUB_REPOSITORY` | ci-runner | - |
| `GITHUB_RUN_ATTEMPT` | ci-runner | - |
| `GITHUB_RUN_ID` | ci-runner | - |
| `GITHUB_SERVER_URL` | ci-runner | - |
| `GITHUB_SHA` | ci-runner | - |
| `GITHUB_STATE` | ci-runner | - |
| `GITHUB_STEP_SUMMARY` | ci-runner | - |
| `GITHUB_TOKEN` | secret | - |
| `GITHUB_WORKSPACE` | ci-runner | - |
| `GIT_AUTHOR_DATE` | harness | - |
| `GIT_BOT_EMAIL` | secret | - |
| `GIT_BOT_NAME` | secret | - |
| `GIT_COMMITTER_DATE` | harness | - |
| `GIT_CONFIG_GLOBAL` | harness | - |
| `GIT_CONFIG_NOSYSTEM` | harness | - |
| `GIT_DIR` | harness | - |
| `GIT_EDITOR` | machine-local | - |
| `GIT_INDEX_FILE` | harness | - |
| `GL_CLOSURE_PATHS` | gate-seam | - |
| `GL_ROOT` | gate-seam | - |
| `GNUPGHOME` | machine-local | - |
| `GOCACHE` | toolchain | - |
| `GOFLAGS` | toolchain | - |
| `GOMAXPROCS` | toolchain | - |
| `GOTOOLCHAIN` | toolchain | - |
| `GO_DEPS_OSV_URL` | gate-seam | - |
| `GO_VERSION` | toolchain | - |
| `GRADLE_SHA256` | toolchain | - |
| `GRADLE_VERSION` | toolchain | - |
| `GROUP_B_BRIDGE` | harness | - |
| `GROUP_B_NET` | harness | - |
| `GROUP_B_NET_BASE` | harness | - |
| `GROUP_B_WORKER` | harness | - |
| `GUARD_MUTANT_LOG` | gate-seam | - |
| `GUARD_MUTANT_SOURCE` | gate-seam | - |
| `GUARD_MUTANT_TARGET` | gate-seam | - |
| `GUARD_MUTATIONS_JOBS` | gate-seam | - |
| `HEAD_BRANCH` | tombstone | - |
| `HEAD_REF` | ci-runner | - |
| `HEAD_SHA` | ci-runner | - |
| `HEARTBEAT_INTERVAL_MS` | product-runtime | - |
| `HISTORIES` | harness | - |
| `HOME` | machine-local | - |
| `HOOK_EXEC_COUNTER_DIR` | gate-seam | - |
| `HOOK_LABEL_DIR` | harness | - |
| `HOSTINGER_REPO_CREDENTIALS_ESCROW` | secret | - |
| `HOST_TEMP_LOCK_HANDOFF` | harness | - |
| `HOUSEKEEPING_WORKFLOW_FILE` | gate-seam | - |
| `HTTPS_PORT` | harness | - |
| `HTTP_PORT` | harness | - |
| `IMAGE_PATH` | ci-runner | - |
| `IMAGE_TAG` | ci-runner | - |
| `INLINE_MAX_LOGIC` | gate-seam | - |
| `INPUT_CI_RUN_ID` | ci-runner | - |
| `INPUT_SECRETS` | ci-runner | - |
| `INPUT_SHA` | ci-runner | - |
| `INSTANCE_NAME` | ci-runner | - |
| `INTAKE_CMD_PATH` | harness | - |
| `IN_FLIGHT_VERSION` | ci-runner | - |
| `IS_BOT` | ci-runner | - |
| `JDK_SHA256_LINUX_AARCH64` | toolchain | - |
| `JDK_SHA256_LINUX_X86_64` | toolchain | - |
| `JDK_VERSION` | toolchain | - |
| `JOB_STATUS` | ci-runner | - |
| `JWT_SECRET` | gate-seam | - |
| `K10_SEED_GB` | harness | - |
| `K8S_MODE` | harness | - |
| `KEEP_CLUSTER` | harness | - |
| `KEEP_GROUPS` | harness | - |
| `KEY_USAGE_UI_ROOT` | gate-seam | - |
| `KEY_USAGE_WWW_SRC` | gate-seam | - |
| `LABEL` | tombstone | - |
| `LABEL_GUIDE_LABELS_FILE` | gate-seam | - |
| `LABEL_INVENTORY_LABELS_FILE` | gate-seam | - |
| `LABEL_INVENTORY_LIVE_FILE` | gate-seam | - |
| `LABEL_INVENTORY_LIVE_JSON_FILE` | gate-seam | - |
| `LABEL_INVENTORY_MIN_DECLARED` | gate-seam | - |
| `LABEL_INVENTORY_PROBE_FILE` | gate-seam | - |
| `LABEL_INVENTORY_VERIFY_ALLOWLIST` | gate-seam | - |
| `LABEL_REFS_LABELS_FILE` | gate-seam | - |
| `LABEL_REFS_MIN_DISTINCT` | gate-seam | - |
| `LABEL_REFS_SCAN_DIRS` | gate-seam | - |
| `LANE_BUDGET_ROOT` | gate-seam | - |
| `LANG` | machine-local | - |
| `LANGUAGE_POLICY_ALLOWLIST` | gate-seam | - |
| `LANGUAGE_POLICY_BASELINE` | gate-seam | - |
| `LANGUAGE_POLICY_ROOT` | gate-seam | - |
| `LC_ALL` | machine-local | - |
| `LC_CTYPE` | machine-local | - |
| `LEAKED_BY_MEMBER` | harness | - |
| `LEG_SUITES` | ci-runner | - |
| `LIFECYCLE_SENTINEL` | harness | - |
| `LINODE_API_TOKEN` | secret | - |
| `LIVE_CONSOLE_D1_DATABASE` | secret | - |
| `LIVE_CONSOLE_EDGE_ASIA_D1_DATABASE` | secret | - |
| `LIVE_CONSOLE_EDGE_ASIA_ORG_A_EMAIL` | secret | - |
| `LIVE_CONSOLE_EDGE_ASIA_ORG_A_PASSWORD` | secret | - |
| `LIVE_CONSOLE_EDGE_ASIA_ORG_A_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_EDGE_ASIA_ORG_B_EMAIL` | secret | - |
| `LIVE_CONSOLE_EDGE_ASIA_ORG_B_PASSWORD` | secret | - |
| `LIVE_CONSOLE_EDGE_ASIA_ORG_B_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_EDGE_ASIA_RECOVERY_CODE` | secret | - |
| `LIVE_CONSOLE_EDGE_EU_D1_DATABASE` | secret | - |
| `LIVE_CONSOLE_EDGE_EU_ORG_A_EMAIL` | secret | - |
| `LIVE_CONSOLE_EDGE_EU_ORG_A_PASSWORD` | secret | - |
| `LIVE_CONSOLE_EDGE_EU_ORG_A_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_EDGE_EU_ORG_B_EMAIL` | secret | - |
| `LIVE_CONSOLE_EDGE_EU_ORG_B_PASSWORD` | secret | - |
| `LIVE_CONSOLE_EDGE_EU_ORG_B_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_EDGE_EU_RECOVERY_CODE` | secret | - |
| `LIVE_CONSOLE_EDGE_US_D1_DATABASE` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_A_EMAIL` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_A_PASSWORD` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_A_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_B_EMAIL` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_B_PASSWORD` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_B_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_C_EMAIL` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_C_PASSWORD` | secret | - |
| `LIVE_CONSOLE_EDGE_US_ORG_C_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_EDGE_US_RECOVERY_CODE` | secret | - |
| `LIVE_CONSOLE_MACHINE` | secret | - |
| `LIVE_CONSOLE_ORG_A_EMAIL` | secret | - |
| `LIVE_CONSOLE_ORG_A_PASSWORD` | secret | - |
| `LIVE_CONSOLE_ORG_A_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_ORG_B_EMAIL` | secret | - |
| `LIVE_CONSOLE_ORG_B_PASSWORD` | secret | - |
| `LIVE_CONSOLE_ORG_B_TOTP_SECRET` | secret | - |
| `LIVE_CONSOLE_PROBE_SSH_KEY` | secret | - |
| `LIVE_CONSOLE_RECOVERY_CODE` | secret | - |
| `LIVE_KEYCHANGE_ADMIN_EMAIL` | secret | - |
| `LIVE_KEYCHANGE_ADMIN_PASSWORD` | secret | - |
| `LIVE_KEYCHANGE_ADMIN_RECOVERY_CODE` | secret | - |
| `LIVE_KEYCHANGE_ADMIN_TOTP_SECRET` | secret | - |
| `LIVE_KEYCHANGE_MEMBER_EMAIL` | secret | - |
| `LIVE_KEYCHANGE_MEMBER_PASSWORD` | secret | - |
| `LIVE_KEYCHANGE_MEMBER_RECOVERY_CODE` | secret | - |
| `LIVE_KEYCHANGE_MEMBER_TOTP_SECRET` | secret | - |
| `LOCALAPPDATA` | machine-local | - |
| `LOCAL_CI_DIR` | harness | - |
| `LOCAL_LIB_DIR` | harness | - |
| `LOCAL_ROOT_DIR` | harness | - |
| `LOG` | harness | - |
| `LOGIN_TEST_TOKEN` | harness | - |
| `LOG_DIR` | harness | - |
| `MACHINE_NAME` | harness | - |
| `MAESTRO_SHA256` | toolchain | - |
| `MAESTRO_VERSION` | toolchain | - |
| `MAIL_ALERTS_PASSWORD` | secret | - |
| `MAIL_CONTACT_PASSWORD` | secret | - |
| `MAP` | ci-runner | - |
| `MATRIX_DOMAIN` | ci-runner | - |
| `MATRIX_ID` | ci-runner | - |
| `MATRIX_SECRET_SUFFIX` | secret | - |
| `MATRIX_WORKER_NAME` | ci-runner | - |
| `MAX_ATTEMPTS` | ci-runner | - |
| `MAX_DELETES_PER_RUN` | ci-runner | - |
| `MAX_ROUNDS` | tombstone | - |
| `MEDIA_COVERAGE_FILE` | gate-seam | - |
| `MEDIA_GPU_LOCK_FILE` | harness | - |
| `MEDIA_QSV_DEVICE` | harness | - |
| `MEDIA_VIDEO_ENCODER` | harness | - |
| `MERGE_SHA` | ci-runner | - |
| `MIRROR_URL` | ci-runner | - |
| `MOBILE_DIR` | ci-runner | - |
| `MODE` | ci-runner | - |
| `MODEL` | tombstone | - |
| `MODEL_ED25519_PRIVATE_KEY` | secret | - |
| `MSYS2_ROOT` | machine-local | - |
| `MSYSTEM` | machine-local | - |
| `MULTICLUSTER_CONCURRENT` | harness | - |
| `MULTICLUSTER_SUITE` | harness | - |
| `MYPY_BIN` | toolchain | - |
| `MYPY_VERSION` | toolchain | - |
| `NAMES` | ci-runner | - |
| `NEEDS` | ci-runner | - |
| `NETWORK_CIDR` | harness | - |
| `NET_SRC` | harness | - |
| `NEXT_VERSION` | ci-runner | - |
| `NFPM_APK_KEY_FILE` | secret | - |
| `NFPM_ARCH` | ci-runner | - |
| `NFPM_DEB_KEY_FILE` | secret | - |
| `NFPM_DEB_PASSPHRASE` | secret | - |
| `NFPM_RPM_KEY_FILE` | secret | - |
| `NFPM_RPM_PASSPHRASE` | secret | - |
| `NIGHTLY_CONCLUSION` | ci-runner | - |
| `NIGHTLY_HEAD_SHA` | ci-runner | - |
| `NIGHTLY_RUN_ID` | ci-runner | - |
| `NODE_COMPILE_CACHE` | toolchain | - |
| `NODE_ENV` | product-runtime | - |
| `NODE_MAJOR` | ci-runner | - |
| `NODE_OPTIONS` | toolchain | - |
| `NODE_VERSION` | toolchain | - |
| `NODE_VERSION_MIN` | toolchain | - |
| `NOTICE` | ci-runner | - |
| `NO_COLOR` | machine-local | - |
| `NPM_DIR` | ci-runner | - |
| `NPM_VERSION` | toolchain | - |
| `OAUTH_GITHUB_CLIENT_ID` | secret | - |
| `OAUTH_GITHUB_CLIENT_ID_ASIA` | secret | - |
| `OAUTH_GITHUB_CLIENT_ID_BENCH_ASIA` | secret | - |
| `OAUTH_GITHUB_CLIENT_ID_BENCH_EU` | secret | - |
| `OAUTH_GITHUB_CLIENT_ID_BENCH_US` | secret | - |
| `OAUTH_GITHUB_CLIENT_ID_EU` | secret | - |
| `OAUTH_GITHUB_CLIENT_ID_US` | secret | - |
| `OAUTH_GITHUB_CLIENT_SECRET` | secret | - |
| `OAUTH_GITHUB_CLIENT_SECRET_ASIA` | secret | - |
| `OAUTH_GITHUB_CLIENT_SECRET_BENCH_ASIA` | secret | - |
| `OAUTH_GITHUB_CLIENT_SECRET_BENCH_EU` | secret | - |
| `OAUTH_GITHUB_CLIENT_SECRET_BENCH_US` | secret | - |
| `OAUTH_GITHUB_CLIENT_SECRET_EU` | secret | - |
| `OAUTH_GITHUB_CLIENT_SECRET_US` | secret | - |
| `OAUTH_GITLAB_CLIENT_ID` | secret | - |
| `OAUTH_GITLAB_CLIENT_ID_ASIA` | secret | - |
| `OAUTH_GITLAB_CLIENT_ID_BENCH_ASIA` | secret | - |
| `OAUTH_GITLAB_CLIENT_ID_BENCH_EU` | secret | - |
| `OAUTH_GITLAB_CLIENT_ID_BENCH_US` | secret | - |
| `OAUTH_GITLAB_CLIENT_ID_EU` | secret | - |
| `OAUTH_GITLAB_CLIENT_ID_US` | secret | - |
| `OAUTH_GITLAB_CLIENT_SECRET` | secret | - |
| `OAUTH_GITLAB_CLIENT_SECRET_ASIA` | secret | - |
| `OAUTH_GITLAB_CLIENT_SECRET_BENCH_ASIA` | secret | - |
| `OAUTH_GITLAB_CLIENT_SECRET_BENCH_EU` | secret | - |
| `OAUTH_GITLAB_CLIENT_SECRET_BENCH_US` | secret | - |
| `OAUTH_GITLAB_CLIENT_SECRET_EU` | secret | - |
| `OAUTH_GITLAB_CLIENT_SECRET_US` | secret | - |
| `OAUTH_GOOGLE_CLIENT_ID` | secret | - |
| `OAUTH_GOOGLE_CLIENT_ID_ASIA` | secret | - |
| `OAUTH_GOOGLE_CLIENT_ID_BENCH_ASIA` | secret | - |
| `OAUTH_GOOGLE_CLIENT_ID_BENCH_EU` | secret | - |
| `OAUTH_GOOGLE_CLIENT_ID_BENCH_US` | secret | - |
| `OAUTH_GOOGLE_CLIENT_ID_EU` | secret | - |
| `OAUTH_GOOGLE_CLIENT_ID_US` | secret | - |
| `OAUTH_GOOGLE_CLIENT_SECRET` | secret | - |
| `OAUTH_GOOGLE_CLIENT_SECRET_ASIA` | secret | - |
| `OAUTH_GOOGLE_CLIENT_SECRET_BENCH_ASIA` | secret | - |
| `OAUTH_GOOGLE_CLIENT_SECRET_BENCH_EU` | secret | - |
| `OAUTH_GOOGLE_CLIENT_SECRET_BENCH_US` | secret | - |
| `OAUTH_GOOGLE_CLIENT_SECRET_EU` | secret | - |
| `OAUTH_GOOGLE_CLIENT_SECRET_US` | secret | - |
| `OAUTH_MICROSOFT_CLIENT_ID` | secret | - |
| `OAUTH_MICROSOFT_CLIENT_SECRET` | secret | - |
| `OBS_GRAFANA_READ_TOKEN` | secret | - |
| `OBS_MIRROR_EVR` | ci-runner | - |
| `OBS_OTLP_CREDENTIALS` | secret | - |
| `OBS_OTLP_CREDENTIALS_ASIA` | secret | - |
| `OBS_OTLP_CREDENTIALS_BENCH` | secret | - |
| `OBS_OTLP_CREDENTIALS_EU` | secret | - |
| `OBS_OTLP_CREDENTIALS_US` | secret | - |
| `OBS_OTLP_PASSWORD` | secret | - |
| `OBS_OTLP_USERNAME` | secret | - |
| `OBS_READER_SSH_KEY_B64` | secret | - |
| `OBS_READER_SSH_KNOWN_HOSTS` | secret | - |
| `OBS_READER_SSH_TARGET` | secret | - |
| `ONBOARD_NOTICE` | harness | - |
| `ONLY_IN_EXPLICIT` | harness | - |
| `ONPREM_VM` | harness | - |
| `ON_PREMISE_MODE` | product-runtime | - |
| `ON_PREMISE_PRIVATE_KEY` | secret | - |
| `ON_PREMISE_PUBLIC_KEY` | product-runtime | - |
| `OPS_ALERT_EMAILS` | secret | - |
| `OPS_HEALTH_INGEST_TOKEN` | secret | - |
| `OPS_HEALTH_LOCK_HANDOFF` | harness | - |
| `OPS_HEALTH_READ_TOKEN` | secret | - |
| `OPS_RESET_TIMEOUT_MS` | product-runtime | - |
| `OS_IMAGE` | ci-runner | - |
| `OTEL_ENDPOINT` | secret | - |
| `OUT` | gate-seam | - |
| `OUTPUT_FILE` | ci-runner | - |
| `OUT_DIR` | ci-runner | - |
| `PAGE_LOCALE_IMPORTS_ROOT` | gate-seam | - |
| `PAGE_TITLE_LABELS_ROOT` | gate-seam | - |
| `PATH` | machine-local | - |
| `PENDING_RERUN` | ci-runner | - |
| `PGPASSWORD` | secret | - |
| `PINS_FIXTURE_FAIL` | ci-runner | - |
| `PINS_MUTANT` | gate-seam | - |
| `PINS_ROOT` | gate-seam | - |
| `PINS_SOAKED_WORKFLOW_FILE` | gate-seam | - |
| `PINS_T8_MUTANT` | gate-seam | - |
| `PIN_NEW` | ci-runner | - |
| `PIN_OLD` | ci-runner | - |
| `PI_GO_FAIL` | gate-seam | - |
| `PI_GO_JSON` | gate-seam | - |
| `PKG_BINARY_NAME` | ci-runner | - |
| `PKG_DESCRIPTION` | ci-runner | - |
| `PKG_HOMEPAGE` | ci-runner | - |
| `PKG_MAINTAINER` | ci-runner | - |
| `PKG_NAME` | ci-runner | - |
| `PKG_PRIORITY` | ci-runner | - |
| `PKG_REPO_MIN_DEBS` | ci-runner | - |
| `PKG_SECTION` | ci-runner | - |
| `PLAN_BOXES_BASE` | gate-seam | - |
| `PLAN_BOXES_MIN_OPEN` | gate-seam | - |
| `PLAN_BOXES_MIN_PLANS` | gate-seam | - |
| `PLAN_BOXES_ROOT` | gate-seam | - |
| `PLAN_CITATIONS_BASE` | gate-seam | - |
| `PLAN_CITATIONS_MAX_SHOWN` | gate-seam | - |
| `PLAN_CITATIONS_OBJECT_MIN` | gate-seam | - |
| `PLAN_CITATIONS_ROOT` | gate-seam | - |
| `PLAN_FOLDERS_MAIN` | gate-seam | - |
| `PLAN_FOLDERS_MIN_PLANS` | gate-seam | - |
| `PLAN_FOLDERS_ROOT` | gate-seam | - |
| `PLAN_GROUPS_DRAFT` | ci-runner | - |
| `PLAN_HK_ALLOWLIST` | gate-seam | - |
| `PLAN_HK_CONFIG` | gate-seam | - |
| `PLAN_HK_MIN_FILES` | gate-seam | - |
| `PLAN_HK_ROOT` | gate-seam | - |
| `PLAN_RECORD_CENSUS_DAYS` | gate-seam | - |
| `PLAN_RECORD_CENSUS_EVERY_RUN` | gate-seam | - |
| `PLAN_RECORD_MIN_PLANS` | gate-seam | - |
| `PLAN_RECORD_ROOT` | gate-seam | - |
| `PLATFORM` | ci-runner | - |
| `PLAYER_CSS_ROOT` | gate-seam | - |
| `POINTER_BUMP_ONLY` | ci-runner | - |
| `POLICY_INVENTORY_ROOT` | gate-seam | - |
| `POOL_SAFETY_LOCK` | gate-seam | - |
| `POOL_SAFETY_PORTS_DIR` | gate-seam | - |
| `POSTGRES_DB` | product-runtime | - |
| `POSTGRES_USER` | product-runtime | - |
| `PQ_CROSSLANG_WRITE` | harness | - |
| `PQ_KAT_FIXTURES` | harness | - |
| `PR` | tombstone | - |
| `PRESET` | ci-runner | - |
| `PREVIEW_NAME` | ci-runner | - |
| `PREVIEW_NAME_KEY` | secret | - |
| `PREVIEW_URL` | ci-runner | - |
| `PREVIEW_URL_OVERRIDE` | ci-runner | - |
| `PRE_SHA` | tombstone | - |
| `PROBE_BUCKET` | harness | - |
| `PROBE_GREP` | ci-runner | - |
| `PROBE_INTERVAL_SECONDS` | ci-runner | - |
| `PROBE_TEST` | ci-runner | - |
| `PROBE_UNIT` | ci-runner | - |
| `PROFILER_CONTROL_DIR` | ci-runner | - |
| `PROFILER_COVERAGE_ACTION_DIR` | gate-seam | - |
| `PROFILER_COVERAGE_ALLOWLIST` | gate-seam | - |
| `PROFILER_COVERAGE_COVERING_ACTIONS` | gate-seam | - |
| `PROFILER_COVERAGE_MIN_JOBS` | gate-seam | - |
| `PROFILER_COVERAGE_MIN_LINUX` | gate-seam | - |
| `PROFILER_COVERAGE_MIN_WORKFLOWS` | gate-seam | - |
| `PROFILER_COVERAGE_WORKFLOW_DIR` | gate-seam | - |
| `PROFILER_COVERAGE_WRAPPER_DIRS` | gate-seam | - |
| `PROFILER_RUNNER_LABEL` | ci-runner | - |
| `PROGRAMFILES` | machine-local | - |
| `PROMOTE_RETRY_DELAY_S` | ci-runner | - |
| `PROMOTE_TRIGGER` | ci-runner | - |
| `PROVIDER` | harness | - |
| `PROVISION_CEPH_CLUSTER` | harness | - |
| `PR_BASE_REF` | ci-runner | - |
| `PR_CONDITION_LEDGER_ROOT` | gate-seam | - |
| `PR_HEAD_REF` | ci-runner | - |
| `PR_HEAD_SHA` | ci-runner | - |
| `PR_LABELS` | ci-runner | - |
| `PR_NUMBER` | ci-runner | - |
| `PR_STATE_FIXTURE` | gate-seam | - |
| `PUBLIC_CAREERS_ENABLED` | product-runtime | - |
| `PUBLIC_SITE_URL` | product-runtime | - |
| `PUBLIC_TURNSTILE_SITE_KEY` | product-runtime | - |
| `PUBLIC_VIDEO_CDN_BASE_URL` | product-runtime | - |
| `PUBLISH_DOCKER_REGISTRY` | ci-runner | - |
| `PUBLISH_STABLE` | ci-runner | - |
| `PYTEST_ADDOPTS` | harness | - |
| `PYTEST_BIN` | toolchain | - |
| `PYTEST_CURRENT_TEST` | harness | - |
| `PYTEST_JOBS` | harness | - |
| `PYTEST_RUN_TIMEOUT_S` | harness | - |
| `PYTEST_VERSION` | toolchain | - |
| `PYTEST_XDIST_VERSION` | toolchain | - |
| `PYTEST_XDIST_WORKER` | harness | - |
| `PYTHONNOUSERSITE` | toolchain | - |
| `PYTHONPATH` | toolchain | - |
| `PYTHONPYCACHEPREFIX` | toolchain | - |
| `PYTHONSAFEPATH` | toolchain | - |
| `PYYAML_VERSION` | toolchain | - |
| `PY_CONTROL_PLANTS_ROOT` | gate-seam | - |
| `QUALITY_COMPLETE_ROOT` | gate-seam | - |
| `QUALITY_WORKFLOW_FILE` | gate-seam | - |
| `QUICK_BOUND` | gate-seam | - |
| `QUICK_LANE_FLOOR` | gate-seam | - |
| `QWEN_TTS_PYTHON_BIN` | toolchain | - |
| `R2_JURISDICTION` | product-runtime | - |
| `R2_PUBLIC_DATA_ACCESS_KEY_ID` | secret | - |
| `R2_PUBLIC_DATA_SECRET_ACCESS_KEY` | secret | - |
| `RAW_KEYS_DIST` | gate-seam | - |
| `RCLONE_GATE_BINARIES` | gate-seam | - |
| `RCLONE_GATE_REQUIRE_BINARIES` | gate-seam | - |
| `RDC_ACCEPT_TERMS` | product-runtime | - |
| `RDC_ALLOW_DOWNGRADE` | tombstone | - |
| `RDC_ALLOW_STORED_KEY` | product-runtime | - |
| `RDC_BENCH` | tombstone | note |
| `RDC_BINARY` | harness | - |
| `RDC_CONSENT_LANG` | product-runtime | - |
| `RDC_DEBUG_RENET_PROVISION` | tombstone | - |
| `RDC_DISABLE_AUTOUPDATE` | tombstone | - |
| `RDC_LICENSE_REGION` | product-runtime | - |
| `RDC_MCP_LIVE` | gate-seam | - |
| `RDC_MCP_LIVE_FORK` | gate-seam | - |
| `RDC_MCP_LIVE_GRAND` | gate-seam | - |
| `RDC_PROD` | tombstone | - |
| `RDC_SKIP_ROUTER_RESTART` | tombstone | - |
| `RDC_SKIP_SETUP_CHECK` | tombstone | - |
| `RDC_TIMING_CHART` | tombstone | - |
| `RDC_TUTORIAL_HWENC` | product-runtime | - |
| `RDC_UPDATE_CHANNEL` | tombstone | - |
| `RDC_UPDATE_INTERVAL_HOURS` | tombstone | - |
| `REASON` | tombstone | - |
| `RECEIPT_JOB_ID` | ci-runner | - |
| `RECEIPT_LANE` | ci-runner | - |
| `RECEIPT_PATH` | ci-runner | - |
| `REDIACC_ACCOUNT_PUBLIC_URL` | product-runtime | - |
| `REDIACC_ACCOUNT_SERVER` | product-runtime | - |
| `REDIACC_AGENT` | product-runtime | - |
| `REDIACC_AI_LOCAL_ORIGINS` | product-runtime | - |
| `REDIACC_ALLOW_CLUSTER_OPS` | product-runtime | - |
| `REDIACC_ALLOW_DIRTY_RENET` | product-runtime | - |
| `REDIACC_ALLOW_DOWNGRADE` | product-runtime | - |
| `REDIACC_ALLOW_GRAND_REPO` | product-runtime | - |
| `REDIACC_ANSWERS_FOR_AI` | product-runtime | - |
| `REDIACC_API_TOKEN` | tombstone | tombstone proof: `packages/cli/src/__tests__/env-tombstones.test.ts` |
| `REDIACC_BAO_SECOND_STORE_OF` | ci-runner | - |
| `REDIACC_BIOME_BIN` | toolchain | - |
| `REDIACC_BWS_PROFILES` | harness | - |
| `REDIACC_CI_REGOLDEN` | harness | - |
| `REDIACC_CI_REGOLDEN_ONLY` | harness | - |
| `REDIACC_CI_ROOT` | gate-seam | note |
| `REDIACC_CONFIG` | product-runtime | - |
| `REDIACC_CONFIG_PASSWORD` | tombstone | - |
| `REDIACC_DAEMON_DEBUG` | tombstone | - |
| `REDIACC_DATASTORE_PATH` | product-runtime | - |
| `REDIACC_DEBUG` | product-runtime | - |
| `REDIACC_DEFAULT_OUTPUT` | product-runtime | - |
| `REDIACC_DEV_BIND` | harness | - |
| `REDIACC_DEV_PORT_BASE` | harness | - |
| `REDIACC_DISABLE_AUTOUPDATE` | product-runtime | - |
| `REDIACC_DOCKER_GROUP_REEXEC` | product-runtime | - |
| `REDIACC_DRILL_RAW_READ` | harness | - |
| `REDIACC_ENVIRONMENT` | tombstone | note |
| `REDIACC_EXECUTOR_TARGET` | product-runtime | - |
| `REDIACC_EXECUTOR_TOKEN` | tombstone | - |
| `REDIACC_FEEDBACK_HINT` | product-runtime | - |
| `REDIACC_FULL_RUN_HELD` | ci-runner | - |
| `REDIACC_FULL_RUN_KIND` | ci-runner | - |
| `REDIACC_GATE_CLOCK` | gate-seam | - |
| `REDIACC_GATE_LEDGER_DIR` | machine-local | - |
| `REDIACC_GITHOOK_PROCFS` | harness | - |
| `REDIACC_GROUP_LOCK_WAIT_S` | machine-local | - |
| `REDIACC_GROWTH_DIR` | harness | - |
| `REDIACC_GUARD_BUDGET_S` | harness | - |
| `REDIACC_GUARD_DIFF_FULL` | gate-seam | - |
| `REDIACC_HOOK_INPROCESS` | harness | - |
| `REDIACC_HOOK_SETTINGS` | harness | - |
| `REDIACC_INFRA` | machine-local | - |
| `REDIACC_IN_DEVBOX` | harness | - |
| `REDIACC_IP_REBIND_CODE` | product-runtime | - |
| `REDIACC_IP_REBIND_CODE_COMMAND` | product-runtime | - |
| `REDIACC_JOB_CLIENT` | product-runtime | - |
| `REDIACC_KEY_USAGE_PROBE` | gate-seam | - |
| `REDIACC_LAND_CONFIRM_DIR` | harness | - |
| `REDIACC_LAND_LOCK_WAIT` | harness | - |
| `REDIACC_LAND_REPAIR` | harness | - |
| `REDIACC_LAND_RESTART_WAIT` | harness | - |
| `REDIACC_LANE` | harness | - |
| `REDIACC_LANG` | product-runtime | - |
| `REDIACC_LEASE_TMP_BASE` | gate-seam | - |
| `REDIACC_LEDGER_ROOT` | harness | - |
| `REDIACC_LEGAL_NOTICE_LATE_REGION` | machine-local | - |
| `REDIACC_LIVE_MACHINE` | harness | - |
| `REDIACC_LOGIN_EMAIL` | secret | - |
| `REDIACC_LOGIN_PASSWORD` | secret | - |
| `REDIACC_LOGIN_TOTP` | secret | - |
| `REDIACC_MACHINE_SECRET` | secret | - |
| `REDIACC_MACHINE_SECRET_ID_BENCH_ASIA` | secret | - |
| `REDIACC_MACHINE_SECRET_ID_BENCH_EU` | secret | - |
| `REDIACC_MACHINE_SECRET_ID_BENCH_US` | secret | - |
| `REDIACC_MASTER_PASSWORD` | secret | - |
| `REDIACC_MCP_JOB_WAIT_INTERVAL_MS` | gate-seam | - |
| `REDIACC_MCP_REGISTRY_TARGET` | harness | - |
| `REDIACC_NETWORK_ID` | machine-local | - |
| `REDIACC_NEW_CONFIG_PASSWORD` | tombstone | - |
| `REDIACC_NO_COLOR` | tombstone | - |
| `REDIACC_NO_DAEMON` | product-runtime | - |
| `REDIACC_NO_DOCKER` | harness | - |
| `REDIACC_NO_PROVISION` | product-runtime | - |
| `REDIACC_NPM_RUNTIME` | harness | - |
| `REDIACC_PID_WAIT_PROCFS` | harness | - |
| `REDIACC_PROC_BACKEND` | gate-seam | - |
| `REDIACC_PROFILE_STORE` | harness | - |
| `REDIACC_PROVISION_LOCK_TIMEOUT_MS` | product-runtime | - |
| `REDIACC_PROXY_HEARTBEAT_MS` | gate-seam | - |
| `REDIACC_PROXY_TIMEOUT_MS` | product-runtime | - |
| `REDIACC_PROXY_URL` | product-runtime | - |
| `REDIACC_PYTEST_REAL_DIST` | harness | - |
| `REDIACC_REGION` | product-runtime | - |
| `REDIACC_REVIEW_LAND_TEST_PROCFS` | harness | - |
| `REDIACC_REVIEW_STDIN_PROCFS` | machine-local | - |
| `REDIACC_SECRET_STORE` | product-runtime | - |
| `REDIACC_SIDE_SESSION` | harness | - |
| `REDIACC_SKIP_FILE_WRITE_GUARD` | product-runtime | - |
| `REDIACC_SKIP_ROUTER_RESTART` | product-runtime | - |
| `REDIACC_SKIP_RUNTIME_CONVERGE` | product-runtime | - |
| `REDIACC_SKIP_SETUP_CHECK` | product-runtime | - |
| `REDIACC_SMOKE_DOH_URL` | gate-seam | - |
| `REDIACC_SMOKE_NO_DOCKER` | harness | - |
| `REDIACC_SMOKE_RESOLVE_WINDOW_S` | gate-seam | - |
| `REDIACC_SSH_LINGER_MS` | product-runtime | - |
| `REDIACC_STARTUP_TIMEOUT` | harness | - |
| `REDIACC_SUBSCRIPTION_TOKEN` | tombstone | - |
| `REDIACC_SUBSCRIPTION_TOKEN_FILE` | tombstone | - |
| `REDIACC_TEAM` | tombstone | tombstone proof: `packages/cli/src/__tests__/env-tombstones.test.ts` |
| `REDIACC_TELEMETRY_DISABLED` | product-runtime | - |
| `REDIACC_TELEMETRY_ENDPOINT` | product-runtime | - |
| `REDIACC_TEST_DROP_FIRST_JOB_START` | harness | - |
| `REDIACC_TEST_ENV_APPLY` | gate-seam | - |
| `REDIACC_TIMEOUT_BIN` | harness | - |
| `REDIACC_TOFU` | product-runtime | - |
| `REDIACC_TOKEN` | secret | - |
| `REDIACC_TOOLCHAIN_LOADED` | toolchain | - |
| `REDIACC_TOOLCHAIN_ROOT` | toolchain | - |
| `REDIACC_TRANSCRIPT_PATH` | harness | - |
| `REDIACC_UPDATE_CHANNEL` | product-runtime | - |
| `REDIACC_UPDATE_INTERVAL_HOURS` | product-runtime | - |
| `REDIACC_VIA_DAEMON` | product-runtime | - |
| `REDIACC_VITEST_LEASE_WORKERS` | harness | - |
| `REDIACC_VM_DISK_DIR` | ci-runner | - |
| `REDIACC_VSCODE_PATH` | product-runtime | - |
| `REDIACC_WORKING_DIR` | machine-local | - |
| `REDIACC_WORKTREE_STDIN_PROCFS` | machine-local | - |
| `REDIACC_WWW_VIDEO_SOURCE` | harness | - |
| `REDIACC_YES` | product-runtime | - |
| `REDIRECT_INTEGRITY_FIXTURE_ROOT` | gate-seam | - |
| `REF` | ci-runner | - |
| `REGION` | ci-runner | - |
| `REGIONS_BAKED_FILE` | gate-seam | - |
| `REGIONS_ROOT_FILE` | gate-seam | - |
| `RELEASES_BASE_URL` | ci-runner | - |
| `RELEASES_BUCKET` | ci-runner | - |
| `RELEASES_ORIGIN` | ci-runner | - |
| `RELEASE_ASKED` | harness | - |
| `RELEASE_BUILD` | ci-runner | - |
| `RELEASE_DECIDE_SCRIPT` | gate-seam | - |
| `RELEASE_GPG_PASSPHRASE` | secret | - |
| `RELEASE_GPG_PRIVATE_KEY` | secret | - |
| `RELEASE_GPG_PUBLIC_KEY_FILE` | ci-runner | - |
| `RELEASE_GPG_REVOCATION_CERT` | secret | - |
| `RELEASE_KEY_ROOT` | gate-seam | - |
| `RELEASE_MODE` | ci-runner | - |
| `RELEASE_NOTES_JSON` | ci-runner | - |
| `RELEASE_RED_WAIVER` | harness | - |
| `RELEASE_SHA` | ci-runner | - |
| `RELEASE_SIGNING_REQUIRED` | ci-runner | - |
| `RENET_BINARY` | toolchain | - |
| `RENET_BINARY_PATH` | harness | - |
| `RENET_DATA_DIR` | harness | - |
| `RENET_DIR` | gate-seam | - |
| `RENET_EMBED_CACHE_HIT` | ci-runner | - |
| `RENET_KEYLESS` | tombstone | - |
| `RENET_ROOT` | harness | - |
| `RENET_TAG` | ci-runner | - |
| `RENET_TEST_EXTRA_TIERS` | ci-runner | - |
| `RENET_TEST_KERNEL_TIER` | ci-runner | - |
| `RENET_TEST_LIMIT` | ci-runner | - |
| `RENET_TEST_PKGS` | ci-runner | - |
| `RENET_TEST_REAL_LIBVIRT` | ci-runner | - |
| `RENET_TOKEN` | ci-runner | - |
| `RENET_VERSION` | ci-runner | - |
| `REPO` | tombstone | - |
| `REPORT_ED25519_PRIVATE_KEY` | product-runtime | - |
| `REPORT_ED25519_PRIVATE_KEY_ASIA` | secret | - |
| `REPORT_ED25519_PRIVATE_KEY_BENCH` | secret | - |
| `REPORT_ED25519_PRIVATE_KEY_EU` | secret | - |
| `REPORT_ED25519_PRIVATE_KEY_US` | secret | - |
| `REPORT_ED25519_PUBLIC_KEY` | product-runtime | - |
| `REPORT_ED25519_PUBLIC_KEY_ASIA` | secret | - |
| `REPORT_ED25519_PUBLIC_KEY_BENCH` | secret | - |
| `REPORT_ED25519_PUBLIC_KEY_EU` | secret | - |
| `REPORT_ED25519_PUBLIC_KEY_US` | secret | - |
| `REPOSITORY_NETWORK_MODE` | harness | - |
| `REPO_CHANNEL` | ci-runner | - |
| `REQUESTED` | ci-runner | - |
| `REQUIRED_CHECK` | ci-runner | - |
| `REQUIRED_STREAK` | ci-runner | - |
| `RERUN_EXECUTED` | ci-runner | - |
| `RESOURCE_LOCK_WAIT_S` | harness | - |
| `RESPROFILE_ROOT` | tombstone | - |
| `RESULTS_FILE` | harness | - |
| `RESULT_BREAKPOINT_LIFECYCLE` | ci-runner | - |
| `RESULT_BUILD_CLI` | ci-runner | - |
| `RESULT_BUILD_DEVCONTAINER` | ci-runner | - |
| `RESULT_BUILD_DOCKER` | ci-runner | - |
| `RESULT_BUILD_DOCKER_FAST` | ci-runner | - |
| `RESULT_CD_PREFLIGHT` | ci-runner | - |
| `RESULT_CHECK_RELEASE_STATE` | ci-runner | - |
| `RESULT_DEPLOY_PREVIEW` | ci-runner | - |
| `RESULT_E2E_DEPENDENCY_PROBE` | ci-runner | - |
| `RESULT_ELITE_RUN_TEST` | ci-runner | - |
| `RESULT_INITIALIZE` | ci-runner | - |
| `RESULT_LABEL_GUIDE` | ci-runner | - |
| `RESULT_LINUX_ARM64` | ci-runner | - |
| `RESULT_LINUX_X64` | ci-runner | - |
| `RESULT_MACOS_ARM64` | ci-runner | - |
| `RESULT_MACOS_X64` | ci-runner | - |
| `RESULT_MOBILE` | ci-runner | - |
| `RESULT_OPS_TESTS` | ci-runner | - |
| `RESULT_PACKAGE_TESTS` | ci-runner | - |
| `RESULT_PLAN_GROUPS` | ci-runner | - |
| `RESULT_QUALITY` | ci-runner | - |
| `RESULT_REVIEW_GATE` | ci-runner | - |
| `RESULT_RUN_SH_TESTS` | ci-runner | - |
| `RESULT_SMOKE_TEST_PREVIEW` | ci-runner | - |
| `RESULT_STAGE_ARTIFACTS` | ci-runner | - |
| `RESULT_STAGE_ARTIFACTS_RELEASE` | ci-runner | - |
| `RESULT_TESTS` | ci-runner | - |
| `RESULT_UPDATE_FLOW_TEST` | ci-runner | - |
| `RESULT_VALIDATE_INSTALL` | ci-runner | - |
| `RESULT_VALIDATE_PROMOTE` | ci-runner | - |
| `RESULT_WINDOWS_ARM64` | ci-runner | - |
| `RESULT_WINDOWS_LANE` | ci-runner | - |
| `RESULT_WINDOWS_X64` | ci-runner | - |
| `RESUME` | ci-runner | - |
| `RETIRE_MIN_WORKFLOWS` | gate-seam | - |
| `RETIRE_ROOT` | gate-seam | - |
| `RETRY_MODE` | ci-runner | - |
| `RETRY_REPO` | ci-runner | - |
| `REVIEW_MODEL` | ci-runner | - |
| `REVIEW_OUTCOME` | ci-runner | - |
| `ROLLBACK_OUTCOME` | ci-runner | - |
| `ROOT_API_TOKEN_ASIA` | secret | - |
| `ROOT_API_TOKEN_BENCH_EU` | secret | - |
| `ROOT_API_TOKEN_EU` | secret | - |
| `ROOT_API_TOKEN_US` | secret | - |
| `ROOT_EMAIL` | secret | - |
| `ROOT_LOGIN_AUTOROTATE` | harness | - |
| `ROOT_PASSWORD` | secret | - |
| `ROOT_TOTP_SEED` | secret | - |
| `ROTATION_BOUND` | gate-seam | - |
| `ROTATION_RC` | ci-runner | - |
| `ROUND` | tombstone | - |
| `RSV_FLOOR_FILE` | gate-seam | - |
| `RSV_GRANDFATHER_BEFORE` | gate-seam | - |
| `RUFF_BIN` | toolchain | - |
| `RUFF_VERSION` | toolchain | - |
| `RULESET_REPO` | tombstone | - |
| `RUNNER_ADVICE_ALLOWLIST` | gate-seam | - |
| `RUNNER_ADVICE_BASELINE` | gate-seam | - |
| `RUNNER_ADVICE_WORKFLOW_DIR` | gate-seam | - |
| `RUNNER_ARCH` | ci-runner | - |
| `RUNNER_LABEL` | ci-runner | - |
| `RUNNER_OS` | ci-runner | - |
| `RUNNER_TEMP` | ci-runner | - |
| `RUN_ID` | ci-runner | - |
| `RUN_URL` | tombstone | - |
| `RUSTFS_ACCESS_KEY` | secret | - |
| `RUSTFS_KEY` | harness | - |
| `RUSTFS_PORT` | harness | - |
| `RUSTFS_SECRET` | harness | - |
| `RUSTFS_SECRET_KEY` | secret | - |
| `SALES_NOTIFY_EMAIL` | secret | - |
| `SCENARIO_REPLAY_DECISIONS` | gate-seam | - |
| `SCENARIO_REPLAY_DIR` | gate-seam | - |
| `SCOPE_MODE` | ci-runner | - |
| `SCOPE_SHADOW_OUT` | gate-seam | - |
| `SCOPE_SHADOW_RETRY_DELAY` | gate-seam | - |
| `SCOPE_SHADOW_TIMEOUT` | gate-seam | - |
| `SCRIPT_ENTRYPOINT` | harness | - |
| `SECRET_RENAME_MIN_FILES` | gate-seam | - |
| `SECRET_SCOPE_ROOT` | gate-seam | - |
| `SECURE_STORAGE_NATIVE_RECEIPT` | harness | - |
| `SECURE_STORAGE_REQUIRE_NATIVE` | harness | - |
| `SECURITY_LEVELS_CONTROL_DROP` | gate-seam | - |
| `SELLER_ADDRESS_LINE1` | secret | - |
| `SELLER_ADDRESS_LINE2` | secret | - |
| `SELLER_BANK_NAME` | secret | - |
| `SELLER_BIC` | secret | - |
| `SELLER_CITY` | secret | - |
| `SELLER_COUNTRY` | secret | - |
| `SELLER_EMAIL` | secret | - |
| `SELLER_IBAN` | secret | - |
| `SELLER_INVOICE_FOOTER` | secret | - |
| `SELLER_NAME` | secret | - |
| `SELLER_PAYEE_NAME` | secret | - |
| `SELLER_POSTAL_CODE` | secret | - |
| `SELLER_REGISTER_NAME` | secret | - |
| `SELLER_REGISTRATION_NUMBER` | secret | - |
| `SELLER_VAT_NUMBER` | secret | - |
| `SERVICE_HTTP_PORT` | harness | - |
| `SERVICE_RUSTFS_CONSOLE_PORT` | harness | - |
| `SERVICE_STATUS_NOW` | gate-seam | - |
| `SERVICE_TAG` | harness | - |
| `SHA` | ci-runner | - |
| `SHADOW_FOREIGN_PID` | gate-seam | - |
| `SHADOW_PIDS` | gate-seam | - |
| `SHADOW_PRE` | gate-seam | - |
| `SHADOW_REAL_SLEEP` | gate-seam | - |
| `SHADOW_SHOW` | gate-seam | - |
| `SHAPE_MEMORY_DIR` | harness | - |
| `SHAPE_PROBE_CACHE` | gate-seam | - |
| `SHAPE_PROBE_DEADLINE_S` | gate-seam | - |
| `SHAPE_ROOT` | harness | - |
| `SHARD_INDEX` | ci-runner | - |
| `SHARD_OF` | ci-runner | - |
| `SHELLCHECK_VERSION` | toolchain | - |
| `SHELL_MAX_LINES` | gate-seam | - |
| `SHFMT_MIN_FILES` | gate-seam | - |
| `SHFMT_VERSION` | toolchain | - |
| `SHIM_GOLDEN` | gate-seam | - |
| `SHIM_NPM_EXIT` | gate-seam | - |
| `SHIM_NPX_EXIT` | gate-seam | - |
| `SIG` | tombstone | - |
| `SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_ASIA` | secret | - |
| `SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_ASIA` | secret | - |
| `SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_EU` | secret | - |
| `SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_US` | secret | - |
| `SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_EU` | secret | - |
| `SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_US` | secret | - |
| `SIGNER_MLDSA65_SEED_ASIA` | secret | - |
| `SIGNER_MLDSA65_SEED_BENCH_ASIA` | secret | - |
| `SIGNER_MLDSA65_SEED_BENCH_EU` | secret | - |
| `SIGNER_MLDSA65_SEED_BENCH_US` | secret | - |
| `SIGNER_MLDSA65_SEED_EU` | secret | - |
| `SIGNER_MLDSA65_SEED_US` | secret | - |
| `SIGNING_COVERAGE_BUILDER` | gate-seam | - |
| `SIGNING_COVERAGE_ROOT` | gate-seam | - |
| `SIG_COUNT` | tombstone | - |
| `SKIP_RELEASE` | ci-runner | - |
| `SMOKE_TEST_TOKEN` | secret | - |
| `SMTP_FROM` | secret | - |
| `SMTP_HOST` | secret | - |
| `SMTP_PASSWORD` | secret | - |
| `SMTP_PORT` | secret | - |
| `SMTP_USER` | secret | - |
| `SM_ACTION_BIN` | ci-runner | - |
| `SNAPSHOT_VERSION` | ci-runner | - |
| `SOAK_DAYS` | ci-runner | - |
| `SOAK_PATH` | ci-runner | - |
| `SOAK_READY` | ci-runner | - |
| `SOAK_VERSION` | ci-runner | - |
| `SOLUTION_VIDEOS_DIST` | gate-seam | - |
| `SOME_ROOT` | gate-seam | note |
| `SOURCE_DATE_EPOCH` | ci-runner | - |
| `SRC_PREFIX` | ci-runner | - |
| `SSH_KEY` | secret | - |
| `SSH_USER` | harness | - |
| `SSTOOLS_POWERSHELL` | harness | - |
| `STABLE_VERSION` | ci-runner | - |
| `STAGING_GUARD_ROOT` | gate-seam | - |
| `STAGING_GUARD_TARGET` | gate-seam | - |
| `STATE_isPost` | ci-runner | note |
| `STATE_log` | ci-runner | - |
| `STATE_out` | ci-runner | - |
| `STATE_pid` | ci-runner | - |
| `STATE_skip` | ci-runner | - |
| `STATE_start` | ci-runner | - |
| `STATE_strict` | ci-runner | - |
| `STATUS_TOKEN` | ci-runner | - |
| `STEPS` | tombstone | - |
| `STEPS_JSON` | ci-runner | - |
| `STOPHOOK_CHILD` | harness | - |
| `STRIPE_PUBLISHABLE_KEY` | secret | - |
| `STRIPE_SANDBOX_PUBLISHABLE_KEY` | secret | - |
| `STRIPE_SANDBOX_SECRET_KEY` | secret | - |
| `STRIPE_SANDBOX_WEBHOOK_SECRET` | secret | - |
| `STRIPE_SANDBOX_WEBHOOK_SECRET_ID` | secret | - |
| `STRIPE_SECRET_KEY` | secret | - |
| `STRIPE_WEBHOOK_SECRET` | secret | - |
| `STRIPE_WEBHOOK_SECRET_ASIA` | secret | - |
| `STRIPE_WEBHOOK_SECRET_EU` | secret | - |
| `STRIPE_WEBHOOK_SECRET_ID` | secret | - |
| `STRIPE_WEBHOOK_SECRET_US` | secret | - |
| `STUB_ROOT` | gate-seam | - |
| `STUCK_THRESHOLD_MIN` | ci-runner | - |
| `SUBMODULE_PRESENCE_ROOT` | gate-seam | - |
| `SUBSCRIPTION_SCHEMA_OUT` | gate-seam | - |
| `SUDO_USER` | machine-local | - |
| `SUFFIX` | ci-runner | - |
| `SUPPRESSION_LIVENESS_ROOT` | gate-seam | - |
| `SWALLOWED_PY_SCAN_DIR` | gate-seam | - |
| `SWALLOWED_PY_SCAN_ROOT` | gate-seam | - |
| `SWALLOWED_SCAN_DIRS` | gate-seam | - |
| `SWALLOWED_SCAN_ROOT` | gate-seam | - |
| `SYNCPACK_SOURCES_MIN` | gate-seam | - |
| `SYNCPACK_SOURCES_ROOT` | gate-seam | - |
| `TAG` | ci-runner | - |
| `TARGET` | ci-runner | - |
| `TARGET_RUN_ID` | ci-runner | - |
| `TEMP` | machine-local | - |
| `TEMPLATE` | tombstone | - |
| `TEST_CLUSTER_PROJECT_ID` | harness | - |
| `TEST_PROVIDER_TOKEN` | harness | - |
| `TF_CLI_CONFIG_FILE` | harness | - |
| `TF_PLUGIN_CACHE_DIR` | product-runtime | - |
| `THRESHOLD_GB` | ci-runner | - |
| `TIMEOUT_SECS` | ci-runner | - |
| `TMP` | machine-local | - |
| `TMPDIR` | machine-local | - |
| `TMP_CAPACITY_MIN_FREE_INODES` | gate-seam | - |
| `TMUX` | machine-local | - |
| `TOKEN` | secret | - |
| `TRACE` | gate-seam | - |
| `TRACE_HONEST_FREE_BYTES` | gate-seam | - |
| `TRACE_HONEST_MODULE` | harness | - |
| `TRACKED_CRED_ROOT` | gate-seam | - |
| `TRACKED_GLOB_SANDBOX` | gate-seam | - |
| `TRACK_PROGRESS` | ci-runner | - |
| `TRANSLATION_FRESHNESS_CHANGED_FILES` | gate-seam | - |
| `TRAPGUARD_DIR` | gate-seam | - |
| `TRAPGUARD_FAULT` | gate-seam | - |
| `TRAPGUARD_PROBE_PATH` | gate-seam | - |
| `TRAP_CORPUS` | gate-seam | - |
| `TRAP_FLOOR` | gate-seam | - |
| `TREE_SHAPE_MIN_AGENT` | gate-seam | - |
| `TREE_SHAPE_MIN_ROOT` | gate-seam | - |
| `TREE_SHAPE_MIN_ROOT_DIRS` | gate-seam | - |
| `TREE_SHAPE_ROOT` | gate-seam | - |
| `TREE_SNAPSHOT` | gate-seam | - |
| `TURNSTILE_SITE_KEY` | secret | - |
| `TUTORIAL_BACKUP_HOST` | harness | - |
| `TUTORIAL_CHAR_DELAY` | harness | - |
| `TUTORIAL_LOG_DIR` | harness | - |
| `TUTORIAL_MACHINE_IP` | harness | - |
| `TUTORIAL_PLAYER_GATE_PLANT_RELOADS` | gate-seam | - |
| `TUTORIAL_PLAYER_GATE_PORT` | gate-seam | - |
| `TUTORIAL_RDC_CMD` | harness | - |
| `TUTORIAL_SHARD` | ci-runner | - |
| `TUTORIAL_SSH_KEY` | secret | - |
| `TZ` | machine-local | - |
| `UNITS_JSON` | ci-runner | - |
| `UNVERIFIED_DOWNLOAD_ALLOWLIST` | gate-seam | - |
| `UPDATE_GOLDEN` | harness | - |
| `UPSTREAM_API_KEY` | product-runtime | - |
| `UPSTREAM_PUBLIC_KEY` | product-runtime | - |
| `UPSTREAM_URL` | product-runtime | - |
| `USER` | machine-local | - |
| `USERPROFILE` | machine-local | - |
| `UV_SHA256_DARWIN_AARCH64` | toolchain | - |
| `UV_SHA256_DARWIN_X86_64` | toolchain | - |
| `UV_SHA256_LINUX_AARCH64` | toolchain | - |
| `UV_SHA256_LINUX_X86_64` | toolchain | - |
| `UV_VERSION` | toolchain | - |
| `VARIANT` | ci-runner | - |
| `VENDORED_BLOCKER_ROOT` | gate-seam | - |
| `VERSION` | ci-runner | - |
| `VISUAL` | machine-local | - |
| `VITEST` | product-runtime | - |
| `VITEST_MAX_WORKERS` | harness | - |
| `VITE_CI_MODE` | product-runtime | - |
| `VITE_PORT` | harness | - |
| `VITE_TURNSTILE_SITE_KEY` | product-runtime | - |
| `VM` | harness | - |
| `VM_BAKE` | ci-runner | - |
| `VM_BRIDGE` | harness | - |
| `VM_CEPH_NODES` | harness | - |
| `VM_CHECK_IN_PROOF_CYCLE` | harness | - |
| `VM_CONTROL` | harness | - |
| `VM_DSK` | ci-runner | - |
| `VM_IMAGE` | harness | - |
| `VM_NET` | harness | - |
| `VM_NET_BASE` | harness | - |
| `VM_NET_OFFSET` | harness | - |
| `VM_RAM_CEPH` | harness | - |
| `VM_RAM_WORKER` | harness | - |
| `VM_WINDOWS` | harness | - |
| `VM_WORKERS` | harness | - |
| `VOCABULARY_PARITY_ROOT` | gate-seam | - |
| `W15_PROBE` | harness | - |
| `WATCHDOG_BUDGET_DIR` | ci-runner | - |
| `WATCHDOG_BUDGET_MODE` | ci-runner | - |
| `WATCHDOG_CLAUDE_MODEL` | ci-runner | - |
| `WATCHDOG_DEADLINE_SECONDS` | ci-runner | - |
| `WATCHDOG_EXCLUDE_PATTERNS` | ci-runner | - |
| `WATCHDOG_HELD_CANCEL_MAX_SECONDS` | ci-runner | - |
| `WATCHDOG_INSTALL_VALIDATION_PATTERNS` | ci-runner | - |
| `WATCHDOG_JOB_BUDGET_MIN` | ci-runner | - |
| `WATCHDOG_LOG_CAPTURE_DIR` | ci-runner | - |
| `WATCHDOG_NO_RETRY_PATTERNS` | ci-runner | - |
| `WATCHDOG_PENDING_RERUN` | ci-runner | - |
| `WATCHDOG_PR_NUMBER` | ci-runner | - |
| `WATCHDOG_RETRY_ALLOWLIST_PATTERNS` | ci-runner | - |
| `WATCHDOG_RUN_BUDGET_MIN` | ci-runner | - |
| `WATCHDOG_RUN_BUDGET_MODE` | ci-runner | - |
| `WATCHDOG_SKIP_RERUN` | ci-runner | - |
| `WATCHDOG_TARGET_RUN_ID` | ci-runner | - |
| `WATCHDOG_WAIT_PATTERNS` | ci-runner | - |
| `WEB_TAG` | ci-runner | - |
| `WEEKLY_RUN_URL` | ci-runner | - |
| `WFG_PROBE` | gate-seam | - |
| `WHY_ON_EDIT_CAP` | harness | - |
| `WHY_ON_EDIT_SEEN_MAX` | harness | - |
| `WHY_ON_EDIT_SIMILAR` | harness | - |
| `WINDIR` | machine-local | - |
| `WINDOWS_CLIENT_USER` | harness | - |
| `WK_ACCOUNT_DEFAULT_ORIGIN` | well-known | - |
| `WK_ACCOUNT_DEV_PORT` | well-known | - |
| `WK_ACCOUNT_EGRESS_HOST` | well-known | - |
| `WK_ACCOUNT_REPO` | well-known | - |
| `WK_ADMIN_EMAIL_DEFAULT` | well-known | - |
| `WK_ANTHROPIC_API_BASE` | well-known | - |
| `WK_APEX_DOMAIN` | well-known | - |
| `WK_BAO_ORIGIN` | well-known | - |
| `WK_BENCH_ORIGIN` | well-known | - |
| `WK_CEPH_IMAGE_REPO` | well-known | - |
| `WK_CF_AI_GATEWAY_BASE` | well-known | - |
| `WK_CF_API_BASE` | well-known | - |
| `WK_CLAUDE_CODE_URL` | well-known | - |
| `WK_CLAUDE_HAIKU_MODEL` | well-known | - |
| `WK_CLOUD_ORIGIN` | well-known | - |
| `WK_CONSOLE_ORIGIN` | well-known | - |
| `WK_CONTACT_EMAIL` | well-known | - |
| `WK_DATASTORE_PATH` | well-known | - |
| `WK_DEVBOX_UID_IMAGE_REPO` | well-known | - |
| `WK_DEV_USER_EMAIL` | well-known | - |
| `WK_DOCKER_INSTALL_DOCS` | well-known | - |
| `WK_ELITE_REPO` | well-known | - |
| `WK_ETC_DIR` | well-known | - |
| `WK_EUR_LEX_HTML_BASE` | well-known | - |
| `WK_EU_PUBLIC_HOLIDAYS_URL` | well-known | - |
| `WK_GH_API_BASE` | well-known | - |
| `WK_GH_ORIGIN` | well-known | - |
| `WK_GH_REPO` | well-known | - |
| `WK_GITLAB_MIRROR_HOST` | well-known | - |
| `WK_GO_DL_BASE` | well-known | - |
| `WK_HOMEBREW_TAP` | well-known | - |
| `WK_HOMEBREW_TAP_REPO` | well-known | - |
| `WK_IMAGE_REGISTRY` | well-known | - |
| `WK_INFRA_DOMAIN` | well-known | - |
| `WK_LLAMA_CPP_IMAGE_REPO` | well-known | - |
| `WK_MCP_BENCH_HOST` | well-known | - |
| `WK_MCP_EU_HOST` | well-known | - |
| `WK_MCP_US_HOST` | well-known | - |
| `WK_MEDIA_BUCKET` | well-known | - |
| `WK_MEDIA_ORIGIN` | well-known | - |
| `WK_MODEL_ED25519_PUBLIC_KEY` | well-known | - |
| `WK_NOTIFY_NOREPLY_EMAIL` | well-known | - |
| `WK_NPM_REGISTRY` | well-known | - |
| `WK_OPENAI_API_BASE` | well-known | - |
| `WK_OPERATOR_EMAIL` | well-known | - |
| `WK_OPS_HEALTH_ORIGIN` | well-known | - |
| `WK_OPT_DIR` | well-known | - |
| `WK_PKG_MAINTAINER_EMAIL` | well-known | - |
| `WK_PKG_SIGNING_KEY_NAME` | well-known | - |
| `WK_PREVIEW_SAMPLE_ORIGIN` | well-known | - |
| `WK_PRODUCT_DOMAIN` | well-known | - |
| `WK_PROFILING_ORIGIN` | well-known | - |
| `WK_PROXY_ASIA_HOST` | well-known | - |
| `WK_PROXY_BENCH_HOST` | well-known | - |
| `WK_PROXY_EU_HOST` | well-known | - |
| `WK_PROXY_US_HOST` | well-known | - |
| `WK_PUBLIC_DATA_BUCKET` | well-known | - |
| `WK_PUBLIC_DATA_ORIGIN` | well-known | - |
| `WK_RELEASES_BUCKET` | well-known | - |
| `WK_RELEASES_ORIGIN` | well-known | - |
| `WK_RELEASE_MANIFEST_CONTEXT` | well-known | - |
| `WK_RENET_REPO` | well-known | - |
| `WK_RUNTIME_DIR` | well-known | - |
| `WK_SANDBOX_ORIGIN` | well-known | - |
| `WK_SITE_ORIGIN` | well-known | - |
| `WK_SOPHOS_RANSOMWARE_REPORT_URL` | well-known | - |
| `WK_SUPPORT_EMAIL` | well-known | - |
| `WK_UBUNTU_ARCHIVE` | well-known | - |
| `WK_UBUNTU_AZURE_MIRROR` | well-known | - |
| `WK_WEB_IMAGE_REPO` | well-known | - |
| `WK_WWW_BENCH_HOST` | well-known | - |
| `WL_AWAY_STATE` | harness | - |
| `WL_BENCHBLOCK_NO_PROBE` | harness | - |
| `WL_STAFFING_STATE` | harness | - |
| `WL_WORKTREES_TEST_CLAUDE` | gate-seam | - |
| `WORK` | harness | - |
| `WORKER2_IP` | harness | - |
| `WORKERS_ONLY` | ci-runner | - |
| `WORKER_IDLE_BLOCK_MIN` | harness | - |
| `WORKER_IP` | harness | - |
| `WORKER_NAME` | ci-runner | - |
| `WORKFLOW_ACTIONS_DIR` | gate-seam | - |
| `WORKFLOW_DIR` | gate-seam | - |
| `WORKFLOW_FILE` | gate-seam | - |
| `WORKFLOW_INLINE_ONLY` | gate-seam | - |
| `WORKFLOW_SUBMODULE_DEPS_LOCK` | gate-seam | - |
| `WORKLIST_AGENTS_DIR` | harness | - |
| `WORKLIST_AGENT_ADOPT_MAX_MIN` | harness | - |
| `WORKLIST_AGENT_BRANCH` | harness | - |
| `WORKLIST_AGENT_HINT_MAX_PER_SESSION` | harness | - |
| `WORKLIST_AGENT_HINT_MIN_MARGIN` | harness | - |
| `WORKLIST_AGENT_HINT_MIN_SCORE` | harness | - |
| `WORKLIST_AGENT_HINT_REFRESH_MIN` | harness | - |
| `WORKLIST_AGENT_STATE_MAX_CHARS` | harness | - |
| `WORKLIST_AGENT_STATE_STALE_MIN` | harness | - |
| `WORKLIST_ALWAYS_FULL_MAX` | harness | - |
| `WORKLIST_ARCHIVE_HOURS` | harness | - |
| `WORKLIST_BGSWEEP_AGE_MIN` | harness | - |
| `WORKLIST_BGSWEEP_STALL_AGE_MIN` | harness | - |
| `WORKLIST_BGSWEEP_STALL_QUIET_MIN` | harness | - |
| `WORKLIST_BG_OUTPUT_DIR` | harness | - |
| `WORKLIST_BG_REPORT_MIN` | harness | - |
| `WORKLIST_BG_STALE_MIN` | harness | - |
| `WORKLIST_BIGPIECES_LATCH_MIN` | harness | - |
| `WORKLIST_BIG_OPEN_FLOOR` | harness | - |
| `WORKLIST_BIG_TOP_N` | harness | - |
| `WORKLIST_BRAVE_MAX_FIRES` | harness | - |
| `WORKLIST_BRAVE_TTL_MIN` | harness | - |
| `WORKLIST_BRIEF_STALE_MIN` | harness | - |
| `WORKLIST_BULK_FILE_THRESHOLD` | harness | - |
| `WORKLIST_CADENCE` | harness | - |
| `WORKLIST_CADENCE_MAX` | harness | - |
| `WORKLIST_CI_CACHE_FINAL_S` | harness | - |
| `WORKLIST_CI_CACHE_LIVE_S` | harness | - |
| `WORKLIST_CI_FORCE_MIN_AGE` | harness | - |
| `WORKLIST_CI_FORCE_PER_STOP` | harness | - |
| `WORKLIST_CI_MAX_BLOCKS` | harness | - |
| `WORKLIST_CI_QUEUE_CACHE_S` | harness | - |
| `WORKLIST_CI_QUEUE_DEPTH` | harness | - |
| `WORKLIST_CI_QUEUE_MIN` | harness | - |
| `WORKLIST_CI_RETRY_PATTERNS` | harness | - |
| `WORKLIST_DEAD_HOURS` | harness | - |
| `WORKLIST_DEFER_AUDIT_BATCH` | harness | - |
| `WORKLIST_DEFER_AUDIT_MIN` | harness | - |
| `WORKLIST_DEFER_EXEC_PER_STOP` | harness | - |
| `WORKLIST_DEFER_SETTLE_BATCH` | harness | - |
| `WORKLIST_DEFER_SETTLE_CAP` | harness | - |
| `WORKLIST_DEFER_SETTLE_MIN` | harness | - |
| `WORKLIST_DEFER_WINDOW_MIN` | harness | - |
| `WORKLIST_DESIGN_DOCS` | harness | - |
| `WORKLIST_DOCS_DRIFT_MAX` | harness | - |
| `WORKLIST_EPICS_LEDGER` | gate-seam | - |
| `WORKLIST_GUIDE_MAX` | harness | - |
| `WORKLIST_HANDOFF_STALE_HOURS` | harness | - |
| `WORKLIST_HARNESS_PID` | harness | - |
| `WORKLIST_HINTS_FILE` | harness | - |
| `WORKLIST_IDLE_EDGE_EPSILON_S` | harness | - |
| `WORKLIST_INTENT_DEFAULT_MIN` | harness | - |
| `WORKLIST_INTENT_MAX_MIN` | harness | - |
| `WORKLIST_JUDGE` | harness | - |
| `WORKLIST_JUDGE_BUDGET_USD` | harness | - |
| `WORKLIST_JUDGE_CACHE_MIN` | harness | - |
| `WORKLIST_JUDGE_TIMEOUT_S` | harness | - |
| `WORKLIST_JUSTIFY_AGE_MIN` | harness | - |
| `WORKLIST_JUSTIFY_PER_STOP` | harness | - |
| `WORKLIST_LADDER_INVESTIGATE_MIN` | harness | - |
| `WORKLIST_LADDER_PING_MIN` | harness | - |
| `WORKLIST_LADDER_RESOLVE_MIN` | harness | - |
| `WORKLIST_LIVE_MIN` | harness | - |
| `WORKLIST_LKG_CHILD` | harness | - |
| `WORKLIST_MIGRATE_ALL_FOREIGN_MIN` | harness | - |
| `WORKLIST_MIGRATE_PLANS_SHOW` | harness | - |
| `WORKLIST_MIGRATE_PLAN_MIN_OPEN` | harness | - |
| `WORKLIST_OUTQ_MAX` | harness | - |
| `WORKLIST_PHANTOM_MIN` | harness | - |
| `WORKLIST_PLANFID_MIN_TASKS` | harness | - |
| `WORKLIST_PLANFID_RATIO` | harness | - |
| `WORKLIST_PLANFID_RECALL_FLOOR` | harness | - |
| `WORKLIST_PLANFID_SCAN_CAP` | harness | - |
| `WORKLIST_PLANFID_TASK_MATCH` | harness | - |
| `WORKLIST_PLANFID_UMBRELLA_WORDS` | harness | - |
| `WORKLIST_PLANFILE_MAX_BYTES` | harness | - |
| `WORKLIST_PLANFILE_MAX_READ` | harness | - |
| `WORKLIST_PLANFILE_PLANS_SHOW` | harness | - |
| `WORKLIST_PLANFILE_SHOW` | harness | - |
| `WORKLIST_PLANFILE_STALE_SHOW` | harness | - |
| `WORKLIST_PLAN_DRIFT_MAX` | harness | - |
| `WORKLIST_PLAN_DRIFT_MIN` | harness | - |
| `WORKLIST_PLAN_ORIENT_BYTES` | harness | - |
| `WORKLIST_PLAN_ORIENT_FILES` | harness | - |
| `WORKLIST_POLL_WAIT_MIN` | harness | - |
| `WORKLIST_POPUP_PROBABILITY` | harness | - |
| `WORKLIST_PROFILE` | tombstone | - |
| `WORKLIST_PROGRAM_SURFACE` | harness | - |
| `WORKLIST_PROJECTS_DIR` | harness | - |
| `WORKLIST_PROOFCHECK_MAX_FIRES` | harness | - |
| `WORKLIST_PROOFCHECK_TTL_MIN` | harness | - |
| `WORKLIST_PUBLISH_REF` | harness | - |
| `WORKLIST_PUBLISH_ROOT` | harness | - |
| `WORKLIST_READ_MEMO` | harness | - |
| `WORKLIST_RECORD_BLOB_RATIO` | harness | - |
| `WORKLIST_RECORD_MAX_BYTES` | harness | - |
| `WORKLIST_RECORD_PER_BOX_BYTES` | harness | - |
| `WORKLIST_REGGATE_CAP` | harness | - |
| `WORKLIST_REGGATE_DEBT_GRACE_MIN` | harness | - |
| `WORKLIST_REGGATE_MAX_DEBTS` | harness | - |
| `WORKLIST_REGGATE_TICK_FLOOD` | harness | - |
| `WORKLIST_REGGATE_TIMEOUT_S` | harness | - |
| `WORKLIST_REPORTS_DIR` | harness | - |
| `WORKLIST_REPORT_INDEX_READ_MAX_BYTES` | harness | - |
| `WORKLIST_REPORT_REFRESH_MIN` | harness | - |
| `WORKLIST_REPORT_RELAY_FLOOR` | harness | - |
| `WORKLIST_REPORT_RETENTION_DAYS` | harness | - |
| `WORKLIST_REPORT_SCAN_IDLE_MIN` | harness | - |
| `WORKLIST_REPORT_SCAN_LIVE_MIN` | harness | - |
| `WORKLIST_REPORT_SCAN_LOOKBACK_DAYS` | harness | - |
| `WORKLIST_REPORT_SILENT_FLOOR` | harness | - |
| `WORKLIST_REPORT_SURFACE_MAX` | harness | - |
| `WORKLIST_REPORT_TRANSCRIPT_MAX_BYTES` | harness | - |
| `WORKLIST_RESUME_AGENT_TAIL` | harness | - |
| `WORKLIST_RESUME_LOOKBACK_H` | harness | - |
| `WORKLIST_RESUME_PARENT_TAIL` | harness | - |
| `WORKLIST_RESUME_SELF_MAX` | harness | - |
| `WORKLIST_ROSTER_MAX` | harness | - |
| `WORKLIST_SCHED_RED_TTL_S` | harness | - |
| `WORKLIST_SESSIONS_DIR` | harness | - |
| `WORKLIST_SESSION_ID` | harness | - |
| `WORKLIST_SHAPEDUP_WIDE_CAP` | harness | - |
| `WORKLIST_SHAPE_MAX_FIRES` | harness | - |
| `WORKLIST_SHAPE_TTL_MIN` | harness | - |
| `WORKLIST_SOLO_MIN` | harness | - |
| `WORKLIST_SOURCE_OVERRIDE_FILE` | gate-seam | - |
| `WORKLIST_STORE_DIR` | harness | - |
| `WORKLIST_STUCK_ROUNDS` | harness | - |
| `WORKLIST_STUCK_SUPERVISED_MAX_MIN` | harness | - |
| `WORKLIST_SUBMODULE_LATCH_MIN` | harness | - |
| `WORKLIST_SWEEP_MAX_FIRES` | harness | - |
| `WORKLIST_SWEEP_TTL_MIN` | harness | - |
| `WORKLIST_TAIL_BYTES` | harness | - |
| `WORKLIST_TASKS_DIR` | harness | - |
| `WORKLIST_TEAMMATE_FRESH_MIN` | harness | - |
| `WORKLIST_TEAMMATE_TAIL_BYTES` | harness | - |
| `WORKLIST_TICK_EVIDENCE_MAX` | harness | - |
| `WORKLIST_TICK_EVIDENCE_MIN` | harness | - |
| `WORKLIST_UNREAD_INVARIANT_MIN` | harness | - |
| `WORKLIST_UNREAD_ROTATE_MIN` | harness | - |
| `WORKLIST_WHY_MAX_CHARS` | harness | - |
| `WORKLIST_WHY_MAX_RECORDS` | harness | - |
| `WORKTREE_TODAY` | gate-seam | - |
| `WRANGLER_BIN` | gate-seam | - |
| `WR_CONCLUSION` | ci-runner | - |
| `WR_EVENT` | ci-runner | - |
| `WR_HEAD_BRANCH` | ci-runner | - |
| `WR_HEAD_SHA` | ci-runner | - |
| `WR_HTML_URL` | ci-runner | - |
| `WR_RUN_ATTEMPT` | ci-runner | - |
| `WR_RUN_ID` | ci-runner | - |
| `WSL_DISTRO_NAME` | machine-local | - |
| `X` | gate-seam | note |
| `X25519_PUBLIC_KEY` | tombstone | tombstone proof: `packages/cli/src/__tests__/env-tombstones.test.ts`, `packages/cli/src/services/__tests__/account-client.test.ts` |
| `XDG_CACHE_HOME` | machine-local | - |
| `XDG_CONFIG_HOME` | machine-local | - |
| `XDG_RUNTIME_DIR` | machine-local | - |
| `XDG_STATE_HOME` | machine-local | - |
| `_DEVBOX_DOCKER` | harness | - |
| `_WL_SITEPROFILE` | tombstone | - |
| `comspec` | product-runtime | - |

1738 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## Agent reference pages

<!-- >>> gen-docs: agent-reference -->

Scans: the tracked docs/agent-reference/*.md pages, one row per page.

| Page | Title |
|---|---|
| `docs/agent-reference/HINTS.md` | Behavioral hints |
| `docs/agent-reference/TRAPS.md` | Traps |
| `docs/agent-reference/analytics.md` | Website analytics (Plausible) |
| `docs/agent-reference/bench-login.md` | Headless bench login (`npm run login:bench`) |
| `docs/agent-reference/ci-gates.md` | Quality Gates (`npm run ci`) |
| `docs/agent-reference/cli.md` | CLI reference for agents |
| `docs/agent-reference/cloudflare-spend.md` | Cloudflare spend guards |
| `docs/agent-reference/deleted-branches-20260730.md` | Deleted branch tips, 2026-07-30 |
| `docs/agent-reference/landing-rounds.md` | Landing rounds: the order, the one full check and the red GitHub jobs |
| `docs/agent-reference/live-runs.md` | Live runs: the runner brief, the evidence and the ticks |
| `docs/agent-reference/local-env.md` | Local environment, the `./rdc.sh` wrappers, and operator tooling |
| `docs/agent-reference/loop-prompt.md` | Automated loop prompt — current |
| `docs/agent-reference/media-assets.md` | Media assets and the git-history rewrite |
| `docs/agent-reference/model-routing.md` | Model routing |
| `docs/agent-reference/plan-records.md` | Plan records: the grammar of a compacted plan |
| `docs/agent-reference/prose-style.md` | Writing style: the work, not the person |
| `docs/agent-reference/release-process.md` | Release process |
| `docs/agent-reference/secrets.md` | Secrets: the OpenBao archive and bin |
| `docs/agent-reference/suppressions.md` | Suppression mechanisms and the BLOCKER convention |
| `docs/agent-reference/versioning.md` | Versioning |
| `docs/agent-reference/worklist-v10-brief.md` | Worklist v10 brief |
| `docs/agent-reference/writer-brief.md` | The writer brief, the lease rules and the report |

22 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->
