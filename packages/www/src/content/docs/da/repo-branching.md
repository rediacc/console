---
title: "Git-lignende branching"
description: "Behandl forks som git-commits: frys en fork til et uforanderligt commit, navngiv branches, check commits ud til skrivbare forks, og gennemgå historikken."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: da
sourceHash: "bc3cbc366cf18cbc"
---

# Git-lignende branching

Med Rediacc bliver øjeblikkelige forks til en git-lignende historik. Et **commit** er en frossen, byte-stabil fork, der ikke kan monteres. En **branch** er et navn, der peger på et commit. `rdc repo checkout` gør et commit til en skrivbar fork igen, og `rdc repo merge` samler to historiklinjer.

Maskinen opbevarer commits. Den lokale CLI-konfiguration opbevarer branchnavnene, `HEAD` og reflog, hvilket er den samme opdeling, som git laver mellem objekter og refs.

## Hvornår du skal bruge det

- Frys en fork, der er værd at beholde, for eksempel resultatet af en AI-agents kørsel i en fork af produktionen, og giv den et navn.
- Lav et commit før en risikabel migrering for at få et tilbagerulningspunkt, der ikke kan ændres.
- Sammenlign to vilkårlige commits med [`rdc repo diff`](/da/docs/repo-diff).
- Flet et gennemgået arbejdsforløb tilbage med [`rdc repo merge`](/da/docs/repo-branching-merge).

En almindelig `rdc repo fork` er nok til en kopi, du smider væk. Commits betaler sig, når en tilstand er værd at navngive eller sende videre.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Forken skal være monteret. Committet registrerer besked, forfatter, tidspunkt og forælder, og arbejdsforken fortsætter uændret. Det afvises at committe et uforanderligt repository: check det først ud til en skrivbar fork.

## Branch

```bash
rdc repo branch my-app:work --branch staging
```

Dette registrerer kun et navn i den lokale konfiguration. Forken skal have mindst ét commit.

## Check ud

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Den første form checker et commit ud via hele dets GUID, som `rdc repo commit` udskriver. Et forkortet GUID bliver ikke fundet. Med `--from` er det første argument et branchnavn på den pågældende arbejdsfork. Checkout sker næsten øjeblikkeligt uanset repositoryets størrelse.

## Gennemgå historikken

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` læser forældrekæden, der blev registreret ved commit, uden at montere noget, med den nyeste først. JSON-resultatet har `success`, `start` og et array `entries`. Hver post har `guid`, `parent`, `immutable` og, når de er sat, `message`, `author` og `committed_at`.

## Uforanderlige forks

`rdc repo fork --immutable` opretter en frossen fork i ét trin uden et separat commit. Det er nyttigt som en base, der skal være identisk på to maskiner til [delta-overførsel](/da/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Begrænsninger

- Branchnavne, `HEAD` og reflog ligger i den lokale konfiguration, ikke på maskinen. Et push af et commit sender committet, ikke branchnavnet.
- Et commit kan ikke monteres. Check det ud for at køre eller redigere det.
- Historikken er en enkelt forældrekæde. `log` stopper ved et commit, hvis metadata mangler på den maskine, du spørger.

## Relateret

- [Flet og ryd op](/da/docs/repo-branching-merge)
- [Delta-push og delta-pull](/da/docs/repo-branching-delta)
- [rdc repo diff](/da/docs/repo-diff)
- [Repositories](/da/docs/repositories)
- [Tutorial om branching](/da/docs/tutorial-branching)
