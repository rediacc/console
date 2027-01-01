# Executor certificate signer

An Enterprise company runs its own executor, the `proxy-<c>` Worker and its containers. The executor signs every console session offer with the company's own Ed25519 key, and no client pins that key.
Each region's signer holds an executor-certificate root instead, whose public half every client pins, and certifies the company key for that company's own hosts.
A browser or the CLI seals a config key to a company executor only after the certificate verifies under the pinned root, names the host it talks to, and is unexpired, and the offer's signature verifies under the certified key.

Shared, bench and local executors are outside this document: each signs with a key pinned for its target (`packages/shared/src/config-crypto/executor-identity-keys.ts`).

## Parts

| Part | Where | Holds |
|---|---|---|
| Regional signer | `workers/signer`, one Worker per region (`signer-eu`, `signer-us`, `signer-asia`) and per bench region (`signer-bench-<r>`) | the region's root, as the Worker secret `EXECUTOR_CERT_ROOT` |
| Certificate rules | `private/account/src/services/executor-cert.service.ts` | the signer's scope checks and the account side's cache |
| Certificate format | `packages/shared/src/config-crypto/executor-cert.ts` | signing, verification, the header encoding |
| Pinned roots | `EXECUTOR_CERT_ROOTS` in `executor-identity-keys.ts` | one public key per region, target class `company` |
| Company account Worker | `account-<c>` | the executor's public half, `EXECUTOR_PUBLIC_KEY`, and a `LICENSE_SIGNER` binding to its region's signer |
| Company executor | `proxy-<c>` and `rdc serve --mode container` | the company's private key, `EXECUTOR_IDENTITY_KEY`, target `company` |
| Onboarding | `.ci/rediacc_ci/enterprise/secrets.py` `rotate_executor_key` | draws and stores the company key |

## Root custody

Each region has one root per environment: `EXECUTOR_CERT_ROOT_EU`, `_US`, `_ASIA` and `EXECUTOR_CERT_ROOT_BENCH_EU`, `_BENCH_US`, `_BENCH_ASIA`, each a base64 PKCS8 Ed25519 key in the Bitwarden store.
`rediacc_ci.deploy.deploy_signer` reads the target's name through the `deploy-signer` profile and pushes the value as `EXECUTOR_CERT_ROOT` on the stdin of `wrangler secret bulk`, beside the licence key pair. The value is never on argv, in the rendered config, in the deploy record or in printed output.
The deploy verifies that the Worker's secret list names the root. A deploy with the name unbound pushes none and keeps the root the Worker already holds.

The signer loads the root only when it matches a pinned public key, so a signer handed an unpinned or mistyped root signs nothing and answers `SIGNER_UNAVAILABLE`.
A signer without a root refuses every certificate with `SIGNER_CERT_ROOT_UNSET`. A delegated (preview) signer has no control database and refuses every certificate.

A bench root and a production root of one region are separate keys. Company hosts share one domain whatever the environment, so a client cannot tell a bench company host from a production one, and a bench root that certifies a host is trusted on that host.
Bench roots are therefore held to the same custody as production roots.

## Company key

Onboarding's secrets step draws one Ed25519 key per company. Both halves are stored as one entry, `<id>_COMPANY_EXECUTOR_KEYPAIR`, in the enterprise Bitwarden project, so a crash cannot leave half a pair.
The private half goes to the company proxy as `EXECUTOR_IDENTITY_KEY`, which the proxy hands its containers as `REDIACC_EXECUTOR_IDENTITY_KEY`. The public half goes to the company account Worker as `EXECUTOR_PUBLIC_KEY` and is recorded in the step's onboarding detail.
Each half travels on the stdin of its own `wrangler secret bulk`, and no value reaches argv, a log line or an exception.
Every run of the secrets step draws a fresh key, so `enterprise reapply` rotates it whenever it converges the configs.

## Host binding

The company account Worker's `LICENSE_SIGNER` binding carries fixed props, rendered at deploy from `workers/account/enterprise.template.toml`:

```toml
props = { tier = "enterprise", companyId = "c<hex>", region = "eu", hosts = ["acme.rediacc.cloud", "acme-proxy.rediacc.cloud"] }
```

`hosts` lists every address the company serves: its account host and its proxy host (`configs.company_hosts`). `rediacc_ci.enterprise.configs` renders the list at generate, refuses a generated config whose list differs, and renders it again on every reapply, so the props follow the company's addresses on the next reapply.
The signer reads the caller's scope from these props alone, never from an argument, so a company Worker's code cannot ask for another company's hosts.

## Certification

`certifyExecutorKey(publicKeySpki)` is an RPC of the signer's `LicenseSigner` entrypoint. It certifies the key only when every check passes, and otherwise answers `{ ok: false, reason }`:

| Check | Refusal |
|---|---|
| The props name a caller | `SIGNER_CALLER_UNBOUND` |
| The caller is `enterprise` (not `shared`, not `preview`) | `SIGNER_TIER_FORBIDDEN` |
| `hosts` is a list of 1 to 16 distinct lowercase DNS names | `SIGNER_HOSTS_INVALID` |
| The caller's region is the signer's, and the root serves it (`eu` or `bench-eu` for an `eu` caller) | `SIGNER_WRONG_REGION` |
| The signer holds a root | `SIGNER_CERT_ROOT_UNSET` |
| The key is an Ed25519 SPKI | `SIGNER_KEY_INVALID` |
| The control database lists the company in this region | `SIGNER_UNKNOWN_COMPANY` |
| The company is not suspended or removed | `SIGNER_SUSPENDED` |

An admitted call returns the signed certificate. The signer writes nothing.

## Certificate format

```json
{
  "payload": "{\"v\":1,\"companyId\":\"c<hex>\",\"region\":\"eu\",\"hosts\":[\"acme.rediacc.cloud\",\"acme-proxy.rediacc.cloud\"],\"publicKeySpki\":\"MCow...\",\"issuedAt\":1800000000000,\"notAfter\":1802592000000}",
  "rootKeyId": "root-eu-1",
  "signature": "<base64 Ed25519>"
}
```

The signature covers `rediacc-executor-cert-v1`, a NUL byte, then `payload` exactly as sent, with its keys in that fixed order. `region` is the root's own region (`bench-eu` under a bench root).
`notAfter` is `issuedAt` plus 30 days. A verifier tolerates 5 minutes of clock skew.

## Session offers

The account Worker holds the certificate in memory. It asks its signer at the first session open, and asks again when fewer than 7 days remain or when `EXECUTOR_PUBLIC_KEY` names another key. A held certificate that does not verify under the pinned roots for that key is refused, and the session open answers 503 `CONSOLE_EXECUTION_UNAVAILABLE` with the signer's reason.
The account Worker sends the certificate on every session open as the header `x-rediacc-executor-cert`, base64 of its JSON.

The executor attaches the certificate to its signed offer only when it certifies the executor's own key under a pinned root and is unexpired. An open without a certificate is refused `EXECUTOR_IDENTITY_CERT_MISSING`, one for another key `EXECUTOR_CERT_WRONG_KEY`, an expired one `EXECUTOR_CERT_EXPIRED`.
A company offer carries `keyId: "company"` and the certificate beside its payload and signature.

## Client verification

`executorTargetForHost` maps the host the client talks to onto a target: a region domain to its region, a bench host to `bench-<r>`, a local host to `dev`, and any other DNS name to `company`. An IP address or an empty host has no target and is refused.
For `company`, `verifyExecutorSessionOffer` checks, in order:

1. The offer carries a certificate and `keyId` is `company` (`EXECUTOR_IDENTITY_CERT_MISSING`).
2. `rootKeyId` names a pinned root for `company` (`EXECUTOR_CERT_UNKNOWN_ROOT`).
3. The root's signature over the payload verifies (`EXECUTOR_CERT_BAD_SIGNATURE`).
4. The payload is well formed (`EXECUTOR_CERT_MALFORMED`) and names the root's region (`EXECUTOR_CERT_WRONG_REGION`).
5. The certified key is not revoked (`EXECUTOR_CERT_REVOKED`) and the certificate is unexpired (`EXECUTOR_CERT_EXPIRED`).
6. `hosts` names the host, lowercase and without a port (`EXECUTOR_CERT_WRONG_HOST`).
7. The offer's signature verifies under the certified key, and its session, org, target and expiry match (`EXECUTOR_IDENTITY_*`).

A certificate for company A presented on company B's host fails step 6. The verified offer reports the company id and region beside the key fingerprint.

## Rotating a root

1. Generate the region's new root and add its public half to `EXECUTOR_CERT_ROOTS` as `root-<region>-<n+1>` beside the old entry. Ship the web bundle and the CLI.
2. Replace the Bitwarden value `EXECUTOR_CERT_ROOT_<REGION>` and redeploy the region's signer. Certificates issued from then on name the new root.
3. Redeploy the region's company account Workers (the rings do it on the next release) so each drops the certificate it holds and asks for one under the new root.
4. Once every certificate under the old root has expired (30 days after step 3) and no client older than step 1 is served, remove the old entry.

A root known to be compromised is removed from `EXECUTOR_CERT_ROOTS` at step 1 instead of kept beside the new one. Every company executor in the region then needs a certificate under the new root before its sessions verify again, so steps 2 and 3 follow at once.

## Revoking one company key

1. Run `enterprise reapply` for the company: the secrets step draws a new key, the proxy receives it and the account Worker's next session open obtains a certificate for it.
2. Add the old key's SPKI (the onboarding detail records it) to `EXECUTOR_REVOKED_COMPANY_KEYS` in `executor-identity-keys.ts` and ship the web bundle and the CLI. Clients then refuse every certificate for that key whatever root signed it.
3. Remove the entry once 30 days have passed since its last certificate was issued.

## Residual exposure

- A compromised regional root certifies a key for any company host until the root is rotated out of the clients.
- A stolen company key with a valid certificate reaches only that company's hosts, until it is revoked in shipped clients or its certificate expires.
- The account Worker that serves the console page also chooses the certificate it hands over. It cannot obtain one for another company's hosts, and serving the page already lets it run script in the page.
