---
title: "Backups que copiam apenas o que mudou"
description: "Faça todos os dias o backup de uma base de dados grande e guarde apenas os dados que mudaram desde a última execução."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: pt
sourceHash: "c81d9aebd85c1470"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Backup Todos os Dias, Copiando Apenas o Que Mudou.**

**Nota:** Este é um **exemplo de caso de uso** que mostra como o Rediacc faz o backup de uma base de dados grande. Somos uma startup sem clientes pagantes ainda, por isso trate isto como um cenário para o qual concebemos o produto, não como um estudo de caso concluído. Um tamanho destes exige uma encomenda Enterprise que o permita: sem ela, uma aplicação pode ter até 1 TB.

## O Problema

Mehmet é responsável pelo DevOps numa empresa de comércio eletrónico. A equipa faz todos os dias uma **cópia completa** da sua base de dados de 10 TB.

**Onde a abordagem antiga falha:**
* Cada cópia completa lê, envia e guarda **os 10 TB de novo**
* O armazenamento enche, embora pouco mude de um dia para o outro
* Uma cópia demora horas e entra pelo horário de trabalho

## Impacto da Crise

* Os custos de armazenamento tornaram-se **insustentáveis** para o orçamento de TI
* As janelas de backup excederam o tempo de manutenção disponível
* O desempenho do sistema degradou-se durante as operações de backup
* O risco de perda de dados aumentou devido a backups incompletos

## Solução Rediacc

Mehmet encontrou o Rediacc. Com ele:

![Backup Diagram](/img/backup-optimization.svg)

### Tecnologia de Backup Inteligente
* Cada backup pode ser restaurado como um **backup completo**, mas apenas os **dados alterados** são fisicamente armazenados
* Por exemplo, se houver **alterações diárias médias de 100 GB** numa base de dados de 10 TB, o sistema **regista apenas esses 100 GB**
* Cada snapshot é **restaurado diretamente**, sem uma cadeia de incrementos. Os segredos guardados na Rediacc não voltam com ele e são definidos de novo com `rdc repo secret set`

### Vantagens Principais

**1. Poupança de Custos**
* Com **100 GB** de alterações diárias, um mês de backups diários acrescenta **cerca de 3 TB** aos 10 TB iniciais, em vez de **300 TB** de cópias completas diárias

**2. Funciona com Qualquer Stack**
* O Rediacc faz backup do disco inteiro de um repositório, pelo que funciona com qualquer base de dados que lá corra, por exemplo **MySQL, PostgreSQL, MongoDB** ou SQL Server
* Sem necessidade de **conhecimento especializado separado** para diferentes sistemas

**3. Ciclos Mais Rápidos, Menos Hardware**
* Os backups seguintes enviam apenas o que mudou, por isso demoram menos do que o primeiro
* Neste exemplo, cada backup seguinte copia **menos 99% de dados** do que uma cópia completa (100 GB em vez de 10 TB)

## Resultado

Com o Rediacc, a equipa:
* Ocupa **cerca de 13 TB** ao fim de um mês neste exemplo, em vez de 300 TB
* Padronizou os processos de backup e restauro
* Satisfez todas as suas necessidades com **uma solução única** para diferentes sistemas de bases de dados
