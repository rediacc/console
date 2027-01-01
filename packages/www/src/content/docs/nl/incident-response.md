---
title: "Incidentrespons: onderzoeken, melden en bewijs bewaren"
description: "Open een onderzoek naar een repository of machine, verifieer het bewijs, meld een incident om het bewijs te bevriezen en de klokken van 24 uur en 72 uur te starten, en exporteer het met rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: nl
sourceHash: "6d60d39c552007d6"
---

# Incidentrespons

Deze werkwijze gaat over een incident in de eigen repository's van een klant. Ze leest de gegevens die in [Forensisch onderzoek](/nl/docs/forensics) zijn beschreven. Voor de accounts die Rediacc host, zijn deze gegevens gepland en nog niet beschikbaar. Incidenten in de eigen systemen van Rediacc volgen [Reactie op beveiligingsincidenten](/nl/docs/security-incident-response).

## Toegang

Voor onderzoek is een betaald abonnement en de rol van eigenaar of beheerder nodig. Om een onderzoek te openen moet u zich kort geleden opnieuw hebben geauthenticeerd. Daarna blijft het onderzoek 60 minuten open. Elke weergave wordt in het auditlogboek vastgelegd. De ondersteuning van Rediacc ziet de gegevens alleen met een machtiging die de klant afgeeft, die hoogstens 7 dagen geldt en op elk moment kan worden ingetrokken.

Lezen via de CLI vereist het recht `forensics:read`, en een incident melden en sluiten vereist `incident:manage`. Eigenaren en beheerders krijgen beide na een verhoogde goedkeuring in de browser in het portaal.

## De tijdlijn lezen

**Onderzoeken** in het portaal vraagt eerst om een app of server en om een tijd. De lijst markeert elke app en server die geen gegevens heeft gestuurd. De pagina van een app en de pagina van een server hebben een knop **Onderzoeken** die direct naar de bijbehorende tijdlijn leidt.

De pagina Onderzoeken voegt voor één repository of machine de auditgebeurtenissen, uitvoeringen, netwerkstromen, geopende bestanden en afwijkingen samen tot een tijdlijn, voor een periode van maximaal 31 dagen. Een periode zonder bewijs verschijnt als een regel met een hiaat, met de naam van de machine en de reden. Dezelfde gegevens zijn via de CLI beschikbaar:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` en `--until` accepteren een tijdstip volgens ISO 8601 of een tijdsduur terug vanaf nu, zoals `90m`, `24h` of `7d`. De standaardperiode is de laatste 24 uur.

## Het bewijs verifiëren

**Bewijs verifiëren** berekent in de browser de hashketens voor de periode opnieuw en toont elk hiaat en elke wijziging. Bewijs groter dan 2 GiB is te groot voor de browser, dus verifieer het dan vanuit een map:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

De opdracht eindigt met `1` als ze een hiaat of een wijziging vindt. Met `--machine-key` geeft u een machinesleutel van 64 tekens van buiten de map op. De optie kan worden herhaald.

## Een incident melden

Als u een incident meldt, wordt het bewijs bevroren: het incident wordt vastgelegd met de periode, de melder en het tijdstip van kennisname, het bewijs uit die periode wordt beschermd tegen verwijdering, van de repository wordt een fork gemaakt als snapshot met de tag `incident-<id>`, en de registratie schakelt over op `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Drie klokken starten op het tijdstip van kennisname. Dat kan vóór het moment liggen waarop u het incident meldt, nooit erna:

| Klok | Uiterlijk |
|---|---|
| Vroegtijdige waarschuwing | 24 uur na kennisname |
| Melding | 72 uur na kennisname |
| Eindverslag | Eén kalendermaand na de melding |

`rdc incident status [id]` toont elke klok als in afwachting, te voldoen binnen 6 uur, te laat of klaar.

Als een stap op een machine mislukt, blijft de vastlegging behouden, eindigt de opdracht met `1` en noemt ze de opdracht die alleen de mislukte stappen herhaalt:

```bash
rdc incident declare mail --resume <id>
```

`--resume` behoudt de oorspronkelijke periode en het tijdstip van kennisname, en kan daarom niet samen met `--since`, `--until` en `--aware-at` worden gebruikt.

## Het bewijs exporteren

```bash
rdc incident export <id> --out ./incident-evidence
```

De export bevat de vastlegging van het incident, de tijdlijn en de ruwe bewijsbestanden. De ketens worden onderweg geverifieerd, met het resultaat in `verification.json`. De opdracht eindigt met `1` als het bewijs een hiaat of een wijziging toont. Met `--stage` schrijft ze in plaats daarvan een ondertekend rapport ([Incidentrapporten](/nl/docs/incident-reports)).

## Een incident sluiten

```bash
rdc incident close <id>
```

De bescherming van het bewijs eindigt 30 dagen na het sluiten.

## Gerelateerd

- [Forensisch onderzoek](/nl/docs/forensics)
- [Incidentrapporten](/nl/docs/incident-reports)
- [Reactie op beveiligingsincidenten](/nl/docs/security-incident-response)
