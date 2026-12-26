---
title: "Regels voor live migratie"
description: "Wat rdc in deze versie doet met --checkpoint en --skip-checkpoint, en wat de optie tot nu toe nodig had."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: nl
sourceHash: "9bf150bef905c00f"
---

# Regels voor live migratie

> `--checkpoint` wordt in deze versie niet geaccepteerd. De app start vanaf zijn schijf. Deze pagina beschrijft wat in een latere versie mogelijk terugkomt.

| Opdracht | Effect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Geweigerd in deze versie. De app start vanaf zijn schijf. |
| `rdc repo up <repo> --skip-checkpoint` | Geen effect in deze versie: de app start altijd vanaf zijn schijf. |

## In een latere versie

De optie komt in een latere versie mogelijk terug. Dit is wat ze tot nu toe nodig had.

Checkpoint en herstel (CRIU) slaat de geheugentoestand van draaiende containers op, zodat ze verdergaan waar ze zijn gestopt, op dezelfde machine of op een andere. U zet het per container aan, en applicaties moeten de verbroken verbindingen verdragen die een herstel veroorzaakt.

### Aanzetten met een label

Voeg `rediacc.checkpoint=true` toe aan elke container waarvan de procestoestand behouden moet blijven. Containers zonder het label, zoals databases en caches, starten schoon en herstellen met hun eigen mechanismen (een write-ahead log of een append-only bestand). CRIU wordt geïnstalleerd door `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Stel CRIU-capabilities niet handmatig in. `renet compose` voegt het minimum toe dat een container met label nodig heeft: een kleine set extra capabilities, geen AppArmor-beperking en de user namespace van de host. Containers zonder het label behouden de strengere standaardinstelling. Het standaard seccomp-profiel van Docker blijft actief.

### Checkpointprocedures

`repo up` herstelt checkpointgegevens automatisch wanneer die bestaan. De geheugenimage wordt alleen teruggezet als er sinds het maken ervan niets op de schijf heeft gedraaid. Anders start de app vanaf zijn schijf, en rdc meldt dat. Het herstel volgt `depends_on` van compose: eerst starten de databases en worden ze gezond, daarna worden de applicatiecontainers met label hersteld.

Herstelde processen die adressen van de bovenliggende repository vasthouden, komen in plaats daarvan uit bij de eigen diensten van de fork. Ze gebruiken dus de gegevens van de fork en nooit die van de bovenliggende repository.

### Applicaties schrijven die een herstel doorstaan

- **TCP-verbindingen zijn na een herstel verouderd.** Geen enkele ondersteunde procedure behoudt bestaande verbindingen, dus elke blijvende verbinding (databasepools, websockets, wachtrijen) moet `ECONNRESET` afhandelen en opnieuw verbinden.
- Gebruik bibliotheken voor verbindingspools die automatisch opnieuw verbinden.
- Voeg een vangnet toe voor fouten door verouderde sockets die vanuit de interne werking van bibliotheken komen, zoals een `uncaughtException`-handler in Node.js.
- Laat het herstartbeleid met rust. Dit wordt automatisch beheerd.
- Verbind met andere diensten via de dienstnaam, niet via DNS-namen van Docker.

Het [heartbeat-sjabloon](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) is een referentie-implementatie.

### Limieten van checkpoint en herstel

Checkpoints hebben deze beperkingen:

- **Kernel.** Linux 6.1 of nieuwer op beide machines.
- **Host-netwerk.** Van containers met aangepaste netwerkconfiguraties kan geen checkpoint worden gemaakt.
- **Geheugen.** Het checkpoint is zo groot als het residente geheugen van het proces. Een proces dat 4 GB cachet, levert een checkpoint van 4 GB op.
- **Live fork op dezelfde machine.** `rdc repo fork <name> --tag <tag> --checkpoint` gevolgd door `rdc repo up` werkt terwijl de bovenliggende repository draait. Herstelde processen worden van de adressen van de bovenliggende repository omgeleid naar die van de fork, en het eerste hergebruik van een herstelde TCP-verbinding mislukt nog steeds.

## Gerelateerd

- [Regels van Rediacc](/nl/docs/rules-of-rediacc)
- [Back-up en herstel](/nl/docs/backup-restore)
- [Repository's](/nl/docs/repositories)
- [Tutorial over live migratie](/nl/docs/tutorial-live-migration)
