---
title: "Push e pull delta"
description: "Trasferisci tra macchine solo i blocchi modificati di un repository, usando una base immutabile presente a entrambe le estremità."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: it
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# Push e pull delta

Quando la stessa base immutabile esiste su due macchine, `rdc repo push` e `rdc repo pull` spostano solo i blocchi modificati invece dell'intera immagine cifrata. Un repository da 1 GB con pochi blocchi modificati si trasferisce in megabyte.

## Delta automatico

Nel caso normale non serve alcun flag. Dopo un push completo, la CLI conserva l'immagine inviata come base immutabile su entrambe le macchine e la registra. Il push successivo di quel repository invia solo il delta.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Un nuovo push completo di un fork esistente richiede `--force`, perché sostituisce l'intera immagine.

## Fissare una base

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` indica un commit immutabile presente su entrambe le macchine. Deve essere identico a entrambe le estremità, cosa che un commit o un fork `--immutable` garantisce.
- `--strategy <auto|physical|shared>` controlla come vengono rilevati i blocchi modificati. `auto` va bene quasi sempre.
- `pull --force` sovrascrive un repository locale esistente.

## Limiti

- Il trasferimento delta funziona solo tra macchine. Un push verso un object storage cloud invia sempre l'immagine completa.
- La base deve essere presente e identica byte per byte su entrambe le macchine.

Vedi il [tutorial sul trasferimento delta](/it/docs/tutorial-delta-transfer) per un'esecuzione guidata.

## Correlati

- [Branching in stile Git](/it/docs/repo-branching)
- [Migrare un repository](/it/docs/repositories-migrate)
