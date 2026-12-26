---
title: "Forensisch onderzoek: bewijs vanuit een gecompromitteerde repository"
description: "Leg netwerkstromen en het openen van gevoelige bestanden per repository vast op een gekozen niveau, bewaard als ondertekend, geschakeld bewijs dat een compromittering overleeft."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: nl
sourceHash: "a4fb641949a85020"
---

# Forensisch onderzoek

Forensisch onderzoek beantwoordt twee vragen nadat software in een repository is gecompromitteerd: wanneer zijn er gegevens weggehaald, en welke. Rediacc kan geen gat in software van derden dichten, dus legt Rediacc bewijs vast dat de compromittering overleeft. Een collector op de machine schrijft de records buiten de repository, en ze worden verzonden naar opslag die de beheerders van de klant niet kunnen wijzigen. Voor de accounts die Rediacc host, is deze opslag gepland en nog niet beschikbaar, dus worden daar geen records bewaard.

De records bewijzen volume, bestemming en tijdstip, niet de inhoud. De [werkwijze bij incidenten](/nl/docs/incident-response) leest ze, en [incidentrapporten](/nl/docs/incident-reports) maken er ondertekende documenten voor een toezichthouder van.

## Wat wordt vastgelegd

De vastlegging is per repository.

| Record | Inhoud |
|---|---|
| Netwerkstroom | Tijd, proces, doeladres en poort, protocol, bytes uit en in, DNS-naam, ASN en land indien bekend |
| Bestand geopend | Tijd, proces en pad, voor een pad op de lijst met gevoelige bestanden |
| Heartbeat | Een ondertekende markering in elke batch, zodat een gestopte collector als gat zichtbaar is en niet als stilte |

De standaardlijst met gevoelige bestanden omvat `.env`-bestanden, sleutels, certificaten, wachtwoorddatabases en databasedumps. Een repository kan de lijst uitbreiden of vervangen. Payloads en de inhoud van bestanden worden nooit vastgelegd.

## Het vastleggingsniveau instellen

Elke repository heeft één niveau. Een hoger niveau legt alles vast wat een lager niveau vastlegt.

| Niveau | Vastgelegd |
|---|---|
| `basic` | Elke 5 minuten een samenvatting per bestemming, poort en protocol |
| `standard` | Elke minuut een stroomrecord, met proces en DNS-naam |
| `full` | Standard, plus het openen van bestanden op gevoelige paden |

```bash
rdc forensics level mail standard
```

Het niveau is begrensd tot wat het abonnement omvat, en een abonnement zonder quotum voor forensisch onderzoek legt niets vast. Forensisch onderzoek is alleen voor betaalde abonnementen, en na een upgrade begint u zonder geschiedenis. Het quotum voor forensisch onderzoek van een abonnement is een kwart van het quotum voor back-upopslag ([Prijzen](/nl/pricing)).

Een repository waarvan het uitgaande verkeer ver boven de eigen norm uitkomt, schakelt automatisch 24 uur lang over naar `full` ([Forensisch onderzoek: detectie](/nl/docs/forensics-detection)).

## Quotum en bewaartermijn

Als het quotum vol is, worden eerst de oudste records verwijderd. De nieuwste 7 dagen zijn vergrendeld en worden nooit verwijderd. Als alleen al de vergrendelde records het quotum overschrijden, worden nieuwe batches geweigerd, en het niveau zakt naar `basic` als de verwachte hoeveelheid nieuwe records niet meer zou passen. Eigenaren en beheerders krijgen een melding bij 80 procent van het quotum, bij het terugzakken naar `basic` en bij een weigering.

Records binnen een gemeld incident worden bewaard tot 30 dagen nadat het incident is afgesloten ([Incidentrespons](/nl/docs/incident-response)).

## Integriteit

Records worden elke 30 seconden in batches verzonden. Elke batch wordt door de machine ondertekend en aan de vorige geschakeld, dus een verwijderde of bewerkte batch verbreekt de keten. De machine kan records toevoegen, maar niet overschrijven of verwijderen. Bij verlies van de verbinding wachten de batches op de machine. Dagelijkse auditbestanden zijn op dezelfde manier geschakeld.

`rdc forensics verify` en de knop **Bewijs verifiëren** op de onderzoekspagina berekenen de ketens opnieuw en tonen elk gat en elke bewerking.

## Wat Rediacc kan lezen

De accountserver leest bestemmingen, poorten, procesnamen, DNS-namen, aantallen bytes en gevoelige bestandspaden, omdat de tijdlijn en de detectie die nodig hebben. Inkomende clientadressen worden ingekort opgeslagen en na 30 dagen volledig verwijderd, en de keten blijft verifieerbaar. Uitgaande bestemmingen blijven volledig, omdat zij het bewijs zijn.

Klanten lezen records via een onderzoek, waarvoor een betaald abonnement en de rol van eigenaar of beheerder nodig zijn, en waarvoor u kort daarvoor opnieuw moet zijn ingelogd. Elke inzage komt in het auditlogboek. De ondersteuning van Rediacc ziet forensische gegevens alleen met een tijdelijke machtiging die de klant afgeeft. De verwerkingsvoorwaarden staan in de [verwerkersovereenkomst](/nl/data-processing-agreement).

## Gerelateerd

- [Forensisch onderzoek: detectie](/nl/docs/forensics-detection)
- [Incidentrespons](/nl/docs/incident-response)
- [Incidentrapporten](/nl/docs/incident-reports)
