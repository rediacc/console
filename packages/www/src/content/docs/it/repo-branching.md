---
title: "Branching in stile Git"
description: "Tratta i fork come commit Git: congela un fork in un commit immutabile, assegna nomi ai branch, esegui il checkout dei commit in fork scrivibili e percorri la cronologia."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: it
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# Branching in stile Git

Rediacc trasforma i fork istantanei in una cronologia in stile Git. Un **commit** è un fork congelato e stabile byte per byte che rifiuta di essere montato. Un **branch** è un nome che punta a un commit. `rdc repo checkout` riporta un commit a un fork scrivibile, e `rdc repo merge` combina due linee di cronologia.

La macchina conserva i commit. La configurazione locale della CLI conserva i nomi dei branch, `HEAD` e il reflog, la stessa separazione che Git fa tra oggetti e riferimenti.

## Quando usarlo

- Congelare un fork che vale la pena conservare, come il risultato di un'esecuzione di un agente IA in un fork della produzione, e dargli un nome.
- Eseguire un commit prima di una migrazione rischiosa per ottenere un punto di rollback che non può cambiare.
- Confrontare due commit qualsiasi con [`rdc repo diff`](/it/docs/repo-diff).
- Riportare indietro con un merge una linea di lavoro rivista con [`rdc repo merge`](/it/docs/repo-branching-merge).

Un semplice `rdc repo fork` basta per una copia usa e getta. Un commit ripaga quando uno stato vale la pena di essere nominato o distribuito.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Il fork deve essere montato. Il commit registra messaggio, autore, ora e genitore, e il fork di lavoro prosegue invariato. Eseguire il commit di un repository immutabile viene rifiutato: prima va fatto il checkout in un fork scrivibile.

## Branch

```bash
rdc repo branch my-app:work --branch staging
```

Questo registra solo un nome nella configurazione locale. Il fork richiede almeno un commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

La prima forma esegue il checkout di un commit tramite il suo GUID completo, che `rdc repo commit` stampa. Un GUID abbreviato non viene trovato. Con `--from`, il primo argomento è il nome di un branch su quel fork di lavoro. Il checkout è quasi istantaneo a qualsiasi dimensione del repository.

## Percorrere la cronologia

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` legge la catena dei genitori registrata al momento del commit senza montare nulla, dal più recente. Il risultato JSON ha `success`, `start` e un array `entries`. Ogni voce ha `guid`, `parent`, `immutable` e, quando impostati, `message`, `author` e `committed_at`.

## Fork immutabili

`rdc repo fork --immutable` crea un fork congelato in un solo passaggio, senza un commit separato. È utile come base che deve essere identica su due macchine per il [trasferimento delta](/it/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Limitazioni

- Nomi dei branch, `HEAD` e reflog risiedono nella configurazione locale, non sulla macchina. Il push di un commit invia il commit, non il nome del branch.
- Un commit non può essere montato. Ne va fatto il checkout per eseguirlo o modificarlo.
- La cronologia è una singola catena di genitori. `log` si ferma a un commit i cui metadati mancano sulla macchina interrogata.

## Correlati

- [Merge e pulizia](/it/docs/repo-branching-merge)
- [Push e pull delta](/it/docs/repo-branching-delta)
- [rdc repo diff](/it/docs/repo-diff)
- [Repository](/it/docs/repositories)
- [Tutorial sul branching](/it/docs/tutorial-branching)
