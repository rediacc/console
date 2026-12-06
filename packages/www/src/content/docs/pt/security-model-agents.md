---
title: "Modelo de Segurança: Agentes e Política"
description: "O que uma concessão de agente e um URL MCP remoto podem alcançar, quanto duram e como a política da organização e da equipa os limitam."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: pt
sourceHash: "e75f616249e22a30"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# Modelo de segurança: agentes e política

Um agente de IA liga-se ao Rediacc através de um URL MCP remoto. Esta página indica o que esse URL pode alcançar e que política o limita. O modelo mais amplo está em [Modelo de segurança](/pt/docs/security-model).

## Agentes e MCP remoto

![Fluxo do MCP remoto](/img/security-remote-mcp-flow.svg)

Uma concessão de agente é o titular da chave por trás de um URL MCP remoto. Leva a chave de uma configuração e as chaves de política, nunca a chave da organização, pelo que um agente lê exatamente o que a sua pessoa lê.

- **Duração.** Um URL vive 7 dias por omissão e 30 dias no máximo, e depois expira ou é revogado. Um cliente com uma concessão expirada é enviado para autorizar de novo.
- **Âmbito.** Uma concessão alcança uma configuração numa região (eu, us ou asia). Um URL apresentado a outra região é recusado, com a região certa indicada, e nunca é reencaminhado. As instalações on-premise são uma única região.
- **Aprovação.** Um agente só atua onde uma autorização humana e o teto de política o permitem. Cada comando perigoso que propõe aguarda a aprovação de uma pessoa.
- **Limites.** Um agente não pode editar a política, ler valores secretos nem alargar a sua própria concessão.
- **Raio de impacto.** Um URL divulgado atua como esse utilizador na sua única configuração até expirar ou ser revogado. Revogue-o no portal da conta.

O resultado das ferramentas chega ao fornecedor de modelos que o utilizador liga, o qual o Rediacc não escolhe. Consulte [Segurança dos agentes de IA](/pt/docs/ai-agents-safety).

### On-premise

As instalações on-premise não têm nenhum componente alojado no caminho. O acesso ao anfitrião substitui a fronteira do serviço alojado, e as chamadas de ferramentas correm no próprio serviço de comandos do cliente.

## Política

![Teto da política](/img/security-policy-ceiling.svg)

Um agente só atua onde a autorização humana e a política da organização e da equipa, intersetadas, o permitem.

A política é um registo selado separado. O servidor não o consegue ler, e um registo repetido ou trocado falha a sua verificação de integridade.

- **Quem a escreve.** Só um proprietário ou administrador da organização escreve a política da organização. Um administrador da equipa, um proprietário ou um administrador escreve a política dessa equipa.
- **Como.** Uma escrita exige 2FA, uma sessão elevada e uma aprovação.
- **Quem a lê.** Todos os membros e todos os serviços de comandos que os servem.
- **Bloqueios.** Uma definição que a organização bloqueia é ignorada numa política de equipa.
- **Sem política.** Uma configuração sem registo de política usa um valor predefinido por função: os proprietários e administradores podem atuar, os membros não.

## Relacionado

- [Modelo de segurança](/pt/docs/security-model)
- [Segurança dos agentes de IA](/pt/docs/ai-agents-safety)
- [Modelo de segurança: consola e navegador](/pt/docs/security-model-console)
