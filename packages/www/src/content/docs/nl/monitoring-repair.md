---
title: "Monitoring: repareren"
description: "Pas de veilige oplossingen toe voor bevindingen over de gezondheid van machines en repository's, stel een onderhoudsvenster in en los botsingen van ACME-challenges op."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: nl
sourceHash: "c839e2225723c3cc"
---

# Monitoring: repareren

`rdc machine health` rapporteert alleen. `rdc machine repair` pakt de bevindingen aan waarvoor een veilige oplossing bestaat en controleert daarna de machine opnieuw. Elke oplossing gaat eerst na of de bevinding nog bestaat, dus bij een tweede uitvoering is er niets te doen.

## Een reparatie uitvoeren

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Voer de opdracht met `--dry-run` uit om te zien wat er zou gebeuren.
2. Voer de opdracht zonder die optie uit om de standaard toegestane oplossingen toe te passen.
3. Lees de hercontrole aan het einde. De exitcode is `0` als er niets overblijft, `1` als er waarschuwingen of punten overblijven die alleen de beheerder mag uitvoeren, en `2` als er een fout of kritieke bevinding overblijft of een oplossing is mislukt. Repair eindigt nooit met `3`.

Elke actie wordt onder de tag `rediacc-repair` in het journaal van de machine geschreven en staat in de array `actions` van `--output json`.

## Klassen van oplossingen

| Klasse | Gedrag |
|---|---|
| `auto-safe` | Wordt standaard uitgevoerd |
| `auto-with-backup` | Wordt alleen met `--with-backup` uitgevoerd, na een geslaagde snapshot; een mislukte snapshot annuleert de oplossing |
| `operator-only` | Wordt nooit uitgevoerd. De opdracht toont wat u handmatig moet uitvoeren |

Alles wat gegevens met een naam verwijdert of geld kost, is `operator-only`.

| Bevinding | Oplossing |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trim, en daarna gestopte containers, losse volumes en ongebruikte images opschonen |
| `container.unhealthy`, `container.restart-loop` | De container herstarten |
| Een Rediacc-dienst draait nog een vervangen versie (de code eindigt op `.binary.replaced`) | De betrokken repositorydiensten herstarten (alleen in het onderhoudsvenster) |
| `cert.expiry.near` | De proxy herstarten, zodat die de vernieuwing opnieuw probeert |
| `acme.challenge.cname-shared` | Een ACME-ankerrecord toevoegen (zie hieronder) |
| `repo.health.warning`, `repo.health.error` | De `repair()` van de repository uitvoeren |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Wordt getoond als een opdracht om uit te voeren |

Bevindingen zonder oplossing, zoals SMART-fouten, temperatuur, geheugen en een mislukte verificatie van een back-up, worden alleen gemeld. Opschonen raakt nooit de thuismappen van hubgebruikers.

## Onderhoudsvenster

Sommige oplossingen worden alleen uitgevoerd binnen het onderhoudsvenster van de machine, geschreven als `HH:MM-HH:MM` in UTC (het mag over middernacht heen lopen). Een machine zonder venster voert ze nooit uit eigen beweging uit.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

Met `--window-override` voert u oplossingen die aan het venster gebonden zijn handmatig uit.

## Reparatie van een repository

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

De opdracht voert de `repair()`-functies uit die een Rediaccfile declareert ([Diensten](/nl/docs/services)), met dezelfde klassen. Een `repair()` zonder declaratie is `operator-only` en wordt alleen na een vraag om bevestiging of met `--yes` uitgevoerd. Daarna wordt de gezondheid opnieuw gecontroleerd, en de exitcode volgt het eindniveau: `0` ok of geen controle, `1` waarschuwing, `2` fout of een mislukte reparatie.

## Botsingen van ACME-challenges

Een wildcard-DNS-record dat een CNAME is, zorgt dat elke naam `_acme-challenge.<host>` die CNAME volgt, zodat de vernieuwingen van certificaten botsen. De oplossing voegt bij elke botsende naam een TXT-record toe met de waarde `rediacc-acme-anchor`, met het Cloudflare-token van de proxy, en herstart daarna de proxy. Bestaande records worden nooit gewijzigd. Dit gebeurt ook tijdens `rdc machine infra push`.

Bij een bewuste delegatie, zoals `_acme-challenge.mail.example.com` dat naar een andere zone verwijst, zet u de naam van het certificaat in `ACME_DELEGATED_NAMES` in het bestand `config.env` van de proxy. Vermelde namen krijgen nooit een anker en worden niet gemeld. Zonder bruikbaar Cloudflare-token blijft de bevinding bij een delegatie `operator-only`. Als de controle een naam niet in DNS kan opzoeken, meldt ze `acme.challenge.unknown` als waarschuwing.

## Gerelateerd

- [Monitoring](/nl/docs/monitoring)
- [Diensten](/nl/docs/services)
- [Repository's](/nl/docs/repositories)
