---
title: Integrace se SIEM
description: Směrujte auditní události Rediacc do Splunku, OpenSearch, Sentinelu nebo jiného SIEM kompatibilního s OpenTelemetry a čtěte tytéž události v portálu.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: cs
sourceHash: "5dfa78d5ae8a4ca6"
---

# Integrace se SIEM

Každá událost na úrovni účtu (přihlášení, úložiště konfigurací, licence) a každá operace CLI na úrovni stroje (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) se ukládá do auditního logu serveru účtů a zároveň se odesílá jako záznam logu OpenTelemetry. OpenTelemetry Collector nasměrovaný na server účtů tyto záznamy předává do Splunku, OpenSearch, Microsoft Sentinelu, AWS CloudWatch nebo jiného SIEM.

Referenční nasazení collectoru je ve veřejném repozitáři v [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atributy záznamu

Typy událostí tvoří uzavřený seznam a přidání dalšího vyžaduje změnu kódu hlídanou v CI, takže autoři pravidel se na názvosloví mohou spolehnout.

| Atribut | Význam |
|---|---|
| `event.domain` | Vždy `rediacc.audit`; filtrujte podle něj, abyste ignorovali jiné logy |
| `event.name` | Typ události, například `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` a podobně |
| `enduser.id` | Uživatel, který operaci vyvolal |
| `organization.id`, `team.id` | Rozsah organizace a týmu |
| `audit.data.*` | Podrobnosti operace rozložené do plochých atributů |

## Nastavení datového toku

1. Nasaďte collector:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Naslouchá na `:4318` (OTLP přes HTTP) a ve výchozím nastavení vypisuje záznamy na svůj vlastní výstup, což se hodí k ověření datového toku na začátku.

2. Nasměrujte na něj server účtů proměnnou prostředí a potom server restartujte. Server on-premise ji nastavuje v prostředí svého procesu.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. V souboru `config.yaml` odkomentujte jeden exportér, použijte ho místo `debug` v pipeline `logs` a restartujte collector. Soubor obsahuje příklady pro OpenSearch, Splunk HEC, AWS CloudWatch Logs a Microsoft Sentinel (přes exportér Azure Monitor). Funguje také jakýkoli [contrib exporter](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter), který přijímá logy.

Citlivé klíče, například hesla, tokeny a tajné údaje, se v collectoru před exportem skryjí.

## Detekční pravidla

Události se hodí pro pravidla [Sigma](https://sigmahq.io), která `sigma-cli` převádí na nativní dotazy pro jednotlivé SIEM. Toto pravidlo zachytí neúspěšný fork repozitáře:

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

## Spolehlivost

Odesílání probíhá bez čekání na potvrzení. Výpadek collectoru nikdy nezablokuje ani nezpůsobí selhání požadavku Rediacc a každá událost se dál uchovává v auditním logu. Dávkování a opakované pokusy v collectoru pokryjí krátké výpadky.

## Soulad s předpisy

Auditní datový tok je vstupem pro opatření k protokolování přístupů a monitorování, například GDPR čl. 30, SOC 2 CC6.1 a CC7.2, PCI DSS požadavek 10 a NIS2 čl. 21. Časové osy incidentů, lhůty a postupné hlášení jsou samostatné funkce ([Reakce na incident](/cs/docs/incident-response)).

## Audit konzole

**/account/console/audit** je zobrazení akcí provedených přes webovou konzoli přímo v portálu, určené vlastníkům a správcům. Odpovídá na otázku, kdo co spustil, a je nejrychlejší kontrolou před zapojením SIEM.

1. Projděte si záznamy: spuštění příkazů, uložení konfigurací a pravidel, dodatečná ověření a odhalení, od nejnovějších, s časem, typem, původcem, cílem a podrobnostmi. Původci typu agent a podpora jsou označeni.
2. Filtrujte podle typu události nebo ID uživatele, který akci provedl, a starší záznamy zobrazíte volbou **Načíst další**.
3. Zkontrolujte řetězec hashů. Každý den ukazuje, zda je neporušený, přerušený nebo zatím nezhuštěný, a nečitelné záznamy se počítají.

Organizace na tarifu bez auditu vidí náhled denních počtů záznamů a odkaz na stránku předplatného.

## Související

- [Monitoring](/cs/docs/monitoring)
- [Forenzní analýza](/cs/docs/forensics)
- [Model zabezpečení](/cs/docs/security-model)
