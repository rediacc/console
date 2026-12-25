---
title: "Regels voor live migratie"
description: "Label containers voor checkpoint en herstel, en schrijf applicaties die een herstel doorstaan."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: nl
sourceHash: "2ad4f41271fe5115"
---

# Regels voor live migratie

Checkpoint en herstel (CRIU) slaat de geheugentoestand van draaiende containers op, zodat ze verdergaan waar ze zijn gestopt, op dezelfde machine of op een andere. U zet het per container aan, en applicaties moeten de verbroken verbindingen verdragen die een herstel veroorzaakt.

## Aanzetten met een label

Voeg `rediacc.checkpoint=true` toe aan elke container waarvan de procestoestand behouden moet blijven. Containers zonder het label, zoals databases en caches, starten schoon en herstellen met hun eigen mechanismen (een write-ahead log of een append-only bestand). CRIU wordt geïnstalleerd door `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Stel CRIU-capabilities niet handmatig in. `renet compose` voegt het minimum toe dat een container met label nodig heeft: een kleine set extra capabilities, geen AppArmor-beperking en de user namespace van de host. Containers zonder het label behouden de strengere standaardinstelling. Het standaard seccomp-profiel van Docker blijft actief.

## Checkpointprocedures

| Opdracht | Effect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Slaat de procestoestand op vóór het stoppen. De volgende `repo up` herstelt deze. Dit is de belangrijkste procedure op dezelfde machine. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Legt geheugen- en schijftoestand van containers met label vast en zet het volume over. Het herstel doet u op het doel. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Kloont de toestand van de draaiende bovenliggende repository naar een fork. `repo up` van de fork herstelt deze terwijl de bovenliggende repository blijft draaien. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Verplaatst een repository met haar procestoestand. |
| `rdc repo up <repo> --skip-checkpoint` | Negeert de opgeslagen toestand en start schoon. |

`repo up` herstelt checkpointgegevens automatisch wanneer die bestaan. Het herstel volgt `depends_on` van compose: eerst starten de databases en worden ze gezond, daarna worden de applicatiecontainers met label hersteld.

Herstelde processen die adressen van de bovenliggende repository vasthouden, komen in plaats daarvan uit bij de eigen diensten van de fork. Ze gebruiken dus de gegevens van de fork en nooit die van de bovenliggende repository.

## Applicaties schrijven die een herstel doorstaan

- **TCP-verbindingen zijn na een herstel verouderd.** Geen enkele ondersteunde procedure behoudt bestaande verbindingen, dus elke blijvende verbinding (databasepools, websockets, wachtrijen) moet `ECONNRESET` afhandelen en opnieuw verbinden.
- Gebruik bibliotheken voor verbindingspools die automatisch opnieuw verbinden.
- Voeg een vangnet toe voor fouten door verouderde sockets die vanuit de interne werking van bibliotheken komen, zoals een `uncaughtException`-handler in Node.js.
- Laat het herstartbeleid met rust. Dit wordt automatisch beheerd.
- Verbind met andere diensten via de dienstnaam, niet via DNS-namen van Docker.

Het [heartbeat-sjabloon](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) is een referentie-implementatie.

## Gerelateerd

- [Regels van Rediacc](/nl/docs/rules-of-rediacc)
- [Back-up en herstel](/nl/docs/backup-restore)
- [Repository's](/nl/docs/repositories)
- [Tutorial over live migratie](/nl/docs/tutorial-live-migration)
