---
title: Limites e Quotas
description: >-
  Referência dos limites, máximos e quotas que se aplicam aos repositórios,
  serviços, rede e armazenamento do Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99
language: pt
sourceHash: "086b080b3a432228"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Limites e Quotas

Esta página reúne os limites que moldam uma implementação. Três são rígidos e não se movem com o hardware: 61 serviços por repositório, um kernel Linux 6.1 como mínimo e o limite do Let's Encrypt de certificados por domínio. Tudo o resto é flexível e cresce com a máquina. Os números que dependem do plano (tamanho dos repositórios, utilizadores, repositórios, armazenamento de backups alojado) estão na [página de preços](/pt/pricing).

## Serviços por repositório

Um repositório executa até **61 serviços** em simultâneo. Cada serviço tem o seu próprio endereço IP privado, e o bloco de endereços de um repositório tem 61 lugares. Atingir o limite costuma indicar um problema de arquitetura: mova os sidecars e os agentes de monitorização para um repositório separado, ou reduza o número de processos independentes.

## Repositórios e forks

Não existe um limite rígido de repositórios por máquina. O disco, a RAM e o CPU decidem:

| Recurso | Efeito |
|---|---|
| Disco | Cada repositório é encriptado e guardado no pool do datastore, e todos os repositórios têm de caber nele |
| RAM | Cada repositório em execução inicia o seu próprio daemon Docker e contentores |
| CPU | As operações paralelas de arranque, backup e fork acrescentam carga temporária |

As máquinas com 32 GB de RAM e 500 GB de armazenamento executam normalmente 100 ou mais repositórios. Os forks também não têm limite. Um fork partilha com a origem os dados não alterados, tem os seus próprios endereços e daemon Docker, e só usa disco para os dados escritos depois da criação.

## Datastore e tamanho dos repositórios

O datastore é um pool de tamanho fixo criado na configuração da máquina. Nunca cresce por si.

- O mínimo recomendado é 50 GB, e o máximo é o disco.
- [Aumente o pool](/pt/docs/setup-datastore#grow-a-datastore) manualmente. O criado na configuração da máquina cresce enquanto está em uso, um local adicional offline.
- O pool precisa de **kernel Linux 6.1 ou posterior**.

Cada repositório tem um tamanho máximo definido na criação, 10 GB por omissão. Altere-o à mão com `rdc repo resize`, ou defina uma [política de tamanho automática](/pt/docs/repositories-storage#automatic-size-policy) para que a máquina o aumente online até um teto explícito. Só os repositórios crescem automaticamente, nunca o pool. Um repositório ocupa apenas o que foi escrito, e o [`repo trim`](/pt/docs/repositories-storage#reclaim-space-with-trim) devolve o espaço libertado ao pool. As quotas podem somar mais do que o pool, por isso vigie o [relatório de saúde do armazenamento](/pt/docs/monitoring#storage-health).

## CLI

| Limite | Valor |
|---|---|
| Comandos `rdc` em simultâneo por máquina | Ilimitado; cada um abre a sua própria ligação SSH |
| Arranques paralelos de repositórios (`repo up --all`) | 3 por omissão, definido com `--concurrency` |
| Duração da sessão `rdc` | Sem limite de tempo |

## Relacionado

- [Portas, rotas e certificados](/pt/docs/limits-networking)
- [Limites e quota de backups](/pt/docs/limits-backups)
- [Sistemas suportados e limites de checkpoint](/pt/docs/limits-platform)
- [Requisitos](/pt/docs/requirements)
