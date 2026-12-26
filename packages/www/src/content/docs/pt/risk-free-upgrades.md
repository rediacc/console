---
title: Atualizações sem Risco
description: "Teste atualizações de bases de dados sem risco com forks instantâneos, backups agendados e uma promoção."
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: pt
sourceHash: "723b6fe2c2aba9e6"
sourceCommit: "b8478c7ce6539c18f938db5312fe5a9b54b45ea7"
---

> **Teste Tudo. Arrisque Nada. Atualize com Confiança.**

Nota rápida: O Rediacc ainda não tem clientes em produção. Este é um exemplo de caso de uso que mostra como a arquitetura lida com este cenário na prática, não um estudo de caso de uma implementação real. Um tamanho destes exige uma encomenda Enterprise que o permita: sem ela, uma aplicação pode ter até 1 TB.

**Cenário de Crise:** Durante uma atualização de base de dados, ocorreu um **erro inesperado** que impediu reverter para a versão antiga ou avançar para a nova. Os clientes não conseguiam aceder aos sistemas e mais de 5000 colaboradores ficaram sem poder trabalhar. A única saída foi uma restauração completa do sistema, custando horas de trabalho de engenheiros enquanto a empresa estava offline.

## O Problema

O Mehmet gere bases de dados de produção que a sua equipa não pode permitir ficar offline. Hoje está a atualizar uma **base de dados PostgreSQL de 100 TB da versão 13 para 14**. O seu plano:

1. **Fazer um backup** -> No entanto, o backup demora **vários dias** devido ao tamanho dos dados
2. **Realizar a atualização ao fim de semana** -> Os departamentos são notificados de uma interrupção de **sábado das 01:00 às 05:00**

## Impacto da Crise

* Ocorre um **erro inesperado** durante a atualização
* A base de dados **não consegue reverter para a versão antiga nem avançar para a nova**
* Mesmo as equipas de suporte externo não conseguem resolver o problema

**Impactos:**
* Os clientes **não conseguem aceder aos sistemas de pagamento e encomendas**
* Os colaboradores da organização (**mais de 5000 pessoas**) não conseguem trabalhar
* **Perda de reputação** e aumento de reclamações

**Solução Temporária:**
* O último backup é carregado para **um novo servidor** -> **O custo de hardware duplica**
* Os dados de quinta e sexta-feira estão **apenas no ambiente de produção**, causando perda de dados
* **Duas bases de dados com versões diferentes** são criadas -> Aumentam as inconsistências

## Solução Rediacc

Eis o que muda com o Rediacc:

![Atualizações sem Risco](/img/risk-free-upgrades.svg)

### 1. **Clonagem Instantânea**
* Um **clone da base de dados de 100 TB é criado em segundos**
* Os testes de atualização são realizados **sem afetar o sistema em produção**

### 2. **Backups Agendados**
* Uma [estratégia de backup](/pt/docs/backup-restore-schedules) de hora em hora guarda um ponto de restauro para cada hora, e cada execução envia apenas as células que mudaram
* Um passo falhado do ensaio repete-se a partir de um fork novo; os backups são os pontos de restauro do sistema de produção, não um registo de qual passo falhou

### 3. **Promoção**
* Se a atualização falhar no fork, **o ambiente de produção não é afetado**
* Se for bem-sucedida, `rdc repo promote` troca os dados do fork sob a identidade do repositório de produção e guarda os dados antigos como um fork de backup, pelo que uma promoção desse fork a reverte
* A promoção para os dois repositórios durante a troca, e as escritas que o sistema de produção recebeu depois do fork não estão nos dados promovidos, a menos que a atualização seja repetida no repositório de produção ou as escritas sejam congeladas antes (`rdc repo freeze`)

## Resultado

**Poupança de Tempo e Custo:**
* Uma cópia completa para ensaiar demorou **segundos em vez de um backup de vários dias**; o primeiro backup de 100 TB continua a demorar o mesmo que o envio

**Atualização sem Risco:**
* Os erros foram encontrados primeiro no fork, **antes de tocar no sistema de produção**

**Indisponibilidade Curta e Planeada:**
* A única interrupção é a paragem e a troca da promoção, em vez de uma janela de fim de semana
