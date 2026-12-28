---
title: "Bewaarbeleid en opslag van back-ups"
description: "Leg vast hoeveel snapshotgeschiedenis u bewaart, stel vernietigende verzoeken uit en lees de actieve en wachtende opslag af."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: nl
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# Bewaarbeleid en opslag van back-ups

De server handhaaft het bewaarbeleid op de chunkopslag, dus opschonen aan de kant van de client is niet nodig. Een beleid hoort bij de afstammingslijn van een repository: een repository en haar forks delen één geschiedenis, en een beleid op de naam geldt voor de hele familie. Elke back-upstroom (één repository op één machine) is ook afzonderlijk beschermd. Het bewaarbeleid verwijdert dus nooit de nieuwste snapshots van een stroom of het huidige ankerpunt, en een fork die zijn geschiedenis opschoont, kan niet aan de ondergrens van een andere stroom komen.

Is er geen beleid vastgelegd, dan geldt een standaard van de server of het abonnement.

## Een beleid vastleggen

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. Lees met `rdc backup retention my-app` welk beleid geldt en waar het vandaan komt. Zonder naam toont de opdracht alleen de beleidsregels die zijn ingesteld, met een app en zijn forks op één regel.
2. Voer `preview` uit om te zien wat de volgende opschoonronde zou verwijderen en hoeveel ruimte die vrijmaakt. Er wordt niets verwijderd.
3. Voer `set` uit met minstens één regel. `set` vervangt alle regels, dus geef elke keer het hele beleid op. `set` zonder regels wordt geweigerd.
4. Voer `clear` uit om terug te gaan naar de standaard. Dan geldt de standaard, en die verwijdert ook oudere back-ups. Met een termijn voor uitgestelde vernietiging kan de wijziging later ingaan.

| Regel | Bewaart |
|------|-------|
| `--keep-last <n>` | De meest recente snapshots |
| `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly <n>` | De nieuwste snapshot van elk van dat aantal perioden |
| `--keep-within <duration>` | Elke snapshot binnen die tijdspanne vanaf de nieuwste van de stroom, zoals `24h` |
| `--stream <id>` | Past het beleid toe op één stroom |

Een strategie kan het beleid voor haar repository's meegeven: `rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`, en `--retention none` verwijdert het. Het beleid gaat naar de apps die de strategie zelf omvat. Een strategie die alleen een fork omvat, stelt geen beleid in, omdat een fork de geschiedenis van zijn app deelt. Om dezelfde reden verwijdert een beleid op een app ook oude back-ups van zijn forks.

Wanneer twee strategieën met verschillend beleid dezelfde app omvatten, wordt geen van beide beleidsregels verzonden, en `rdc backup schedule` noemt beide strategieën. Geef ze dezelfde `--retention`, laat de app bij een van de twee weg, of stel met `retention set` een beleid in voor de app zelf. Een beleid dat al geldt, blijft tot dan van kracht, en `rdc backup retention clear my-app` gaat terug naar de standaard.

De nieuwste snapshots die een controle hebben doorstaan, zijn ook beschermd, zie [Verifiëren en repareren](/nl/docs/backup-restore-verify).

Een enkele snapshot verwijdert u met `rdc backup snapshots delete my-app <snapshot-id>`. Gegevens die alleen door die snapshot werden gebruikt, worden 7 dagen na afloop van het [uitstel voor verwijderingen](#delayed-destruction) verwijderd. Een snapshot van een fork wordt onder de naam van de app geweigerd, geef dus de fork op, als `my-app:test`. Staat de repository van een snapshot niet meer in de configuratie, dan moet een mens die snapshot aan een terminal verwijderen en het id ervan typen.

## Nadat een repository is verwijderd

| Verwijderd | De bijbehorende cloudback-ups |
|---------|-------------------|
| Een app, door een mens die dit goedkeurt met een passkey | Ze blijven zoals ze zijn tot 7 dagen nadat de machine de schijf loslaat, of tot het [uitstel voor verwijderingen](#delayed-destruction) afloopt als dat later is. Dan worden de nieuwste 3 van elke stroom 90 dagen bewaard, en daarna verlopen ze |
| Een app, door een script of een AI, of zonder die goedkeuring | Ze blijven bestaan en tellen mee voor het quotum van het abonnement, totdat een mens ze verwijdert |
| Een app, met `rdc repo delete my-app --now --purge-backups` | Ze worden allemaal verwijderd wanneer het uitstel afloopt, ook die van de forks. Alleen een mens kan dit doen. In een script wordt de app verwijderd, blijven de back-ups ervan bestaan en eindigt de opdracht met een foutmelding die de opdracht noemt waarmee een mens ze verwijdert |
| Een fork | Ze blijven bestaan en tellen mee voor het quotum van het abonnement, totdat een mens ze verwijdert of het bewaarbeleid van de app ze weghaalt |

De machine bewaart de schijf van een app minstens 7 dagen, of helemaal niet met `--now`.

De snapshots van een verwijderde fork worden bij die van zijn app opgeslagen. Een mens verwijdert ze een voor een, zoals hierboven. `rdc backup purge my-app` verwijdert ze allemaal samen, met elke back-up van de app, wanneer het uitstel voor verwijderingen afloopt.

### De app is al verwijderd

Na een verwijdering met `--now` werkt `rdc backup purge my-app` nog. Na elke andere verwijdering staat de naam van de app niet meer in de configuratie. De back-ups verwijdert u dan met het id van de app:

```bash
rdc backup purge --lineage <id>
```

1. Neem de opdracht met het id over uit de uitvoer van de verwijdering, of voer `rdc backup purge my-app` uit, die de opdracht noemt. `rdc backup usage` toont de id's ook.
2. Typ het id nog een keer wanneer de opdracht erom vraagt.
3. Wilt u dit terugdraaien voordat het uitstel afloopt, voer dan dezelfde opdracht uit met `--cancel`.

Staan er nog forks van de app in de configuratie, dan worden hun back-ups ook verwijderd, en alleen een mens aan een terminal kan dit doen. Zonder zijn back-ups kan een app nog worden teruggehaald met `rdc repo undelete` zolang de machine de schijf bewaart.

## Uitgestelde vernietiging

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

Met een termijn van `D` dagen (0 tot 30, standaard 7) wachten het verwijderen van een snapshot, het wissen van een repository (`rdc backup purge`) en een wijziging van het bewaarbeleid die minder bewaart allemaal `D` dagen. Tot dan kunt u ze ongedaan maken met `undelete` of `purge --cancel`. Een verwijderde snapshot kunt u tijdens het wachten nog herstellen, en de eigenaar en beheerders krijgen meteen bericht. Een wijziging die meer bewaart, gaat direct in. Bij het wissen worden de gegevens verwijderd wanneer de termijn afloopt. Na het verwijderen van een snapshot of een wijziging die minder bewaart, worden de gegevens `D + 7` dagen na het verzoek verwijderd.

Beperkingen: de accountserver handhaaft de termijn, niet de objectopslag, dus dit is geen WORM-opslag. Het beschermt niet tegen een eigenaar of beheerder die de termijn uitzit, en ook niet tegen het verlies van de opslag zelf als er maar één bestemming is.

## Actieve en wachtende opslag

`rdc backup usage` meldt twee cijfers. Actief is wat bewaarde snapshots kunnen herstellen, en alleen dat telt mee voor het quotum van het abonnement. Wachtend is opslag waarnaar geen enkele bewaarde snapshot meer verwijst. Die wordt na een respijtperiode van 7 dagen verwijderd en niet in rekening gebracht.

Wachtende opslag is begrensd tot tweemaal het quotum van het abonnement. Boven die grens krijgt een stroom die minder dan 60 minuten geleden heeft vastgelegd geen nieuwe upload totdat de wachtende opslag is afgenomen, en de uitvoering mist haar [beschermingsdoel](/nl/docs/backup-restore-critical). Een stroom die elk uur of minder vaak draait, wordt nooit geweigerd. `rdc backup reconcile --check` vergelijkt de administratie van opgeslagen bytes met de opslag en eindigt met code 1 bij een verschil.

## Gerelateerd

- [Back-up en herstel](/nl/docs/backup-restore)
- [Opschonen](/nl/docs/pruning)
- [Back-upbestemmingen](/nl/docs/backup-destinations)
