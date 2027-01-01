---
title: "Levenscyclus van de Rediaccfile"
description: "Gezondheidscontroles, herstelklassen, time-outs en de afsluitvolgorde voor functies in de Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: nl
sourceHash: "34c86df1d8a0ed66"
---

# Levenscyclus van de Rediaccfile

Naast `up()` en `down()` kan een Rediaccfile de gezondheid van de repository melden en die repareren. Elke functie heeft een tijdslimiet, en `down()` krijgt altijd de kans om klaar te zijn voordat de containers stoppen. De basis staat bij [Diensten](/nl/docs/services).

## Gezondheid

`health()` meldt de eigen toestand van de repository via de exitcode: `0` in orde, `1` waarschuwing, `2` fout, `75` nog aan het opwarmen (een waarschuwing). De functie wordt uitgevoerd bij `rdc repo health`, `rdc machine health` en bij de gezondheidscontrole tijdens een deployment.

- De `health()` van elke Rediaccfile wordt uitgevoerd en het ergste niveau telt.
- Een repository waarin geen Rediaccfile `health()` definieert, meldt geen controle, en nooit gezond.
- Een time-out is een fout voor `rdc repo health` en `rdc machine health`. De gezondheidscontrole bij een deployment leest een time-out als nog aan het opwarmen en probeert het opnieuw.

## Repareren

`repair()` wordt uitgevoerd bij `rdc repo repair`, en bij `rdc machine repair` voor een repository waarvan `health()` niet in orde is. De functie draait alleen als de `health()` van haar eigen bestand niet in orde is, en daarna draait `health()` opnieuw. Een mislukte of te lang durende `repair()` is een fout. Een repository die nog opwarmt, moet u met rust laten.

`repair()` krijgt `REDIACC_HEALTH_LEVEL` (`warning` of `error`) en `REDIACC_HEALTH_OUTPUT` (het einde van de uitvoer van `health()`). Een commentaarregel geeft aan hoe veilig de functie is:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klasse | Wie haar uitvoert |
|---|---|
| `auto-safe` | `rdc machine repair` en `rdc repo repair` voeren die zelfstandig uit |
| `auto-with-backup` | Draait alleen met `--with-backup`, na een geslaagde snapshot |
| `operator-only` | Nooit zelfstandig. `rdc repo repair` vraagt eerst om bevestiging of accepteert `--yes`, en `rdc machine repair` voert die nooit uit |

Een `repair()` zonder declaratie is `operator-only`. `window=only` beperkt de uitvoering tot het onderhoudsvenster van de machine (zie [Monitoring](/nl/docs/monitoring#repair)), tenzij `--window-override` is opgegeven. Declareren meerdere regels een klasse, dan telt de strengste.

## Time-outs

`up()` en `down()` krijgen elk 10 minuten. Een Rediaccfile kan een limiet verhogen met een commentaarregel:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Sleutel | Standaard | Maximum |
|---|---|---|
| `up` | 10 minuten | 60 minuten |
| `down` | 10 minuten | 15 minuten |
| `backup` | 30 seconden | 300 seconden |
| `health` | 30 seconden | 300 seconden |
| `repair` | 5 minuten | 30 minuten |

Een richtlijn kan een limiet alleen verhogen en wordt afgetopt op het maximum, dus een repository kan `down()` niet zo inkorten dat ze wordt afgebroken. Onbekende sleutels worden met een waarschuwing genegeerd. Bij een time-out krijgt de functie het verzoek te stoppen, en 10 seconden later wordt ze afgebroken.

## Afsluitvolgorde

De containers van een repository stoppen pas als haar `down()` klaar is. Dat geldt voor `rdc repo down --unmount`, `machine converge`, een herstart van de Docker-dienst van de repository en het afsluiten van de host, en `down()` wordt per stop één keer uitgevoerd.

- Loopt `down()` in een time-out op een pad dat de functie eerst nodig heeft, zoals `repo down --unmount`, dan blijven de containers draaien. Met `--force` gaat de opdracht toch door.
- Loopt `down()` in een time-out tijdens het afsluiten van de host of een herstart van de dienst, dan wordt de functie afgebroken en gaat het stoppen door.
- Een crash van de Docker-daemon of de host, of stroomuitval, slaat `down()` over.

## Gerelateerd

- [Diensten](/nl/docs/services)
- [Autostart en herstel](/nl/docs/autostart-recovery)
- [Monitoring](/nl/docs/monitoring)
