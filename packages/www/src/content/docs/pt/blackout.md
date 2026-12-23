---
sourceHash: "f82c6ac1acdcbd91"
sourceCommit: "b8e332b73573133a282b5c508bc049af1fbeb581"
title: Continuidade Bancária Durante Apagão
description: Manter as operações bancárias durante cortes de energia com espelhamento de dados intercontinental.
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: pt
---

> **Quando as Luzes se Apagam, o Seu Negócio Continua.**

**Nota:** Este é um **exemplo de caso de uso** que demonstra como a Rediacc pode resolver este problema. Como startup, estes cenários representam aplicações potenciais e não estudos de caso concluídos.

**Cenário de Crise:** Um grande apagão afetou Espanha e Portugal a 28 de abril de 2025, desencadeado por uma linha de transmissão danificada em França. O corte de energia derrubou infraestrutura de TI crítica, fazendo com que os principais bancos e empresas tecnológicas perdessem o acesso aos seus sistemas.

## O Problema

A rede elétrica ibérica enfrentou uma cascata de falhas catastróficas:

* Um **incêndio no sudoeste de França** danificou uma linha de transmissão crítica
* O dano causou a **desconexão súbita** das interligações transfronteiriças
* Espanha e Portugal ficaram **eletricamente isoladas** da rede europeia

**Impacto nas Empresas:**
* Centros de dados em toda a Espanha sofreram **perda imediata de energia**
* Os geradores de backup falharam em ativar em vários locais devido a falhas nos sistemas de controlo
* Os sistemas bancários ficaram offline, impedindo transações em todo o país

**Desafios de Infraestrutura de TI:**
* Os **sistemas de backup locais** foram ineficazes por estarem localizados na mesma região afetada
* Os **procedimentos de recuperação de emergência** dependiam de acesso local a servidores físicos
* Os **planos de continuidade de negócio** não contemplavam falhas de energia a nível nacional com duração superior a 4 horas

## Impacto da Crise

A interrupção dos serviços de TI levou a:
* **As transações financeiras atrasaram-se** em todo o país
* Dados críticos das empresas ficaram inacessíveis durante horas
* Plataformas de comércio eletrónico importantes com encerramento total
* Sistemas de atendimento ao cliente a falhar em múltiplas indústrias

## Solução Rediacc

Eis como um banco se poderia preparar com um segundo local noutro continente:

![Banking Continuity During Blackout](/img/blackout-continuity.svg)

### 1. **Espelhamento de Dados Intercontinental**
* Cópias das bases de dados bancárias centrais seguem para centros de dados nos Estados Unidos **segundo um calendário**
* Cada cópia é tão antiga como a sua última execução. As alterações posteriores não estão nela

### 2. **Transição Operacional Contínua**
* Quando os servidores espanhóis ficam sem energia, a equipa **inicia as cópias** nos servidores dos EUA e aponta o domínio para eles
* Os clientes veem uma interrupção até as cópias funcionarem e o domínio mudar

### 3. **Continuação Remota do Serviço**
* Centros de atendimento em países não afetados poderiam aceder aos sistemas replicados e continuar a apoiar os clientes
* As aplicações de banca móvel manter-se-iam funcionais ao ligar-se a centros de dados alternativos

## Resultado Potencial

**Continuidade do Negócio:**
* Um banco com uma cópia noutra região pode voltar a servir os clientes enquanto a energia local ainda falta

**Continuidade do Serviço:**
* Poderia continuar a processar transações enquanto instituições sem uma segunda região não conseguiriam

**Proteção Financeira:**
* Evitaria as perdas por falhas de transações que se acumulam a cada hora em que um sistema de pagamentos está indisponível
* As alterações feitas depois da última cópia ficam nos servidores espanhóis até a energia voltar
