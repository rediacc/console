---
title: "Certificados de Delegação"
description: "Regras de validade, o limite de um certificado ativo e o fluxo no portal dos certificados de delegação nas instalações on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: pt
sourceHash: "a3d1a527c6db0f6e"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Certificados de Delegação

Um certificado de delegação autoriza uma instalação on-premise a assinar licenças com a sua própria chave, dentro dos limites da subscrição. As organizações cujas máquinas alcançam o servidor de conta do Rediacc não precisam de um. A página do portal em **/account/delegation-certs** é visível para todos os clientes, e só os limites de validade diferem por plano.

## O que um certificado contém

O certificado indica a subscrição e incorpora os limites do seu plano: máquinas, tamanho dos repositórios e emissões mensais. Define também um teto para o total de emissões, a chave pública do servidor on-premise, o ponto de partida da cadeia e a janela de validade. O Rediacc assina-o, pelo que não pode ser editado.

## Validade

| Plano | Validade predefinida | Máximo |
|---|---|---|
| Gratuito | 15 dias | 30 dias |
| Professional | 60 dias | 120 dias |
| Business | 90 dias | 180 dias |
| Enterprise | 120 dias | 365 dias |

O valor predefinido aplica-se quando não é pedida nenhuma duração, e o máximo é o mais longo que pode ser pedido. O suporte pode definir um valor personalizado numa subscrição, que substitui o predefinido e o máximo, entre 1 e 365 dias. Cada certificado fica também limitado à data de fim da subscrição mais 3 dias de tolerância, pelo que as subscrições mensais obtêm certificados alinhados com o ciclo de faturação.

A caixa de diálogo de criação mostra uma pré-visualização da duração efetiva e indica porque foi encurtada: o máximo do plano, uma substituição da subscrição ou o fim da subscrição.

As instalações com renovação automática renovam quando resta cerca de um terço da validade, mas nunca antes do número de dias configurado em relação à expiração (14 por predefinição).

## Um certificado ativo

Uma subscrição tem no máximo um certificado ativo. Cada instalação aplica as suas quotas ao seu próprio registo local, pelo que vários certificados multiplicariam a quota sem forma de a conciliar. Ambientes como produção, staging e recuperação de desastres precisam de uma subscrição cada.

Criar um segundo certificado mostra uma caixa de diálogo com duas opções:

- **Renew (recomendado).** Prolonga a cadeia existente. As licenças já emitidas continuam a funcionar.
- **Revoke and Create New.** Inicia uma nova cadeia. As licenças emitidas ao abrigo do certificado antigo deixam de verificar quando a sua validade terminar. Use apenas depois de passar para uma nova instalação com outra chave, ou depois de uma chave comprometida.

A criação está limitada a 10 tentativas por 24 horas deslizantes por subscrição, incluindo as tentativas falhadas. O portal mostra quando tentar de novo.

## Quem pode fazer o quê

| Ação | Proprietário | Administrador | Membro |
|---|---|---|---|
| Listar, ver, transferir | Sim | Sim | Sim |
| Criar, revogar, emitir um token de renovação automática, processar uma renovação em ambiente isolado | Sim | Sim | Não |

## Ativar a renovação automática

O `rdc server install` ativa-a quando é a conta com sessão iniciada que emite o certificado. Cria um token e escreve os valores `UPSTREAM_URL` e `UPSTREAM_API_KEY` nas definições do servidor. O portal não tem nenhum botão para este token.

O token nunca expira e não dá acesso à conta: pode renovar o certificado e, se ativar o reencaminhamento de mensagens push, enviá-las. As definições de ambiente estão em [Instalação On-Premise](/pt/docs/on-premise).

## Relacionado

- [Cadeia de Licenças e Delegação](/pt/docs/license-chain)
- [Renovação e auditoria em ambiente isolado](/pt/docs/license-chain-air-gapped)
- [Instalação On-Premise](/pt/docs/on-premise)
