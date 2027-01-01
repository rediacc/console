---
title: Inventário do portal
description: "Veja de relance se cada servidor está saudável: um cartão de estado por máquina, e quanto se usa de armazenamento de backup, máquinas e créditos de IA."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: pt
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventário do portal

O inventário é a página inicial do portal, em **/account/dashboard**. Responde de relance a duas perguntas: quanto do plano está em utilização e se cada máquina está saudável.

## Faixa de uso

A faixa acima dos cartões tem três blocos, nesta ordem:

- **Armazenamento de backup** mostra o espaço de backup alojado utilizado face à quota do plano. Quando as máquinas reportam backups com falha nas últimas 24 horas, o bloco acrescenta a contagem e quantas máquinas responderam.
- **Máquinas** mostra as máquinas que contam face ao número que o plano cobre, e quantas são novas. Uma máquina nova conta após 7 dias.
- **Créditos de IA** mostra os créditos restantes, ou `A usar o seu próprio fornecedor` quando a organização utiliza o seu próprio fornecedor de modelos.

Cada bloco é preenchido assim que a sua resposta chega, pelo que uma resposta lenta nunca bloqueia as outras.

## Cartões de máquina

Abaixo da faixa, cada máquina da configuração desbloqueada recebe um cartão. O cartão de uma máquina acessível mostra:

- Os indicadores de **Datastore**, **Memória** e **Contêineres**.
- O sistema operativo, o número de vCPUs e o tempo ligada.
- Os repositórios agrupados por estado: em execução, montados ou parados.
- **Cópias de segurança**: o número de repositórios com backup verificado, a idade da última execução e um aviso quando um repositório em execução está sem backup.
- Chips para os certificados e a próxima expiração, o último scrub do armazenamento e as licenças válidas.

Uma máquina que não responde aparece como um cartão «Inacessível», com a dica de verificar se está ligada e acessível. O botão de atualizar de um cartão relê apenas essa máquina. **Ver máquina** abre a página própria da máquina.

Os cartões exigem que a configuração esteja desbloqueada. Enquanto estiver bloqueada, a página mostra o aviso de bloqueio no lugar deles. Quando o plano não inclui a consola web, a página mostra um link para o plano, e quando a configuração desbloqueada não tem nenhuma máquina, indica-o.

## A página de uma máquina ou de um repositório

Ambas as páginas começam pelo estado atual. Os números vêm da própria máquina, poucos segundos depois de a página abrir.

Abaixo estão as coisas que se fazem mais vezes, como uma cópia, um backup com teste ou uma vista de olhos ao registo. Esta máquina ou este repositório já vem preenchido. Depois, a página de uma máquina lista os seus repositórios e a página de um repositório mostra as suas últimas execuções. A lista completa de comandos abre-se numa linha mais abaixo.

**Nomes sem aplicação** lista os repositórios que as definições indicam para uma máquina e que a máquina não tem. **Remover o nome** verifica a máquina mais uma vez e pede confirmação antes de alterar qualquer coisa.

## Solicitar mais

Cada bloco de utilização tem um botão **Solicitar mais** para os administradores da organização. Abre uma caixa de diálogo para indicar a quantidade pretendida e, opcionalmente, uma observação. Ao enviar, o pedido é registado, e o bloco passa a mostrar a quantidade pendente no lugar do botão. Fica aberto apenas um pedido por tipo.
