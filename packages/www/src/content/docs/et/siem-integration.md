---
title: "SIEM-i integratsioon"
description: Suuna Rediacci auditisündmused Splunki, OpenSearchi, Sentineli või mis tahes OpenTelemetryga ühilduvasse SIEM-i ja loe samu sündmusi portaalis.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: et
sourceHash: "5dfa78d5ae8a4ca6"
sourceCommit: "4d1301f947e83c030f8548c0d19efaeaac8f55e3"
---

# SIEM-i integratsioon

Iga kontotaseme sündmus (sisselogimine, konfiguratsioonisalv, litsentsid) ja iga masinataseme CLI toiming (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) salvestatakse kontoserveri auditilogisse ja väljastatakse ka OpenTelemetry logikirjena. Kontoserverile suunatud OpenTelemetry Collector edastab need kirjed Splunki, OpenSearchi, Microsoft Sentineli, AWS CloudWatchi või mis tahes muusse SIEM-i.

Kogujate viitejuurutus asub avalikus hoidlas aadressil [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Kirje atribuudid

Sündmuste tüübid moodustavad suletud loendi ja uue lisamine vajab CI-ga värati koodimuudatust, seega saavad reeglite autorid sõnavarale toetuda.

| Atribuut | Tähendus |
|---|---|
| `event.domain` | Alati `rediacc.audit`; filtreeri selle järgi, et ignoreerida teisi logisid |
| `event.name` | Sündmuse tüüp, näiteks `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` ja nii edasi |
| `enduser.id` | Algatav kasutaja |
| `organization.id`, `team.id` | Organisatsiooni ja meeskonna ulatus |
| `audit.data.*` | Lamendatud toimingu üksikasjad |

## Torujuhtme seadistamine

1. Juuruta koguja:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   See kuulab pordil `:4318` (OTLP üle HTTP-i) ja prindib vaikimisi kirjed oma väljundisse, mis on kasulik torujuhtme esmaseks kontrollimiseks.

2. Suuna kontoserver sellele keskkonnamuutujaga, seejärel taaskäivita server. Kohapealne server seab selle oma protsessi keskkonnas.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Võta failis `config.yaml` üks eksportija kommentaarist välja ja kasuta seda torujuhtmes `logs` asemel `debug`, seejärel taaskäivita koguja. Fail sisaldab näiteid OpenSearchi, Splunk HEC, AWS CloudWatch Logsi ja Microsoft Sentineli (Azure Monitor eksportija kaudu) jaoks. Töötab ka iga [contrib eksportija](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter), mis logisid aktsepteerib.

Tundlikud võtmed, näiteks paroolid, tokenid ja saladused, varjatakse kogujas enne eksportimist.

## Tuvastusreeglid

Sündmused sobivad [Sigma](https://sigmahq.io) reeglitele, mille `sigma-cli` teisendab iga SIEM-i jaoks natiivseteks päringuteks. See reegel sobitub ebaõnnestunud hoidla hargnemisega:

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

## Töökindlus

Väljastus on tule-ja-unusta. Kogujakatkestus ei blokeeri ega ebaõnnestuta kunagi Rediacci päringut ja iga sündmus säilitatakse ikkagi auditilogis. Kogujas olev grupeerimine ja kordus katavad lühikesi katkestusi.

## Vastavus

Auditi torujuhe on sisend ligipääsulogimise ja jälgimise kontrollidele, näiteks GDPR art. 30, SOC 2 CC6.1 ja CC7.2, PCI DSS nõue 10 ja NIS2 art. 21. Intsidendi ajajooned, kellad ja etapiviisilised aruanded on eraldi funktsioonid ([Intsidentidele reageerimine](/et/docs/incident-response)).

## Konsooli audit

**/account/console/audit** on portaalisisene vaade veebikonsooli kaudu tehtud toimingutele, omanikele ja administraatoritele. See vastab küsimusele, kes mida käivitas, ja on kiireim kontroll enne SIEM-i ühendamist.

1. Loe kirjeid: käsukäivitused, konfiguratsiooni- ja poliitikasalvestused, astmelised kontrollid ja paljastamised, uusimad esimesena, koos aja, tüübi, tegija, sihtmärgi ja üksikasjaga. Agendi ja toe tegijad on märgitud.
2. Filtreeri sündmuse tüübi või tegija kasutaja ID järgi ja vali **Laadi rohkem** vanemate kirjete jaoks.
3. Kontrolli räsiahelat. Iga päev näitab terve, katkise või veel kokkupakkimata ning loetamatud kirjed loetakse kokku.

Paketil ilma auditita organisatsioon näeb päevaste kirjete arvu eelvaadet ja linki tellimuse lehele.

## Seotud

- [Jälgimine](/et/docs/monitoring)
- [Kriminalistika](/et/docs/forensics)
- [Turvamudel](/et/docs/security-model)
