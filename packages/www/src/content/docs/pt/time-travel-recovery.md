---
title: Time Travel Recovery
description: "Recupere dados apagados há semanas a partir de snapshots do repositório, mesmo quando os backups normais já não cobrem esse período."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: pt
sourceHash: "e627d20115d988d3"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

> **Quando os outros perdem dados para sempre, pode viajar de volta no tempo.**

**Nota:** Este é um **exemplo de caso de uso** que mostra como o Rediacc lida com este tipo de problema. A Rediacc é uma startup. Estes são cenários realistas para os quais o produto foi construído, não estudos de caso concluídos.

**Cenário de Crise:** Um novo funcionário **apagou acidentalmente** linhas críticas da sua base de dados em produção há 3 semanas. O seu sistema de backup guarda apenas 2 semanas de histórico. Com uma configuração normal, esses dados perderam-se.

## O Problema

Mehmet é especialista em sistemas e responsável pela base de dados de uma grande organização de comércio eletrónico. Numa manhã, perante reclamações de clientes, apercebe-se de que alguns registos de encomendas anteriores **não estão visíveis** no sistema. A investigação revela que um funcionário recém-contratado **apagou acidentalmente** alguns dados críticos da base de dados em produção há 3 semanas, **ligando-se à base de dados de produção em vez do ambiente de testes**. É o erro clássico. Todo DBA ou já cometeu este erro ou viu alguém recém-contratado cometê-lo.

**Sistema de Backup Existente:**
* Backups completos são feitos uma vez por semana
* **Backups incrementais** são registados diariamente

**Dilema:** A eliminação ocorreu **antes do backup mais antigo ainda conservado**, pelo que os dados perdidos não constam dos backups. Os backups diários contêm **apenas as alterações das últimas 2 semanas**, pelo que **as linhas eliminadas não podem ser recuperadas**.

## Impacto da Crise

Devido à perda de dados:
* A empresa **não consegue processar os pedidos de reembolso** dos seus clientes
* Ocorrem inconsistências no sistema de pagamentos
* As reclamações propagam-se rapidamente nas redes sociais

**Resultados:**
* A equipa de apoio ao cliente está sob **pressão intensa**
* A reputação da organização é **rapidamente prejudicada**
* A recuperação manual traz de volta **apenas parte dos dados**

**Desafio Adicional:**
* Para reduzir os custos de armazenamento, a organização mantém **apenas as últimas 2 semanas de backups**
* Os dados eliminados não constam dos **backups recentes**

## Solução Rediacc

Aqui está a solução de viagem no tempo que Mehmet constrói com o Rediacc:

![Time Travel Recovery](/img/time-travel-recovery.svg)

### 1. **Pontos de snapshot**
* Uma estratégia de backup tira um snapshot do repositório a cada hora, e uma política de retenção conserva os snapshots durante mais de 3 semanas
* Esses snapshots cobrem também os momentos imediatamente antes da eliminação dos dados

### 2. **Voltar no Tempo**
* Mehmet escolhe um momento imediatamente antes da eliminação com `rdc backup restore --at`
* O snapshot de há 3 semanas é restaurado com um novo nome, ao lado da base de dados em produção. O tempo necessário depende do seu tamanho

### 3. **Recuperação Completa**
* A cópia restaurada ainda contém as linhas eliminadas. Mehmet copia-as de volta para a base de dados em produção
* Um restauro não repõe os segredos guardados na Rediacc. Mehmet volta a definir os que a cópia precisa com `rdc repo secret set`

## Resultado

* As linhas eliminadas estão **de volta à base de dados em produção**
* A base de dados em produção **continuou a funcionar** durante o restauro
* Cada snapshot horário guardou **apenas os dados alterados**
