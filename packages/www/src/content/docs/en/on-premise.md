---
title: "On-Premise Installation"
description: "Install the Rediacc account server on a machine under the operator's control with one command, and keep it updated."
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: en
proofs:
  - id: onprem-mcp-mount
    ref: private/account/src/routes/on-premise-index.ts#createOnPremiseRoutes
    hash: 88d81d2681f9
  - id: onprem-webauthn
    ref: private/account/src/entry/on-premise-env.ts#resolveOnPremiseWebauthn
    hash: '4ed0cd199a6f'
  - id: mcp-rate-calls
    ref: packages/shared/src/mcp-host/rate.ts#RATE_CALLS_PER_MINUTE
    hash: e5e6dafa2aa4
  - id: mcp-rate-concurrent
    ref: packages/shared/src/mcp-host/rate.ts#RATE_MAX_CONCURRENT
    hash: 804757e4e369
  - id: org-executor-resolver
    ref: private/account/src/services/org-executor-resolver.service.ts#OrgExecutorResolver
    hash: da619a02fa35
  - id: loopback-host
    ref: private/account/src/services/org-executor-resolver.service.ts#isLoopbackHost
    hash: eea4048eed87
---

# On-Premise Installation

Rediacc can run the account server, web portal and CLI distribution on infrastructure the customer controls. `rdc server install` handles the whole job on a machine reachable over SSH: machine checks, Rediacc agent setup, DNS, TLS, key generation, licensing, startup and the owner account. A registered account is required (`rdc auth login`). The server then manages its own licenses within the plan's limits.

Every value has a flag. On a terminal, a missing value is asked for. With `--yes`, nothing is asked and a missing value is refused. Each step is recorded, so a rerun skips what is done.

## Install

The machine must already exist: a server in a data center or a device on the LAN. Cloud VMs are created first with `rdc machine provision`.

1. Install onto a configured machine, or register a new one by address:

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` and `--name` set the SSH port and the registered machine name.

2. Create the DNS records the install prints. It lists the A and AAAA records for the server domain and its backup store domain (`--store-domain`) and waits until both resolve. No record is written to a zone. `--no-dns-wait` prints them and continues, which suits a LAN name.

3. Choose a TLS method with `--tls`:

   | Method | Needs |
   |---|---|
   | `letsencrypt` | Port 443 reachable from the internet. Let's Encrypt gets the address in `--cert-email`, but sends no expiry notices. |
   | `cloudflare` | `--cf-token`, for the DNS-01 challenge |
   | `byo` | `--tls-cert` and `--tls-key` for a PEM certificate covering both domains. `--tls-ca` names the CA used by the health check. |

4. Save the recovery bundle. On a terminal the install ends by printing it once: the signing keys and object-store credentials. It is never logged and never part of `--output json`. Write it again at any time:

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` writes the file with owner-only permissions. Without it, the bundle goes to stdout. `--bws-project <id>` also copies the keys to a Bitwarden Secrets Manager project. Without it, keys leave the machine only in the recovery bundle.

The server image defaults to `ghcr.io/rediacc/server:latest`. `--image` selects another reference, `--image-file` ships a `docker save` tar, and `--local-image` saves the `--image` from the local Docker and ships it. The last two avoid registry access from the machine.

## Check status

```bash
rdc server status accounts.example.com
```

Status shows health, tier, certificate and image. `--machine` and `--repo` name the target when the device has no install record for the domain.

## Passkeys and config storage

<!-- proof: onprem-webauthn -->

[Config storage](/en/docs/config-storage) needs passkeys, and a browser ties a passkey to the domain of the portal. The server takes both values from its public address, so an install with `--domain` needs no extra setting. Two variables in the server's `secrets.env` override them:

| Variable | Value |
|---|---|
| `WEBAUTHN_ORIGIN` | The address people open the portal at, for example `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | The domain passkeys are tied to: the host of that address or a parent domain of it |

The server does not start with an override that cannot work, and the log names the value to correct. At an IP address or over plain HTTP, browsers offer no passkeys. The server then runs without config storage and logs why.

Changing the domain later makes existing passkeys unusable. Members sign in to config storage again with their recovery kit and add a new passkey.

## Update

| Component | Command |
|---|---|
| CLI | `rdc update` |
| The Rediacc agent on the machine | `rdc machine setup <machine>` |
| Server image and template | `rdc server upgrade <domain>` |

`rdc server upgrade` forks the repository as a rollback point, places the new image, reapplies the template when the built-in one is newer, and restarts. It accepts `--image`, `--image-file` and `--local-image` like the install.

## Remote MCP endpoint

<!-- proof: onprem-mcp-mount, mcp-rate-calls, mcp-rate-concurrent, org-executor-resolver, loopback-host -->

The server also hosts the [remote MCP endpoint](/en/docs/ai-agents-mcp-remote) under `/mcp`, so an agent connects to `/mcp/g/<grantId>` on the server's own domain instead of a `mcp.<region>.rediacc.cloud` address. The same handler runs here as in the cloud, over the server's own database, with the same limits of 60 calls per minute and 5 calls in flight per grant.

Tool calls run on a daemon the organization controls, started with `rdc serve --mode daemon` and `REDIACC_TOKEN` set to a token with the `proxy:exec` and `audit:write` scopes, made by an owner or admin (see [Proxy & Executor](/en/docs/proxy-and-executor)). The server reaches it through its `EXECUTOR_URL` setting, or through an executor URL stored on the organization when an install serves several. The URL must be HTTPS, or HTTP to a loopback address only, and a stored CA certificate pins the daemon's certificate. An organization with no usable daemon gets `EXECUTOR_NOT_MAPPED` or `EXECUTOR_ENDPOINT_REFUSED` instead of another organization's daemon. A license a command needs is issued in the name of the person who called it.

Differences from the cloud:

- No Cloudflare sits in the path. The secrets the cloud keeps as Worker secrets are environment variables or config on the server host, so access to that host replaces the Worker-secret boundary.
- The two request-signing keys are random per process. A sign-in or confirmation in flight during a restart is asked for again.
- OAuth clients that register through a metadata document need the server to fetch it, so a host without internet access cannot register them. The agent bearer token still works.

## Related

- [On-premise licensing](/en/docs/on-premise-licensing): delegation certificates and renewal
- [On-premise offline and CLI](/en/docs/on-premise-offline): air-gapped installs and the CLI from the server
- [License Chain & Delegation](/en/docs/license-chain)
- [Release Channels](/en/docs/release-channels)
