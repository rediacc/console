---
title: "OAuth do Hub"
description: "Ligue o Hub a um fornecedor OAuth2 como o Nextcloud, o Keycloak ou o GitHub."
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: pt
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# OAuth do Hub

O Hub funciona com qualquer fornecedor OAuth2 padrão. As definições são variáveis de ambiente em `hub/.env`, junto ao serviço do Hub. Para a configuração, consulte [Hub](/pt/docs/hub).

## Variáveis

| Variável | Significado | Obrigatória |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | ID de cliente OAuth2 | Sim |
| `HUB_OAUTH_CLIENT_SECRET` | Segredo de cliente OAuth2 | Sim |
| `HUB_OAUTH_AUTHORIZE_URL` | Endpoint de autorização do fornecedor | Sim |
| `HUB_OAUTH_TOKEN_URL` | Endpoint de token do fornecedor | Sim |
| `HUB_OAUTH_USERINFO_URL` | Endpoint userinfo do fornecedor | Sim |
| `HUB_OAUTH_USERINFO_PATH` | Caminho com pontos até ao nome de utilizador no JSON do userinfo | Sim |
| `HUB_OAUTH_REDIRECT_URI` | Substituição do URL de callback, calculado quando vazio | Não |
| `HUB_OAUTH_SCOPES` | Âmbitos adicionais, separados por espaços | Não |
| `HUB_SESSION_SECRET` | Cadeia hexadecimal para assinar os cookies de sessão, 32 bytes ou mais | Recomendada |

O caminho do userinfo é um caminho separado por pontos para dentro da resposta JSON. Para `{"ocs":{"data":{"id":"alice"}}}`, use `ocs.data.id`.

## Definições por fornecedor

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

Qualquer utilizador que consiga autenticar-se no fornecedor configurado pode abrir um ambiente. Restrinja o acesso no fornecedor, por exemplo com uma aplicação OAuth dedicada ou uma política de grupo.

## Relacionado

- [Hub](/pt/docs/hub)
- [Configuração do Hub](/pt/docs/hub-configuration)
- [Operações do Hub](/pt/docs/hub-operations)
