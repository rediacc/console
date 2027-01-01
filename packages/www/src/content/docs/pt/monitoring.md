---
title: "Monitorização"
description: "Verifique a saúde de máquinas e repositórios, contentores, serviços e armazenamento, e execute diagnósticos a partir da CLI."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: pt
sourceHash: "3f198cf606092ff9"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Monitorização

A CLI reporta a saúde de uma máquina, dos seus repositórios, contentores e serviços, e do ambiente local. Todas as verificações são só de leitura e devolvem um código de saída, pelo que os mesmos comandos funcionam à mão e no CI.

## Saúde da máquina

```bash
rdc machine health server-1
```

O relatório abrange os recursos do sistema, os contentores, os serviços systemd, a saúde dos discos, as montagens e a utilização dos repositórios, os backups, as licenças, os processos do agente Rediacc desatualizados, a saúde dos repositórios e os certificados do proxy. Cada deteção tem um código, uma gravidade (`info`, `warning`, `error` ou `critical`), um assunto e um detalhe. As deteções com uma correção segura trazem também um `fix`.

| Código de saída | Significado |
|---|---|
| `0` | Nenhuma deteção |
| `1` | Aviso |
| `2` | Erro |
| `3` | Crítico: um disco a falhar, ou um contentor ou serviço num ciclo de reinícios |

Acrescente `--output json` para o relatório completo, incluindo `findings` e uma entrada `repo_health` por repositório.

Os certificados a menos de 21 dias de expirar geram `cert.expiry.near` (um aviso, um erro a menos de 7 dias). O proxy renova com 30 dias de antecedência, pelo que um alerta significa que a renovação falha há dias. O `acme.challenge.cname-shared` assinala registos DNS que fazem as renovações colidir. Ambos se corrigem com a [reparação](/pt/docs/monitoring-repair).

## Saúde do repositório

Um Rediaccfile pode definir uma função `health()`: a saída `0` é ok, `1` um aviso e `2` um erro ([Serviços](/pt/docs/services)).

```bash
rdc repo health my-app@server-1
```

Um repositório sem verificação `health()` imprime **no check** e termina com `0`; nunca é reportado como saudável. Uma verificação que excede o tempo, é terminada ou não consegue alcançar a máquina é um erro. O `rdc machine health` executa a verificação de todos os repositórios montados e incorpora o pior nível no seu próprio código de saída.

## Contentores, serviços e repositórios

O `rdc machine status` aceita uma opção por vista. Cada vista aceita `--output json`.

| Comando | Mostra |
|---|---|
| `rdc machine status server-1` | Anfitrião, memória, disco, datastore e visão geral por repositório |
| `rdc machine status server-1 --containers` | Estado, saúde, CPU, memória e repositório dono do contentor |
| `rdc machine status server-1 --services` | Unidades systemd, estado e número de reinícios |
| `rdc machine status server-1 --repositories` | Tamanho, estado de montagem, daemon Docker, contentores e utilização de disco |

O `--health-check` acrescenta verificações ativas de contentores. O `--stability-check` assinala as unidades falhadas e as unidades com mais de 3 reinícios. O `--search <text>` filtra os repositórios por nome ou caminho de montagem.

## Saúde do armazenamento

O `rdc machine status server-1 --storage-health` reporta, por repositório, a quota, a alocação, os dados únicos e partilhados e o espaço recuperável, além de um resumo do pool. Consulte [Saúde do armazenamento e scrub](/pt/docs/monitoring-storage).

## Reparação

O `rdc machine repair` aplica as correções seguras das deteções de saúde e volta a verificar. As classes, as janelas de manutenção, a reparação de repositórios e a âncora ACME estão em [Reparação](/pt/docs/monitoring-repair).

## Diagnósticos

```bash
rdc doctor
```

O `rdc doctor` verifica a CLI, o Node.js, o agente Rediacc, o Docker, a configuração ativa, a chave SSH e o suporte a máquinas virtuais locais. Cada verificação indica OK, Warning ou Error, e o código de saída é `0`, `1` ou `2` em conformidade. Execute-o primeiro quando algo falhar.

## Prontidão dos serviços durante as implementações

Durante o `repo up`, os serviços que o Docker reporta como saudáveis são aceites de imediato. Os outros serviços HTTP são sondados por TCP durante até 15 segundos. Uma [verificação de saúde do Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) nos serviços de arranque lento dá às implementações um sinal claro de prontidão.

## Relacionado

- [Monitorização: reparação](/pt/docs/monitoring-repair)
- [Monitorização: saúde do armazenamento e scrub](/pt/docs/monitoring-storage)
- [Resolução de Problemas](/pt/docs/troubleshooting)
- [Serviços](/pt/docs/services)
- [Integração SIEM](/pt/docs/siem-integration)
