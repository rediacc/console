---
title: SIEM-integration
description: Skicka granskningshändelser från Rediacc till Splunk, OpenSearch, Sentinel eller valfri SIEM som är kompatibel med OpenTelemetry, och läs samma händelser i portalen.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: sv
sourceHash: "5dfa78d5ae8a4ca6"
---

# SIEM-integration

Varje händelse på kontonivå (inloggning, konfigurationslagring, licenser) och varje CLI-åtgärd på maskinnivå (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) lagras i kontoserverns granskningslogg och skickas dessutom ut som en loggpost enligt OpenTelemetry. En OpenTelemetry Collector som är kopplad till kontoservern vidarebefordrar posterna till Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch eller någon annan SIEM.

Referensinstallationen av collectorn finns i det offentliga kodarkivet under [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Postens attribut

Händelsetyperna utgör en sluten lista, och för att lägga till en krävs en kodändring som kontrolleras av CI, så regelförfattare kan lita på vokabulären.

| Attribut | Betydelse |
|---|---|
| `event.domain` | Alltid `rediacc.audit`. Filtrera på det för att bortse från andra loggar |
| `event.name` | Händelsetypen, till exempel `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` och så vidare |
| `enduser.id` | Användaren som startade åtgärden |
| `organization.id`, `team.id` | Omfång för organisation och team |
| `audit.data.*` | Åtgärdens detaljer i utplattad form |

## Sätt upp pipelinen

1. Driftsätt collectorn:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Den lyssnar på `:4318` (OTLP över HTTP) och skriver som standard ut posterna till sina egna utdata, vilket är bra för att först kontrollera pipelinen.

2. Peka kontoservern mot den med en miljövariabel och starta sedan om servern. En server i egen drift anger den i sin processmiljö.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Avkommentera en exportör i `config.yaml`, använd den i stället för `debug` i pipelinen `logs` och starta sedan om collectorn. Filen innehåller exempel för OpenSearch, Splunk HEC, AWS CloudWatch Logs och Microsoft Sentinel (via exportören för Azure Monitor). Alla [contrib-exportörer](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter) som tar emot loggar fungerar också.

Känsliga nycklar som lösenord, tokens och hemligheter maskeras i collectorn före exporten.

## Regler för upptäckt

Händelserna passar för [Sigma](https://sigmahq.io)-regler, som `sigma-cli` konverterar till frågor i varje SIEM:s eget språk. Den här regeln matchar en misslyckad fork av ett repository:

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

## Tillförlitlighet

Händelserna skickas utan att något svar inväntas. Ett avbrott hos collectorn blockerar aldrig en förfrågan till Rediacc och får den aldrig att misslyckas, och alla händelser finns ändå kvar i granskningsloggen. Buntning och omförsök i collectorn täcker korta avbrott.

## Regelefterlevnad

Granskningspipelinen är ett underlag för kontroller av åtkomstloggning och övervakning, till exempel GDPR art. 30, SOC 2 CC6.1 och CC7.2, PCI DSS krav 10 och NIS2 art. 21. Tidslinjer för incidenter, tidsfrister och stegvisa rapporter är separata funktioner ([Incidenthantering](/sv/docs/incident-response)).

## Granskning av konsolen

**/account/console/audit** är portalens vy över åtgärder som har utförts via webbkonsolen, för ägare och administratörer. Den svarar på vem som körde vad och är den snabbaste kontrollen innan du kopplar in en SIEM.

1. Läs posterna: kommandokörningar, sparade konfigurationer och policyer, förstärkta verifieringar och visningar, med de nyaste först och med tid, typ, aktör, mål och detalj. Aktörer som är agenter eller support är markerade.
2. Filtrera på händelsetyp eller aktörens användar-ID, och välj **Läs in fler** för äldre poster.
3. Kontrollera hashkedjan. Varje dag visas som intakt, bruten eller ännu inte komprimerad, och poster som inte går att läsa räknas.

En organisation på en plan utan granskning ser en förhandsvisning av antalet poster per dag och en länk till sidan för abonnemanget.

## Relaterat

- [Övervakning](/sv/docs/monitoring)
- [Forensik](/sv/docs/forensics)
- [Säkerhetsmodell](/sv/docs/security-model)
