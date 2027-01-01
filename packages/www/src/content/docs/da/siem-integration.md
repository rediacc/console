---
title: SIEM-integration
description: Send Rediaccs revisionshændelser videre til Splunk, OpenSearch, Sentinel eller et andet OpenTelemetry-kompatibelt SIEM, og læs de samme hændelser i portalen.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: da
sourceHash: "5dfa78d5ae8a4ca6"
---

# SIEM-integration

Alle hændelser på kontoniveau (login, konfigurationslager, licenser) og alle CLI-handlinger på maskinniveau (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) gemmes i kontoserverens revisionslog og udsendes desuden som en OpenTelemetry-logpost. En OpenTelemetry Collector, der er rettet mod kontoserveren, videresender posterne til Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch eller et andet SIEM.

Referenceudrulningen af collectoren ligger i det offentlige repository under [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Posternes attributter

Hændelsestyperne udgør en lukket liste, og en ny kræver en kodeændring, der kontrolleres af CI, så regelforfattere kan stole på ordforrådet.

| Attribut | Betydning |
|---|---|
| `event.domain` | Altid `rediacc.audit`; filtrer på den for at ignorere andre logge |
| `event.name` | Hændelsestypen, for eksempel `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` og så videre |
| `enduser.id` | Den bruger, der startede handlingen |
| `organization.id`, `team.id` | Afgrænsning til organisation og team |
| `audit.data.*` | Handlingens detaljer i flad form |

## Opsæt pipelinen

1. Udrul collectoren:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Den lytter på `:4318` (OTLP over HTTP) og skriver som standard posterne til sit eget output, hvilket er nyttigt til først at kontrollere pipelinen.

2. Peg kontoserveren på den med en miljøvariabel, og genstart derefter serveren. En on-premise-server angiver den i sit procesmiljø.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Fjern kommentartegnet ved én exporter i `config.yaml`, brug den i stedet for `debug` i pipelinen `logs`, og genstart derefter collectoren. Filen indeholder eksempler til OpenSearch, Splunk HEC, AWS CloudWatch Logs og Microsoft Sentinel (gennem Azure Monitor-exporteren). Enhver [contrib-exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter), der tager imod logge, virker også.

Følsomme nøgler som adgangskoder, tokens og hemmeligheder skjules i collectoren før eksport.

## Detektionsregler

Hændelserne egner sig til [Sigma](https://sigmahq.io)-regler, som `sigma-cli` konverterer til native forespørgsler til hvert SIEM. Denne regel matcher en mislykket fork af et repository:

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

## Pålidelighed

Udsendelsen sker uden at vente på svar. Et nedbrud i collectoren blokerer aldrig en anmodning til Rediacc og får den heller ikke til at mislykkes, og alle hændelser gemmes stadig i revisionsloggen. Batching og nye forsøg i collectoren dækker korte udfald.

## Compliance

Revisionspipelinen er et input til kontroller for logning af adgang og overvågning, såsom GDPR art. 30, SOC 2 CC6.1 og CC7.2, PCI DSS Req 10 og NIS2 art. 21. Hændelsesforløb, frister og trinvise rapporter er separate funktioner ([Hændelseshåndtering](/da/docs/incident-response)).

## Revisionslog i konsollen

**/account/console/audit** er visningen i portalen af handlinger udført via webkonsollen, for ejere og administratorer. Den svarer på, hvem der har kørt hvad, og er det hurtigste tjek, før du kobler et SIEM på.

1. Læs posterne: kommandokørsler, gemte konfigurationer og politikker, ekstra bekræftelser og visninger af hemmeligheder, med den nyeste først, med tidspunkt, type, aktør, mål og detalje. Agent- og supportaktører er markeret.
2. Filtrer efter hændelsestype eller aktørens bruger-id, og vælg **Indlæs flere** for ældre poster.
3. Kontrollér hashkæden. Hver dag vises som intakt, brudt eller ikke komprimeret endnu, og poster, der ikke kan læses, tælles.

En organisation på en plan uden revisionslog ser en forhåndsvisning af antallet af poster pr. dag og et link til abonnementssiden.

## Relateret

- [Overvågning](/da/docs/monitoring)
- [Efterforskningsdata](/da/docs/forensics)
- [Sikkerhedsmodel](/da/docs/security-model)
