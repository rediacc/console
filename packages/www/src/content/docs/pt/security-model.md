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
sourceHash: "638ac64c9e89f4d0"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Modelo de segurança

Esta página indica o que o armazenamento de configuração protege, que chave abre o quê, como os comandos perigosos são aprovados e o que é recuperável. Para a configuração inicial, consulte [Armazenamento de Configuração](/pt/docs/config-storage); para as sessões e os tokens, consulte [Segurança da Conta e API](/pt/docs/account-security).

## A regra

Uma chave da organização encripta as configurações de todas as equipas. O servidor guarda apenas texto cifrado. Nunca tem a chave da organização, o segredo de desbloqueio de um membro nem a chave privada de um membro, pelo que não consegue desencriptar uma configuração.

## Quem pode ver o quê

![Hierarquia de chaves](/img/security-key-hierarchy.svg)

![Quem pode ver o conteúdo da configuração](/img/security-who-can-see.svg)

| O atacante possui | Vê o conteúdo da configuração | Porquê |
|---|---|---|
| Apenas uma cópia da base de dados | Não | Os dados da configuração não ficam na base de dados |
| A base de dados e o armazenamento de objetos | Não | As camadas do próprio servidor não bastam sem a chave de desbloqueio de um membro |
| Um comprometimento total do servidor | Não | Nenhuma chave da organização, segredo de desbloqueio ou chave privada está no servidor |
| O dispositivo de um membro removido | O que já foi obtido | A mudança de chave seguinte não lhe dá nada |
| Um URL de agente divulgado | Uma configuração, como esse utilizador | Consulte [Modelo de segurança: agentes e política](/pt/docs/security-model-agents) |

O servidor continua a ver metadados (ids de configurações, equipas, versões, datas, tamanhos) e pode recusar, atrasar ou eliminar pedidos. Cada blob guardado fica associado ao seu armazenamento, configuração, equipa e versão, pelo que o servidor não o pode trocar nem editar sem ser detetado, e a CLI recusa uma versão mais antiga do que uma que já viu.

## Âmbito das chaves

![Âmbito das chaves](/img/security-key-scope.svg)

- Um armazenamento de configuração e uma chave da organização por organização. As equipas são um controlo de acesso do lado do servidor, não chaves separadas.
- Cada membro tem uma chave pessoal que dá acesso à chave da organização, e cada uma das chaves de desbloqueio do membro (passkeys e o código de recuperação) abre-a.
- Cada configuração tem a sua própria chave de conteúdo, pelo que uma concessão para uma configuração não abre nenhuma outra.
- Um segredo de máquina inscreve uma máquina sem interface e atua como o membro que o emitiu.

## Aprovações e passkeys

Cada comando perigoso precisa de um toque numa chave de aprovação, e a organização pode permitir exceções temporizadas. As funções e os modos estão em [Modelo de segurança: aprovações, mudança de chave e recuperação](/pt/docs/security-model-approvals). Cada membro guarda o código de recuperação e uma segunda chave de desbloqueio.

## Política

Uma política da organização, restringida por uma política da equipa, é o teto do que um agente pode fazer. É guardada encriptada, pelo que o servidor não a consegue ler. Só os proprietários e administradores (e os administradores da equipa para a sua equipa) a escrevem, com 2FA, uma sessão elevada e uma aprovação. Os detalhes estão em [Modelo de segurança: agentes e política](/pt/docs/security-model-agents#policy).

## Agentes e MCP remoto

Um URL MCP remoto leva a chave de uma configuração e expira ao fim de 7 dias por omissão. Um URL divulgado atua como esse utilizador nessa única configuração até expirar ou ser revogado. Os detalhes estão em [Modelo de segurança: agentes e política](/pt/docs/security-model-agents#agents-and-remote-mcp).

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
