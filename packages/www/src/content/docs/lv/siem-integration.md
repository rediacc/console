---
title: "SIEM integrācija"
description: "Nosūtiet Rediacc audita notikumus uz Splunk, OpenSearch, Sentinel vai jebkuru ar OpenTelemetry saderīgu SIEM un lasiet tos pašus notikumus portālā."
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: lv
sourceHash: "5dfa78d5ae8a4ca6"
---

# SIEM integrācija

Katru konta līmeņa notikumu (pierakstīšanās, konfigurāciju krātuve, licences) un katru ierīces līmeņa CLI darbību (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) glabā kontu servera audita žurnālā un nosūta arī kā OpenTelemetry žurnāla ierakstu. Ar kontu serveri savienots OpenTelemetry Collector šos ierakstus pārsūta uz Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch vai jebkuru citu SIEM.

Kolektora atsauces izvietojums ir publiskajā repozitorijā mapē [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Ierakstu atribūti

Notikumu veidi ir slēgts saraksts, un jauna pievienošanai vajag koda izmaiņu, ko kontrolē CI, tāpēc noteikumu autori var paļauties uz šo vārdu krājumu.

| Atribūts | Nozīme |
|---|---|
| `event.domain` | Vienmēr `rediacc.audit`; filtrējiet pēc tā, lai neņemtu vērā citus žurnālus |
| `event.name` | Notikuma veids, piemēram, `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` un tā tālāk |
| `enduser.id` | Lietotājs, kas darbību sāka |
| `organization.id`, `team.id` | Organizācijas un komandas tvērums |
| `audit.data.*` | Saplacināta darbības informācija |

## Konveijera iestatīšana

1. Izvietojiet kolektoru:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Tas klausās portā `:4318` (OTLP pa HTTP) un pēc noklusējuma izdrukā ierakstus savā izvadē, kas noder, lai vispirms pārbaudītu konveijeru.

2. Norādiet kontu serverim uz to ar vides mainīgo un pēc tam restartējiet serveri. Lokālās instalācijas serveris to iestata sava procesa vidē.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. Failā `config.yaml` atkomentējiet vienu eksportētāju, izmantojiet to `debug` vietā `logs` konveijerā un restartējiet kolektoru. Failā ir piemēri OpenSearch, Splunk HEC, AWS CloudWatch Logs un Microsoft Sentinel (izmantojot Azure Monitor eksportētāju). Der arī jebkurš [contrib eksportētājs](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter), kas pieņem žurnālus.

Sensitīvas atslēgas, piemēram, paroles, pilnvaras un noslēpumus, kolektorā maskē pirms eksporta.

## Atklāšanas noteikumi

Notikumi ir piemēroti [Sigma](https://sigmahq.io) noteikumiem, ko `sigma-cli` pārvērš katra SIEM natīvos vaicājumos. Šis noteikums atrod neizdevušos repozitorija atzarošanu:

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

## Uzticamība

Notikumus izsūta, negaidot atbildi. Kolektora darbības pārtraukums nekad nebloķē un neizraisa neveiksmīgu Rediacc pieprasījumu, un katrs notikums tik un tā paliek audita žurnālā. Īsus pārtraukumus nosedz kolektora pakešošana un atkārtoti mēģinājumi.

## Atbilstība

Audita konveijers ir ievade piekļuves žurnālošanas un uzraudzības kontrolēm, piemēram, VDAR 30. pantam, SOC 2 CC6.1 un CC7.2, PCI DSS Req 10 un NIS2 21. pantam. Incidentu laika līnijas, termiņu atskaite un pakāpeniskie ziņojumi ir atsevišķas funkcijas ([Reaģēšana uz incidentiem](/lv/docs/incident-response)).

## Konsoles audits

**/account/console/audit** ir portālā pieejams skats uz darbībām, kas veiktas tīmekļa konsolē, paredzēts īpašniekiem un administratoriem. Tas atbild, kurš ko izpildījis, un ir ātrākā pārbaude pirms SIEM pieslēgšanas.

1. Lasiet ierakstus: komandu izpildes, konfigurācijas un politiku saglabāšanu, papildu apstiprinājumus un atklāšanas, sākot ar jaunāko, ar laiku, tipu, veicēju, mērķi un informāciju. Aģentu un atbalsta veicēji ir atzīmēti.
2. Filtrējiet pēc notikuma tipa vai veicēja lietotāja ID un izvēlieties **Ielādēt vēl**, lai redzētu vecākus ierakstus.
3. Pārbaudiet jaucējvērtību ķēdi. Katrai dienai redzams: neskarta, pārrauta vai vēl nav saspiesta, un nenolasāmie ieraksti ir saskaitīti.

Organizācija, kuras plānā audita nav, redz ierakstu skaita priekšskatījumu pa dienām un saiti uz abonementa lapu.

## Saistītās lapas

- [Uzraudzība](/lv/docs/monitoring)
- [Kriminālistika](/lv/docs/forensics)
- [Drošības modelis](/lv/docs/security-model)
