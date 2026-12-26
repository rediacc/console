---
title: Integrácia so SIEM
description: Smerujte auditné udalosti Rediacc do Splunk, OpenSearch, Sentinel alebo iného SIEM kompatibilného s OpenTelemetry a čítajte rovnaké udalosti v portáli.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: sk
sourceHash: "5dfa78d5ae8a4ca6"
---

# Integrácia so SIEM

Každá udalosť na úrovni účtu (prihlásenie, úložisko konfigurácií, licencie) a každá operácia CLI na úrovni stroja (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) sa uloží do auditného záznamu servera účtov a zároveň sa odošle ako záznam OpenTelemetry. OpenTelemetry Collector nasmerovaný na server účtov tieto záznamy preposiela do Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch alebo iného SIEM.

Referenčné nasadenie kolektora je vo verejnom repozitári v priečinku [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atribúty záznamu

Typy udalostí tvoria uzavretý zoznam a pridanie typu vyžaduje zmenu kódu kontrolovanú v CI, takže autori pravidiel sa na tento slovník môžu spoľahnúť.

| Atribút | Význam |
|---|---|
| `event.domain` | Vždy `rediacc.audit`; filtrujte podľa neho, aby ste vynechali iné záznamy |
| `event.name` | Typ udalosti, napríklad `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` a podobne |
| `enduser.id` | Používateľ, ktorý akciu vyvolal |
| `organization.id`, `team.id` | Rozsah organizácie a tímu |
| `audit.data.*` | Podrobnosti operácie rozložené do jednotlivých atribútov |

## Nastavenie prenosu

1. Nasaďte kolektor:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Počúva na `:4318` (OTLP cez HTTP) a predvolene vypisuje záznamy na vlastný výstup, čo sa hodí na prvé overenie prenosu.

2. Nasmerujte naň server účtov premennou prostredia a potom server reštartujte. Server on-premise ju nastavuje v prostredí svojho procesu.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. V súbore `config.yaml` odkomentujte jeden exportér, použite ho namiesto `debug` v pipeline `logs` a reštartujte kolektor. Súbor obsahuje príklady pre OpenSearch, Splunk HEC, AWS CloudWatch Logs a Microsoft Sentinel (cez exportér Azure Monitor). Funguje aj ľubovoľný [exportér z contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter), ktorý prijíma záznamy.

Citlivé kľúče, napríklad heslá, tokeny a tajomstvá, sa v kolektore pred exportom zamaskujú.

## Pravidlá detekcie

Udalosti sa dobre hodia na pravidlá [Sigma](https://sigmahq.io), ktoré nástroj `sigma-cli` prevedie na natívne dopyty pre každý SIEM. Toto pravidlo zachytí neúspešný fork repozitára:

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

## Spoľahlivosť

Udalosti sa odosielajú bez čakania na potvrdenie. Výpadok kolektora nikdy nezablokuje požiadavku na Rediacc ani nespôsobí jej zlyhanie a každá udalosť zostáva v auditnom zázname. Krátke výpadky pokryje dávkovanie a opakované pokusy v kolektore.

## Súlad s predpismi

Tento auditný prenos je vstupom pre opatrenia na zaznamenávanie prístupov a monitorovanie, napríklad GDPR čl. 30, SOC 2 CC6.1 a CC7.2, PCI DSS Req 10 a NIS2 čl. 21. Časové osi incidentov, lehoty a postupné hlásenia sú samostatné funkcie ([Reakcia na incidenty](/sk/docs/incident-response)).

## Audit konzoly

**/account/console/audit** je prehľad akcií vykonaných cez webovú konzolu priamo v portáli, pre vlastníkov a správcov. Odpovedá na otázku, kto čo spustil, a je najrýchlejšou kontrolou ešte pred pripojením SIEM.

1. Čítajte záznamy: spustenia príkazov, uloženia konfigurácií a politík, dodatočné overenia a odhalenia, od najnovších, s časom, typom, pôvodcom, cieľom a podrobnosťami. Pôvodcovia typu agent a podpora sú označení.
2. Filtrujte podľa typu udalosti alebo ID používateľa a staršie záznamy zobrazte tlačidlom **Načítať ďalšie**.
3. Skontrolujte reťaz hashov. Pri každom dni sa zobrazuje, či je neporušená, porušená alebo ešte nezhutnená, a nečitateľné záznamy sa počítajú.

Organizácia s balíkom bez auditu vidí ukážku denných počtov záznamov a odkaz na stránku predplatného.

## Súvisiace

- [Monitorovanie](/sk/docs/monitoring)
- [Forenzika](/sk/docs/forensics)
- [Bezpečnostný model](/sk/docs/security-model)
