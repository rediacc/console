---
title: Modelo de Segurança
description: Quem pode ver o quê no armazenamento de configuração, como as chaves têm âmbito, como os comandos perigosos são aprovados e o que é recuperável.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: pt
sourceHash: "202e6d7d5c694fd0"
sourceCommit: "1fa326d94e7987ebde181d8b02d517da377a0530"
---

# Modelo de segurança

Esta página indica o que o armazenamento de configuração protege, que chave abre o quê, como os comandos perigosos são aprovados e o que é recuperável. Para a configuração inicial, consulte [Armazenamento de Configuração](/pt/docs/config-storage); para as sessões e os tokens, consulte [Segurança da Conta e API](/pt/docs/account-security).

## A regra

Uma chave da organização encripta as configurações de todas as equipas, ou uma chave por equipa quando o [isolamento por equipa](/pt/docs/config-storage#team-isolation) está ativo. O servidor guarda apenas texto cifrado. Nunca tem nenhuma destas chaves, nem o segredo de desbloqueio de um membro nem a chave privada de um membro, por isso não consegue decifrar uma configuração. O serviço de comandos alojado abre partes de uma configuração na sua memória de trabalho enquanto trabalha. No chat de IA é a configuração inteira, mas das chaves de fornecedores de IA apenas a que está em uso. [O que abre e durante quanto tempo](/pt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Quem pode ver o quê

![Hierarquia de chaves](/img/security-key-hierarchy.svg)

![Quem pode ver o conteúdo da configuração](/img/security-who-can-see.svg)

| O atacante possui | Vê o conteúdo da configuração | Porquê |
|---|---|---|
| Apenas uma cópia da base de dados | Não | Os dados da configuração não ficam na base de dados |
| A base de dados e o armazenamento de objetos | Não | As camadas do próprio servidor não bastam sem a chave de desbloqueio de um membro |
| Um comprometimento total do servidor | Não a partir dos dados armazenados | Nenhuma chave da organização, segredo de desbloqueio ou chave privada está no servidor. Um servidor que sirva uma aplicação web alterada pode usar a chave enquanto uma configuração está desbloqueada ([O que nenhuma conceção consegue impedir](/pt/docs/security-model-console#what-no-design-can-stop)) |
| O dispositivo de um membro removido | O que já foi obtido | A mudança de chave seguinte não lhe dá nada |
| Uma credencial de agente divulgada | No máximo uma configuração, como esse utilizador | Consulte [Modelo de segurança: agentes e política](/pt/docs/security-model-agents) |

O servidor continua a ver metadados (ids de configurações, equipas, versões, datas, tamanhos) e pode recusar ou atrasar pedidos e eliminar configurações. Cada blob guardado fica associado ao seu armazenamento, configuração, equipa e versão, pelo que o servidor não o pode trocar nem editar sem ser detetado, e a CLI recusa uma versão mais antiga do que uma que já viu.

## Âmbito das chaves

![Âmbito das chaves](/img/security-key-scope.svg)

- Um armazenamento de configuração e uma chave da organização por organização por predefinição. As equipas são então um controlo de acesso do lado do servidor, não chaves separadas. Com o [isolamento de equipas](/pt/docs/config-storage#team-isolation), cada equipa tem o seu próprio armazenamento e chave.
- Cada membro tem uma chave pessoal que dá acesso à chave da organização, e cada uma das formas de desbloqueio do membro, uma chave de desbloqueio ou o código de recuperação, abre essa chave pessoal.
- Cada configuração tem a sua própria chave de conteúdo, pelo que uma concessão para uma configuração não abre nenhuma outra.
- Um segredo de máquina inscreve uma máquina sem interface e atua como o membro que o emitiu.

## Aprovações e passkeys

Cada comando perigoso precisa de um toque numa chave de aprovação, e a organização pode permitir exceções temporizadas. As funções e os modos estão em [Modelo de segurança: aprovações, mudança de chave e recuperação](/pt/docs/security-model-approvals). Cada membro guarda o código de recuperação e uma segunda chave de desbloqueio.

## Política

Uma política da organização, restringida por uma política da equipa, é o teto do que um agente pode fazer. É guardada encriptada, pelo que o servidor não a consegue ler. Só os proprietários e administradores (e os administradores da equipa para a sua equipa) a escrevem, com 2FA, uma sessão elevada e uma aprovação. Os detalhes estão em [Modelo de segurança: agentes e política](/pt/docs/security-model-agents#policy).

## Agentes e MCP remoto

Um URL MCP remoto indica uma concessão e não contém nenhuma chave. A credencial viaja num cabeçalho, e uma credencial no URL é recusada. Uma concessão expira ao fim de 7 dias por omissão. Uma credencial divulgada atua como esse utilizador nessa única configuração até a concessão expirar ou ser revogada. Os detalhes estão em [Modelo de segurança: agentes e política](/pt/docs/security-model-agents#agents-and-remote-mcp).

## Mudança de chave

Mudar a chave da organização atribui chaves novas a todas as configurações, e os membros removidos não recebem nada ([detalhes](/pt/docs/security-model-approvals#key-change)).

## O que é recuperável

Um dispositivo perdido ou chaves de desbloqueio perdidas são recuperáveis através da segunda chave de desbloqueio ou do kit de recuperação. Um membro que perca tudo é adicionado de novo por um proprietário ou administrador. Se o último titular de chave perder tudo, nada é recuperável. Consulte [recuperação](/pt/docs/security-model-approvals#what-is-recoverable).

## Relacionado

- [Modelo de segurança: agentes e política](/pt/docs/security-model-agents)
- [Modelo de segurança: aprovações, mudança de chave e recuperação](/pt/docs/security-model-approvals)
- [Modelo de segurança: consola e navegador](/pt/docs/security-model-console)
- [Armazenamento de Configuração](/pt/docs/config-storage)
- [Segurança da Conta e API](/pt/docs/account-security)
