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
sourceHash: "72a446ccf3fef951"
sourceCommit: "f9bb989b1824d9644c153dc6b7509a8920e4c4ed"
---

# Segurança da organização

A página Segurança da org do portal define proteções que valem para todos os membros de uma organização. Esta página trata do estado de dois fatores dos membros, da exigência de dois fatores em toda a organização, dos limites das sessões do portal, dos tokens, das concessões a agentes e das janelas autónomas, dos domínios de convite, dos e-mails de segurança obrigatórios, dos três níveis de segurança, da lista de verificação, das alterações retidas e da exportação de conformidade.

## Estado de dois fatores dos membros

Proprietários e administradores veem uma coluna 2FA na página Membros. Cada membro mostra TOTP, Passkey ou Nenhum, e o filtro Sem 2FA lista só os membros que não têm nenhum dos dois. Um membro que não é proprietário nem administrador não vê a coluna, e o pedido de membros omite o campo.

Uma passkey associada a qualquer identidade de config do membro conta como segundo fator, tal como uma app de autenticação.

## Códigos de backup

Depois de a configuração da 2FA mostrar os códigos de backup, o botão `Guardei os meus códigos` regista que o membro os guardou. A confirmação é apagada quando os códigos são gerados de novo. A linha Os códigos de backup estão guardados da lista de verificação de segurança acompanha essa confirmação. Consulte [Segurança da Conta e API](/pt/docs/account-security).

## Exigir dois fatores

Um proprietário ou administrador ativa Exigir autenticação de dois fatores na página Segurança da org, ou confirma-o com uma passkey num cartão no [chat do assistente](/pt/docs/ai-console#portal-settings-in-the-chat). A alteração precisa de três coisas:

- Quem a faz tem a 2FA ativa. Sem ela, o pedido é recusado.
- Uma sessão elevada.
- Um período de tolerância de 1 a 30 dias, 14 por predefinição. Alterar a tolerância mais tarde não move um prazo em curso.

Ao ativar, o prazo fica no momento da ativação mais o período de tolerância, e a página mostra essa data antes de a alteração ser confirmada. Uma organização que nunca alterou a definição tem a exigência desativada.

Cada alteração grava um evento `org.security.setting_changed` com o valor anterior e o novo. Ativar a exigência ou encurtar o prazo aplica-se de imediato; desativá-la ou alargar o prazo afrouxa a organização, por isso a alteração fica retida para aprovação (consulte [Alterações retidas](#held-changes)).

## Tolerância e suspensão

Enquanto o requisito está ativo, cada membro está num de três estados:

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

## Níveis de segurança

O cartão Nível de segurança oferece três predefinições. Padrão é o que uma organização tem antes de alterar alguma coisa, exceto o prazo de tolerância dos dois fatores, que começa em 14 dias. Reforçado e Estrito definem cada um um mínimo mais rigoroso para as configurações abaixo. Os valores aparecem tal como a exportação de conformidade os escreve: `off` é sem limite, `none` é uma lista vazia e `≤ 60` é um teto em minutos.

| Configuração | Chave da exportação | Padrão | Reforçado | Rigoroso |
|---|---|---|---|---|
| Exigir autenticação em dois fatores | `identity.twoFactorRequired` | `off` | `on` | `on` |
| Prazo de tolerância dos dois fatores (dias) | `identity.twoFactorGraceDays` | `30` | `14` | `7` |
| Tempo limite de inatividade da sessão (minutos) | `session.idleMinutes` | `off` | `720` | `60` |
| Duração da sessão (horas) | `session.absoluteHours` | `off` | `168` | `24` |
| Máximo dos tokens de API (dias) | `token.apiMaxDays` | `365` | `90` | `30` |
| Os tokens de API têm de expirar | `token.apiExpiryRequired` | `off` | `on` | `on` |
| Máximo das concessões de agente (dias) | `token.agentGrantMaxDays` | `30` | `7` | `1` |
| Máximo da janela sem supervisão (horas) | `console.unattendedMaxHours` | `24` | `12` | `8` |
| E-mails de segurança obrigatórios | `notice.mandatorySecurityMails` | `none` | `newDeviceLogin, failedLoginLockout` | `newDeviceLogin, failedLoginLockout, deviceCodeApproved, apiTokenCreated, sessionRevoked` |
| Máximo do bloqueio por inatividade do armazenamento (minutos) | `config.maxIdleLockMinutes` | `240` | `60` | `15` |
| Máximo da janela de aprovação (minutos) | `config.approvalWindowMaxMinutes` | `15` | `5` | `0` |
| Permitir por sua conta e risco | `config.dangerousAllow` | `≤ 480` | `≤ 60` | `off` |
| Convidar novamente após mudança de chave | `config.reinviteAfterKeyChange` | `off` | `off` | `on` |
| Mínimo de verificação adicional | `config.stepupMinimum` | `password` | `totp` | `passkey` |
| Modos de IA desativados | `console.aiModesDisabled` | `none` | `skip` | `auto, skip` |
| Validade do passe SSH (dias) | `config.sshPassHorizonDays` | `7` | `3` | `1` |
| Tomada do repositório por outra organização | `repository.takeover` | `possession-7d` | `possession-30d` | `approval-only` |

A configuração de tomada do repositório define como outra organização paga pode assumir um repositório vinculado a esta organização: com uma prova da chave do repositório e depois 7 ou 30 dias para contestar, ou somente com a aprovação de um proprietário ou do suporte. A tomada com uma prova ainda não está disponível, por isso hoje uma transferência precisa dessa aprovação em todos os níveis.

Reforçado e Estrito também tornam obrigatórios alguns e-mails de segurança. As configurações do armazenamento de configuração só se aplicam a uma organização que tenha um. Uma predefinição nunca toca nas proteções da lista de verificação, como a exigência de passkey ou o contacto de segurança.

## Personalizado e nível cumprido

O cartão mostra a etiqueta atual e o nível que a organização cumpre. O nível cumprido é o mais alto cujos mínimos são todos respeitados pelos valores atuais. A etiqueta é o nível aplicado enquanto cada um dos seus mínimos se mantém. Uma configuração alterada para um valor menos rigoroso que o mínimo do nível aplicado faz a etiqueta passar a Personalizado, e tornar uma configuração mais rigorosa do que um nível mantém a etiqueta. Em Personalizado, cada configuração pode ser alterada isoladamente.

Uma organização que nunca aplicou um nível recebe uma única vez a marca do nível que cumpre; nada do que configurou muda.

## Pré-visualização e aplicação

Escolher um nível mostra uma pré-visualização antes de qualquer alteração: cada configuração que muda, com o valor antigo e o novo, e o impacto:

- os membros sem dois fatores e o prazo que recebem;
- as sessões que terminam na renovação seguinte, e os seus membros;
- os tokens de API e as concessões a agentes que são encurtados, e as janelas autónomas que terminam;
- os membros cujos e-mails desativados passam a ser obrigatórios;
- as escolhas de bloqueio por inatividade dos membros que são limitadas.

Confirmar aplica exatamente o plano da pré-visualização e exige uma sessão elevada. Se um valor mudou desde a pré-visualização, a aplicação é recusada com `LEVEL_PREVIEW_STALE` e é preciso uma nova pré-visualização. Cada configuração que o plano torna mais rigorosa aplica-se de imediato; as que afrouxa esperam juntas como uma única alteração retida. O mínimo de verificação reforçada e a lista de modos de IA fazem parte da política selada do armazenamento de configuração, que o servidor não pode escrever, por isso a aplicação deixa-os pendentes até serem guardados a partir de um armazenamento de configuração desbloqueado. O nível só é registado quando está totalmente aplicado: enquanto houver um passo pendente ou uma alteração retida, a etiqueta continua a seguir o nível registado antes (consulte [Personalizado e nível cumprido](#custom-and-meets)), e voltar a aplicar o nível depois de essa parte estar feita regista-o.

## Lista de verificação de segurança

O cartão Lista de verificação de segurança enumera as proteções que nenhuma predefinição define, cada uma com um estado e, enquanto estiver em aberto, uma ligação para a resolver:

- uma passkey obrigatória para desbloquear o armazenamento de configuração;
- uma chave de aprovação separada;
- o isolamento de equipas e a sua aplicação na máquina;
- um contacto de segurança;
- a recuperação do proprietário: um segundo proprietário ou administrador, ou um slot de kit de recuperação do proprietário;
- códigos de cópia de segurança guardados pelo proprietário e por cada administrador que usa uma aplicação de autenticação;
- dois fatores para cada proprietário e administrador;
- domínios de convite definidos.

Uma linha está concluída, por fazer, ainda não disponível (uma proteção que a Rediacc por agora não oferece, como uma lista de IP permitidos ou uma exportação de auditoria) ou não aplicável (uma linha do armazenamento de configuração numa organização sem armazenamento, ou o isolamento por equipa numa organização que nunca passou para ele, já que a passagem não está disponível nesta versão). O [início de sessão único](/pt/docs/single-sign-on), o SCIM e os domínios verificados são opcionais: cada um está concluído quando em uso, antes disso não é aplicável e não altera a pontuação. A pontuação é o peso cumprido sobre o peso aplicável, em 100, entre as linhas e cada configuração de nível; uma configuração de nível conta como cumprida a partir do mínimo de Reforçado ou mais rigorosa.

## Alterações retidas

Uma alteração que afrouxa uma configuração de nível não se aplica de imediato, venha de que página vier: as configurações da organização, as configurações de sessão, aprovação e passes SSH do armazenamento de configuração, Permitir por sua conta e risco, o interruptor de novo convite, o registo da política ou a aplicação de um nível. Há dois tipos de configurações sem nível que são retidos da mesma forma: o interruptor contra eliminações por IAs ligadas e os limites sobre quem consegue aceder às aplicações. A resposta é HTTP 202 com os valores inalterados, e o cartão Alterações de segurança pendentes mostra a alteração.

- Um segundo proprietário ou administrador, que não quem a propôs, aprova-a com dois fatores e uma sessão elevada, e ela aplica-se de imediato.
- Uma organização sem um segundo proprietário ou administrador aplica-a ao fim de 24 horas, a não ser que um proprietário ou administrador a cancele antes.
- Uma alteração retida expira ao fim de 7 dias e não aplica nada.

Um reforço aplica-se de imediato. A exigência de passkey, a chave de aprovação separada e os domínios de convite aplicam-se de imediato nos dois sentidos. Propor qualquer alteração exige os dois fatores de quem a propõe.

## Alertas de desvio

Quando um afrouxamento se aplica, ou a etiqueta passa a Personalizado, um evento `org.security.posture_drift` regista a etiqueta antiga e a nova, as configurações, quem agiu e quem aprovou. Cada proprietário recebe um aviso, e cada proprietário e o contacto de segurança recebem um e-mail. O alerta é obrigatório: nenhuma preferência de notificação o desativa.

## Exportação de conformidade

O cartão Exportação de conformidade transfere, para proprietários e administradores, um ficheiro JSON ou CSV: uma linha por configuração com o valor atual, o valor em cada nível, a etiqueta e o nível cumprido, os controlos SOC 2 e ISO 27001 e a última alteração com quem agiu e quem aprovou; depois, as linhas da lista de verificação e a pontuação. Cada transferência escreve um evento `org.security.exported`. As páginas [SOC 2](/pt/docs/legal-soc2) e [ISO 27001](/pt/docs/legal-iso27001) associam cada chave da exportação aos seus controlos.
