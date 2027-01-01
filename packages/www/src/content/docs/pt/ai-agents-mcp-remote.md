---
title: Servidor MCP Remoto
description: "Ligue o claude.ai sem instalar nada no computador: o servidor MCP remoto, o início de sessão, o que uma concessão permite, duração dos tokens, regiões e limites."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: pt
sourceHash: "a0e812b1aae9361e"
sourceCommit: "d2510e0b6aab3f8b49ef08772128af1f6e3a03f9"
---

Para ligar o claude.ai ou uma aplicação de IA semelhante, crie uma concessão no portal, indique à aplicação o respetivo URL e inicie sessão. Não é preciso instalar nada no computador. O servidor MCP remoto permite que um agente aceda a uma configuração sem ter o `rdc` instalado na máquina do agente. Cada agente liga-se ao URL de uma concessão, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. A concessão indica uma configuração, uma expiração e um âmbito: uma opção só de leitura, uma lista de ferramentas permitidas e padrões de nomes de máquinas e repositórios. As chamadas às ferramentas correm no executor da organização. O executor que a Rediacc aloja abre na própria memória de trabalho as máquinas e os repositórios da concessão com os seus segredos, bem como a chave SSH e as definições da configuração. Pode mantê-los abertos entre chamadas até a concessão terminar ([detalhes](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Ligar um agente

1. Crie uma concessão para a configuração no portal da conta e copie o respetivo URL.
2. Adicione o URL ao cliente MCP.
3. Inicie sessão quando o cliente o pedir (OAuth) ou envie o token bearer de agente da concessão.

Ambas as formas de credencial identificam a concessão. O identificador da concessão no URL limita-se a nomeá-la.

| Forma | Utilização | Enviada como |
|---|---|---|
| Token de acesso OAuth | Clientes interativos, como o claude.ai | `Authorization: Bearer <token>` |
| Bearer de agente `rmcp_<grantId>.<secret>` | Agentes sem interface | `Authorization: Bearer` ou `x-api-key` |

Uma credencial na query string é recusada com 400. Um token OAuth em falta, expirado ou emitido para outra concessão recebe 401 com um cabeçalho `WWW-Authenticate` que aponta para o documento de recurso protegido da concessão, para que o cliente renove ou inicie sessão de novo. Uma concessão desconhecida, um segredo errado e um bearer de outra concessão recebem todos um único 401 simples.

## OAuth

O servidor é um servidor de autorização OAuth 2.1 com PKCE (apenas S256). Os clientes registam-se através de um Client ID Metadata Document ou de registo dinâmico de clientes. A descoberta começa em `/.well-known/oauth-authorization-server` e, por concessão, em `/.well-known/oauth-protected-resource/g/<grantId>`.

O cliente envia `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. A autorização só se completa para a concessão que o recurso nomeia, e um token só funciona no URL dessa concessão.

| Token | Duração |
|---|---|
| Token de acesso | O menor entre 1 hora e o tempo que resta à concessão |
| Token de renovação | O menor entre 30 dias e o tempo que resta à concessão |

Um token nunca sobrevive à sua concessão. Os tokens de renovação rodam, e apresentar um duas vezes revoga a sessão OAuth da concessão.

## Âmbito

Uma concessão serve a única configuração que nomeia. Uma chamada de ferramenta que nomeie outra configuração é recusada com `REDIACC_GRANT_SCOPE` antes de qualquer execução. Um utilizador com várias configurações autoriza uma concessão por configuração. Uma ferramenta fora da lista permitida, ou uma ferramenta de escrita numa concessão só de leitura, não aparece na lista de ferramentas e é recusada quando chamada.

Um agente que pode trabalhar em originais continua a precisar de um sim para cada alteração. Mostra à pessoa que criou a concessão uma ligação e um código, e ela aprova o comando exato com a sua chave de acesso. As alterações em cópias não precisam disso.

Eliminar um original exige mais. Ao criar a concessão, uma pessoa pode assinalar que o agente lho pode pedir. De cada vez vê então uma página própria, confirma com a sua chave de acesso e escreve o nome da aplicação. Ao ser eliminada, a aplicação para de imediato e a máquina guarda o seu disco pelo menos sete dias. Até lá, `rdc repo undelete` recupera-a e `rdc repo up` inicia-a; a página da sua máquina no portal mostra-a em "Eliminadas". Depois só é possível a partir de uma cópia de segurança, se existir. Uma concessão sem essa marca nunca elimina um original, e uma organização pode proibi-lo a todos os membros. Num servidor autoalojado essa marca não existe e nenhum agente ligado elimina um original.

## Regiões

O identificador de uma concessão começa pela sua região, como `eu_`. Um pedido da concessão ao servidor de outra região é respondido com 421 e o URL certo:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Concessões expiradas e limites

Uma concessão que expirou, foi revogada ou perdeu a chave por uma rotação da chave de configuração continua a responder a `initialize` e à lista de ferramentas. Cada chamada de ferramenta devolve então `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` ou `REDIACC_KEY_ROTATED` com um `reauthUrl` que o utilizador abre para autorizar de novo.

Cada concessão permite 60 chamadas por minuto e 5 chamadas em simultâneo. Uma chamada acima de qualquer dos limites devolve `REDIACC_RATE_LIMITED` com `retryAfterSeconds`.

## Relacionado

- [Configuração do servidor MCP](/pt/docs/ai-agents-mcp)
- [Referência de ferramentas](/pt/docs/ai-agents-mcp-tools)
- [Segurança dos Agentes de IA](/pt/docs/ai-agents-safety)
