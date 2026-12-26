---
title: Git-liknande förgrening
description: "Behandla forkar som git-commits: frys en fork till en oföränderlig commit, namnge grenar, checka ut commits till skrivbara forkar och gå igenom historiken."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: sv
sourceHash: "bc3cbc366cf18cbc"
---

# Git-liknande förgrening

Rediacc gör forkar som skapas på ett ögonblick till en git-liknande historik. En **commit** är en fryst, bytestabil fork som inte går att montera. En **gren** är ett namn som pekar på en commit. `rdc repo checkout` gör en commit till en skrivbar fork igen, och `rdc repo merge` slår ihop två historiklinjer.

Maskinen har commiterna. Den lokala CLI-konfigurationen har grennamnen, `HEAD` och reflog, vilket är samma uppdelning som git gör mellan objekt och referenser.

## När du ska använda det

- Frys en fork som är värd att behålla, till exempel resultatet av att en AI-agent körts i en fork av produktionen, och ge den ett namn.
- Gör en commit före en riskfylld migrering för att få en återgångspunkt som inte kan ändras.
- Jämför två valfria commits med [`rdc repo diff`](/sv/docs/repo-diff).
- Slå ihop en granskad arbetslinje igen med [`rdc repo merge`](/sv/docs/repo-branching-merge).

En vanlig `rdc repo fork` räcker för en tillfällig kopia. Commits lönar sig när ett tillstånd är värt att namnge eller leverera.

## Gör en commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Forken måste vara monterad. Commiten registrerar meddelande, författare, tid och föräldracommit, och arbetsforken fortsätter oförändrad. Det går inte att göra en commit av ett oföränderligt repository: checka ut det till en skrivbar fork först.

## Skapa en gren

```bash
rdc repo branch my-app:work --branch staging
```

Detta registrerar bara ett namn i den lokala konfigurationen. Forken behöver minst en commit.

## Checka ut

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Den första formen checkar ut en commit med hela dess GUID, som `rdc repo commit` skriver ut. Ett förkortat GUID hittas inte. Med `--from` är det första argumentet ett grennamn på den arbetsforken. Utcheckningen går nästan omedelbart oavsett repositoryts storlek.

## Gå igenom historiken

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` läser kedjan av föräldracommits som registrerades vid varje commit, utan att montera något, med den nyaste först. JSON-resultatet har `success`, `start` och en array `entries`. Varje post har `guid`, `parent`, `immutable` och, när de är angivna, `message`, `author` och `committed_at`.

## Oföränderliga forkar

`rdc repo fork --immutable` skapar en fryst fork i ett steg, utan en separat commit. Den är användbar som en bas som måste vara identisk på två maskiner för [deltaöverföring](/sv/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Begränsningar

- Grennamn, `HEAD` och reflog finns i den lokala konfigurationen, inte på maskinen. En push av en commit skickar commiten, inte grennamnet.
- En commit går inte att montera. Checka ut den för att köra eller redigera den.
- Historiken är en enda kedja av föräldracommits. `log` stannar vid en commit vars metadata saknas på den tillfrågade maskinen.

## Relaterat

- [Slå ihop och städa](/sv/docs/repo-branching-merge)
- [Delta-push och delta-pull](/sv/docs/repo-branching-delta)
- [rdc repo diff](/sv/docs/repo-diff)
- [Repositoryn](/sv/docs/repositories)
- [Handledning om förgrening](/sv/docs/tutorial-branching)
