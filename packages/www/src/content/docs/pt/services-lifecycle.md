---
title: "Ciclo de vida do Rediaccfile"
description: "Verificações de saúde, classes de reparação, limites de tempo e ordem de encerramento das funções do Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: pt
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Ciclo de vida do Rediaccfile

Além de `up()` e `down()`, um Rediaccfile pode reportar a saúde do repositório e repará-lo. Cada função tem um limite de tempo, e o `down()` tem sempre a oportunidade de terminar antes de os contentores pararem. O essencial está em [Serviços](/pt/docs/services).

## Saúde

O `health()` reporta o estado do próprio repositório através do seu código de saída: `0` ok, `1` aviso, `2` erro, `75` ainda a aquecer (um aviso). Corre no `rdc repo health`, no `rdc machine health` e na barreira de saúde da implementação.

- O `health()` de cada Rediaccfile corre e conta o pior nível.
- Um repositório em que nenhum Rediaccfile define `health()` reporta nenhuma verificação, nunca saudável.
- Um limite de tempo excedido é um erro para o `rdc repo health` e o `rdc machine health`. A barreira de saúde da implementação interpreta-o como ainda a aquecer e tenta de novo.

## Reparação

O `repair()` corre no `rdc repo repair` e, no `rdc machine repair`, para um repositório cujo `health()` não está ok. Só corre quando o `health()` do seu próprio ficheiro não está ok, e o `health()` corre de novo depois. Um `repair()` falhado ou que exceda o tempo é um erro. Um repositório que ainda está a aquecer deve ser deixado em paz.

O `repair()` recebe `REDIACC_HEALTH_LEVEL` (`warning` ou `error`) e `REDIACC_HEALTH_OUTPUT` (o final da saída do `health()`). Uma linha de comentário declara o grau de segurança da função:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Classe | Quem a executa |
|---|---|
| `auto-safe` | O `rdc machine repair` e o `rdc repo repair` executam-na por si |
| `auto-with-backup` | Só corre com `--with-backup`, depois de um snapshot bem-sucedido |
| `operator-only` | Nunca por si. O `rdc repo repair` pergunta primeiro ou aceita `--yes`, e o `rdc machine repair` nunca a executa |

Um `repair()` sem declaração é `operator-only`. O `window=only` limita a execução à janela de manutenção da máquina (consulte [Monitorização](/pt/docs/monitoring#repair)), a menos que se passe `--window-override`. Quando várias linhas declaram uma classe, conta a mais restritiva.

## Limites de tempo

O `up()` e o `down()` têm 10 minutos cada. Altere isso com `--up-timeout` e `--down-timeout`, ou com `RENET_UP_TIMEOUT`, `RENET_DOWN_TIMEOUT`, `RENET_HEALTH_TIMEOUT` e `RENET_REPAIR_TIMEOUT` na máquina. Um Rediaccfile pode aumentar um limite com uma linha de comentário:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Chave | Predefinição | Máximo |
|---|---|---|
| `up` | 10 minutos | 60 minutos |
| `down` | 10 minutos | 15 minutos |
| `backup` | 30 segundos | 300 segundos |
| `health` | 30 segundos | 300 segundos |
| `repair` | 5 minutos | 30 minutos |

Uma diretiva só aumenta um limite e é limitada ao seu máximo, pelo que um repositório não pode encurtar o `down()` até este ser terminado à força. As chaves desconhecidas são ignoradas com um aviso. Num limite de tempo excedido, pede-se à função que pare e é terminada 10 segundos depois.

## Ordem de encerramento

Os contentores de um repositório não param até o seu `down()` ter terminado. Isto abrange o `rdc repo down --unmount`, o `machine converge`, um reinício do serviço Docker do repositório e um encerramento do anfitrião, e o `down()` corre uma vez por paragem.

- Quando o `down()` excede o tempo num caminho que o exige primeiro, como o `repo down --unmount`, os contentores continuam em execução. O `--force` continua mesmo assim.
- Quando o `down()` excede o tempo durante um encerramento do anfitrião ou um reinício de serviço, é terminado e a paragem prossegue.
- Uma falha do daemon Docker ou do anfitrião, ou um corte de energia, salta o `down()`.

## Relacionado

- [Serviços](/pt/docs/services)
- [Arranque automático e recuperação](/pt/docs/autostart-recovery)
- [Monitorização](/pt/docs/monitoring)
