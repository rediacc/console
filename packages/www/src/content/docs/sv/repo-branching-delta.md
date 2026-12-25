---
title: "Delta-push och delta-pull"
description: "Överför bara de ändrade blocken i ett repository mellan maskiner, med en oföränderlig bas som finns på båda sidor."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: sv
sourceHash: "d8c930220364651e"
---

# Delta-push och delta-pull

När samma oföränderliga bas finns på två maskiner flyttar `rdc repo push` och `rdc repo pull` bara de ändrade blocken i stället för hela den krypterade avbildningen. Ett repository på 1 GB med några få ändrade block kräver bara några megabyte i överföring.

## Automatiskt delta

I normalfallet behövs ingen flagga. Efter en fullständig push behåller CLI:t den skickade avbildningen som en oföränderlig bas på båda maskinerna och noterar den. Nästa push av det repositoryt skickar bara deltat.

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

Att skicka en befintlig fork i sin helhet igen kräver `--force`, eftersom hela avbildningen då ersätts.

## Ange en bas

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` anger en oföränderlig commit som finns på båda maskinerna. Den måste vara identisk på båda sidor, vilket en commit eller en `--immutable`-fork garanterar.
- `--strategy <auto|physical|shared>` styr hur ändrade block upptäcks. `auto` är rätt i nästan alla fall.
- `pull --force` skriver över ett befintligt lokalt repository.

## Begränsningar

- Deltaöverföring fungerar bara mellan maskiner. En push till objektlagring i molnet skickar alltid hela avbildningen.
- Basen måste finnas och vara byte för byte identisk på båda maskinerna.

Se [handledningen om deltaöverföring](/sv/docs/tutorial-delta-transfer) för en genomgång.

## Relaterat

- [Git-liknande förgrening](/sv/docs/repo-branching)
- [Migrera ett repository](/sv/docs/repositories-migrate)
