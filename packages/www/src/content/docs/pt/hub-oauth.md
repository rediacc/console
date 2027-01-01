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
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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
| `HUB_ALLOWED_GROUPS` | Grupos cujos membros podem iniciar sessão, separados por vírgulas; `*` sozinho para todos | Sim |
| `HUB_OAUTH_GROUPS_PATH` | Caminho com pontos até aos grupos no JSON do userinfo, por predefinição `groups` ao lado do nome de utilizador | Não |
| `HUB_ADMIN_USERS` | Nomes de utilizador dos administradores, separados por vírgulas | Não |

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

Iniciar sessão no fornecedor não basta. O Hub só deixa entrar um utilizador quando um dos grupos dele está em `HUB_ALLOWED_GROUPS`. Lê os grupos na resposta do userinfo, por predefinição no campo `groups` ao lado do nome de utilizador. Sem `HUB_ALLOWED_GROUPS`, todos os inícios de sessão são recusados. O valor `*`, sozinho, deixa entrar qualquer pessoa que consiga iniciar sessão no fornecedor.

O GitHub não envia grupos nesta resposta, pelo que os nomes de grupos não funcionam com ele, e `*` deixa entrar qualquer conta do GitHub. Use um fornecedor que envie grupos quando o acesso tiver de ser limitado.

Uma sessão dura no máximo 24 horas. Termina mais cedo quando o utilizador sai, com `sudo renet hub signout <username>` ou `--all`, ou quando o Hub reinicia com definições de início de sessão alteradas. Qualquer outro reinício não termina a sessão de ninguém.

A remoção de um utilizador no fornecedor produz efeito no início de sessão seguinte. [Operações do Hub](/pt/docs/hub-operations) mostra como terminar o acesso de imediato.

Defina primeiro `HUB_ALLOWED_GROUPS` em `hub/.env` e depois atualize o agente com `rdc machine setup <machine>`.

## Relacionado

- [Hub](/pt/docs/hub)
- [Configuração do Hub](/pt/docs/hub-configuration)
- [Operações do Hub](/pt/docs/hub-operations)
