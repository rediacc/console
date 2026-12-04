---
title: Inventário do portal
description: A página inicial Inventário, com a faixa de uso do armazenamento de backup, dos slots de máquina e dos créditos de IA, e um cartão de estado por máquina.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: pt
sourceHash: "d51e5aed57c32d17"
sourceCommit: "4a998fea0a9c05d6f84d66c137d5bf40d45f4c12"
---

# Inventário do portal

O inventário é a página inicial do portal, em **/account/dashboard**. Ele responde de relance a duas perguntas: quanto do plano está em uso e se cada máquina está saudável.

## Faixa de uso

A faixa acima dos cartões tem três blocos, nesta ordem:

- **Armazenamento de backup** mostra o espaço de backup hospedado usado em relação à cota do plano. Quando as máquinas relatam backups com falha nas últimas 24 horas, o bloco acrescenta a contagem e quantas máquinas responderam.
- **Slots de máquina** mostra os slots em uso em relação ao total da assinatura. Uma máquina ocupa um slot assim que ativa uma licença.
- **Créditos de IA** mostra os créditos restantes, ou «A usar o seu próprio fornecedor» quando a organização usa o seu próprio provedor de modelos.

Cada bloco é preenchido assim que a sua resposta chega, portanto uma resposta lenta nunca bloqueia as outras.

## Cartões de máquina

Abaixo da faixa, cada máquina da configuração desbloqueada recebe um cartão. O cartão de uma máquina acessível mostra:

- Os indicadores de **Datastore**, **Memória** e **Contêineres**.
- O sistema operacional, o número de vCPUs e o tempo ligada.
- Os repositórios agrupados por estado: em execução, montados ou parados.
- **Backups**: o número de repositórios com backup verificado, a idade da última execução e um aviso quando um repositório em execução está sem backup.
- Chips para os certificados e o próximo vencimento, o último scrub do armazenamento e as licenças válidas.

Uma máquina que não responde aparece como um cartão «Inacessível», com a dica de verificar se está ligada e acessível. O botão de atualizar de um cartão relê apenas essa máquina. **Ver máquina** abre a página própria da máquina.

Os cartões exigem que a configuração esteja desbloqueada. Enquanto ela estiver bloqueada, a página mostra o aviso de bloqueio no lugar deles. Quando o plano não inclui o console web, a página mostra um link para o plano, e quando a configuração desbloqueada não tem nenhuma máquina, ela informa isso.

## Solicitar mais

Cada bloco de uso tem um botão **Solicitar mais** para os administradores da organização. Ele abre uma caixa de diálogo para informar a quantidade desejada e, se quiser, uma observação. Ao enviar, a solicitação é registrada, e o bloco passa a mostrar a quantidade pendente no lugar do botão. Fica aberta apenas uma solicitação por tipo.
