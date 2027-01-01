---
title: "Opslag en grootte van repository's"
description: "Verander de grootte van een repository, geef vrijgekomen ruimte met trim terug aan de pool en laat de machine repository's automatisch vergroten en trimmen."
category: "Guides"
tags:
  - repositories
  - storage
subcategory: workloads
order: 4.1
language: nl
sourceHash: "b29fc2faf638eb21"
---

# Opslag en grootte van repository's

De grootte van een repository is een maximum, geen toewijzing: de repository gebruikt alleen ruimte in de datastore voor gegevens die werkelijk zijn geschreven. Drie hulpmiddelen beheren dit: de grootte aanpassen voor het maximum, trim om vrijgekomen blokken aan de pool terug te geven en een groottebeleid dat beide automatisch doet.

## De grootte aanpassen

```bash
rdc repo expand my-app --size 5G    # online, grow-only, zero downtime
rdc repo resize my-app --size 20G   # offline, grow or shrink
```

`repo expand` werkt terwijl de repository aangekoppeld is en kan niet verkleinen. Voor `repo resize` moet de repository eerst ontkoppeld zijn (`rdc repo down my-app --unmount`).

## Ruimte terugwinnen met trim

Bestanden verwijderen in een repository maakt alleen ruimte vrij voor die repository. `repo trim` geeft die blokken terug aan de gedeelde pool van de datastore, online en zonder downtime.

```bash
rdc repo trim -m server-1                  # every mounted repository plus the datastore
rdc repo trim my-app                       # one repository
rdc repo trim -m server-1 --report-only    # show reclaimable space, trim nothing
rdc repo trim -m server-1 --docker         # also clear stopped containers, dangling images and build cache
```

- Een repository met een actieve back-up wordt overgeslagen en gemeld, omdat de back-up nog naar haar blokken verwijst.
- Een tweede trim direct na de eerste meldt 0 bytes. Dat is te verwachten.
- `--docker` verwijdert nooit images met een tag. `--docker-volumes` verwijdert ook ongebruikte volumes, wat gegevens wist, en is alleen via de CLI beschikbaar. `--docker` draait ook tijdens een back-up.

Gebruik `rdc repo prune` om de Docker-opslag van een repository grondiger op te ruimen (een proefuitvoering totdat u `--apply` meegeeft).

## Automatisch groottebeleid

Een beleid schakelt online automatisch vergroten en geplande trims in. De machine past het beleid om de paar minuten toe.

```bash
rdc repo policy set -m server-1 --auto-trim true                       # machine-wide default
rdc repo policy set my-app --auto-grow true --max-quota 50G            # per repository
rdc repo policy get my-app                                             # stored and effective policy
```

| Optie | Betekenis | Standaard |
|---|---|---|
| `--auto-grow` | Online vergroten wanneer het bestandssysteem de drempel overschrijdt | off |
| `--max-quota` | Bovengrens voor automatisch vergroten. Vereist bij `--auto-grow`: door die in te stellen stemt u in met overprovisionering van de pool | none |
| `--grow-threshold` | Percentage gebruikt bestandssysteem waarbij wordt vergroot | 85 |
| `--grow-step` | Groei per stap: absoluut (`10G`) of een percentage (`20%`) | 20% |
| `--grow-when-free-bytes` | Ook vergroten wanneer de vrije ruimte onder deze grootte zakt | off |
| `--auto-trim` | Geplande trims uitvoeren | off |
| `--trim-interval` | Minimum aantal uren tussen trims | 24 |

Vangrails:

- Automatisch vergroten wordt geweigerd als de vrije ruimte in de pool onder een reserve ligt.
- Automatisch vergroten wacht tussen twee vergrotingen van dezelfde repository en gaat nooit voorbij `--max-quota`.
- Niets krimpt automatisch. Het maximum verlagen blijft een handmatige `repo resize` met een ontkoppelde repository.
- Een instelling per repository gaat boven de standaard van de machine, en een herhaalde `policy set` wijzigt alleen de meegegeven opties.

Dezelfde opdracht stelt [resourcelimieten](/nl/docs/repositories-limits) in.

## Gerelateerd

- [Repository's](/nl/docs/repositories)
- [Opschonen](/nl/docs/pruning)
- [Monitoring](/nl/docs/monitoring)
