# PLAN: apps from the AI chat -- tested blueprints behind one install command, a test start before any public address, domain and DNS on a form, backup offered, a mail server, and unknown apps by fixed questions

Status: approved -- ASKED:2026-12-27T09:12Z (operator, all of it before 5.0.0)
Owner: d778be9d.
First-Seen: 2026-12-27.
Updated: 2026-12-27.
Priority: P1 -- ruled into 5.0.0 (R8); a person in the chat can add a machine today, but cannot put an app on it.
Depends-On: PLAN-ai-ask-form.md
Concurrency: parallel -- writers W1 to W9 by stage. BP5, BP13 and BP23 are cut after the engine row in flight (cyber, 2026-12-27) has landed. A: W1 (BP1, BP2). B: W2 (BP3, BP4), W3 (BP5, BP6), then W4 (BP7, BP8, BP9) after BP3 and BP5; BV1. C: W5 (BP10). D: W6 (BP11, BP12), W7 (BP13, BP14), W1 (BP15); BP14 after BP13. E: W8 (BP16, BP17). F: W5 (BP18, BP19), W1 (BP20). G: W9 (BP21, BP22), W3 (BP23, BP24) after BP21. H: W4 (BP27), W1 (BP29), then BP25, BP26 last. packages/cli/src/config/command-metadata.ts is edited in the order BP7, BP11, BP14, BP16, BP32, BP24. J: W2 (BP30, BP31), W7 (BP32) after BP5; BV8. BP33 with W3 before BP24.
Owns: agent/plans/PLAN-chat-app-installs.md, packages/shared/src/blueprint/**, packages/cli/blueprints/**, packages/cli/src/services/blueprint/**, packages/cli/src/commands/blueprint.ts, packages/cli/src/commands/backup-store-add.ts, packages/cli/src/services/provision/duckdns-dns.ts, packages/cli/src/services/provision/cloudflare-dns.ts, packages/cli/src/services/provision/infra-provision.ts, packages/cli/src/services/ai/blueprint-guidance.ts, packages/cli/src/services/ai/form-tool.ts, packages/cli/src/config/command-metadata.ts, packages/cli/src/config/command-reversibility-rows-d-p.ts, packages/cli/src/commands/machine/infra.ts, packages/cli/scripts/embed-templates.ts, scripts/gates/check-blueprint-manifests.ts, scripts/gates/check-foreign-terms-age.ts, private/renet/pkg/router/hold.go, private/renet/pkg/router/docker.go, private/renet/pkg/router/kube.go, private/renet/pkg/router/routes.go, private/renet/pkg/proxy/duckdns.go, private/renet/pkg/proxy/duckdns_renew.go, private/renet/pkg/proxy/infra.go, private/renet/cmd/renet/image_facts.go, private/renet/cmd/renet/repo_writes.go, private/ai-lab/studies/unknown-apps/**, private/renet/pkg/loghandover/**, private/renet/cmd/renet/log_handover.go, packages/cli/src/commands/repo-logs-share.ts
Live-Proof: vm, bench -- the engine and the command service change; the steps BV1 to BV8 beside them are run by hand

## Rulings

- R1: the apps of R2, each installed, backed up and restored on a test machine before each release; no promised deadline for security updates; people hear when a newer tested version exists.
- R2 (ASKED:2026-12-27T10:24Z, replaces the first list): six apps: Nextcloud, WordPress, GitLab, a docker mail server, Uptime Kuma (n8n is out) and a small observability set for one server (Grafana, Prometheus, Loki, one collector).
- R3: GitLab needs no paid plan: a slim one within 10 GB, memory and space checked first.
- R4: domain and Cloudflare from the chat by the form plus passkey; the token is hidden from the AI; a token that sees more than one domain is refused; outside AI programs (MCP) stay out. This narrows the operator-ruled entry at packages/cli/src/config/command-metadata.ts:568-577.
- R5: no own domain means private at first; full DuckDNS support with a hidden token (wildcard per app, forks share it); a guide to an own domain. The operator gives a DuckDNS name for the real test when asked.
- R6: unknown apps by a systematic way: fixed questions first, the rest from our existing configurations.
- R7: mail server: a help page names Hostinger, OVHcloud, netcup and Hetzner with conditions and date; the chat tests port 25 and the name entry on the real server; "ready" only after a test mail went out and came in.
- R8: all of it before 5.0.0.
- R9: backup of the new app is offered; own S3/R2 by hidden inputs.
- R10 (ASKED:2026-12-27T10:24Z): no outside contributions; our blueprints double as the examples the AI works from.
- Naming (settled here): the code name is `blueprint`; "recipe" is taken twice (PLAN-console-command-line D7, PLAN-fu-apply). The command group is `rdc blueprint list|show|install|publish|compose`.

## Context (checked 2026-12-27 against the tree)

The form card and its permit list (PLAN-ai-ask-form.md) have landed and are reused. The zone lookup that BP12 builds on is in (71f6e039e0).

1. Risk to the date, in one sentence: six apps each need their own live proof on test machines, DuckDNS issuance has never run for real, the unknown-app part rests on a measurement not yet made, and the mail server needs a provider with port 25, a PTR entry and a real domain, all inside four weeks beside the release's own work.
2. Each stage ships by itself: A, B, C, D, E, F, G, with H closing whatever has landed. The release can go after any completed stage. A blueprint or a provider without its live step is not offered (BP6 enforces this from the manifest).
3. Two catalogues exist. packages/cli/templates has 4 entries whose `template.json` holds only a description, embedded by packages/cli/scripts/embed-templates.ts and applied by `repo admin template apply` (packages/cli/src/commands/repo-extended.ts:479-566). The embedded path sends the files as one base64 payload and reads no local file (:522-533). packages/json/templates has 28 website examples; no image there is pinned by digest, and none is run by a check. This plan adds a third directory with a contract and leaves both alone.
4. `renet compose-check` judges a compose file and a Rediaccfile before they are in a repository, with the rules `repo up` applies (private/renet/cmd/renet/compose_check.go:36-58). rdc reaches it only through `repo import-check`.
5. The form card refuses a withheld command unless the signed table marks it `permit` (packages/cli/src/services/ai/form-tool.ts:57-61, :175-195; `permitRows`, packages/cli/src/config/command-reversibility.ts:183-188). `machine infra set` and `machine infra push` are rows of kind `handoff` with the click tier (packages/cli/src/config/command-reversibility-rows-d-p.ts:193-202). So R4's "form-only class" is two rows, not a new mechanism.
6. `machine infra set` takes `--base-domain`, `--cert-email` and `--cf-dns-token` (packages/cli/src/commands/machine/infra.ts:61-71). The proxy knows one DNS provider (`CF_DNS_API_TOKEN`, private/renet/pkg/proxy/infra.go:130). With a token it issues one wildcard per app by DNS-01; without one, one certificate per host by TLS-ALPN-01 (:257-271). rdc asks for the closest zone at or above the domain each time (packages/cli/src/services/provision/cloudflare-dns.ts, 71f6e039e0); nothing counts the zones a token sees.
7. Own backup stores exist as an API only: `POST /` of private/account/src/routes/backup-stores.ts:185 with `backup:manage`. No rdc command creates one. The idle-strategy text names "hosted" for every plan (packages/cli/src/services/ai/form-tool.ts:255), and Free has no hosted storage.
8. Sizes: 10 GB per repository on Free (packages/shared/src/subscription/constants.ts:61).
9. Measured 2026-12-27 on a small local model: on the first 24 questions it searched in 22 and was right in content in most. On 12 sealed questions, judged blind, 7 of 12 answers were fully right and 3 held something made up. It retells a page rightly in most cases and is weak where it has to notice that it must look something up. This supports fixed blueprints and fixed questions, and sets the bar for stage G.
10. From the readers, not re-read here: routes and fork hosts (private/renet/pkg/router/routes.go:283-334); DuckDNS keeps one TXT value per account name for every deeper name; duckdns.org is on the Public Suffix List.
11. The observability feed puts the date at risk the most: it is the only part that adds an engine service crossing the line between repositories, so it needs a security review of its own and its own drill, while the other five apps use only what phase B builds.
12. Host metrics already have an admission per repository: `renet daemon grant --host-metrics` (private/renet/cmd/renet/daemon_grant.go) gives one network a token for the link-local endpoint of private/renet/pkg/hostmetrics/server.go. Nothing comparable exists for logs; the daemon of each repository writes json-file logs (private/renet/pkg/daemon/systemd.go). The OTLP code in packages/cli/src/services/telemetry/ sends rdc's own telemetry to the account side and is not used for the feed.

## Design

1. A blueprint is a directory `packages/cli/blueprints/<name>/` with `blueprint.json`, optional fixed files, and no hand-written compose. The manifest names:
   - blocks, questions (each with a source), minimum memory and disk;
   - images by digest, ports and which are public;
   - kept folders, the health check and its time limit;
   - how the first admin is made;
   - ordered steps after the start, and the undo list;
   - `testedOn`.
2. Ten blocks (web, extra port, PostgreSQL, MariaDB, Redis, second process, timer, generated passwords, health check, the one Rediaccfile) are code that emits compose fragments and Rediaccfile functions. A composer joins them; its output goes through compose-check. The five apps and unknown apps use the same blocks, so the model never writes compose text.
3. `rdc blueprint install <name> --machine --repo --size` runs these steps:
   - preflight (plan size, free disk, memory, ports);
   - create the repository;
   - apply the composed files through the existing template function;
   - start with the route hold on;
   - the test start: health green; no writes outside the kept folders; containers deleted and started again; a backup restored as a fork that turns green.
   
   Any failure runs the undo list and names the step. Passwords are made on the machine and shown once.
4. A route hold is a per-repository mark the router honours: no route and no certificate request while it stands, in all five ways an app gets one (automatic, Traefik labels, TCP, UDP, Kubernetes). It is kept with the engine's own records, never in the app's folder, where the app could remove it and a backup would carry it. A mark that cannot be read counts as held, and says so. A fork inherits the hold of its parent and is held only then, so forks of today keep their address at once. `rdc blueprint publish <repo>` orders the certificate first and lifts the hold when it is in place; it is a passkey step.
5. DuckDNS: the base domain is the person's `NAME.duckdns.org`, one name per machine, and a second machine with the same name is refused, since both would overwrite the one value. No records are written, only the address is updated. A name has one TXT value for everything below it, so an order names one wildcard and never a wildcard with its bare name. Three wildcards serve an app with a name of its own: base, machine and app level, the first two shared by all apps. Bare names and foreign domains keep today's way for single hosts (TLS-ALPN-01), as a third value of `RENET_ACME_CHALLENGE`. renet orders through one queue per machine (a file lock, one order at a time, the value cleared before the next) with the acme package of golang.org/x/crypto, writes the certificate under a file name of its own with `writeAtomicPrivate`, and leaves the refusal of wildcards in `InstallUserCert` as it is. A timer renews and updates the address, and machine health warns when it fails. The token stays out of the proxy's environment file. The time of a first order is measured, and the chat says it.
6. Unknown apps: twelve fixed questions, each answer marked IMAGE, PERSON or MODEL. IMAGE answers come from the pulled image's own settings, so the order is: create the repository, pull, read, ask, compose; a refusal removes the repository again. What an image declares is what its author wrote, so the writes of the test start are compared with it. The model may add a table "our value -> name of the setting" and nothing more. A stop answer, ordered steps, or more than that table ends in "needs a blueprint".
7. The mail server is a blueprint with ordered steps and its own checks; it needs an own domain (Open point 4).
8. The observability feed:
   - the collector of the set only receives; it gets no Docker socket and no host path;
   - metrics: the install grants the repository of the set the existing host-metrics admission, and Prometheus scrapes with that token;
   - logs: the engine hands them over. A mark per repository, "logs go to <set>", is set by the owner of the app with a passkey, because logs can hold secrets. A root service of renet reads only marked repositories and pushes to the Loki of the set. The labels (repository, service, fork tag) are set by the engine, never by the sender;
   - the mark and the admission are not copied to a fork: its logs stay local until its owner agrees separately, and a fork of the set starts with no feed and a held route;
   - the person approves three things: the install, which names "reads host metrics", the log hand-over of each app, and the publish.

## Boxes

### Phase A: corrections that stand alone
Wire: none -- corrections of texts, live with the release
- [ ] BP1 [writer] packages/cli/src/services/ai/form-tool.ts (the idle-strategy text only): the destination hint follows the plan, and names an own store where the plan has no hosted storage. Control: a test with a Free plan fails on the present text. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/form-backup-hint.test.ts`
- [x] BP2 [writer] packages/www/src/content/docs/en/networking.md, limits-networking.md, kubernetes-platform.md, networking-tls.md: the sentences on fork certificates and on HTTPS without a token say what Context 6 says. English only. Accept: `npm run check:ci-i18n-www-content-accuracy`
    (ticked) 2026-12-27T09:49:38Z by d778be9d: landed commit:e92a4ac06b; npm run check:ci-i18n-www-content-accuracy rc=0

### Phase B: blocks, manifest, test start, two simple apps
- [ ] BP3 [writer] packages/shared/src/blueprint/manifest.ts and its tests: the schema of Design 1, with refusals for an image without digest, a public port without a health check, and no kept folder. Control: three planted manifests are refused. Accept: `cd packages/shared && npx vitest run src/blueprint/__tests__/manifest.test.ts`
- [ ] BP4 [writer] packages/cli/src/services/blueprint/blocks.ts, compose.ts and tests: the ten blocks and the composer; golden files per block; every golden output passes compose-check. Control: a block emitting a refused label fails. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/compose.test.ts`
- [ ] BP5 [writer] private/renet/pkg/router/hold.go, routes.go, private/renet/cmd/renet/repo_writes.go: the route hold of Design 4 and a function listing container writes outside given folders. Control: a held repository with a web label yields no route and no certificate host. Accept: `cd private/renet && go test ./pkg/router/ -run 'TestRouteHold|TestRepoWrites'`
  (corrected ASKED:2026-12-27T09:50Z) BP5 [writer] private/renet/pkg/router/hold.go, docker.go (`routesOf`), kube.go, private/renet/cmd/renet/repo_writes.go: the route hold of Design 4, with what rename, promote, move and restore do with it, and a list of what containers write outside given folders: Docker's own diff and every nameless volume, since the diff leaves volumes out. Control: a held repository that uses all five ways yields no route and no certificate host. Accept: `cd private/renet && go test ./pkg/router/ ./cmd/renet/ -run 'TestRouteHold|TestRepoWrites' -v | grep -c '^--- PASS'`
- [ ] BP6 [writer] scripts/gates/check-blueprint-manifests.ts, packages/cli/scripts/embed-templates.ts: embed `packages/cli/blueprints`; the gate refuses a manifest that fails BP3, an image outside the freshness list, or a `testedOn` older than the release line (such a blueprint is embedded as not offered). Control: `--selftest` with a planted floating tag. Accept: `npx tsx scripts/gates/check-blueprint-manifests.ts --selftest && npx tsx scripts/gates/check-blueprint-manifests.ts`
- [ ] BP7 [writer, wire] packages/cli/src/commands/blueprint.ts, packages/cli/src/services/blueprint/install.ts, test-start.ts, undo.ts, entries in command-metadata.ts and the reversibility rows, English keys in packages/cli/src/i18n/locales/en/cli.json: `list`, `show`, `install`, `publish` per Design 3 and 4; `list` and `show` are chat tools, `install` is a click, `publish` a passkey. Control: a scripted failure at each step leaves no repository, route or record. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/install.test.ts`
- [ ] BP8 [writer] packages/cli/blueprints/wordpress/**, packages/cli/blueprints/n8n/**: two manifests; the admin is made by setting or command, never by an open setup page. Accept: `npx tsx scripts/gates/check-blueprint-manifests.ts`
  (corrected ASKED:2026-12-27T10:24Z) packages/cli/blueprints/uptime-kuma/** takes the place of n8n. WordPress makes its admin by command. Uptime Kuma offers only a first-run setup page, so an ordered step under the route hold calls that setup from inside the machine with a generated password shown once; when the step cannot be made reliable, open point 6 applies and the blueprint is embedded as not offered. Control: a start where the step fails ends with no route and the undo run. Accept beside the gate: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/first-admin.test.ts`
- [ ] BP9 [writer] packages/cli/src/services/ai/blueprint-guidance.ts and its join into the prompt: one rule within the small-model budget (use `blueprint_list`, name a blueprint, never write files; state the rule beside search hits). Control: a scripted turn "install WordPress on web1" calls `blueprint_show`, then a form with `blueprint install`. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/blueprint-guidance.test.ts`
- [ ] BV1 [live] On a test VM: install WordPress and n8n, restart the machine, back up, restore, fork; each ends green; a planted failing health check leaves nothing behind. Accept: a VERIFIED `npm run vm:check -- --changed` on the same tree plus the receipt.
  (corrected ASKED:2026-12-27T10:24Z) with Uptime Kuma in place of n8n.

### Phase C: the two large apps
- [ ] BP10 [writer, wire] packages/cli/blueprints/nextcloud/**, packages/cli/blueprints/gitlab/**: Nextcloud; GitLab slim (optional parts off) with a preflight that stops below its measured memory and disk (R3). Control: preflight refuses a machine below the minimum. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/preflight.test.ts`
- [ ] BV2 [live] As BV1 for both; record GitLab's disk after first start and after one backup against 10 GB.

### Phase D: domain, DNS, certificate
- [ ] BP11 [writer, wire] packages/cli/src/config/command-reversibility-rows-d-p.ts, the comment at packages/cli/src/config/command-metadata.ts:568, form-tool tests: `machine infra set` and `machine infra push` become `permit` rows with the passkey tier; the MCP exclusion stays. Control: the form carries both on a permit card while a direct tool call is still refused. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/form-permit-infra.test.ts`
- [ ] BP12 [writer] packages/cli/src/services/provision/cloudflare-dns.ts, infra-provision.ts: before a token is saved, count the zones it sees; more than one is refused with the way to narrow it; none is refused too. Control: a stub answering two zones is refused, and the token is in no output. Accept: `cd packages/cli && npx vitest run src/services/provision/__tests__/cloudflare-token-scope.test.ts`
- [ ] BP13 [writer] private/renet/pkg/proxy/duckdns.go, infra.go: provider `duckdns` per Design 5, with the queue and finished certificates handed to the proxy. Control: two orders started together run one after the other and both succeed against a stub. Accept: `cd private/renet && go test ./pkg/proxy/ -run TestDuckDNS`
  (corrected ASKED:2026-12-27T09:50Z) BP13 [writer] private/renet/pkg/proxy/duckdns.go, duckdns_renew.go, infra.go, private/renet/pkg/router/routes.go: provider `duckdns` per Design 5, the queue, the certificate file, the renewal timer with its warning in machine health, and the refusal of a name that another machine uses. Control: two orders started together run one after the other and both succeed against a stub; an order with a bare name beside its wildcard is refused. Accept: `cd private/renet && go test ./pkg/proxy/ ./pkg/router/ -run TestDuckDNS`
- [ ] BP14 [writer] packages/cli/src/commands/machine/infra.ts, packages/cli/src/services/provision/duckdns-dns.ts, packages/shared/src/config-schema/schemas.ts, sensitivity.ts, packages/cli/src/services/serve/ai-redactor.ts: `--dns-provider cloudflare|duckdns` and `--duckdns-token` (sensitive); push updates the address and writes no records. packages/www/src/content/docs/en/security-model-console.md names the new secret in its table in the same step. Control: the containment test of PLAN-ai-ask-form AF8 repeated for the new option. Accept: `cd packages/cli && npx vitest run src/services/serve/__tests__/ai-form-containment.test.ts`
- [ ] BP15 [writer] packages/www/src/content/docs/en/domain-own.md, domain-cloudflare-token.md, domain-duckdns.md (new): the own-domain guide; the token page with the rights (Zone Read, DNS Edit, one zone), a direct link and a "checked on" date; DuckDNS with its stated conditions. Accept: `npm run check:ci-docs-frontmatter`
- [ ] BV3 [live] On the eu bench chat: the domain card takes a dummy token as "provided"; a two-zone token is refused; a publish asks for the passkey.
- [ ] BV4 [live] OPERATOR: gives a DuckDNS name and token. Two apps published at once and one fork: two wildcards issued, the fork asks for none.

### Phase E: backup
- [ ] BP16 [writer, wire] packages/cli/src/commands/backup-store-add.ts, a row in packages/shared/src/subscription/executor-account-routes.ts, metadata and permit row: `rdc backup store add --endpoint --bucket --region --key-id --secret` (secret sensitive); a write, read and delete of a probe object before saving. packages/www/src/content/docs/en/security-model-console.md names the new secret in its table in the same step. Control: a store that cannot delete is refused, with nothing saved. Accept: `cd packages/cli && npx vitest run src/commands/__tests__/backup-store-add.test.ts`
- [ ] BP17 [writer] blueprint-guidance.ts (after BP9), packages/www/src/content/docs/en/backup-own-store.md: after a green install the chat offers one card (store when none exists, strategy, schedule); the page shows where R2 and S3 keys are made, with a date. Control: a scripted Free account is offered an own store, never the hosted one. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/blueprint-backup-offer.test.ts`
- [ ] BV5 [live] On the bench: store added from the card with a test bucket, strategy bound, first backup listed.

### Phase F: mail server
- [ ] BP18 [writer, wire] packages/cli/blueprints/mailserver/**, packages/cli/src/services/blueprint/steps.ts: ordered steps (certificate into the app, first mailbox by command, DKIM key read after the start and written to DNS, SPF and DMARC records). Control: a failed step stops the order and undo runs. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/steps.test.ts`
- [ ] BP19 [writer] packages/cli/src/services/blueprint/mail-checks.ts: outbound port 25 from the machine, PTR equal to the mail name, then a test mail out to the person's address and a reply in; the state is "ready" only after both. Control: with a closed port the state never becomes ready and the reason is named. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/mail-checks.test.ts`
- [ ] BP20 [writer] packages/www/src/content/docs/en/mail-server-providers.md: Hostinger, OVHcloud, netcup, Hetzner, each with its conditions, source and date, plus the small-sender rules. Accept: `npm run check:ci-docs-frontmatter`
- [ ] BV6 [live] OPERATOR: a server at one of the four with a real domain. Install, checks, DKIM in DNS, test mail out and in, restart, backup, restore.

### Phase G: unknown apps
- [ ] BP21 [writer] private/ai-lab/studies/unknown-apps/**: ten apps, twelve questions, the key from the makers' pages, a scorer. Control: a planted wrong answer lowers the score. Accept: `cd private/ai-lab && npx vitest run studies/unknown-apps`
- [ ] BP22 [live] Run BP21 on the small model. Bar: of the MODEL-sourced answers at least 9 in 10 right, and no invented answer where the key says "not stated". The result goes to the operator; below the bar, see Open point 5.
- [ ] BP23 [writer] private/renet/cmd/renet/image_facts.go, packages/cli/src/services/blueprint/image-facts.ts: the IMAGE answers (ports, folders, health check, user) read from the pulled image. Control: an image with no declared folder answers "none", not a guess. Accept: `cd private/renet && go test ./cmd/renet/ -run TestImageFacts`
- [ ] BP33 [writer] packages/cli/src/services/blueprint/examples.ts, packages/cli/src/services/blueprint/examples.generated.ts, packages/cli/scripts/embed-templates.ts (after BP6, before BP24): an index generated from the manifests, never written by hand. Each kind of app (web alone, web with database, ports only, several programs, ordered steps) names the nearest blueprint and its answers to the twelve questions, at most 120 tokens per row, served by `blueprint show --kind`. BP22 is run with it, and BP24 fills MODEL answers from the nearest row first. Control: a hand edit of the generated file fails the freshness check. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/examples.test.ts`
- [ ] BP24 [writer, wire] packages/cli/src/services/blueprint/questions.ts, the `compose` verb in commands/blueprint.ts (after BP7): answers with sources become a manifest, then Design 3 unchanged; the name table is checked against the image's settings. Control: answers with "other database" stop with "needs a blueprint". Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/questions.test.ts`
- [ ] BV7 [live] Two apps without a blueprint through the questions on a test VM: test start green, restart, backup, restore.

### Phase J: the observability set

- [ ] BP30 [writer] packages/cli/blueprints/observability/**: Grafana, Prometheus, Loki and a collector that only receives. Data sources come from provisioning files; only Grafana carries a web label; Grafana gets a generated admin, with anonymous access and sign-up off; the preflight needs 2 GB of free memory. Control: a manifest variant that gives Prometheus a route is refused by the gate. Accept: `npx tsx scripts/gates/check-blueprint-manifests.ts`
- [ ] BP31 [writer] packages/cli/src/services/blueprint/retention.ts and tests: a fixed time to keep data from the repository size (10 GB: logs 7 days, metrics 15 days with a 3 GB limit; larger sizes by table), written into the composed settings and not asked. Control: a size with no table row is refused. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/retention.test.ts`
- [ ] BP32 [writer, wire] private/renet/pkg/loghandover/**, private/renet/cmd/renet/log_handover.go, packages/cli/src/commands/repo-logs-share.ts, rows in packages/cli/src/config/command-metadata.ts and the reversibility table (after BP5): the mark, the hand-over service of Design 8, and `rdc repo logs share|unshare <repo> --to <set>` at the passkey tier. The service pauses, with a named reason, when the repository of the set is above 85 percent. Control: an unmarked repository and a fork of a marked one send nothing; a repository label from the sender is overwritten. Accept: `cd private/renet && go test ./pkg/loghandover/ -run 'TestHandover' -v | grep -c '^--- PASS'`
- [ ] BV8 [live] By hand on a test VM with two apps: install the set; share the logs of one app; Grafana shows host metrics and only the logs of that app; fork the shared app and see no fork logs; fill the set to the pause point; restart the machine; back up, restore and fork the set (no feed, no route).

### Phase H: promise, law, texts
- [ ] BP27 [writer, wire] packages/cli/src/services/blueprint/newer.ts, the notice on the app's page and by mail to the owner: people hear when a newer tested version of an installed app exists (R1), once per version, with what changes and how to update. Control: an app on the newest tested version gets none. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/newer.test.ts`
- [ ] BP28 [lead] The Privacy page, the data processing agreement and the Terms are read against the DuckDNS token, the keys of an own store, the outside address of the mail test and the promise for the five apps (tested before a release, no deadline for security updates, no support for the app itself). A change of a contract text is asked before it is made.
- [ ] BP29 [writer] scripts/gates/check-foreign-terms-age.ts: every "checked on" date of BP15, BP17 and BP20 is younger than 180 days. Control: `--selftest` with a planted old date. Accept: `npx tsx scripts/gates/check-foreign-terms-age.ts --selftest && npx tsx scripts/gates/check-foreign-terms-age.ts`
- [ ] BP25 [writer] The new docs pages of BP2, BP15, BP17 and BP20 in the 30 other locales through the naturalization pipeline, then lock the hashes. Accept: `npm run check:ci-i18n-completeness && npm run check:ci-i18n-hashes`
  (corrected ASKED:2026-12-27T09:50Z) BP25 [writer] The new docs pages of BP15, BP17 and BP20 and the rows of the security page in the 30 other locales. Accept: `npm run check:ci-i18n-www-translation-freshness && npm run check:ci-search-index`
- [ ] BP26 [writer] Portal keys added by this plan (en/aiChat.json, en/commandTexts.json) in the 30 other locales. Accept: `npm run check:ci-i18n-completeness && npm run check:ci-i18n-account-key-usage`

### Phase I: collected proofs
Wire: none -- proofs of what the phases before switched on
- [ ] LP-vm [live] The VM checks over the engine and rdc with every landed phase.
  Accept: live-proof vm renet-live
- [ ] LP-bench [live] The eu bench runs the branch with the cards of phases B, D and E.
  Accept: live-proof bench account-smoke

### Renamed steps
Wire: none -- names only
- [x] LP-vm-simple [live] On a test VM: install WordPress and n8n, restart the machine, back up, restore, fork; each ends green; a planted failing health check leaves nothing behind. Accept: a VERIFIED `npm run vm:check -- --changed` on the same tree plus the receipt.
  (ticked) 2026-12-27 by d778be9d: Superseded: renamed, not done. The step lives on as BV1 with the same words, since the names LP-vm and LP-bench belong to the collected proofs. nocommit:renamed-step
- [x] LP-vm-large [live] As LP-vm-simple for both; record GitLab's disk after first start and after one backup against 10 GB.
  (ticked) 2026-12-27 by d778be9d: Superseded: renamed, not done. The step lives on as BV2 with the same words, since the names LP-vm and LP-bench belong to the collected proofs. nocommit:renamed-step
- [x] LP-bench-domain [live] On the eu bench chat: the domain card takes a dummy token as "provided"; a two-zone token is refused; a publish asks for the passkey.
  (ticked) 2026-12-27 by d778be9d: Superseded: renamed, not done. The step lives on as BV3 with the same words, since the names LP-vm and LP-bench belong to the collected proofs. nocommit:renamed-step
- [x] LP-real-duckdns [live] OPERATOR: gives a DuckDNS name and token. Two apps published at once and one fork: two wildcards issued, the fork asks for none.
  (ticked) 2026-12-27 by d778be9d: Superseded: renamed, not done. The step lives on as BV4 with the same words, since the names LP-vm and LP-bench belong to the collected proofs. nocommit:renamed-step
- [x] LP-bench-backup [live] On the bench: store added from the card with a test bucket, strategy bound, first backup listed.
  (ticked) 2026-12-27 by d778be9d: Superseded: renamed, not done. The step lives on as BV5 with the same words, since the names LP-vm and LP-bench belong to the collected proofs. nocommit:renamed-step
- [x] LP-real-mail [live] OPERATOR: a server at one of the four with a real domain. Install, checks, DKIM in DNS, test mail out and in, restart, backup, restore.
  (ticked) 2026-12-27 by d778be9d: Superseded: renamed, not done. The step lives on as BV6 with the same words, since the names LP-vm and LP-bench belong to the collected proofs. nocommit:renamed-step
- [x] LP-vm-unknown [live] Two apps without a blueprint through the questions on a test VM: test start green, restart, backup, restore.
  (ticked) 2026-12-27 by d778be9d: Superseded: renamed, not done. The step lives on as BV7 with the same words, since the names LP-vm and LP-bench belong to the collected proofs. nocommit:renamed-step

## Open points

1. R4 against the signed table: the rows of `machine infra set|push` are operator-signed with the click tier and kind `handoff`, and the metadata comment says an agent must not do either. Proposal: BP11 cites R4 in the table's Signed-Off line and in the comment; nothing else changes for MCP.
2. R3 against the facts: GitLab "hardly fits" in 10 GB. Proposal: BP10 measures; if first start plus one backup cycle does not leave headroom, the blueprint is embedded as not offered on Free and the operator hears the numbers; the limit is not touched.
3. Settled by the reader of the engine (2026-12-27): three wildcards cover every route name of an app on DuckDNS, bare names use the single-host way, and no label is refused.
4. R2 and R7 against R5: a mail server needs SPF, DKIM and a PTR match, which one TXT value cannot hold. Proposal: the mail blueprint requires an own domain and says so before anything starts.
5. R6 against Context 9: if BP22 misses the bar, propose offering unknown apps only on the larger models and saying so in the chat; this is the operator's word.
6. Open setup pages: no way was found to open a page only for the person from the portal (`repo tunnel` is CLI-only). Proposal: blueprints must make the admin by setting or command; an unknown app whose only way is an open setup page ends in "needs a blueprint" or in terminal lines.
7. R7's "came in": no probe mailbox of ours was found. Proposal: the person's own outside address, out and reply in.
8. n8n is out (R2); what was found on its license is kept for a later return.
9. Each new English page also meets check:ci-docs-structure-parity, check:ci-docs-thumb-coverage and check:ci-docs-proofs: a new section needs a proof or an entry.
10. The mail test on the internet (BV6): the operator decides on the server when it is time (ASKED:2026-12-27T09:44Z).
11. The live steps BV1 to BV8 are run by hand, each with its own words as the acceptance.
K. Not verified either: whether the setup of Uptime Kuma can be called without a browser; that a fork gets no copy of the grant of a network; the memory need of the set. Loki has no size limit of its own, hence the pause in BP32.
