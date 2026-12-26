---
title: "Incidentrapporter: i etapper, signerade och verifierbara"
description: "Skapa tidig varning, anmälan och slutrapport för en incident som JSON, STIX 2.1 eller PDF, signerade och verifierbara, med fält kopplade till NIS2 och GDPR."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 11
language: sv
sourceHash: "e5e95424f08100dd"
---

# Incidentrapporter

En deklarerad incident ([Incidenthantering](/sv/docs/incident-response)) ger tre rapporter i etapper som kan lämnas in till en tillsynsmyndighet. Rapporterna är planerade och ännu inte tillgängliga på konton som Rediacc driver. Rediacc skapar dokumenten utifrån bevisen. Om en incident är betydande eller rapporteringspliktig avgör alltid kunden, och det står i varje rapport. Rediacc lämnar inte in något för kundens räkning.

## Etapper

Varje etapp tar med avsnitten från den föregående.

| Etapp | Senast | Lägger till |
|---|---|---|
| Tidig varning | 24 timmar efter kännedom | Sidhuvud, tidslinje, angreppsindikatorer, misstanke om skadlig avsikt och om gränsöverskridande påverkan |
| Anmälan | 72 timmar efter kännedom | Inledande bedömning, påverkan på data och ATT&CK-tekniker |
| Slutrapport | En kalendermånad efter anmälan | Grundorsak och begränsande åtgärder |

Slutrapporten följer på en anmälan, så skapa anmälan först. För varje uppgift framgår hur den är känd: observerad i bevisen, angiven av kunden eller härledd. En härledd uppgift har en konfidensnivå och en motivering. Bedömningen, datakategorierna, medlemsstaterna, den misstänkta orsaken, vidtagna åtgärder, kontaktpunkten och teknikerna fylls i på incidentsidan innan du skapar rapporten.

## Skapa en rapport

Där rapporterna är tillgängliga skapas de så här:

1. Öppna incidentsidan och fyll i kundens uppgifter för etappen.
2. Ladda ned etappen i det format du behöver, eller kör:

```bash
rdc incident export <id> --stage early-warning
rdc incident export <id> --stage notification --format stix
rdc incident export <id> --stage final --format pdf --out ./reports
```

`--format` gäller bara tillsammans med `--stage` och är `json` som standard. Filen får namn efter rapportens id.

| Format | Användning |
|---|---|
| JSON | Den kanoniska, verifierbara formen |
| STIX 2.1 | Ett paket med indikatorer för verktyg för hotunderrättelser |
| PDF | Ett läsbart dokument med friskrivning, QR-kod och rapportens hash i varje sidfot |

PDF-rapporter finns på alla webbplatsens språk.

## Verifiera en rapport

Varje rapport är signerad, så alla ändringar efter signeringen upptäcks. Det finns tre kontroller:

- **Verifieringssidan.** QR-koden i PDF-filen öppnar `/account/verify/report/<id>`. Kontrollen körs i webbläsaren och inget laddas upp. En JSON-fil kontrolleras i sin helhet. En PDF kan bara matchas mot rapportens hash, så verifiera den JSON-fil den kommer från.
- **CLI.** För en JSON-rapport:

  ```bash
  rdc forensics verify --report ./reports/<report-id>.json
  ```

  Kommandot avslutas med `1` när innehållet eller signaturen inte stämmer.
- **Bevisstämpel.** I varje rapport finns resultatet av **Verifiera bevis** för tidsfönstret.

## Hur fälten motsvarar regelverken

Rapportens fält motsvarar NIS2 art. 23.4 och GDPR art. 33.3, så innehållet kan föras över utan att skrivas in igen. DORA-mallen för allvarliga incidenter (genomförandeförordning (EU) 2025/302, bilaga I) är en egen uppsättning rapporter med egna numrerade fält och härleds inte från NIS2-etapperna. Tidpunkten för kännedom motsvarar till exempel NIS2 art. 23.4 a och GDPR art. 33.1, och händelseförloppet art. 23.4 d och art. 33.3 a. Ett fält som saknar motsvarighet i ett regelverk anger varför.

## Vad en rapport inte påstår

- Flödesposter bevisar volym och mål, inte innehåll.
- Om incidenten är betydande eller rapporteringspliktig avgör kunden.

## Relaterat

- [Incidenthantering](/sv/docs/incident-response)
- [Forensik](/sv/docs/forensics)
- [Hantering av säkerhetsincidenter](/sv/docs/security-incident-response)
