# PLAN: On-prem AI sized to the customer's GPU: `rdc server install --ai`, a signed model catalog, all-tier bundles, a local profile in on-prem mode, and `rdc server ai status|configure`

Status: approved -- ASKED:2026-12-06T21:11Z (operator: "let's make generate the program and the plans"; rulings R0-R56 in agent/programs/small-model-ai/02-decisions.md)
Owner: 5646b51c
First-Seen: 2026-12-06
Priority: P2 -- on-prem AI is wave 6 of the program; it reuses the pins and the tuned 12 GB profile that the earlier waves produce, and no customer runs it today
Program: agent/programs/small-model-ai/
Depends-On: no-dep -- each box names its own edges; OP4, OP7 and OP8 wait for the foundation pins box
Concurrency: parallel -- wave 1: OP1, OP2, OP3, OP4, OP5; wave 2: OP6, OP7, OP8, OP9, OP10; OP16 (coordination) at any time, before OP5; wave 3: OP11, OP12, OP13; wave 4: OP15 (CLI locales); the English docs pages moved to PLAN-sma-content-translation CT18 (former OP14); then OP-L1, OP-L2 and the LP boxes. OP5 is shared landing C with PLAN-sma-byo-relay BR10 and BR12 (04-execution-guide.md). The CLI locale files take one lease at a time across the program, in plan order CK, GR, OP, BR, CT
Owns: agent/plans/PLAN-sma-onprem-ai.md, private/renet/pkg/gpu/**, private/renet/cmd/renet/gpu_list.go, packages/cli/src/services/server/**, packages/cli/src/commands/server.ts, packages/cli/src/commands/server-ai.ts, packages/cli/src/utils/server-prompts.ts, packages/cli/templates/elite/**, packages/cli/src/i18n/locales/*/cli.json, packages/shared/src/ai/base-url.ts, packages/shared/src/ai/presets.ts, packages/shared/src/ai/profile.ts, packages/shared/src/ai/__tests__/**, packages/cli/src/services/ai/provider.ts, private/account/web/src/components/console/ai-providers/**, .ci/rediacc_ci/ops/publish_ai_catalog.py, .ci/rediacc_ci/ops/gguf_meta.py, .ci/rediacc_ci/tests/test_ops_publish_ai_catalog.py
Live-Proof: bench, hostinger -- the inventory fields are renet code proved on hostinger, and the install, bundle, `server ai` verbs and the local profile are CLI and shared code proved on the eu bench; the GPU itself is proved on the development machine's RTX 3060 (OP-L1)

## Rulings

R29 (the `--ai auto|off|<model>` choice inside the existing install, an ai step after setup), R32 (auto picks the largest model that fits first, then slots, then context; no separate evaluation on larger cards), R33 (bundles ship every model tier by default; naming a model or a target VRAM is opt-in; install auto-picks and shows the choice), R28 (the 12 GB development profile, Gemma 4 12B at 2 x 64k), R27 (every profile, local included, may use Ask, Auto and Skip), R7 and R2 (human-facing strings are translated and never merge half-translated), R3 (the catalog refresh scripts' origin is the prototype zip; its versioned home is private/ai-lab). Defaults D-18 (publish the 12 GB profile as verified, the rest as "not verified"), D-19 (weights on the public data bucket under ai/, pinned to Hugging Face sha256), D-20 (a `local` profile only in on-prem mode), D-21 (operator licence sign-off from shipped LICENSE files, a new signing-key purpose, one index per CLI version), D-22 (the NVIDIA userspace offline is a documented customer prerequisite). D-19's "`--with-ai` opt-in" is superseded by R33. Lead decisions (DECISIONS.md, operator may overrule): L1 (stable CLI strings ship with all locales in this plan; docs prose waits for the translation wave), L2b (the sizing ladder of Design B), L2d (the catalog is signed with an offline key and carries an `alg` field for the post-quantum migration), L2e (a `local` endpoint only from an admin allow-list of exact origins), L2f (the on-prem docs pages wait for the translation wave), L2a (no trigger-level exploit detail in this public file).

## Context

Re-read on 2026-12-06 in /home/developer/console. The discovery report is /home/developer/rag-probe/discovery/12-onprem-gpu-sizing.md and 04-airgapped-onprem.md, archived in the prototype zip /home/developer/.cache/rediacc/ai-lab/prototype-20261206T2111Z.zip (sha256 3201359176a73fb5f0defeefce6406c00349adf515b8a4bed5dc81d88ac6bb0c), which also carries the sizing formula script and the GGUF header reader that OP2 and OP4 port.

1. `rdc server install` runs fourteen ordered steps, preflight, setup, dns, tls, repo, template, keys, bws, licence, settings, image, up, wait and owner (packages/cli/src/services/server/install-options.ts:5-20). Each finished step is recorded and skipped on a rerun (packages/cli/src/services/server/install.ts:161-171).
2. Every value is asked before the first step, so the run is unattended once it starts (packages/cli/src/services/server/install.ts:4-6). `resolvePlan` asks machine, domain, store domain, TLS and owner (packages/cli/src/services/server/install.ts:246-276). Without a terminal, `--yes` or machine-readable output, a missing value is refused by its flag (packages/cli/src/services/server/install.ts:146-149; packages/cli/src/utils/server-prompts.ts:1-7, :27-30).
3. The prompt interface has `machine`, `text`, `tls` and `confirm` only (packages/cli/src/utils/server-prompts.ts:19-25).
4. The flags are registered in packages/cli/src/commands/server.ts:48-84. `bundle` already takes `--no-models` (packages/cli/src/commands/server.ts:296).
5. GPU facts exist only after `setup`, which runs `rdc machine setup` when renet is missing (packages/cli/src/services/server/install.ts:395-403). The `settings` step writes non-secret values to the box through `setBoxEnv`, including `ON_PREMISE_MODE: 'true'` (packages/cli/src/services/server/install.ts:508-521).
6. The local install record has no AI field (packages/cli/src/services/server/state.ts:16-31).
7. Renet's GPU row reads only `index,uuid,name,driver_version,memory.total` from nvidia-smi (private/renet/pkg/gpu/inventory.go:88-95, :180, :249-266). Free VRAM and compute capability are missing, and `memory_total` is a string such as `12288 MiB`. `rdc machine gpu list` reads it (packages/cli/src/commands/machine/gpu.ts; private/renet/cmd/renet/gpu_list.go).
8. The GPU grant is landed: PLAN-gpu-device-grants.md boxes R1-R5, C1, C2, T1 and W1 (the RTX 3060 on WSL) are ticked; only H1, the hostinger rollout, is open, and nothing here reads it.
9. The elite template is packages/cli/templates/elite/{docker-compose.yml,Rediaccfile}; its compose has `web`, `rustfs` and `rustfs-init` and no AI service.
10. The bundle carries the detector models from the public data bucket's `models/` channel; renet verifies their signatures on the box (packages/cli/src/services/server/bundle/models.ts:1-7). Renet's model fetcher caps every object at 16 MiB (private/renet/pkg/models/source.go:14-15), so that path cannot carry a GGUF.
11. The detector channel is published by .ci/rediacc_ci/ops/publish_models.py (objects, then the signed manifest, then the pointer last; immutable headers on objects, 60 s on pointers; `--seq` never lower) and signed by private/renet/cmd/modelsign, which already reads its key from the variable `-key-env` names (private/renet/cmd/modelsign/main.go:1-13). A second key purpose therefore needs no new signer code.
12. On-prem serves an unpacked model bundle at `/models/` from `ACCOUNT_MODELS_DIR` (private/account/src/entry/on-premise.ts:258-261).
13. The provider base-URL guard admits https and public hosts only and refuses `.internal`, `localhost`, loopback, link-local and private literals; it reads the URL text only (packages/shared/src/ai/base-url.ts:1-14, :129-137). An on-prem GPU box at a LAN address is therefore refused (FINDINGS F3; section K notes an https LAN hostname passes the text check).
14. The account web profile form lives in private/account/web/src/components/console/ai-providers/{ProfileForm.tsx,BaseUrlField.tsx,profile-draft.ts}.
15. The CLI's English strings live in packages/cli/src/i18n/locales/en/cli.json beside twelve other locales; the on-prem docs are packages/www/src/content/docs/en/on-premise{,-offline,-licensing}.md.
16. PLAN-enterprise-tenants.md CL4 (#92d4fea4) is the open live proof of the plain air-gapped install on ops VM .12; OP-L2 runs after it.

## Design

### A. The ai step and its flags (R29)

`resolvePlan` asks one more question, AI mode, with the flag `--ai auto|off|<model>:<quant>` and the optional `--ai-slots N`, `--ai-ctx N` and `--ai-kv f16|q8_0`. On a terminal the default is `auto`. Without a terminal and without the flag the default is `auto`, which becomes `off` when no NVIDIA GPU is found, with one line naming why. A new prompt method `ai(choices)` is added to `ServerPrompts`.

A new step `ai` runs after `setup` and before `settings`, so renet and the inventory exist and the settings step can write the values. It detects the GPU with a fresh probe (OP1), computes the choice (OP2) from the catalog (OP3), validates it (OP11), writes `ServerRecord.ai = {mode, model, quant, slots, ctx, kv, catalogSeq, gpuUuid, measured}`, and writes the non-secret `AI_*` values through `setBoxEnv`. A custom value that does not fit is refused naming the largest value that fits; nothing is asked mid-run. A load test runs after `up` (OP11).

AMD and Intel GPUs report no VRAM size in the inventory, so v1 sizes NVIDIA only and treats any other GPU as "no GPU for AI". A multi-GPU box is sized on its single largest GPU.

### B. The sizing rule (R32, R28)

The formula is the discovery's (12 section 2.1): `budget = free_idle - M` with `M = max(768 MiB, 5% of total)`, and `need = W + S * (C * g + cells_swa(C) * s) + O + E`, with KV parameters read from the catalog. Auto then works in this order, which is the lead's reading of R32 (L2b) and reproduces R28 exactly at 12 GB:

1. The highest-ranked catalog model whose base quant serves the floor of 1 slot x 32k, first with f16 KV, then with q8_0 KV.
2. Slots up to the target of 2 at that context.
3. Context per slot up to 64k.
4. Slots up to the maximum of 8 at 64k.
5. Context per slot up to 128k.

The quant is upgraded only for a non-QAT base and only after step 4. Slots are presented as "N people can chat at once", never as speed. The table test pins the outcome per nominal VRAM row (8, 12, 16, 24, 32, 48 and 80 GB); the 12 GB row must be Gemma 4 12B QAT Q4_0 at 2 x 64k. Only the 12 GB row is published as verified (D-18).

### C. The signed catalog (D-19, D-21)

The catalog lives on the public data bucket under `ai/`, in the `models/` layout: `ai/objects/<sha256>` (immutable), `ai/manifests/<seq>.json` with a detached `.sig`, and `ai/channels/{edge,stable}.json` pointers (60 s cache, `seq` never lower, pointer uploaded last). One entry per model carries the fields of discovery 12 section 3 (files with repo, revision, path, bytes, sha256 and quant; licence SPDX id, link and LICENSE sha256; `ctx_max`; the KV block; `overhead_mib`; tool-calling evidence; `llama_cpp_min_build`). Signing uses modelsign with a separate AI key held offline by the operator (L2d): the operator signs each manifest and pointer on that machine, and the publish job only verifies and uploads the signed files, so no CI job or Bitwarden profile holds the private half and a catalog key compromise cannot sign detector bundles or the reverse. The pinned public key carries an `alg` field, the cutover point for PLAN-post-quantum's ML-DSA-65 sites (S6). The CLI pins the AI public key and verifies pointer, manifest and every object it reads. The weight list is not a second source of truth: the refresh job reads the model leaves the program's foundation plan adds to `.ci/config/pins.json`.

### D. Where the model runs on the box

The AI services join the elite template behind a compose profile `ai`, started by the Rediaccfile only when `AI_MODE` is not `off`: one chat server and one embedding server from the digest-pinned llama.cpp image (foundation plan), with `--fit off` and explicit `-c S*C --parallel S -ngl 999` from the `AI_*` values, so a misfit fails loudly instead of silently moving layers to the CPU. The repo takes the CDI grant `nvidia.com/gpu=all` through the landed `rdc repo gpu grant`. The chat and embedding servers listen on the compose network only; the executor daemon reaches them by service name; there is no Traefik route and no published port. A generated bearer key kept in the box's secrets stays as a second lock. A remote client reaching the endpoint would be a separate, ruled feature. A chat arriving when every slot is busy gets the coded busy answer with a retry hint, never a hang.

### E. The local profile (D-20, F3, R27)

A `local` preset is admitted only where the executor runs as the on-prem daemon, and only for origins on a server-admin allow-list (exact scheme, host and port; the install writes the AI services' own origin) (L2e); the address is resolved and pinned at connect. Within the allow-list it may name an http or private-address endpoint, and the cloud executor (`rdc serve --mode container`) refuses it at build and at every call. The account web form offers the preset only when the server reports on-prem mode. The base-URL guard keeps its current rules for every other preset. Ask, Auto and Skip stay available on it (R27), with Auto labelled as a local judge.

### F. Bundles (R33)

`rdc server bundle` adds `ai/` by default: the llama.cpp image tar, the base quant GGUF of every catalog tier, the embedding model, the catalog, and `licenses/` with each model's LICENSE and a NOTICE that records the quantisation. Everything is listed in `manifest.json` and `SHA256SUMS`, so the existing per-build Ed25519 signature covers it with no new trust root. That key proves who built the bundle, not that its inputs were genuine, so the builder also verifies the signed catalog and each object's sha256 against it before copying, and an unsigned or mismatching object aborts the build. `--ai-model <id>:<quant>` or `--ai-for-vram <GB>` narrows the set, and `--no-ai` omits it, beside the existing `--no-models`. The CLI fetches multi-GB objects from `data.rediacc.com/ai/` with streaming sha256 and resume. The offline install loads the image tar, auto-picks from the detected GPU, copies only the chosen GGUF to the box, and prints the choice. The bundle carries the search index for its own CLI version and refuses a mismatch (D-21; the index format belongs to the program's chat-loop plan).

### G. Changing it later

`rdc server ai status <domain>` prints the GPU, the choice, the measured numbers and the catalog version. `rdc server ai configure <domain> [--auto | --model --quant --slots --ctx --kv]` re-detects, recomputes, validates, restarts only the AI services and reruns the load test. `rdc server upgrade` re-runs auto only when the record says `mode=auto` and the GPU uuid or the catalog changed; otherwise it keeps the values.

## Boxes

### Phase Wave 1

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] OP1 [writer] Renet GPU inventory v2: the nvidia-smi query adds `memory.free` and `compute_cap`, the row gains `memory_total_mib` and `memory_free_mib` as integers beside the kept string, and `renet system gpu-list --live` answers a fresh query instead of the recorded file (the recorded inventory stays the default). Red first: a parser test over a seven-field row and a `--live` test fail before the change.
  Depends on: none.
  Owns: private/renet/pkg/gpu/inventory.go, private/renet/pkg/gpu/inventory_test.go, private/renet/cmd/renet/gpu_list.go
  Accept: `(cd private/renet && go test ./pkg/gpu/... ./cmd/renet/...)` rc 0 and `npm run vm:check -- --changed` VERIFIED
    (ticked) 2026-12-24T06:30:53Z by d778be9d: landed commit:acd84dfb27 (renet c8d3e578); go test ./pkg/gpu/... ./cmd/renet/... rc=0, pkg/gpu again by the lead rc=0; vm:check VERIFIED receipt a80fbca8 contains the commit
- [x] OP2 [writer] Sizing module (Design B): the pure function from catalog entry, free VRAM and total VRAM to `{model, quant, slots, ctx, kv}` or a refusal naming the largest fitting value, and the custom-value check. Red first: the table test with the seven VRAM rows, the 12 GB row pinned to 12B QAT Q4_0 at 2 x 64k, the calibration case of discovery 12 section 2.1 (need 11041 MiB against a budget of 11151 MiB), and the part R32 states outright: at 24 GB the larger model at its floor is chosen over the 12B model at 8 slots, and the model is never traded down for slots or context.
  Depends on: none.
  Owns: packages/cli/src/services/server/ai/sizing.ts, packages/cli/src/services/server/ai/__tests__/sizing.test.ts
  Accept: `(cd packages/cli && npx vitest run src/services/server/ai/__tests__/sizing.test.ts)` rc 0
    (ticked) 2026-12-06T23:56:52Z by d778be9d: sizing rule landed commit:11f6af296b0e; box judge read all 9 clauses met
- [x] OP3 [writer] Catalog types and verification (Design C): the entry schema, the pinned AI public key, and a verifier for pointer, manifest and objects that refuses a lower `seq`, a bad signature, a size or sha256 mismatch and a pointer signed by the detector key. Red first: a fixture catalog signed by a test key passes, and each of the five tampered fixtures is refused.
  Depends on: none.
  Owns: packages/cli/src/services/server/ai/catalog.ts, packages/cli/src/services/server/ai/catalog-keys.ts, packages/cli/src/services/server/ai/__tests__/catalog.test.ts, packages/cli/src/services/server/ai/__tests__/fixtures/**
  Accept: `(cd packages/cli && npx vitest run src/services/server/ai/__tests__/catalog.test.ts)` rc 0
    (ticked) 2026-12-06T23:56:53Z by d778be9d: model catalog landed commit:4d986ddd0548; box judge read all 9 clauses met
- [x] OP4 [writer] Catalog refresh and publish job (Design C, D-19): `publish_ai_catalog.py` reads the model leaves from `.ci/config/pins.json`, the Hugging Face tree and expand APIs, and only the GGUF header through range requests (`gguf_meta.py`, ported from the prototype zip's discovery script); it writes the catalog, re-hosts each weight under `ai/objects/<sha256>` after a sha256 check, copies each LICENSE, takes a manifest and pointer signed offline (OP9), verifies the signature before upload and refuses an unsigned one, and uploads objects, manifest and pointer in that order with the `models/` cache headers. `--dry-run` touches nothing, and `--verify-remote` reads the published channel back and verifies it as the CLI does. Red first: a test with a recorded header and a fake bucket asserts the upload order, the headers, a refusal when a weight's sha256 differs from its pin, and a refusal of an unsigned manifest.
  Depends on: PLAN-sma-foundation.md#357f9f0a. SF7 holds the model pins.
  Owns: .ci/rediacc_ci/ops/publish_ai_catalog.py, .ci/rediacc_ci/ops/gguf_meta.py, .ci/rediacc_ci/tests/test_ops_publish_ai_catalog.py
  Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_ops_publish_ai_catalog.py -q` rc 0
    (ticked) 2026-12-22T14:36:48Z by d778be9d: box judge tick: landed commit:758c2619925d; 12/12 clause(s) met; accept: 1 command(s) rc 0
- [x] OP5 [writer] The `local` preset (Design E): admitted only for origins on the server-admin allow-list of exact scheme, host and port (L2e; the install writes the AI services' own origin), resolved and pinned at connect, with an http or private-address base URL only for the `local` preset, refused by the container-mode executor at profile build and on every call, and offered by the account web form only when the server reports on-prem mode. Red first: a guard test where a `local` profile at `http://10.0.0.5:8080/v1` is refused under container mode and admitted under daemon mode, a test that a `local` profile naming an unlisted private address is refused in daemon mode, and a test that every other preset still refuses that URL. Lands together with PLAN-sma-byo-relay BR10 and BR12 as shared landing C. Coordinate: PLAN-console-ai-providers owns packages/shared/src/ai/**, and its one open box (AP-L1, #2a92e9a8) is a live run that edits no file, so the lead asks that plan's owner for a correction line releasing presets.ts and profile.ts (OP16); PLAN-console-ai-credits owns provider.ts, and the spawn waits on block_plan_concurrency for both.
  Depends on: OP16. OP16 releases the two shared files.
  Owns: packages/shared/src/ai/base-url.ts, packages/shared/src/ai/presets.ts, packages/shared/src/ai/profile.ts, packages/shared/src/ai/__tests__/base-url.test.ts, packages/shared/src/ai/__tests__/profile.test.ts, packages/cli/src/services/ai/provider.ts, private/account/web/src/components/console/ai-providers/**
  Accept: `(cd packages/shared && npx vitest run src/ai)` rc 0, `(cd packages/cli && npx vitest run src/services/ai/__tests__/provider.test.ts)` rc 0, `(cd private/account/web && npx vitest run src/components/console/ai-providers)` rc 0 and `npm run vm:check -- --changed` VERIFIED
    (ticked) 2026-12-24T06:32:13Z by d778be9d: landed commit:0dbc64a42b, commit:dc02762b0d and commit:d30523c216; vitest packages/shared src/ai rc=0, provider.test.ts rc=0, web ai-providers rc=0; VERIFIED vm:check receipts vmc-12222206-7b5d8b and vmc-12230006-bc1d1f contain the commits

### Phase Wave 2

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] OP6 [writer] The install `ai` step (Design A): the `--ai`, `--ai-slots`, `--ai-ctx` and `--ai-kv` flags, the `ai(choices)` prompt, `ai` in `INSTALL_STEPS` after `setup`, `ServerRecord.ai`, the `AI_*` box values written in `settings`, and English CLI strings. Red first: install tests where a machine-readable run with no GPU records `mode: off` with its reason, a 12 GB fake inventory records the 12 GB row, and a custom value that does not fit is refused naming the largest fit before any box change.
  Depends on: OP1, OP2, OP3.
  Owns: packages/cli/src/commands/server.ts, packages/cli/src/services/server/install.ts, packages/cli/src/services/server/install-options.ts, packages/cli/src/services/server/state.ts, packages/cli/src/services/server/types.ts, packages/cli/src/utils/server-prompts.ts, packages/cli/src/services/server/ai/install-step.ts, packages/cli/src/services/server/__tests__/install-ai.test.ts, packages/cli/src/i18n/locales/en/cli.json
  Accept: `(cd packages/cli && npx vitest run src/services/server)` rc 0 and `npm run check:ci-cli-contract` rc 0 after `npm run generate:cli-contract -w @rediacc/cli`
    (ticked) 2026-12-19T11:45:48Z by d778be9d: landed 1396939e84 (Plan-Box trailer clauses=all, on HEAD); accept rerun 2026-12-19 rc=0: `(cd packages/cli && npx vitest run src/services/server)` rc 0 and `npm run check:ci-cli-contract` rc 0 after `npm run generate:cli-contract -w @rediacc/cli`
- [x] OP7 [writer] The AI services in the elite template (Design D): the `ai` compose profile with the chat and embedding servers from the pinned image, explicit `--fit off` arguments from the `AI_*` values, the bearer key generated into the box secrets as a second lock, both servers on the compose network only (no Traefik route, no published port), and the Rediaccfile starting the profile only when `AI_MODE` is not `off`; the template-guard sums cover the new files. Red first: a template test that renders the compose with `AI_MODE=off` (no AI service) and with the 12 GB values (the exact `-c 131072 --parallel 2` line), and a control that the rendered compose has no `traefik.` label and no `ports:` on either AI service.
  Depends on: PLAN-sma-foundation.md#357f9f0a. SF7 holds the image digest.
  Owns: packages/cli/templates/elite/**, packages/cli/src/services/server/__tests__/template-ai.test.ts
  Accept: `(cd packages/cli && npx vitest run src/services/server/__tests__/template-ai.test.ts)` rc 0 and `npm run check:ci-unverified-downloads` rc 0
    (ticked) 2026-12-24T06:31:00Z by d778be9d: landed commit:0c88082d2c; vitest template-ai.test.ts rc=0; check:ci-unverified-downloads rc=0
- [x] OP8 [writer] All-tier bundles (Design F, R33): `ai/` by default with every tier's base quant, the embedding model, the image tar, the catalog and `licenses/`; `--ai-model`, `--ai-for-vram` and `--no-ai`; streaming sha256 with resume from the data bucket; the builder verifying the signed catalog (OP3) and each object's sha256 against it before copying, aborting on an unsigned or mismatching object; `verifyBundle` covering every `ai/` file; the offline path loading the image and copying only the chosen GGUF. Red first: bundle tests where a default build lists every fixture tier, `--ai-for-vram 12` lists one, a changed GGUF byte fails verification, an offline install with a 12 GB fake inventory copies only the 12B file, and a bundle built from a tampered mirror fails.
  Depends on: OP3, PLAN-sma-foundation.md#357f9f0a. SF7 holds the pins the catalog lists.
  Owns: packages/cli/src/services/server/bundle/build.ts, packages/cli/src/services/server/bundle/manifest.ts, packages/cli/src/services/server/bundle/verify.ts, packages/cli/src/services/server/bundle/offline.ts, packages/cli/src/services/server/bundle/ai.ts, packages/cli/src/services/server/__tests__/bundle-ai.test.ts
  Accept: `(cd packages/cli && npx vitest run src/services/server/__tests__/bundle-ai.test.ts)` rc 0
    (ticked) 2026-12-31T11:48:11Z by d778be9d: landed commit:1cb15feb35; vitest src/services/server 381 passed, each rc=0 on 2026-12-31 at b888fd233f; signed catalog, sums of each object, resume, the flags and the red-first cases exist
- [ ] OP9 [operator] The AI catalog key and the first publish (L2d): the operator mints the key offline, signs the first manifest and pointer on that machine with modelsign, and hands the signed files to OP4's upload step; the public half goes in catalog-keys.ts with an `alg` field. No CI job or Bitwarden profile holds the private half. Operator-only: the offline key.
  Depends on: OP3, OP4.
  Local-route: deploy-bench -- the upload runs from this checkout with the public-data profile only; no GitHub workflow is involved
  Owns: packages/cli/src/services/server/ai/catalog-keys.ts. Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile public-data -- env PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_ai_catalog --signed-dir <dir> --channel stable` rc 0, then `PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_ai_catalog --verify-remote --channel stable` rc 0
- [ ] OP10 [operator] Licence sign-off (D-21): the operator reads each LICENSE file the catalog ships (Gemma 4, the embedding model, llama.cpp and the CUDA runtime inside the image) and confirms redistribution; the confirmation minute is recorded in the catalog's licence block. Operator-only: legal sign-off.
  Depends on: none.
  Owns: none -- an operator answer recorded by OP9's next publish. Accept: an `ASKED:<minute>Z` per licence recorded in the tick and present in the stable catalog's licence blocks.

### Phase Wave 3

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] OP11 [writer] Fit check and load test: before `up`, `llama-fit-params` with the same `-c` and `-np` inside the pinned image must report no changes, else the step steps down one notch (slots, then context, then model) and retries once; if the image lacks the binary the step says so and relies on the load test. After `up`, a load test reads `GET /props`, sends S concurrent requests of about 4k tokens, reads nvidia-smi and records measured MiB and tokens per second; out of memory or a margin below M steps down once and is recorded; one request beyond the slot count gets the coded busy answer with a retry hint, not a hang. Red first: tests with a fake fit output that asks for changes and a fake out-of-memory load test, each producing exactly one step down, and a load-test control where request S+1 is answered busy.
  Depends on: OP6, OP7.
  Owns: packages/cli/src/services/server/ai/fit.ts, packages/cli/src/services/server/ai/load-test.ts, packages/cli/src/services/server/ai/__tests__/fit.test.ts, packages/cli/src/services/server/ai/__tests__/load-test.test.ts, packages/cli/src/services/server/install.ts, packages/cli/src/services/server/install-options.ts
  Accept: `(cd packages/cli && npx vitest run src/services/server/ai)` rc 0
- [ ] OP12 [writer] `rdc server ai status|configure` and the upgrade rule (Design G). Red first: tests where `configure --slots 8` on a 12 GB record is refused naming the largest fit, `configure --auto` after a fake GPU swap writes the new row and restarts only the AI services, and `upgrade` keeps manual values and re-runs auto only on a uuid or catalog change.
  Depends on: OP6, OP11.
  Owns: packages/cli/src/commands/server-ai.ts, packages/cli/src/commands/server.ts, packages/cli/src/services/server/ai/configure.ts, packages/cli/src/services/server/verbs.ts, packages/cli/src/services/server/ai/__tests__/configure.test.ts, packages/cli/src/i18n/locales/en/cli.json
  Accept: `(cd packages/cli && npx vitest run src/services/server/ai src/commands/__tests__/server-command.test.ts)` rc 0 and `npm run check:ci-cli-contract` rc 0 after `npm run generate:cli-contract -w @rediacc/cli`
- [ ] OP13 [writer] The bundle's index slot (D-21): `rdc server bundle` copies the search index built for its own CLI version, and `verifyBundle` refuses an index whose version differs; an online install fetches the matching index. Coordinate: the index format and its build belong to the program's chat-loop plan; this box starts once that plan's index box has landed. Red first: a verify test with an index for another CLI version refused.
  Depends on: OP8, PLAN-sma-chat-loop.md#58a9e320. CL5 builds the index.
  Owns: packages/cli/src/services/server/bundle/index-slot.ts, packages/cli/src/services/server/__tests__/bundle-index.test.ts
  Accept: `(cd packages/cli && npx vitest run src/services/server/__tests__/bundle-index.test.ts)` rc 0

### Phase Wave 4

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] OP15 [writer] The twelve locales of this plan's new CLI keys through the naturalization pipeline (docs/i18n/CONVENTIONS.md), in this plan's PR (L1 b): stable strings, not tuning surfaces (R7), and R2 forbids merging them half-translated. The two docs pages are written by PLAN-sma-content-translation CT18 and translated by its wave CT11 (L1 c).
    (corrected 2026-12-25, lead d778be9d) Superseded: rdc is English only since dece30a325, so there is nothing to translate here. The two docs pages stay with CT18 and CT11 of PLAN-sma-content-translation.md.
  (corrected 2026-12-06, review round 3, blocker 5) OP14, the English on-prem docs pages, moved to PLAN-sma-content-translation.md as CT18, ahead of the translation wave CT11 that translates them; no box of this plan depended on OP14. The lead repoints any reference to CT18's signature once that box exists.
  Depends on: OP6, OP12.
  Owns: packages/cli/src/i18n/locales/*/cli.json
  Accept: the retired i18n aggregate check rc 0
    (ticked) 2026-12-25T10:23:41Z by d778be9d: closed as superseded: rdc is English only since commit:dece30a325

- [x] OP16 [lead] Coordinate: one worklist item for the owner of PLAN-post-quantum.md to list the AI catalog signature among its ML-DSA-65 sites (S6), with the catalog's `alg` field as the cutover point, and one for the owner of PLAN-console-ai-providers.md to add a correction line releasing packages/shared/src/ai/presets.ts and profile.ts to shared landing C.
  Depends on: none.
  Owns: none -- worklist items only. Accept: both item ids in the tick evidence.
    (ticked) 2026-12-19T13:50:35Z by d778be9d: Items #<post-quantum item> and #<ai-providers item>, both ticked with commit:82cc44cc39; the correction lines stand at agent/plans/PLAN-post-quantum.md:110 under PQ2 (the AI catalog signature is an ML-DSA-65 site, the catalog's `alg` field is the cutover point) and agent/plans/PLAN-console-ai-providers.md:73 under AP1 (presets.ts and profile.ts released to shared landing C). Items filed: #e16cccc3, #06278e2d.

### Phase Live

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] OP-L1 [live] The GPU install on the development machine's RTX 3060: `rdc server install --ai auto` to a scratch domain on that machine records Gemma 4 12B QAT Q4_0 at 2 x 64k, the fit check reports no changes, the load test passes, `rdc server ai status` prints the measured numbers, and `rdc server ai configure --slots 8` is refused naming 2. The run takes the GPU lock of PLAN-sma-gpu-check GC5 (#3626c3ae) for its duration.
  Depends on: OP9, OP11, OP12, PLAN-sma-gpu-check.md#3626c3ae. GC5 holds the GPU lock.
  Local-route: hostinger -- run from this checkout against the locally configured GPU machine; hostinger itself has no GPU and is not touched
  Owns: none -- runs only. Accept: the install rc 0 and `rdc server ai status <domain> -o json` rc 0 with `model`, `slots: 2`, `ctx: 65536` and a measured block, recorded in the tick.
- [ ] OP-L2 [live] The air-gapped path on ops VM .12, after PLAN-enterprise-tenants.md CL4 (#92d4fea4): an online `rdc server bundle` lists every tier under `ai/`, the offline install on the VM (no GPU) verifies the bundle, prints "no GPU for AI" and finishes with `mode: off`, and a GGUF byte changed after bundling is refused.
  Depends on: OP8, PLAN-enterprise-tenants.md#92d4fea4. CL4 proves the plain air-gapped install.
  Local-route: vm-check -- the ops fleet VM .12 runs the offline install from this checkout's CLI
  Owns: none -- runs only. Accept: the bundle and install commands rc 0 and the tampered-bundle install rc 1, each recorded in the tick.
- [x] LP-bench [live] Deploy the branch's account Worker to the eu bench and record the CLI receipt for the install, bundle and `server ai` verbs and the local profile.
  Depends on: OP5, OP6, OP8, OP12.
  Accept: live-proof bench cli-bench
    (ticked) 2026-12-07T03:37:00Z by d778be9d: tick-proven: live-proof lp-2b5f02938c49 bench cli-bench rc=0 v=cli:f2d22e346b9f825e76b0b1607c325601aa3193f0
- [x] LP-hostinger [live] Fresh hostinger receipt through `--config eu-bench` for the inventory v2 fields after `rdc machine setup` with this branch's renet.
  Depends on: OP1.
  Accept: live-proof hostinger renet-live
    (reopened 2026-12-14: an open dependency was skipped by the tick dep check, fixed in lease 1688; was ticked) 2026-12-14T20:46:24Z by d778be9d: live-proof lp-9d7d00ef255f VERIFIED hostinger renet-live rc=0 at proof snapshot 11a6d53ec83f
    (ticked) 2026-12-14T22:49:07Z by d778be9d: tick-proven: live-proof lp-e0409b2a7b10 hostinger renet-live rc=0 v=renet@sha256:25d963cac0ef76c7c7879a85520b30cf5516b2fcc46c4edd3d098ff78843b7b0

## Risks

- The overhead O is calibrated only on 12B and the RTX 3060; the 26B and 31B values are estimates, so the load test is mandatory and the larger rows ship as "not verified" (D-18).
- Desktop GPUs lose VRAM to the display, so the step reads live free memory and never the recorded inventory.
- llama.cpp cache semantics change between builds; the catalog's `llama_cpp_min_build` and the image digest move together through the pins.
- An all-tier bundle is tens of GB on removable media; `SHA256SUMS` catches a partial copy, and the CLI's resume covers the download, not the customer's copy.
- `--fit off` makes a misfit fail at start; the fit check and the step-down exist so that failure happens at install time, not at the first chat.
- The AI servers have no route off the compose network; a remote client would be a separate, ruled feature.
- OP5 edits files two other plans own; it waits for their writers rather than racing them.
