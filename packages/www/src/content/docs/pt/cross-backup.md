---
title: Estratégia de Backup Cruzado
description: "O seu backup falha no momento em que a sua máquina falha. A Rediacc replica snapshots para uma máquina separada, pelo que uma falha de disco não leva tudo consigo."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: pt
sourceHash: "f117f85c835ef55c"
sourceCommit: "080291626bc44ee7bc452f029b614dfd5c6ca319"
---

> **Quando o Desastre Acontece, os Seus Dados Sobrevivem? Mantenha uma Cópia Noutra Máquina.**

**Nota:** Este é um **exemplo de caso de uso** que demonstra como a Rediacc pode resolver este problema. Estes cenários representam aplicações potenciais e não estudos de caso concluídos.

**Cenário de Crise:** Uma chamada de cliente revela a indisponibilidade: **falha de disco**. O último backup do servidor remoto tinha **3 semanas**. Semanas de dados, perdidos.

## O Problema

Manter o único backup na mesma máquina que os dados que protege não é uma estratégia. Um só acontecimento pode destruir ambos:
* Falhas de hardware
* Ataques cibernéticos
* Desastres físicos como guerra, terramoto, incêndio, inundação
* Um erro que apaga a máquina inteira

**Procura de Solução:**
* Decide-se fazer backup de 20 TB de dados para **um servidor remoto**
* No entanto, uma cópia completa com métodos tradicionais demora **2 semanas** e satura a ligação

## Impacto da Crise

Após uma chamada de cliente:
* Constata-se que os **serviços não estão a funcionar**
* Deteta-se uma **falha de disco**
* Ao verificar o servidor de backup remoto, compreende-se que **o último backup foi tirado há 3 semanas**

**Resultados:**
* As tentativas de recuperação manual do disco **falham**
* Devido a 3 semanas de perda de dados, **contratos de clientes são cancelados**
* A **reputação da organização fica gravemente afetada**

## Solução Rediacc

![Cross Backup Strategy](/img/cross-backup.svg)

### 1. **Primeiro Backup**
* Na primeira vez, 20 TB de dados são transferidos para um servidor remoto, o que demora 2 semanas

### 2. **Backups Cruzados Horários**
* A cada hora, a cópia na outra máquina é **atualizada**, mas **apenas os dados alterados** são transferidos

### 3. **Preparação para Cenários de Desastre**
* Os dados podem ser salvaguardados mesmo em servidores **intercontinentais**
* Se a máquina principal falhar, a cópia da última execução horária pode ser iniciada na outra máquina

## Resultado

**Poupança de Tempo:**
* Depois da primeira transferência, cada execução envia **apenas os dados alterados**, e não os 20 TB de novo
* Uma falha pode perder as alterações desde a última execução, **até 1 hora** se as execuções terminarem a tempo

**Otimização de Custos:**
* Cada execução horária usa apenas a largura de banda de que as suas alterações precisam

**Continuidade de Negócio Ininterrupta:**
* Se o servidor principal falhar, a cópia arranca no segundo servidor. O tempo depende da aplicação
