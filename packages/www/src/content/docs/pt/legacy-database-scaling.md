---
sourceHash: "2655892f756dd63a"
title: Escalamento de Bases de Dados Legadas
description: "Escale bases de dados antigas sem migração: copie os dados regularmente para outros servidores e distribua as consultas de leitura."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: pt
---

> **A Sua Base de Dados Legada Está a Travar-lhe o Caminho. Liberte-se Sem a Quebrar.**

**Nota:** Este é um **exemplo de caso de uso** que demonstra como a Rediacc pode resolver este problema. A Rediacc é uma startup, e estes cenários são aplicações potenciais, não estudos de caso concluídos.

**Cenário de Crise:** Apesar de escalar os servidores 10 vezes com Kubernetes, o desempenho melhorou apenas 2 vezes. Os clientes queixavam-se de tempos de consulta lentos, os custos aumentaram sem resultados satisfatórios e a reputação estava em risco.

## O Problema

Os serviços da organização no ambiente cloud **estavam com dificuldades em responder**. Como solução, a equipa de software:
* Realizou **escalamento horizontal com Kubernetes** e **aumentou o número de servidores 10 vezes**
* Viu o desempenho melhorar **apenas 2 vezes**

**Deteção do Estrangulamento:**
* Percebeu-se que a origem do problema era uma **base de dados legada que não pode ser escalada**
* A base de dados não conseguia funcionar de forma distribuída como nas arquiteturas modernas

**Dilema:**
* A migração para uma base de dados moderna **poderia demorar anos** -- exigia reescrita de código, migração de dados e processos de teste
* A perda de custos e tempo era inaceitável

## Impacto da Crise

* Os clientes queixam-se de **tempos de consulta lentos**
* Os custos dos servidores estão a aumentar, mas o **desempenho não é satisfatório**
* O risco de **perda de reputação** aumenta num mercado competitivo

## Solução Rediacc

O engenheiro de sistemas Yüksel usa a funcionalidade de cross-backup da Rediacc:

![Escalamento de BD Legada](/img/legacy-scaling.svg)

### 1. **Cópias Regulares dos Dados**
* As alterações na base de dados legada foram transferidas para outros servidores **em intervalos de 10 a 15 minutos**
* **Só são transferidos os dados alterados**, não toda a base de dados

### 2. **Distribuição de Consultas**
* As consultas de leitura foram **distribuídas por múltiplas máquinas**. Num cluster, é a Rediacc que as distribui. Em servidores individuais, tem de ser a aplicação a enviá-las para lá
* As operações de escrita foram mantidas **na base de dados principal** para garantir consistência

### 3. **Escalamento de Baixo Custo**
* A base de dados legada foi suportada com servidores adicionais **sem ser alterada**
* Sem necessidade de aquisição de hardware novo -- **os servidores cloud foram alugados à hora** para otimização de custos

## Resultado

**Aumento de Desempenho:**
* As consultas de leitura são distribuídas por vários servidores, pelo que a base principal responde a menos
* Podem ser acrescentados mais servidores para consultas de leitura quando necessário

**Controlo de Custos:**
* Não foi preciso reescrever o sistema legado -- **os recursos financeiros foram preservados**

**Ganho de Tempo:**
* Não é preciso reescrever nada nem mudar para outra base de dados
* As cópias têm até 15 minutos de atraso. Servem para relatórios e pesquisas, não para consultas que precisam dos dados mais recentes
