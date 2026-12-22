---
title: Inventário do portal
description: A página inicial Inventário, com a faixa de uso do armazenamento de backup, dos slots de máquina e dos créditos de IA, e um cartão de estado por máquina.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: pt
sourceHash: "73778dfdcc7a63a1"
sourceCommit: "179579d10a0f5e61d32cf703b58c6ba864638a9a"
---

# Inventário do portal

O inventário é a página inicial do portal, em **/account/dashboard**. Responde de relance a duas perguntas: quanto do plano está em utilização e se cada máquina está saudável.

## Faixa de uso

A faixa acima dos cartões tem três blocos, nesta ordem:

- **Armazenamento de backup** mostra o espaço de backup alojado utilizado face à quota do plano. Quando as máquinas reportam backups com falha nas últimas 24 horas, o bloco acrescenta a contagem e quantas máquinas responderam.
- **Slots de máquina** mostra os slots em utilização face ao total da subscrição. Uma máquina ocupa um slot enquanto uma licença é emitida ou renovada nela e durante as 5 horas seguintes. Uma segunda linha conta as máquinas diferentes deste mês (UTC) face ao limite mensal e fica âmbar quando se aproxima dele.
- **Créditos de IA** mostra os créditos restantes, ou `A usar o seu próprio fornecedor` quando a organização utiliza o seu próprio fornecedor de modelos.

Cada bloco é preenchido assim que a sua resposta chega, pelo que uma resposta lenta nunca bloqueia as outras.

## Cartões de máquina

Abaixo da faixa, cada máquina da configuração desbloqueada recebe um cartão. O cartão de uma máquina acessível mostra:

- Os indicadores de **Datastore**, **Memória** e **Contêineres**.
- O sistema operativo, o número de vCPUs e o tempo ligada.
- Os repositórios agrupados por estado: em execução, montados ou parados.
- **Backups**: o número de repositórios com backup verificado, a idade da última execução e um aviso quando um repositório em execução está sem backup.
- Chips para os certificados e a próxima expiração, o último scrub do armazenamento e as licenças válidas.

Uma máquina que não responde aparece como um cartão «Inacessível», com a dica de verificar se está ligada e acessível. O botão de atualizar de um cartão relê apenas essa máquina. **Ver máquina** abre a página própria da máquina.

Os cartões exigem que a configuração esteja desbloqueada. Enquanto estiver bloqueada, a página mostra o aviso de bloqueio no lugar deles. Quando o plano não inclui a consola web, a página mostra um link para o plano, e quando a configuração desbloqueada não tem nenhuma máquina, indica-o.

## Solicitar mais

Cada bloco de utilização tem um botão **Solicitar mais** para os administradores da organização. Abre uma caixa de diálogo para indicar a quantidade pretendida e, opcionalmente, uma observação. Ao enviar, o pedido é registado, e o bloco passa a mostrar a quantidade pendente no lugar do botão. Fica aberto apenas um pedido por tipo.
