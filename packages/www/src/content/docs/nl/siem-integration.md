---
title: SIEM-integratie
description: Stuur auditgebeurtenissen van Rediacc naar Splunk, OpenSearch, Sentinel of een ander SIEM dat met OpenTelemetry overweg kan, en lees dezelfde gebeurtenissen in het portaal.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: nl
sourceHash: "5dfa78d5ae8a4ca6"
---

# SIEM-integratie

Elke gebeurtenis op accountniveau (login, configuratieopslag, licenties) en elke CLI-bewerking op machineniveau (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) wordt opgeslagen in het auditlogboek van de accountserver en ook uitgezonden als OpenTelemetry-logrecord. Een OpenTelemetry Collector die op de accountserver is gericht, stuurt die records door naar Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch of een ander SIEM.

De referentie-deployment van de collector staat in de openbare repository onder [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Attributen van een record

De gebeurtenistypen vormen een gesloten lijst, en er een toevoegen vraagt een codewijziging die door CI wordt bewaakt. Auteurs van regels kunnen dus op de woordenlijst vertrouwen.

| Attribuut | Betekenis |
|---|---|
| `event.domain` | Altijd `rediacc.audit`; filter hierop om andere logs te negeren |
| `event.name` | Het gebeurtenistype, zoals `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` enzovoort |
| `enduser.id` | De gebruiker die de actie begon |
| `organization.id`, `team.id` | Bereik van organisatie en team |
| `audit.data.*` | De platgeslagen details van de bewerking |

## De pipeline instellen

1. Deploy de collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   De collector luistert op `:4318` (OTLP over HTTP) en drukt de records standaard af in zijn eigen uitvoer, wat handig is om eerst de pipeline te controleren.

2. Richt de accountserver erop met een omgevingsvariabele en herstart daarna de server. Een on-premise-server stelt die in de omgeving van zijn proces in.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Haal in `config.yaml` het commentaarteken weg bij één exporter, gebruik die in plaats van `debug` in de pipeline `logs` en herstart de collector. Het bestand bevat voorbeelden voor OpenSearch, Splunk HEC, AWS CloudWatch Logs en Microsoft Sentinel (via de Azure Monitor-exporter). Elke [contrib-exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) die logs accepteert, werkt ook.

Gevoelige sleutels zoals wachtwoorden, tokens en geheimen worden in de collector vóór het exporteren afgeschermd.

## Detectieregels

Gebeurtenissen passen bij [Sigma](https://sigmahq.io)-regels, die `sigma-cli` omzet naar query's in de eigen taal van elk SIEM. Deze regel vindt een mislukte fork van een repository:

```yaml
title: Failed Rediacc repo fork
detection:
  selection:
    event.domain: rediacc.audit
    event.name: cli.repo.fork
    audit.data.success: false
  condition: selection
level: medium
```

## Betrouwbaarheid

Het uitzenden gebeurt zonder op antwoord te wachten. Een storing van de collector blokkeert of verstoort nooit een verzoek aan Rediacc, en elke gebeurtenis blijft in het auditlogboek staan. Bundeling en nieuwe pogingen in de collector vangen korte storingen op.

## Compliance

De auditpipeline levert invoer voor maatregelen voor toegangslogging en monitoring, zoals AVG art. 30, SOC 2 CC6.1 en CC7.2, PCI DSS Req 10 en NIS2 art. 21. Tijdlijnen van incidenten, klokken en gefaseerde meldingen zijn aparte functies ([Incidentrespons](/nl/docs/incident-response)).

## Audit van de console

**/account/console/audit** toont eigenaren en beheerders in het portaal de acties die via de webconsole zijn uitgevoerd. De pagina laat zien wie wat heeft uitgevoerd en is de snelste controle voordat u een SIEM aansluit.

1. Lees de records: uitgevoerde opdrachten, opgeslagen configuraties en beleid, extra verificaties en onthullingen, met de nieuwste eerst, met tijd, type, actor, doel en details. Actoren van agents en ondersteuning zijn gemarkeerd.
2. Filter op gebeurtenistype of gebruikers-id van de actor, en kies **Meer laden** voor oudere records.
3. Controleer de hashketen. Elke dag wordt getoond als intact, verbroken of nog niet gecomprimeerd, en onleesbare records worden geteld.

Een organisatie met een abonnement zonder audit ziet een voorbeeld met het aantal records per dag en een link naar de abonnementspagina.

## Gerelateerd

- [Monitoring](/nl/docs/monitoring)
- [Forensisch onderzoek](/nl/docs/forensics)
- [Beveiligingsmodel](/nl/docs/security-model)
