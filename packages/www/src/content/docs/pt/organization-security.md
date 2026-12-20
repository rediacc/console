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
sourceHash: "d1e215c6bfe4cba4"
sourceCommit: "e9636003f5fe29386f92d4d7aa9e2dfd368212ec"
---

# Segurança da organização

A página Segurança da org do portal define proteções que valem para todos os membros de uma organização. Esta página trata do estado de dois fatores dos membros, da exigência de dois fatores em toda a organização, dos limites das sessões do portal, dos tokens, das concessões a agentes e das janelas autónomas, dos domínios de convite e dos e-mails de segurança obrigatórios.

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

Os membros sem 2FA recebem um e-mail quando a exigência é ativada e de novo 7, 3 e 1 dias antes do prazo. Com uma tolerância de 7 dias ou menos, saltam-se o e-mail na ativação e os lembretes que cairiam antes dela: o primeiro e-mail é o da janela em que cai a ativação, ou seja, o lembrete de 7 dias com uma tolerância de 4 a 7 dias, o de 3 dias com 2 a 3 dias e o de 1 dia com 1 dia. Depois do prazo segue-se um aviso de suspensão. Proprietários e administradores recebem no prazo um resumo com os membros suspensos. Cada e-mail é enviado uma só vez.

## Restaurar o acesso

Um membro suspenso ativa o TOTP ou adiciona uma passkey nas definições da conta. O acesso volta no pedido seguinte, sem iniciar sessão de novo. Os tokens e as concessões de agentes desse membro voltam a funcionar no mesmo momento.

O proprietário de uma organização que exige dois fatores não pode desativar os seus. Primeiro é preciso desativar a exigência.

Desativar a exigência apaga o prazo.

## Limites de sessão

O cartão Limites da sessão do portal define quanto tempo dura uma sessão do portal:

- **Tempo de inatividade.** De 15 a 10.080 minutos sem tecla premida nem movimento do ponteiro. A consulta em segundo plano de um separador aberto não conta como atividade.
- **Duração da sessão.** De 1 a 8.760 horas após o início de sessão, com ou sem atividade.

Os dois limites estão desligados por omissão, e um campo vazio desliga um deles. Quem pertence a várias organizações fica sujeito ao limite mais rigoroso de todas.

O portal renova a sua sessão no máximo a cada 15 minutos, e cada renovação verifica os dois limites. Uma sessão que ultrapassa um limite termina, a página de início de sessão indica o motivo (inatividade ou duração) e é registado um evento `auth.session.expired`. Os inícios de sessão da CLI são tokens de API, por isso aplica-se a eles o limite de tokens abaixo.

## Limites de tokens, concessões e execução autónoma

O cartão Limites de tokens, concessões e execução autónoma define quanto tempo cada credencial pode durar, no máximo, na organização:

| Limite | Intervalo | Predefinição |
|---|---|---|
| Máximo dos tokens de API | 1 a 365 dias | 365 dias |
| Todo o token de API tem de expirar | ligado ou desligado | desligado |
| Máximo das concessões a agentes | 1 a 30 dias | 30 dias |
| Máximo das janelas autónomas | 0 a 24 horas, 0 desliga | 24 horas |

Um pedido acima de um limite é recusado com `ORG_TTL_FLOOR`, que indica o máximo: um token de API demasiado longo, um token sem expiração quando a expiração é obrigatória, uma concessão a um agente demasiado longa ou uma janela autónoma acima do máximo. Uma nova concessão a um agente dura 7 dias, ou o máximo, se for menor. Um máximo de 0 horas recusa todas as janelas autónomas. Um token de início de sessão da CLI termina, no máximo, no limite dos tokens de API.

Baixar um limite também encurta o que já foi emitido. Cada token de API e cada concessão mais longos terminam no novo máximo a contar de agora, e uma janela autónoma aberta termina no seu início mais o novo máximo. Exigir expiração dá a cada token sem ela um fim no máximo a contar de agora. Nada é prolongado.

## Domínios de convite

O cartão Domínios de convite limita quem pode entrar. Com uma lista definida, um convite para um endereço fora dela é recusado, tal como aceitar um convite com esse endereço, em ambos os casos com `INVITE_DOMAIN_NOT_ALLOWED`.

- `example.com` admite apenas endereços de example.com.
- `*.example.com` admite subdomínios como `eu.example.com`, mas nem example.com nem uma imitação como `example.com.evil.io`.
- A comparação ignora maiúsculas e minúsculas.

Uma lista vazia admite qualquer domínio, que é a predefinição. Os membros existentes fora da lista continuam membros, e os convites de parceiros não são verificados.

## E-mails de segurança obrigatórios

Cinco e-mails de segurança são opcionais para cada utilizador: início de sessão num novo dispositivo, código de dispositivo aprovado, token de API criado, bloqueio após falhas de início de sessão e sessão revogada. Uma organização pode tornar qualquer um deles obrigatório. Um membro que os desativou recebe na mesma um e-mail obrigatório, e a página Notificações mostra o interruptor bloqueado com o nome da organização que o exige. Quem não pertence a nenhuma organização assim mantém a sua escolha.
