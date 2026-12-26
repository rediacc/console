---
title: Taken, tickets en polling
description: Hoe opdrachten op het machinevlak als taken draaien, hoe clients opnieuw aanhaken en wat er met vervolgstappen gebeurt
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: nl
sourceHash: "5d54f2b562339fb8"
---

# Taken, tickets en polling

Elke opdracht op het machinevlak draait als een taak op de machine. Een verbroken verbinding stopt het werk nooit, en elke client kan de taak met haar id weer oppakken. Zie [Proxy en executor](/nl/docs/proxy-and-executor) voor het uitvoeringsmodel.

## Venster voor aanhaken

De executor streamt de gebeurtenissen van een taak maximaal 20 seconden, met elke 10 seconden een heartbeat als het stil is.

- Een taak die binnen het venster klaar is, geeft haar resultaat in hetzelfde verzoek terug.
- Een langere taak geeft `state: running` met het taak-id terug, na een regel die de machine en eventuele overlappende taken noemt.

Daarna vraagt de client de gebeurtenissen op na de laatste regel die hij heeft gezien, met langere pauzes na lege antwoorden, en hij kan de taak annuleren. Beide aanroepen passen hetzelfde beleid toe als de opdracht die de taak heeft gestart.

## Taken beheren met de CLI

Elke aanroep schrijft een ticket in de configuratiemap van de CLI.

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` eindigt met de exitcode van de taak. Als de taak is geslaagd, maar een vervolgstap is mislukt of nog openstaat, eindigt de opdracht met 1. Ctrl-C tijdens het volgen haakt af zonder te annuleren.

## Vervolgstappen

Werk dat op een taak volgt, zoals een resultaat in de configuratie vastleggen of een overzicht tonen, is een **stap** die op het ticket en op de machine wordt vastgelegd. Een stap wordt één keer uitgevoerd, op de plek die het eerst ziet dat de taak klaar is: de opdracht zelf, `rdc job wait`, de melding bij de volgende opdracht of de polling van de executor.

- Een stap voor succes wordt alleen uitgevoerd als de taak is geslaagd. Een stap voor mislukking, zoals een rollback, wordt alleen uitgevoerd als de taak is mislukt of geannuleerd.
- Een taak die binnen het venster voor aanhaken klaar is, voert haar stappen uit, ook als de client de verbinding heeft verbroken.
- Stappen worden alleen uitgevoerd voor de configuratie die de taak heeft gestart. Elke andere configuratie toont `N steps pending for config <name>`.
- De melding bij de volgende opdracht voert openstaande stappen maximaal 20 seconden uit, alleen bij interactieve uitvoer als tekst. Met `-o json`, `-q` of MCP voert ze niets uit en toont ze `steps pending: rdc job wait <id>` op stderr.
- Een stap die wordt uitgevoerd nadat zijn opdracht is beëindigd, doet niets als datgene waarvoor hij bedoeld was intussen is veranderd. Voordat hij iets definitief verwijdert, vraagt hij het aan een persoon achter een terminal; als geen persoon kan antwoorden, verwijdert hij het niet en noemt hij de opdracht die moet worden uitgevoerd.
- Zolang stappen wachten, blijft de dienst draaien, maar DNS-namen, synchronisatie van certificaten, het URL-overzicht na `repo up`, back-upplanningen van een fork, migratie of herstel, en het basisrecord voor de volgende push lopen vertraging op. `rdc job list` toont `steps pending`.

## Overlappende taken

Een start die overlapt met een lopende taak op dezelfde repository of machine, toont een waarschuwing met de opdracht om bij die taak aan te haken. Weigert het overlapbeleid de start, dan eindigt de opdracht met 15 (`BUSY`) en noemt de weigering de overlappende taken.

## Opdrachten die geen taken zijn

Interactieve opdrachten (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i`, `repo logs -f`), overdrachten aan de clientkant (`repo sync upload`, `download` en `status`, `backup upload` en `download`), de `job`-opdrachten, `serve`, `cluster kubeconfig` en `machine access push` draaien niet als taken. De lokale OpenTofu-delen van `machine provision` en `deprovision` draaien op de client. Elke andere opdracht op het machinevlak is een taak.

## Bewaartermijn

| Taak | Bewaard gedurende |
|---|---|
| Voltooide taak die alleen leest | 1 uur |
| Elke andere voltooide taak | 7 dagen |
| Taak met een niet-opgehaalde stap | 7 dagen |
| Lopende taak | Wordt nooit opgeruimd |

De spool bevat maximaal 2000 voltooide taken en 256 MiB. Daarboven worden de oudste eerst verwijderd, maar taken met niet-opgehaalde stappen worden overgeslagen. Het opruimen gebeurt wanneer een taak start, hooguit één keer per uur.

## Gerelateerd

- [Proxy en executor](/nl/docs/proxy-and-executor)
- [Webconsole](/nl/docs/web-console)
- [Toegang van de executor en machinepassen](/nl/docs/proxy-and-executor-access)
