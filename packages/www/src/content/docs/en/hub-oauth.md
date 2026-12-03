---
title: "Hub OAuth"
description: "Connect the Hub to an OAuth2 provider such as Nextcloud, Keycloak or GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: en
---

# Hub OAuth

The Hub works with any standard OAuth2 provider. Settings are environment variables in `hub/.env`, next to the Hub service. For setup, see [Hub](/en/docs/hub).

## Variables

| Variable | Meaning | Required |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 client ID | Yes |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 client secret | Yes |
| `HUB_OAUTH_AUTHORIZE_URL` | Provider's authorize endpoint | Yes |
| `HUB_OAUTH_TOKEN_URL` | Provider's token endpoint | Yes |
| `HUB_OAUTH_USERINFO_URL` | Provider's userinfo endpoint | Yes |
| `HUB_OAUTH_USERINFO_PATH` | Dot path to the username in the userinfo JSON | Yes |
| `HUB_OAUTH_REDIRECT_URI` | Callback URL override, computed when empty | No |
| `HUB_OAUTH_SCOPES` | Extra scopes, space-separated | No |
| `HUB_SESSION_SECRET` | Hex string for signing session cookies, 32 bytes or more | Recommended |

The userinfo path is a dot-separated path into the JSON response. For `{"ocs":{"data":{"id":"alice"}}}`, use `ocs.data.id`.

## Provider settings

Nextcloud:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub:

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

Any user who can authenticate with the configured provider can open an environment. Restrict access at the provider, for example with a dedicated OAuth application or group policy.

## Related

- [Hub](/en/docs/hub)
- [Hub configuration](/en/docs/hub-configuration)
- [Hub operations](/en/docs/hub-operations)
