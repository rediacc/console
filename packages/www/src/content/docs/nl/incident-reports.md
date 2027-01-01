---
title: "Incidentrapporten: gefaseerd, ondertekend en verifieerbaar"
description: "Maak de vroegtijdige waarschuwing, de melding en het eindverslag van een incident als JSON, STIX 2.1 of pdf, ondertekend en verifieerbaar, met velden die zijn gekoppeld aan NIS2 en de AVG."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: nl
sourceHash: "e5e95424f08100dd"
---

# Incidentrapporten

Een gemeld incident ([Incidentrespons](/nl/docs/incident-response)) levert drie rapporten in fasen op om bij een toezichthouder in te dienen. De rapporten zijn gepland en nog niet beschikbaar voor de accounts die Rediacc host. Rediacc maakt de documenten op basis van het bewijsmateriaal. Of een incident significant of meldingsplichtig is, blijft het oordeel van de klant, en elk rapport vermeldt dat. Rediacc dient niets in namens de klant.

## Fasen

Elke fase neemt de onderdelen van de vorige over.

| Fase | Termijn | Voegt toe |
|---|---|---|
| Vroegtijdige waarschuwing | 24 uur na kennisname | Kop, tijdlijn, indicatoren van aantasting, vermoeden van kwade opzet en grensoverschrijdende gevolgen |
| Melding | 72 uur na kennisname | Eerste beoordeling, gevolgen voor gegevens en ATT&CK-technieken |
| Eindverslag | Eén kalendermaand na de melding | Grondoorzaak en beperkende maatregelen |

Het eindverslag volgt op een melding, maak dus eerst de melding. Elk feit vermeldt hoe het bekend is: waargenomen in het bewijsmateriaal, ingevoerd door de klant of afgeleid. Een afgeleid feit heeft een betrouwbaarheidsniveau en een reden. De beoordeling, gegevenscategorieën, lidstaten, vermoedelijke oorzaak, genomen maatregelen, het contactpunt en de technieken worden op de incidentpagina ingevoerd voordat u genereert.

## Een rapport maken

Waar de rapporten beschikbaar zijn, maakt u ze zo:

1. Open de incidentpagina en vul in wat de klant voor deze fase moet aanleveren.
2. Download de fase in het gewenste formaat, of voer uit:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` geldt alleen samen met `--stage` en is standaard `json`. Het bestand krijgt de naam van het rapport-id.

| Formaat | Gebruik |
|---|---|
| JSON | De canonieke, verifieerbare vorm |
| STIX 2.1 | Een bundel indicatoren voor tools voor dreigingsinformatie |
| Pdf | Een leesbaar document met de disclaimer, een QR-code en de rapporthash in elke voettekst |

Pdf-rapporten zijn beschikbaar in alle talen van de website.

## Een rapport verifiëren

Elk rapport is ondertekend, dus elke wijziging na ondertekening wordt opgemerkt. Er zijn drie controles:

- **Verificatiepagina.** De QR-code op de pdf opent `/account/verify/report/<id>`. De controle draait in de browser en er wordt niets geüpload. Een JSON-bestand wordt volledig gecontroleerd. Een pdf kan alleen met de rapporthash worden vergeleken, verifieer dus de JSON waaruit de pdf is gemaakt.
- **CLI.** Voor een JSON-rapport:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  De opdracht eindigt met `1` wanneer de inhoud of de handtekening niet klopt.
- **Bewijsstempel.** In elk rapport staat het resultaat van **Bewijs verifiëren** voor de periode.

## Koppeling van velden

De velden van het rapport sluiten aan op NIS2 art. 23, lid 4, en AVG art. 33, lid 3, zodat de inhoud wordt overgenomen zonder opnieuw te typen. Het sjabloon van DORA voor ernstige incidenten (Uitvoeringsverordening (EU) 2025/302, bijlage I) is een eigen reeks rapporten met eigen genummerde velden en is niet afgeleid van de NIS2-fasen. Zo sluit het tijdstip van kennisname aan op NIS2 art. 23, lid 4, punt a), en AVG art. 33, lid 1, en de chronologie op art. 23, lid 4, punt d), en art. 33, lid 3, punt a). Een veld zonder tegenhanger in een van de regelingen vermeldt waarom.

## Wat een rapport niet beweert

- Netwerkstroomgegevens bewijzen volume en bestemming, niet de inhoud.
- Of het incident significant of meldingsplichtig is, is het oordeel van de klant.

## Gerelateerd

- [Incidentrespons](/nl/docs/incident-response)
- [Forensisch onderzoek](/nl/docs/forensics)
- [Reactie op beveiligingsincidenten](/nl/docs/security-incident-response)
