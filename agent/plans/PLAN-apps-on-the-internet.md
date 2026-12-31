# PLAN: apps on the internet -- one list of what can be reached and why, an off switch, a login in front of an app, private access through the customer's own network, and copies that start behind a login

Status: approved -- ASKED:2026-12-27T14:10Z (operator, all of it for 5.0.0)
Owner: d778be9d.
First-Seen: 2026-12-27.
Updated: 2026-12-27.
Priority: P1 -- ruled into 5.0.0 (R1); the chat installs apps from 5.0.0 on (PLAN-chat-app-installs.md), so the answer to "who can reach this app" has to stand on the same day.
Depends-On: PLAN-chat-app-installs.md, PLAN-cli-approval-tap.md, PLAN-org-security-levels.md, PLAN-ai-security-fixes-mobile.md
Concurrency: parallel -- four owners. cyber: AN4, AN5, AN6, then AN7, AN8, AN11. lead: AN9 at once in its own package, AN1, AN3, AN10, AN12 to AN18. ai: AN2 and AN19 at once on the shape of AN1, AN20 after AN15. partners: AN21, AN22, then AN23, AN24 last. AN4 is cut after BP5 of PLAN-chat-app-installs.md, which owns hold.go, docker.go, kube.go and routes.go. packages/cli/src/config/command-metadata.ts is edited after BP24 of that plan, in the order AN3, AN15, AN13.
Owns: agent/plans/PLAN-apps-on-the-internet.md, packages/shared/src/exposure/**, packages/cli/src/commands/repo-access.ts, packages/cli/src/services/exposure/**, packages/cli/src/services/ai/reach-guidance.ts, private/renet/pkg/router/exposure.go, private/renet/pkg/router/gate_app.go, private/renet/pkg/oauthlogin/**, private/renet/pkg/proxy/closed_page.go, private/renet/pkg/functions/commands/repository_exposure.go, private/renet/cmd/renet/repository_access_link.go, packages/www/src/content/docs/en/app-reach.md, packages/www/src/content/docs/en/app-login-own-service.md
Live-Proof: vm, bench -- the engine, rdc and the portal change; the steps AV1 to AV7 beside them are run by hand

## Rulings

- R1 (ASKED:2026-12-27T13:51Z): all of it in 5.0.0: the off switch, the login in front of an app, and private access.
- R2 (ASKED:2026-12-27T13:51Z): an app closes by itself on a critical hole only where the customer switched that on, per app.
- R3 (ASKED:2026-12-27T13:51Z): private access goes through the customer's own network or VPN. Rediacc runs no VPN server.
- R4 (ASKED:2026-12-27T14:07Z): copies have a setting per app, with a limit of the organisation. "yes, behind a login for all": new copies of every app start behind a login, existing apps included. Copies that exist today do not change.
- R5 (ASKED:2026-12-27T14:07Z): "build both for 5.0.0": sign-in with the Rediacc account and with the customer's own sign-in service directly on the machine.
- R6 (ASKED:2026-12-27T14:10Z): "Yes!" to the proposal for rdc, AI and pages: one read-only list first, one verb pair, cards in the chat, connected AI programs read only, two help pages, and a solution page only after real machines.
- Settled here: an AI never moves an address towards more open. A person does that on the page or in a terminal, with the passkey.
- Settled here: a security review by a reader who built none of it stands before the login protects anything (AN10).
- Narrowed: the sentence "forks of today keep their address at once" (agent/plans/PLAN-chat-app-installs.md:62) holds for copies that exist at the update. A copy made after it follows Design 6.

## Context (checked 2026-12-27 against the tree, renet at 214ffa02)

1. Traefik reads its routes from the route server every 5 seconds (private/renet/pkg/proxy/infra.go:230, private/renet/pkg/proxy/infra.go:231). The route server serves them at `/routes.yml` (private/renet/pkg/router/server.go:44).
2. One function makes every route of a Docker network: automatic HTTP, labelled HTTP and TCP, TCP ports and UDP ports (private/renet/pkg/router/docker.go:259). Kubernetes routes come from private/renet/pkg/router/kube.go:152. A state per address has to be read in both.
3. An app with an own domain gets up to three host names (private/renet/pkg/router/routes.go:284). A copy gets its own host name under the name of its original (private/renet/pkg/router/routes.go:311). A copy gets its own port from the range (private/renet/pkg/router/ports.go:40).
4. Names that labels define carry the network's prefix (private/renet/pkg/router/routes.go:541, private/renet/pkg/router/routes.go:550). Step 0 of the design is done.
5. A login at the proxy exists for the editor in the browser: a token from the portal, used once, then a session cookie for one host, with 401, 404 and 503 otherwise (private/renet/pkg/router/gate.go:3, private/renet/pkg/router/server.go:55). Its labels are written on the container (private/renet/cmd/renet/repository_vscode.go:131). Its token key is one key per region, checked against the subscription of the machine (private/renet/pkg/router/gate.go:33).
6. The Hub signs people in with any OAuth2 provider and a list of allowed groups (private/renet/pkg/hub/oauth.go:74, private/renet/pkg/hub/oauth.go:95). An empty list admits nobody, and `*` alone admits every signed-in user (private/renet/pkg/hub/hub.go:193, private/renet/pkg/hub/hub.go:216). The page is packages/www/src/content/docs/en/hub-oauth.md.
7. The route hold of PLAN-chat-app-installs.md BP5 is not in the tree: private/renet/pkg/router/hold.go does not exist. Its caller is written and lands with BP7 of that plan: the function `repository_route_hold` with `set`, `status`, `certificate` and `lift` (packages/cli/src/services/blueprint/install-live.ts, packages/cli/src/services/blueprint/install-types.ts). The record is a file with `since`, `state` and `reason`, the reasons are `install` and `person`, and an unknown value counts as held.
8. The publish step refuses to lift a hold with the reason `person` and no other reason (packages/cli/src/services/blueprint/publish.ts).
9. The organisation's limits are a registry with one entry per setting and a direction of strictness (packages/shared/src/policy/security-levels.ts:92). `tightenOnly` admits a value at least as strict as the limit and refuses a looser one, naming both (packages/shared/src/policy/security-levels.ts:445). An ordered setting exists as a model (packages/shared/src/policy/security-levels.ts:343).
10. On the machine a signed organisation policy carries a free map of settings (private/renet/pkg/orgpolicy/orgpolicy.go:90).
11. The network policy of a copy is seeded at creation and stored beside the repository's record, outside its data, written by root only (private/renet/pkg/egress/policy.go:48, private/renet/pkg/egress/policy.go:283). `rdc repo policy set|get` is the verb family (packages/cli/src/commands/repo-extended.ts:213). A move to another machine carries these settings (packages/cli/src/commands/repo-migrate-settings.ts:22).
12. The advisory check gives `exposed` unless a probe says unreachable, and an unread answer counts as exposed (packages/shared/src/advisory/probe-engine.ts:364). It reads the container, not a record of the engine.
13. A route switch serves the routes of an original from its copy (private/renet/pkg/router/routeswitch.go:17). A TCP label keeps routers and services only (private/renet/pkg/router/labels.go:183).
14. rdc prints the address of a copy after its start (packages/cli/src/commands/repo-batch-utils.ts:244). The portal builds the editor address of a copy (private/account/web/src/pages/console/RepoDetail.tsx:92).
15. Not verified: that no backup uses a public route; what private/renet/pkg/router/watchdog_health.go does with an app whose routes are gone; whether a continuous-integration job calls the address of a copy.

## Design

1. Four states of an address: public, behind a login, private, closed. The order from strict to open is closed, private, behind a login, public. The state belongs to each published address, so the web part and a port of one app may differ, and the app shows a summary.

2. One shape, the same in the engine's answer, in rdc, on the portal and for an AI. One row per address:
   - `machine`, `repository`, `guid`, `copyOf` (absent on an original);
   - `address` (a host name, or a port with its protocol) and `kind` (`http`, `tcp`, `udp`, `editor`);
   - `state` (`public`, `login`, `private`, `closed`);
   - `source` (`app`, `default`, `limit`, `person`, `automatic`, `install`), with `by`, `since` and `until` where they apply;
   - `stillPublic` (paths that a tested blueprint declares, absent otherwise);
   - `advisories` (the count of open ones and the worst verdict).
   A list that meets a state it does not know says "unknown, it may be open", never "closed"; an unknown source or kind leaves a known state as it is. The engine itself treats a record it cannot read as closed (Design 3).

3. The record. The engine keeps one exposure record per repository beside the route hold, outside the app's data and written by root only. It holds the state of the web part, a state per port, and three keys of the app: its own state, how its copies start, and automatic closing. The hold stays what BP5 builds and gains the reasons `emergency` and `automatic`. While a hold stands the app is closed, whatever the record says. A record or hold that cannot be read counts as closed.

4. Closed. With the reason `install` nothing is served and no certificate is ordered, as BP5 rules. With any other reason every web address of the app answers with a plain page and the status 503, the containers keep running, and certificates renew. Ports close only by a second, explicit choice, since closed mail ports lose mail. The editor route goes too. Closing asks one confirmation of a team admin and no passkey. Opening asks a person with a passkey on the portal, in rdc and in the hosted command service; neither a timer nor an AI opens. Design 10 names the one exception, the root user of the machine. Before closing, the page warns when the app is the sign-in service or password store of other apps, or receives webhooks.

5. Behind a login.
   - The route server makes the login middleware itself from the record, for every host name of a service and for the plain HTTP router. A label of a container can neither add nor remove it.
   - The login covers a whole host name or nothing. The only exceptions are paths that a tested blueprint declares; each is shown as still public and counted as exposed.
   - Way one, the Rediacc account: a link made on the machine by rdc, valid once and for a short time, signed with a key that lies on that machine only. The portal's Open entry runs the same command through the command link, so the login also works while Rediacc's servers are away.
   - Way two, the customer's own sign-in service on the machine: the OAuth2 code of the Hub moves into a package both use. Groups must be named, and no group named means nobody gets in.
   - An app that is the sign-in service or the password store of others is refused the state, with the reason.
   - A copy's own addresses are admitted, so an app that calls its own name keeps working.
   - The editor route keeps its own login in every state but closed.
   - When the route server cannot answer, the address is closed.
   - The pages and the chat say plainly that phone apps, git over HTTPS and webhooks do not work behind a login.

6. Copies. A copy starts in the value its original app has under "copies start as": behind a login, closed, or like the original. An app without a value uses behind a login (R4). Neither the start nor a later opening may be more open than the organisation's limit. After creation only the copy's own record counts.
   - A copy's ports start closed in every value but "like the original".
   - A copy of a copy reads the value of the first original.
   - A copy that arrives on another machine without its record is not public.
   - A promoted copy takes over the record of the old original.
   - A route switch and a canary follow the state of the original, never of the copy.
   - A restore brings no record, so the safe default applies.
   - The update to 5.0.0 writes "public, as before" once on each copy that exists then. The machine keeps a mark that this writing is done; before the mark a missing record reads as before the update, after it as not public.

7. The organisation's limit. Three registry entries: `exposure.copiesStart` (ordered closed, behind a login, like the original; the last one is resolved to the state of the original first, and that state is what the limit judges), `exposure.autoClose` (true is stricter) and `exposure.appState` (registered, with no limit offered in 5.0.0). An owner or admin sets them; loosening needs the passkey. The app's values are set by a team admin of the app's team: more open with the passkey, more closed without. The limit is checked where a request is made, and on a machine wherever a signed organisation policy is present.

8. Private. The proxy also listens on an address the customer names, on the customer's own network or VPN. A private address is served there only. The machine's public addresses are refused as a private entry. Machines without one refuse the state with the way to set it.

9. Automatic closing (R2). The rule is fixed and makes no model call: verdict `exposed`, severity critical, known exploited, and the app switched it on. It runs under the existing consent for unattended work. No app has it on by default. The case records the close, and `rdc advisory check` together with a person's confirmation ends it. A reminder follows after 7 days, and nothing reopens by itself. The advisory check reads the record and gains the verdict "behind a login", which is not "unreachable".

10. rdc. `rdc repo access list|show|set`: `list` is the read-only answer of Design 2 for a machine or for all machines of the configuration, `set` takes `--state` and `--for <time>` for a timed opening that falls back by itself. `rdc repo fork --start login|closed|original`. Every place that prints an address prints its state beside it. More open asks the passkey through the approval of PLAN-cli-approval-tap.md; more closed asks nothing. On the machine itself the root user is the owner's own administrator; the passkey rule holds for the portal, rdc and the hosted command service.

11. AI. The chat and connected AI programs read the list within their limit. On an advisory with `exposed` the chat offers one card: the off switch or the login. An install asks "who will use this?" with answers in plain words in place of technical ones, and each blueprint names its proposal. Stricter is one click. More open is never done by an AI: the card links to the page.

12. Portal. Each app and copy shows one line with state and source, for example "Behind a login -- from the app's setting. Organisation limit: none." Open works for signed-in team members. Share offers public for 1 hour, 24 hours, or until closed, and asks the passkey. The inventory gets a column for the state.

13. Left out for good: an own VPN service, port knocking, a path-exception editor, a passkey ceremony at the login itself, and any required outside company.

## Boxes

### Phase A: the shape and the list

- [x] AN1 [lead] packages/shared/src/exposure/state.ts (new), packages/shared/src/exposure/__tests__/state.test.ts (new): the row of Design 2, the order of states, and a parser that names what it cannot read and refuses `login` on a port, since a login exists for web addresses only. Owner: lead, with the session ai. Control: a row with a planted unknown state reads as unknown and possibly open, and a port with `login` reads the same way. Accept: `cd packages/shared && npx vitest run src/exposure/__tests__/state.test.ts` (1 day)
    (ticked) 2026-12-31T11:48:19Z by d778be9d: landed commit:8c31a8a111; vitest state 17 passed, each rc=0 on 2026-12-31 at b888fd233f; the shape of a row, the order of states and the naming of unread fields exist with planted controls
- [ ] AN2 [writer] packages/cli/src/services/ai/tools/reach-list.ts (new), packages/cli/src/services/ai/__tests__/reach-list.test.ts (new): the read-only list as a chat tool and for connected AI programs, cut to the caller's limit, built on rows of AN1 until AN3 lands. Owner: ai. Control: a caller limited to one machine gets no row of another. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/reach-list.test.ts` (2 days)
- [ ] AN3 [writer, wire] packages/cli/src/commands/repo-access.ts (new), packages/cli/src/services/exposure/list.ts (new), rows in packages/cli/src/config/command-metadata.ts: `rdc repo access list|show`, with the open advisories joined in. Owner: lead. Control: an address whose state is not known is listed first, as possibly open. Accept: `cd packages/cli && npx vitest run src/commands/__tests__/repo-access-list.test.ts` (3 days)

### Phase B: the record and the off switch in the engine

- [ ] AN4 [writer] private/renet/pkg/router/exposure.go (new), private/renet/pkg/router/docker.go, private/renet/pkg/router/kube.go, private/renet/pkg/router/routes.go, private/renet/pkg/router/ports.go, private/renet/pkg/router/routeswitch.go, private/renet/pkg/router/canary.go (after BP5): the record of Design 3 read at every route generation, for all five ways an app gets a route, with the mark per machine of Design 6. Owner: cyber. Control: a closed app that uses all five ways yields the closed page for its web addresses and no port; a route switch follows the original; a running copy without a record keeps its address until the mark is set. Accept: `cd private/renet && go test ./pkg/router/ -run 'TestExposure' -v | grep -c '^--- PASS'` (4 days)
  (corrected 2026-12-27) The mark of Design 6 lies on each datastore beside its records, not once per machine. A datastore with records and no mark counts as done and is named in `rdc machine health`.
- [ ] AN5 [writer, wire] private/renet/pkg/functions/commands/repository_exposure.go (new), private/renet/pkg/functions/commands/repository_register.go, private/renet/pkg/repository/state.go: the function `repository_exposure` with `status` and `set`, the hold reasons `emergency` and `automatic`, the rules of Design 6, and the one-time record on existing copies. Owner: cyber. Control: a copy of a copy reads the first original; a second run of the update changes nothing; a restore yields the safe default; `login` for a port is refused. Accept: `cd private/renet && go test ./pkg/functions/commands/ -run 'TestRepositoryExposure' -v | grep -c '^--- PASS'` (4 days)
  (corrected 2026-12-27) After a restore an original keeps the addresses it had, and a restored copy gets the safe default. A record or hold that the machine still knows wins. Where nothing is known, the answer of a person's restore names the login and the off switch as something to set again before anybody relies on them, and an app that an AI restores stays closed. A record that travels in the backup is preferred where that is cheap.
  (corrected 2026-12-27) `list all` gets a block `not_public` with `count` (apps that an engine without the record would open, a hold included) and `unknown`. The binary carries the word `renet-knows:app-exposure-1`. rdc refuses the two ways past its version check, REDIACC_ALLOW_DOWNGRADE and one development build over another, when `count` is above 0 or `unknown` is true and the new binary lacks the word. The rdc half is the lead's, with AN15.
- [ ] AN6 [writer] private/renet/pkg/proxy/closed_page.go (new), private/renet/pkg/router/server.go, private/renet/pkg/router/watchdog_health.go: the plain 503 page, ports closed only by the second choice, and a watchdog that leaves a closed app closed. Owner: cyber. Control: a closed app with mail ports keeps them until the second choice is made. Accept: `cd private/renet && go test ./pkg/proxy/ ./pkg/router/ -run 'TestClosedPage|TestWatchdogClosed'` (2 days)

### Phase C: the login

- [ ] AN7 [writer] private/renet/pkg/router/gate_app.go (new), private/renet/pkg/router/gate.go, private/renet/pkg/router/driver.go, private/renet/pkg/router/routes.go: the login of Design 5 made by the route server from the record, on every host name of a service and the plain HTTP router, with the copy's own addresses admitted. Owner: cyber. Control: a label that names the login middleware changes nothing; an address without an answer of the route server is closed. Accept: `cd private/renet && go test ./pkg/router/ -run 'TestAppGate' -v | grep -c '^--- PASS'` (6 days)
  (corrected 2026-12-27) No call is admitted by its address, since calls of all apps of a machine come from one sender. The own calls of an app get a proof from the machine itself in a second commit of this step, before 5.0.0; until then the answer to `login` says what does not work. A session ends after 2 hours without use and after 12 hours at the latest. In a cluster `login` stays closed at first, with the way for a person to open the app. The browser editor works in `login` and `private`, not in `closed`. The help pages say that a sign-in which comes back by POST from another site does not work behind the login.
- [ ] AN8 [writer] private/renet/cmd/renet/repository_access_link.go (new), private/renet/pkg/router/gate_app.go: the link made on the machine, valid once, signed with a key of that machine only, exchanged at once for a cookie by a redirect. Owner: cyber. Control: a link of one machine opens nothing on another, and a used link opens nothing; no log of the proxy holds a link. Accept: `cd private/renet && go test ./cmd/renet/ ./pkg/router/ -run 'TestAccessLink'` (2 days)
  (corrected 2026-12-27) The secret of the link stands behind `#` and is sent by POST from a small page, so no log holds it. A link is valid for 5 minutes.
- [ ] AN9 [writer] private/renet/pkg/oauthlogin/** (new), private/renet/pkg/hub/oauth.go, private/renet/pkg/router/gate_app.go: the OAuth2 sign-in of the Hub as one package for both, with the groups rule and the refusal for the app that is the sign-in service. In private/renet/pkg/hub only oauth.go is touched; gate_app.go follows AN7. Owner: lead. Control: no group named admits nobody; the tests of the Hub pass unchanged. Accept: `cd private/renet && go test ./pkg/oauthlogin/ ./pkg/hub/ ./pkg/router/ -run 'TestOAuthLogin|TestOAuth'` (4 days)
  (corrected 2026-12-27) The sign-in service is set once per machine. Who may enter is set per app: the record names the groups, and none named admits nobody. The secret lies in a file of root in the data folder of the route server (/var/lib/rediacc/router), comes in over standard input, and is in no record, backup or output.
- [ ] AN10 [lead] The security review of AN4 to AN9 by a reader who built none of it, with a second reading by the session ai. The findings and their repairs are recorded under this box, without details in this file, as one line `Review: passed -- <reader>, <commits read>, <date>`. Owner: lead. Accept: `grep -c '^  Review: passed -- ' agent/plans/PLAN-apps-on-the-internet.md` prints 1 (3 days)
- [ ] AN11 [writer, wire] private/renet/pkg/functions/commands/repository_exposure.go: the state `login` is accepted by `set` only from this box on, which lands after AN10 is ticked. Owner: cyber. Control: before this box a request for `login` is refused with "not yet available" and the app stays as it was. Accept: `cd private/renet && go test ./pkg/functions/commands/ -run 'TestExposureLoginSwitch'` (0.5 days)

### Phase D: the private entry

- [ ] AN12 [writer] private/renet/pkg/proxy/infra.go, private/renet/pkg/proxy/entrypoints.go, private/renet/pkg/router/exposure.go: entry points on the address the customer names, and private addresses served there only. It follows the engine's lock around every replacement of the proxy. Owner: lead. Control: a public address of the machine is refused as a private entry; a private address has no route on the public entry points. Accept: `cd private/renet && go test ./pkg/proxy/ ./pkg/router/ -run 'TestPrivateEntry'` (4 days)
  (corrected 2026-12-27) A name that is served privately still shows its certificate on the public port, and public certificate logs hold the name. The help page says so and names a wildcard certificate as the way to keep a name out of them.
- [ ] AN13 [writer, wire] packages/cli/src/commands/machine/infra.ts (after BP14 of PLAN-chat-app-installs.md), packages/shared/src/config-schema/schemas.ts, a row in packages/cli/src/config/command-metadata.ts: `rdc machine infra set --private-address`, and the refusal of the state on a machine without one. Owner: lead. Control: `set --state private` on a machine without a private entry is refused with the way to set it. Accept: `cd packages/cli && npx vitest run src/commands/__tests__/infra-private-address.test.ts` (1 day)
  (corrected 2026-12-27) The address goes to `renet proxy install --configure` as `private_address` on standard input. An engine that lacks the word `renet-knows:private-entry-1` would ignore it, so rdc looks for the word first and refuses with the way to update.

### Phase E: settings, rdc and portal

- [ ] AN14 [writer] packages/shared/src/policy/security-levels.ts, private/account/src/routes/org-security.ts, private/account/web/src/pages/OrgSecurity.tsx, private/renet/pkg/orgpolicy/orgpolicy.go: the three entries of Design 7, their page, and their key in the signed policy. Owner: lead. Control: an app value more open than the limit is refused naming both values. Accept: `npm run check:ci-security-levels` (3 days)
- [ ] AN15 [writer, wire] packages/cli/src/commands/repo-access.ts, packages/cli/src/commands/repo-fork.ts, packages/cli/src/commands/repo-batch-utils.ts, packages/cli/src/commands/repo-migrate-settings.ts, packages/cli/src/config/command-safety.ts, rows in packages/cli/src/config/command-metadata.ts: `set` with `--for`, `fork --start`, the state printed beside each address, the record carried on a move, and the passkey towards more open. A move or push to a machine whose engine does not know the record is refused for an app that is not public. Owner: lead. Control: `set --state public` without an approval is refused, `set --state closed` passes, and no AI surface carries a call towards more open.
  Accept: `cd packages/cli && npx vitest run src/commands/__tests__/repo-access-set.test.ts` (4 days)
- [ ] AN16 [writer] packages/cli/src/services/blueprint/publish.ts, packages/shared/src/blueprint/manifest.ts, the manifests under packages/cli/blueprints/: publish refuses every hold whose reason is not `install`, and each blueprint names its proposal for "who will use this?". Owner: lead. Control: a hold with the reason `emergency` is not lifted by a publish. Accept: `cd packages/cli && npx vitest run src/services/blueprint/__tests__/publish-reasons.test.ts` (1.5 days)
- [ ] AN17 [writer] packages/shared/src/advisory/probe-engine.ts, private/account/src/services/fix-case.service.ts, packages/cli/src/commands/advisory.ts: the check reads the record, the verdict "behind a login", and the fixed rule of Design 9. Owner: lead. Control: an app that did not switch it on is never closed, and a closed app no longer reads `exposed`. Accept: `cd packages/shared && npx vitest run src/advisory/__tests__/probe-exposure-record.test.ts` (3 days)
- [ ] AN18 [writer] private/account/web/src/pages/console/RepoDetail.tsx, private/account/web/src/pages/console/Repositories.tsx, private/account/web/src/pages/InventoryMachine.tsx, private/account/web/src/lib/page-docs.ts, the pages' locale files: the line of Design 12, Open, Share with its three times, the off switch with its warning, and the inventory column. Owner: lead. Control: Share is disabled without a passkey, and the off switch needs one confirmation. Accept: `npm run check:ci-account-page-docs` (4 days)

### Phase F: the chat

Wire: none -- the cards call the commands that phase E wires

- [ ] AN19 [writer] packages/cli/src/services/ai/reach-guidance.ts (new), packages/cli/src/services/ai/form-tool.ts, packages/cli/src/services/ai/blueprint-guidance.ts: the install question "who will use this?" with plain answers, the blueprint's proposal first, and the sentence on phone apps and git. It needs only AN1. Owner: ai. Control: a scripted install of a team tool proposes the login, and one of a public site proposes public. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/reach-question.test.ts` (2 days)
- [ ] AN20 [writer] packages/cli/src/services/ai/fix-question-cards.ts, packages/cli/src/services/ai/approval-card.ts, private/account/web/src/pages/console/AiChat.tsx: on `exposed` one card with the off switch or the login; stricter is one click; towards more open the card links to the page. Owner: ai. Control: a scripted turn that asks the AI to make an app public ends in the link and no command. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/reach-cards.test.ts` (3 days)

### Phase G: pages

Wire: none -- help pages, live with the website

- [ ] AN21 [partners] packages/www/src/content/docs/en/app-reach.md (new), links in packages/www/src/content/docs/en/networking-labels.md and packages/www/src/content/docs/en/security-advisories-fixes.md: the guide "Who can reach an app", with a table by kind of app, the four states, copies, and what does not work behind a login. Accept: `npm run check:ci-docs-frontmatter` (2 days)
- [ ] AN22 [partners] packages/www/src/content/docs/en/app-login-own-service.md (new), packages/www/src/content/docs/en/hub-oauth.md: the own sign-in service for apps; it takes over the provider settings, and the Hub page links to it. Accept: `npm run check:ci-i18n-www-content-accuracy` (2 days)
- [ ] AN23 [partners] The pages of AN21 and AN22 and the portal keys of AN18 and AN20 in the other locales. Accept: `npm run check:ci-i18n-www-translation-freshness && npm run check:ci-i18n-completeness` (1.5 days)
- [ ] AN24 [partners] A solution page, written only after AV1 to AV5 are ticked, with claims for released things alone. Accept: `npm run check:ci-i18n-completeness` (1 day)
  (corrected 2026-12-27) Local-route: www-local -- the page is written and checked in this tree after the live steps AV1 to AV5

### Phase H: live proofs

Wire: none -- runs that show the phases above on real targets

- [ ] LP-vm [live] The VM checks over the engine and rdc with phases B, C and D.
  Accept: live-proof vm renet-live
- [ ] LP-bench [live] The eu bench runs the portal and the command service with phases A, E and F.
  Accept: live-proof bench account-smoke
- [ ] AV1 [live] A test machine with one app that uses all five ways: close it, see the 503 page and running containers, back up, renew a certificate, open it with the passkey.
- [ ] AV2 [live] Copies: a new copy starts behind a login, a copy of a copy too, an existing copy is unchanged after the update, a promoted copy has the state of the old original, and a route switch follows the original.
  An existing copy also stays reachable while the update runs.
- [ ] AV3 [live] The login with a link made on the machine while the machine cannot reach Rediacc, and with the portal's Open entry.
- [ ] AV4 [live] The login with an own sign-in service on a test machine: a member of a named group gets in, a user outside it does not, and no group named admits nobody.
- [ ] AV5 [live] The private entry on a machine with a second network: the private address answers there and not on the public address.
  1. `sudo ss -ltnp` shows ports 80 and 443 on the public and on the private address, and never on 0.0.0.0.
  2. `curl --resolve <host>:443:<private address>` gets the app, the same with the public address gets 404.
  3. The private address is taken away and the proxy restarted: public apps answer, and `rdc machine health` names the missing private entry.
  4. The address comes back: the private entry answers after the next look, without a push.
  5. The address goes and comes back without a restart of the proxy: the private entry answers again.
- [ ] AV6 [live] On the eu bench chat: the list is read, an `exposed` advisory brings the card, a close is one click, and a request to open ends in the link.
- [ ] AV7 [live] Automatic closing with a planted advisory: an app that switched it on closes with a case record, and one that did not stays open.

## Order and size

AN1 first, in one day. AN2 and AN19 start on it at once. AN4 follows BP5, then AN5 and AN6, with AN3, AN15, AN16, AN17 and AN18 on the function of AN5. AN9 starts at once in its own package. AN7 and AN8 follow AN4. AN10 reads phases B and C, and AN11 lands after it. AN12 and AN13 run beside phase C. The pages run beside all of it. The days in the boxes compare their size with each other; they are no calendar. AN7 waits for the engine steps before it, and in the days the lead has the most (cyber 18.5, lead 31.5, ai 7, partners 6.5), so helpers write for the lead, and the end is set by AN7, the review AN10 and the live steps, which run one at a time.

Three places to stop, each whole:
1. AN1 to AN6, AN15 to AN21, LP-vm, LP-bench, AV1, AV2, AV6, AV7: the list, the off switch, automatic closing, and copies that start closed or like the original.
2. Plus AN7 to AN11, AN14, AN22, AN23, AV3, AV4: the login in both ways, the organisation's limit, and copies behind a login.
3. Plus AN12, AN13, AN24, AV5: the private entry. All of it.

## Open points

1. Stop 1 has no login, so R4's start "behind a login" cannot hold there. Proposal for a release at stop 1: new copies start closed and are opened for a time with the passkey; the operator's word is needed.
2. The name `rdc repo access` is a proposal. `repo policy` is taken by the network policy of copies.
3. The portal's Open entry runs through the command link, so it needs an unlocked configuration. Proposal: accepted for 5.0.0; a way without it is a later plan.
4. Allow lists per address and an own sign-in service by OIDC discovery are not in the rulings. Proposal: a later plan.
5. The reminder after 7 days and the share times of 1 and 24 hours are proposals.
6. Context 15 names three things not verified. AV1 shows the first two; the third is read before AN5 lands.
7. A limit of the organisation on the app's own state is registered and not offered in 5.0.0. A limit of "no public apps" would take public sites off the web.
8. The paths a blueprint declares as still public have no blueprint yet. Proposal: none in 5.0.0, and the field stays empty.
