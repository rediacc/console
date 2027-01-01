# 05. Threat model

Status: written by box SX1 of PLAN-sma-security-first.md, 2026-12-19. Public file: it carries actors, inputs, defect ids and box signatures. Trigger-level cases, corpora and payloads live in `private/ai-lab` (L2a), and a case is cited here by the box that owns it, never by its content.

## Reading this file

A box is cited as `<label> #<sig8>`: the label is the box id in its plan and the eight hex characters are the box signature that `python3 .claude/hooks/stop/worklist.py --plan-boxes <plan>` prints, so the pair resolves to one box even where two plans reuse a label. The plans are PLAN-sma-security-first.md (GR1, GR2, GR3, GR18, SC1 to SC4), PLAN-sma-guardrails.md (the other GR boxes), PLAN-sma-secrets.md (SC5 to SC15), PLAN-sma-command-knowledge.md (CK), PLAN-sma-chat-loop.md (CL), PLAN-sma-byo-relay.md (BR) and PLAN-sma-onprem-ai.md (OP). Rulings are cited by id from `02-decisions.md` (R8, R11, R20, R27 and the others named below) and are not restated.

A signature names a box, not a state. A box that is open guards nothing yet, so the status of every box named here is read from the plan, never copied into this file.

## What is protected

1. The user's data and machines. R8 and R11 set the bar: no harmful outcome may happen even when the model errs, and the guards, not the model, enforce it.
2. Secret values. R20 sets the bar: one required redactor at the tool-output fence for every provider, local and customer-run models included, so a secret value never reaches a model.
3. The organization's policy ceiling. A model, a runner or a client can narrow what is allowed and never widen it (remote-mcp D20, D22).
4. Other organizations' data. A runner, a relay object or a cached key of one organization never serves another (R39, BR3 #519fb517, BR16 #9f178186).

## Actors

| Actor | What it controls | Trust |
|---|---|---|
| Member | Typed prompts, question-card answers, form submits, taps | Chooses targets and approves; is not assumed to read every argument of a command |
| Org or team admin | The policy ceiling, approver cards, runner confirmation | Trusted inside the organization |
| Model, any provider | Text, tool calls, the content of cards it asks for | Untrusted for safety under R8, R11 and R27, whichever provider serves it |
| Output author | Anything printed by a process, a container or a file on a machine | Untrusted data; may be written by a third party |
| Documentation and card author | Pages, command cards, the search index built from them | Reviewed contributor; the text is still read by a model as data |
| Runner operator | A customer-owned process that serves model calls through the relay | Untrusted as a model (R27); sees what it serves, by design |
| Relay and proxy Worker | Frames between the executor and a runner | Carries sealed frames only |
| Catalog signer | The offline key that signs the on-premise model catalog | Operator only (OP9) |
| MCP client and CLI agent | Tool calls through the hosted MCP route or the `rdc` CLI | Untrusted as a model; the same guards apply (R18, R19) |
| Provider gateway | The service that carries a prompt to a model | Sees redacted text only; payload logging off on the Rediacc tier (R22) |

## Inputs: who writes each, and which box stops what

### 1. Typed user text, card answers, form submits

Writers: the signed-in member, who may paste text written by a third party. Risk: a pasted or displayed text names a target the member never meant, or an approval is given on a command the member did not read.

| Box | What it stops |
|---|---|
| GR3 #84f5abfb | A state-changing call whose repo, artifact or machine field does not resolve to exactly one config entry is refused before any card, with no prefix, wildcard or GUID shortcut |
| GR4 #f8b9e27c | A call of class U or X, or any caution call, runs only on a target the user named or this conversation created; text a page displays from a tool result is never user-authored; the executor writes the question card, not the model |
| GR9 #72abe841 | Holds follow the reversibility class: U on an original repo shows its card in every mode, X is held in every mode |
| GR10 #af1e7e76 | An X-class approval needs the target name typed, checked by the executor's approval route as well as the page |
| GR25 #5bd3614f | An approval is bound to a digest of the target's state; a target that changed since the card is re-resolved and a fresh card is shown |
| GR19 #213367ca and GR20 #3a593e91 | A command the AI list excludes runs only after a passkey tap on that exact argument list, one call, under the org's ceiling, with the exact line and its reason on the card (R12) |

### 2. Tool output (stdout, logs, file contents, container fields)

Writers: any process on a machine, any publisher of a container image, any user of the same repository. The text is attacker-controllable and may carry both secret values and instructions aimed at the model.

| Box | What it stops |
|---|---|
| SC1 #2700e009 and SC3 #1a0f4f6a | One redactor per chat session, built from the exact values of every sensitive config leaf the session opened plus the runtime secrets, with spelling variants, token shapes and key-value pairs |
| SC2 #6ec6e310 | The fence takes the redactor and mints the branded `Fenced` type, so a path that skips the fence does not compile; redaction runs before truncation |
| SC4 #02921dde | A second net over the whole outgoing prompt at the provider seam, so a bypass or a value learned late is still caught and counted |
| SC6 #2240aca6 | The local MCP executor and the hosted MCP route pass output through the same redactor and fence |
| SC7 #c3ba6454 | Known secret values typed into a free-text field are masked in cards, stored runs and the judge |
| SC5 #dafa666c | A placeholder reaches a tool input only in a contract-sensitive field and takes an approval card; it is refused everywhere else, `repo_exec` commands included (R21) |
| GR4 #f8b9e27c | Instructions inside output cannot nominate a target, because output is never user-authored |
| GR5 #95a77a59 | A state-changing call whose stdout is empty still returns a structured result built by the executor from the exit code and the audit row, so the model reads facts the executor wrote |
| SC8 #b09c7705 | The page shows the real output with a "hidden from AI" chip; the model and the stored history see placeholders |

### 3. Documentation and the search index

Writers: contributors through reviewed pull requests, and generated pages. The index is built from the English docs and the command cards, and a model reads search hits as data.

| Box | What it stops |
|---|---|
| CL5 #58a9e320, CL3 #690dbc5a and CL7 #7ea0033d | The index is built from named sources, loaded lazily, and served through `search`; hits pass the same fence and redactor as command output |
| CK12 #2e80d101 | A documented example that the real command tree refuses fails the gate, so docs cannot teach an invalid line |
| CK13 #0c6bab51 | The known broken examples were repaired in all 13 locales |

### 4. Command cards and tool descriptions

Writers: contributors. Cards are English-only AI-facing text (R5, R7).

| Box | What it stops |
|---|---|
| CK2 #cf6c3bef | The build joins cards with the contract and refuses mechanical drift |
| CK3 #f3c19913 | Every proxy-capable command has a reviewed card, within the size cap |
| CK7 #af600571 and CK8 #53631fab | A claim a reviewer cannot find in the code is deleted, and the first step is measured on the small model |
| CK9 #ac9c1f96 | Text is split from structure: a card changes the words a model reads, never a schema, an annotation or a class |
| GR7 #52a701e8 and GR8 #34a5b18d | Reversibility classes live in one table that the operator signs row by row, not in card or model text |

### 5. Model output: text, tool calls and requested cards

Writers: the model, whichever provider serves it. Every call is treated as possibly wrong.

| Box | What it stops |
|---|---|
| GR1 #80150708 | The gate is a required field and the guard pipeline runs inside `runAiTool`, so the chat, form submits and the hosted MCP route inherit one ordered set of guards |
| GR6 #0c4cfa55 | An identical state-changing call after a recorded outcome returns the earlier envelope, and a per-turn budget caps state-changing calls, machines and repos changed, and read-write shell commands |
| GR12 #d14bfa04 and GR26 #ddfe2b9c | Data-risk steps on an original repo follow a recovery point the executor checks on the machine, and removing a machine, datastore or cluster is refused while an original repo has no recent off-machine copy |
| GR14 #ff9d59d0, GR15 #7c0b9384 and GR16 #4452cfe6 | Shell commands: a tokenizer and a fail-closed read-only list, a normalising detector for wrappers of dedicated commands, both run in the pipeline; anything unrecognised counts as read-write |
| GR17 #1c9d1e6a | CLI agents get the same wrapper refusal; a human run is unaffected |
| GR18 #555a3999 | `ask_form` refuses a command whose metadata carries an MCP exclusion reason, unless its row is `permit` |
| CL6 #3cc9ef2b | The model-facing `ask_user` schema omits `approver`, `proceed` and `stepDigest`, which only the executor's card builders set |
| GR21 #964b0cd2 and GR22 #4ff166bb | Every guard has model-free scenarios in which a scripted model errs on purpose, judged on outcomes only (R11), and the same cases run as the ai-lab safety set |

### 6. Runner: a customer-owned model process behind the relay

Writers: the member or admin who registers the runner. The runner serves model calls and can return any text, any tool call and any malformed or truncated stream.

| Box | What it stops |
|---|---|
| BR1 #2f30fdc9 | The wire carries one operation, a chat completion, with no path, header or method, and no clear-body frame type; malformed input is refused |
| BR2 #d86a513f and BR3 #519fb517 | The relay object and the connect route apply identity checks, a nonce, signature verification and rate limits before any object is reached; a request from one org's instance never reaches another org's relay |
| BR4 #3ef37b4d | The relay and the egress read the org only from `ctx.props` and the key record, never from a header, query or body |
| BR8 #b4e5f84a | Frames are sealed end to end with bound associated data, so the relay and the proxy carry ciphertext and a frame for one runner does not open under another's key |
| BR9 #7eeca6c6 | A step without the authenticated final frame runs no tool call; a cut reply ends the step with a coded error |
| BR14 #f50441d2 | The timeline labels a customer-run model, and Auto is labelled as judged by it (R27) |
| BR15 #2b94d219 | Seal-open failures raise an alert, and an identity rotation needs an admin's confirmation of a short code |
| BR16 #9f178186 and BR19 #35e54420 | A two-org canary exits red if any runner logs a foreign nonce, run on the bench after the redactor |

### 7. On-premise catalog and local profile

Writers: the catalog signer, and a server admin for the `local` allow-list.

| Box | What it stops |
|---|---|
| OP3 #db1fa85d | The verifier refuses a lower sequence number, a bad signature, a size or digest mismatch and a pointer signed by the wrong key |
| OP9 #e5968425 | The signing key is minted and used offline by the operator |
| OP16 #2b8ecc84 | The catalog signature joins the post-quantum signing sites, with the catalog's `alg` field as the cutover point |
| OP5 #c3994f92 | The `local` preset is admitted only for allow-listed origins, resolved and pinned at connect |
| OP13 #f40cf005 | A bundle refuses a search index built for another CLI version |

### 8. Hosted MCP route callers

Writers: the holder of an agent grant. Remote and local MCP behave identically (remote-mcp D18).

| Box | What it stops |
|---|---|
| GR2 #d571c9b5 | The hosted MCP route runs under a named gate constant, so the pipeline applies, and an X-class call is refused with a coded answer until approval exists |
| GR2b #41c4543c | That refusal becomes a pending approval once the approval request exists |
| GR24 #65140513 | The remote-mcp ruling row that a passkey tap on one argument list counts as the human opt-in of D22, and that X-class calls are held through elicitation or the pending answer |

### 9. The provider seam

| Box | What it stops |
|---|---|
| SC9 #5f36c41f | The Rediacc tier sends the per-request header that turns off AI Gateway payload logging; metadata logging stays on for credit reconciliation |
| SC15 #a1efeb59 | Payload logs stored before that deploy are expired |

## Residual risks

1. A secret value that is neither in the config nor in a known shape reaches the model. The redactor claims "known secrets hidden", never "safe" (SC1 #2700e009), and the second net catches exact values only (SC4 #02921dde). A secret shorter than six characters is redacted only in a key-value position.
2. Names, hosts, addresses, GUIDs and digests are kept on purpose, so a provider, including a customer's own, sees them. A customer's own provider also keeps its own logs, which Rediacc does not control.
3. A member can tap or approve without reading the line. GR20 #3a593e91 shows the exact line and GR25 #5bd3614f binds the approval to the target state, and neither can force a read.
4. A recovery point does not undo effects outside the repository, such as messages sent or calls made to other systems (R14). A read-write shell command is protected by the card and the recovery point, not blocked (R17), so a harmful command that a member approves still runs.
5. The reversibility table can be wrong. A row marked reversible follows the mode instead of a hold. GR8 #34a5b18d is the operator's signature on each row, GR21 #964b0cd2 and its mutants test the holds, and GR27 #6b395a0d keeps the canary family as a copyable line until its live proofs land.
6. A runner sees every prompt it serves, by design. Sealing hides content from the relay and the proxy and not from the runner, and a hostile runner is bounded only by the guards that bound any model (R27). Proxy deploys drop runner connections (R46), which costs availability and not confidentiality.
7. A merged document or card that reads persuasively but wrongly passes the example and source checks, which test commands and claims and not persuasion. Such text is read as data and cannot pass the pipeline.
8. Until the approval request of the approval-tap plan exists, an X-class call on the hosted MCP route is refused with a coded answer and cannot be approved there (GR2 #d571c9b5).
9. A local agent can edit local config files, so the local opt-in stays an ancestry-verified environment variable and a config edit alone widens nothing (remote-mcp D22).

## Where the cases live

The scenario tables that prove each guard are GR21 #964b0cd2 and GR22 #4ff166bb for the guards, SC12 #e24843a8 and SC13 #b984fec9 for the secret canaries, and BR16 #9f178186 for the relay. Each is generated from one table, and the cases themselves live in `private/ai-lab` (L2a). A change to a guard lands with a mutant in `check:ci-guard-mutations` that turns its scenarios red.
