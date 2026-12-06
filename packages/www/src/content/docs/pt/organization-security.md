---
title: "Segurança da organização"
description: "Veja quais membros têm autenticação de dois fatores, exija-a em toda a organização e restaure um membro suspenso."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 13.2
language: pt
sourceHash: "d1d5ffd5b7fbb03b"
sourceCommit: "e7874ff388e70f9fa1a748f62ab9bd400017b580"
---

# Segurança da organização

A página Segurança da org do portal define proteções que valem para todos os membros de uma organização. Esta página trata do estado de dois fatores dos membros e da exigência de dois fatores em toda a organização.

## Estado de dois fatores dos membros

Proprietários e administradores veem uma coluna 2FA na página Equipa. Cada membro mostra TOTP, Passkey ou Nenhum, e o filtro Sem 2FA lista só os membros que não têm nenhum dos dois. Um membro que não é proprietário nem administrador não vê a coluna, e o pedido de membros omite o campo.

Uma passkey associada a qualquer identidade de config do membro conta como segundo fator, tal como uma app de autenticação.

## Códigos de backup

Depois de a configuração da 2FA mostrar os códigos de backup, o botão Códigos guardados regista que o membro os guardou. A confirmação é apagada quando os códigos são gerados de novo. A linha Os códigos de backup estão guardados da lista de verificação de segurança acompanha essa confirmação. Consulte [Segurança da Conta e API](/pt/docs/account-security).

## Exigir dois fatores

Um proprietário ou administrador ativa Exigir autenticação de dois fatores na página Segurança da org. A alteração precisa de três coisas:

- Quem a faz tem a 2FA ativa. Sem ela, o pedido é recusado.
- Uma sessão elevada.
- Um período de tolerância de 1 a 30 dias, 14 por predefinição. Alterar a tolerância mais tarde não move um prazo em curso.

Ao ativar, o prazo fica no momento da ativação mais o período de tolerância, e a página mostra essa data antes de a alteração ser confirmada. Uma organização que nunca alterou a definição tem a exigência desativada.

Cada alteração grava um evento `org.security.setting_changed` com o valor anterior e o novo.

## Tolerância e suspensão

Cada membro sem 2FA está num de três estados:

| Estado | Significado |
|---|---|
| Conforme | Tem TOTP ou uma passkey, ou é proprietário. |
| Tolerância | Não tem nenhum dos dois, e o prazo ainda não passou. |
| Suspenso | Não tem nenhum dos dois, e o prazo já passou. |

Quem entra depois de a exigência ser ativada recebe o período de tolerância completo a partir do dia da entrada. Os proprietários nunca são suspensos.

A suspensão aplica-se só a essa organização. A adesão, as equipas e os dados mantêm-se, e a mesma pessoa conserva o acesso total nas organizações que não exigem dois fatores. Um membro suspenso é recusado com `ORG_TWO_FACTOR_REQUIRED` em todos os pedidos à organização: páginas do portal, configs, tokens de API e concessões de agentes. A autenticação, as definições da conta, a configuração de dois fatores, a lista de organizações, a troca de organização e a saída da organização continuam disponíveis.

No portal, um membro suspenso vê um ecrã de configuração com uma ligação para as definições da conta. Na CLI, o comando para com uma linha que indica a organização e o URL de configuração.

## E-mails de lembrete

Os membros sem 2FA recebem um e-mail quando a exigência é ativada e de novo 7, 3 e 1 dias antes do prazo. Depois do prazo segue-se um aviso de suspensão. Proprietários e administradores recebem no prazo um resumo com os membros suspensos. Cada e-mail é enviado uma só vez.

## Restaurar o acesso

Um membro suspenso ativa o TOTP ou adiciona uma passkey nas definições da conta. O acesso volta no pedido seguinte, sem iniciar sessão de novo. Os tokens e as concessões de agentes desse membro voltam a funcionar no mesmo momento.

O proprietário de uma organização que exige dois fatores não pode desativar os seus. Primeiro é preciso desativar a exigência.

Desativar a exigência apaga o prazo.
