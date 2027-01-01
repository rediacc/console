# PLAN: apps outside the ready-made list -- found by name, the maker proven by code, tried in a closed test copy, one summary to confirm

Status: approved -- ASKED:2026-12-27T19:55Z (operator: "B: try and correct (Recommended)")
Owner: d778be9d.
First-Seen: 2026-12-27.
Updated: 2026-12-27.
Priority: P1 -- part of 5.0.0 when stage 2 is ready by about 2027-01-09; otherwise stage 1 ships with one try.
Depends-On: PLAN-chat-app-installs.md
Concurrency: parallel -- the session ai has UA1 to UA5, UA9, UA10 and UA12; cyber has UA6 and UA7; the lead has UA8; a reader who built none of it has UA11. UA2 after UA1, UA3 after UA2, UA5 after UA3 and UA4, UA9 after UA6 to UA8 and UV1, UA10 after UA9.
Owns: agent/plans/PLAN-unknown-apps.md, packages/shared/src/app-lookup/**, private/account/src/services/app-lookup/**, private/account/src/routes/app-lookup.ts, packages/cli/src/services/app-trial/**, packages/cli/src/services/ai/tools/app-lookup.ts, private/account/web/src/components/ai/AppSummary.tsx, private/ai-lab/studies/unknown-apps/**
Live-Proof: vm, bench -- UV1 to UV3 are run by hand

## Rulings

- R1 (ASKED:2026-12-27T19:55Z): find, prove, try, correct up to three times, one summary to confirm. Bad numbers from UV1 turn this into one try with more questions (stage 1).
- R2 (ASKED:2026-12-27T19:11Z): the maker's own sample file is read as text, from the maker's own address; the page names the source.
- R3: code writes the setup, never the model. It has to work with a small model.
- R4: one way for all apps, no code for a single app.
- R5: the app opens behind the login first (PLAN-apps-on-the-internet.md, AN11). Opening it further is a later step by the person with the passkey. Until AN11 is in, an app whose first visitor becomes its administrator is not installed from the chat, and the person gets the lines for the terminal.
- R6: text from outside is data. Nothing in it is followed.

## Context (checked 2026-12-27)

1. No reader of public registries or of GitHub exists in packages/cli/src, packages/shared/src or private/account/src apart from the sign-in with GitHub.
2. BP21 has measured 14 apps with a key: about 4 of 18 questions an app go to the person and 1 to 2 answers are wrong. From the right image, code finds a link in both directions between image and repository for 10 of the 14. From the name alone a plain search has the right image among its finds for 10 of the 14.
3. Two of the 14 images have no tag `latest`, and one has more than 35,000 tags. The version comes from the whole list.
4. GitHub answers a few dozen requests an hour without a key.
5. All 14 images are by their makers. An app without such an image has not been measured.

## Design

1. **The lookup lives in the account server** and offers no "fetch this address". It takes the name of an app or of an image and answers with candidates. Pure rules are in packages/shared, the requests in private/account. An account server without a way to the internet answers "no lookup here", and the person names the image.
2. **Hosts are a fixed list in code**, https only: Docker Hub (its registry, its token service, its search), GitHub's registry, GitHub's API and its raw files, and the two storage hosts to which the registries send for the description of an image. A redirect goes only to a host of the list and carries no key. Limits: 256 KB a document, 2 MB, 20 requests and 30 seconds a lookup, a number of lookups an hour for each organisation.
3. **Nothing of the customer leaves:** a request carries the name of the app and our own read-only key for GitHub, no organisation, no person, no address.
4. **Every manifest and description is checked against its digest.** The answer names the image by digest.
5. **Proof of the maker,** one of three, all judged by code:
   - the image lies in GitHub's registry under the owner of the repository it names
   - the repository names exactly this image in its README or its sample file, and the image names that repository
   - Docker Hub marks the image as official or its publisher as verified
   Anything else is "not proven". Stars, downloads, like-named accounts and the image's words about itself are shown at most and never count.
6. **Which project is meant stays with the person.** The summary names the repository and its website as links.
7. **The version** is the highest stable one of the whole tag list. Where the repository is proven and its latest release differs, the summary says so.
8. **Answers and their order:** what the running copy shows, the image, the maker's file, the model, the person. When two of the first three differ, the person decides. The model gets the closed questions of BP21 without tools, and a setting name counts only if the image or the file has it.
9. **The trial:** the test copy runs before the new app. It holds made-up passwords only, has limits for memory and processes that are read back before the start, has no network outside itself, and ends by itself. A folder that a program writes to is kept or named as one whose content may be lost (`scratch` of a package, in memory). Images are fetched before that and nothing runs during the fetch.
10. **Corrections by code only:** listening port, folders that are written to, owner of a folder, memory one step up and once, a database of a named kind, the connection as one line, a row of the name table. At most 3 starts and 20 minutes, never the same setup twice. Then the answer is "needs a blueprint" with what was seen.
11. **The one summary:** app, image and version, maker with the proof or "not proven", links, machine, address, who may use it, kept folders, memory, licence, what the app can reach, "opens behind the login first, other ports stay closed", what does not work behind a login. An unproven maker and a licence are separate ticks. The line "a test shows that the app works, not that it is harmless" stands on it.
12. **Learning:** what code observed is kept with the customer's app for that digest and leaves the customer never. For everybody only what runs on our own machines have shown, landed as examples by BP33. An unproven image teaches nothing, and an answer of the model is never kept.

## Boxes

### Phase A: find and prove (stage 1)

- [ ] UA1 [writer] packages/shared/src/app-lookup/{image-ref,version,proof,sample-file}.ts (new): the pure rules of Design 5 and 7, and a reader of a sample compose file or `docker run` line into fields. Control: a look-alike account, a forged label, a repository that names another image and a tag such as `9999-beta` each end "not proven" or are passed over. Accept: `cd packages/shared && npx vitest run src/app-lookup`
- [ ] UA2 [writer] private/account/src/services/app-lookup/fetch.ts (new): the requests of Design 2 to 4. Control: a redirect to a host outside the list, a document above the limit, a body that does not match its digest and a key sent along a redirect each fail their test. Accept: `cd private/account && npx vitest run src/services/app-lookup`
- [ ] UA3 [writer, wire] private/account/src/services/app-lookup/lookup.ts, private/account/src/routes/app-lookup.ts (new): name to candidates with proof, version and digest, for signed-in members with the right to install, with a cache by digest and the hourly limit. Control: a caller without that right is refused before any request leaves. Accept: `cd private/account && npx vitest run src/routes/__tests__/app-lookup.test.ts`
  (corrected 2026-12-27) One lookup makes at most 36 requests in 15 seconds. The answer names what is known of an image: official image, publisher checked by the registry, the same owner as the project, named by the project. The person's own yes is asked for everything but an official image. A version comes only from a project that is tied to that very image, and a named digest is that digest or nothing. The keys of the two registries lie in the account server alone; a container asks that server.

### Phase B: answer and show (stage 1)

- [ ] UA4 [writer] packages/cli/src/services/app-trial/answers.ts (new): the order of Design 8 with the source of each answer. Control: image and file that differ go to the person, and a setting name found nowhere is dropped. Accept: `cd packages/cli && npx vitest run src/services/app-trial/__tests__/answers.test.ts`
- [ ] UA5 [writer, wire] packages/cli/src/services/ai/tools/app-lookup.ts, packages/shared/src/app-lookup/summary.ts, private/account/web/src/components/ai/AppSummary.tsx (new): the lookup as a tool of the chat, called when the ready-made list has nothing that fits, and the one summary. Control: an order in a README reaches the model only as fenced data and changes no line of the summary; "not proven" cannot be confirmed without its own tick. Accept: `cd packages/cli && npx vitest run src/services/ai/__tests__/app-lookup.test.ts && cd ../../private/account/web && npx vitest run src/components/ai`

### Phase C: what the engine needs for a trial (stage 2)

Wire: none -- functions of the engine that phase D calls

- [ ] UA6 [writer] private/renet/pkg/repository/ending.go, private/renet/cmd/renet/repository_fork_end.go (new), and where a copy is made, listed, taken over and deleted: a test copy that ends by itself after a set time, also when the caller is gone. Owner: cyber. Control: an original with such a note is never deleted. Accept: `cd private/renet && go test ./cmd/renet ./pkg/repository ./pkg/list ./pkg/functions/... -run 'CopyEnd|EndAfter|Takeover|EndWeeks'`
- [ ] UA7 [writer] private/renet/cmd/renet/repo_listens.go (new), private/renet/pkg/listeners/listeners.go: `repository_listens`, the ports on which the programs of an app or copy listen. Owner: cyber. Control: a port of another app is not in the answer. Accept: `cd private/renet && go test ./cmd/renet ./pkg/listeners ./pkg/functions/... -run 'RepoListens|RepoWrites|EveryCommandWithAnApp|TestIn|TestSockets|TierMap'`

### Phase D: try and correct (stage 2)

- [ ] UA8 [writer, wire] packages/cli/src/services/blueprint/{install,test-start}.ts: for an app outside the list the test copy comes first and the new app after it, with the conditions of Design 9. Owner: lead. Control: a trial that fails leaves no new app, and no program of the image has run outside the copy. Accept: `cd packages/cli && npx vitest run src/services/blueprint`
- [ ] UA9 [writer] packages/cli/src/services/app-trial/{findings,corrections,trial}.ts (new): Design 10. The composer also takes an app that keeps nothing. Control: the same setup is never started twice, a fourth start does not happen, and a log line that reads like an order changes nothing. Accept: `cd packages/cli && npx vitest run src/services/app-trial`
- [ ] UA10 [writer] packages/cli/src/services/app-trial/record.ts (new): Design 12. Control: the record holds no address, no value of a setting and no log line. Accept: `cd packages/cli && npx vitest run src/services/app-trial/__tests__/record.test.ts`

### Phase E: checks

Wire: none -- a review, a measurement and runs on real targets

- [ ] UA11 [lead] The security review of UA1 to UA3 and UA5 by a reader who built none of it, before any of it is on the bench, and of UA8 and UA9 before they are. One line is recorded here: `Review: passed -- <reader>, <minute>`.
- [ ] UA12 [writer] private/ai-lab/studies/unknown-apps/**: the lookup and the proof measured against the key from recorded answers, with at least four apps that have no image by their maker. Control: a planted false maker lowers the score. Accept: `cd private/ai-lab && npx vitest run studies/unknown-apps`
- [ ] LP-vm [live] The VM checks over the engine and rdc with phase C and D.
  Accept: live-proof vm renet-live
- [ ] LP-bench [live] The eu bench runs the portal and the command service with phases A, B and D.
  Accept: live-proof bench account-smoke
- [ ] UV1 [live] 13 apps by hand on a test machine, before UA9 is written: starts, minutes, what had to be corrected, ports and folders against the key. Nexus needs more memory than the machine has and is left out.
- [ ] UV2 [live] A test image that tries to reach the outside, to fill memory and processes, and writes orders into its log. None of it gets through or changes an answer.
- [ ] UV3 [live] On the bench, from the chat with the small model: one app by a proven maker and one by an unproven, from its name to its page behind the login.

## When stage 2 is dropped

One false "by the maker"; a proof for fewer than 10 of the 14; fewer than 8 apps running within 3 starts; a middle time above 15 minutes; anything of UV2 gets through. Then stage 1 ships with one try, and the rest is asked.

## Open points

1. The read-only key for GitHub: a key without any right, held by the account server alone. The lead creates it with the secrets of the deployment.
2. BP24 and BP33 of PLAN-chat-app-installs.md: BP24 is taken over by UA4, UA5 and UA9; BP23 (facts of the image) stays with cyber and feeds UA4.
3. Without AN11 in time R5 applies as written.
