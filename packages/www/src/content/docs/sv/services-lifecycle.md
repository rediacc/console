---
title: "Livscykeln för Rediaccfile"
description: "Hälsokontroller, reparationsklasser, tidsgränser och avstängningsordning för funktionerna i Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: sv
sourceHash: "34c86df1d8a0ed66"
---

# Livscykeln för Rediaccfile

Utöver `up()` och `down()` kan en Rediaccfile rapportera repositoryts hälsa och reparera det. Varje funktion har en tidsgräns, och `down()` får alltid möjlighet att bli klar innan containrarna stoppas. Grunderna finns i [Tjänster](/sv/docs/services).

## Hälsa

`health()` rapporterar repositoryts eget tillstånd med sin slutkod: `0` ok, `1` varning, `2` fel, `75` värmer fortfarande upp (en varning). Den körs vid `rdc repo health`, `rdc machine health` och i hälsospärren vid driftsättning.

- `health()` i varje Rediaccfile körs, och den sämsta nivån räknas.
- Ett repository där ingen Rediaccfile definierar `health()` rapporterar ingen kontroll, aldrig att det är friskt.
- En överskriden tidsgräns är ett fel för `rdc repo health` och `rdc machine health`. Hälsospärren vid driftsättning tolkar den som att uppvärmningen pågår och försöker igen.

## Reparation

`repair()` körs vid `rdc repo repair`, och vid `rdc machine repair` för ett repository vars `health()` inte är ok. Den körs bara när `health()` i den egna filen inte är ok, och `health()` körs igen efteråt. En `repair()` som misslyckas eller överskrider tidsgränsen är ett fel. Ett repository som fortfarande värmer upp bör lämnas i fred.

`repair()` får `REDIACC_HEALTH_LEVEL` (`warning` eller `error`) och `REDIACC_HEALTH_OUTPUT` (slutet av utdata från `health()`). En kommentarsrad anger hur säker funktionen är:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klass | Vem kör den |
|---|---|
| `auto-safe` | `rdc machine repair` och `rdc repo repair` kör den på egen hand |
| `auto-with-backup` | Körs endast med `--with-backup`, efter en lyckad ögonblicksbild |
| `operator-only` | Aldrig på egen hand. `rdc repo repair` frågar först eller tar `--yes`, och `rdc machine repair` kör den aldrig |

En `repair()` utan deklaration är `operator-only`. `window=only` begränsar körningen till maskinens underhållsfönster (se [Övervakning](/sv/docs/monitoring#repair)) om inte `--window-override` anges. När flera rader deklarerar en klass gäller den mest restriktiva.

## Tidsgränser

`up()` och `down()` får 10 minuter var. En Rediaccfile kan höja en gräns med en kommentarsrad:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Nyckel | Standard | Tak |
|---|---|---|
| `up` | 10 minuter | 60 minuter |
| `down` | 10 minuter | 15 minuter |
| `backup` | 30 sekunder | 300 sekunder |
| `health` | 30 sekunder | 300 sekunder |
| `repair` | 5 minuter | 30 minuter |

Ett direktiv kan bara höja en gräns och begränsas till sitt tak, så ett repository kan inte korta `down()` så att den tvångsavslutas. Okända nycklar ignoreras med en varning. Vid en överskriden tidsgräns uppmanas funktionen att stoppa och tvångsavslutas 10 sekunder senare.

## Avstängningsordning

Ett repositorys containrar stoppas inte förrän dess `down()` är klar. Det gäller `rdc repo down --unmount`, `machine converge`, en omstart av repositoryts Docker-tjänst och en avstängning av värden, och `down()` körs en gång per stopp.

- När `down()` överskrider tidsgränsen i ett förlopp som behöver den först, till exempel `repo down --unmount`, fortsätter containrarna att köras. `--force` fortsätter ändå.
- När `down()` överskrider tidsgränsen vid en avstängning av värden eller en omstart av tjänsten tvångsavslutas den, och stoppet går vidare.
- Om Docker-daemonen eller värden kraschar, eller vid ett strömavbrott, körs inte `down()`.

## Relaterat

- [Tjänster](/sv/docs/services)
- [Autostart och återhämtning](/sv/docs/autostart-recovery)
- [Övervakning](/sv/docs/monitoring)
