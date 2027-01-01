---
title: Remote MCP Server
description: "Connect claude.ai with nothing to install on the computer: the remote MCP server, its sign-in, what a grant allows, token lifetimes, regions and limits."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: en
---

To connect claude.ai or a similar AI app, create a grant in the portal, give the app the URL and sign in. There is nothing to install on the computer. The remote MCP server lets an agent reach one config without `rdc` installed on the agent's machine. Each agent connects to the URL of a grant, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. The grant names one config, an expiry and a scope: a read-only flag, a tool allowlist, and machine and repository name patterns. Tool calls run on the organization's executor. The executor that Rediacc hosts opens the machines and repositories of the grant with their secrets, and the SSH key and the settings of the config, in its working memory. It can keep them open between calls until the grant ends ([details](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Connect an agent

1. Create a grant for the config in the account portal and copy its URL.
2. Add the URL to the MCP client.
3. Sign in when the client asks (OAuth), or send the grant's agent bearer token.

Both credential forms identify the grant. The grant id in the URL only names it.

| Form | Use | Sent as |
|---|---|---|
| OAuth access token | Interactive clients such as claude.ai | `Authorization: Bearer <token>` |
| Agent bearer `rmcp_<grantId>.<secret>` | Headless agents | `Authorization: Bearer` or `x-api-key` |

A credential in the query string is refused with 400. An OAuth token that is missing, expired or issued for another grant gets 401 with a `WWW-Authenticate` header that points to the grant's protected-resource document, so the client refreshes or signs in again. An unknown grant, a wrong secret and a bearer for another grant all get one bare 401.

## OAuth

The server is an OAuth 2.1 authorization server with PKCE (S256 only). Clients register through a Client ID Metadata Document or dynamic client registration. Discovery starts at `/.well-known/oauth-authorization-server` and, per grant, `/.well-known/oauth-protected-resource/g/<grantId>`.

The client sends `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Authorization completes only for the grant that the resource names, and a token works only at that grant's URL.

| Token | Lifetime |
|---|---|
| Access token | The shorter of 1 hour and the time left on the grant |
| Refresh token | The shorter of 30 days and the time left on the grant |

A token never outlives its grant. Refresh tokens rotate, and presenting one twice revokes the grant's OAuth session.

## Scope

A grant serves the one config it names. A tool call that names another config is refused with `REDIACC_GRANT_SCOPE` before anything runs. A user with several configs authorizes one grant per config. A tool outside the allowlist, or a write tool under a read-only grant, is absent from the tool list and refused when called.

An agent that may work on originals still needs a yes for each change. It shows the person who made the grant a link and a code, and they approve the exact command with their passkey. Changes to copies need no yes.

Deleting an original takes more. A person can tick, when they make the grant, that the agent may ask them for one. Each time they then see a page of its own, confirm with their passkey and type the name of the app. When it is deleted, the app stops at once, and the machine keeps its disk for at least seven days. Until then `rdc repo undelete` brings it back and `rdc repo up` starts it; the page of its machine in the portal lists it under "Deleted". After that, only a backup can bring it back, if there is one. A grant without that tick never deletes an original, and an organization can forbid it for all its members. On a self-hosted server this tick is not there, and no connected agent deletes an original.

## Regions

A grant id starts with its region, such as `eu_`. A request for the grant on another region's server is answered with 421 and the right URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Expired grants and limits

A grant that expired, was revoked, or lost its key to a config key rotation still answers `initialize` and the tool list. Each tool call then returns `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` or `REDIACC_KEY_ROTATED` with a `reauthUrl` that the user opens to authorize again.

Each grant allows 60 calls per minute and 5 calls in flight. A call over either limit returns `REDIACC_RATE_LIMITED` with `retryAfterSeconds`.

## Related

- [MCP server setup](/en/docs/ai-agents-mcp)
- [Tool reference](/en/docs/ai-agents-mcp-tools)
- [AI Agent Safety](/en/docs/ai-agents-safety)
