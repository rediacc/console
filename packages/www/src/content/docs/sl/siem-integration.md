---
title: Integracija s SIEM
description: Posredujte revizijske dogodke Rediacc v Splunk, OpenSearch, Sentinel ali kateri koli SIEM, združljiv z OpenTelemetry, in iste dogodke berite v portalu.
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: sl
sourceHash: "5dfa78d5ae8a4ca6"
---

# Integracija s SIEM

Vsak dogodek na ravni uporabniškega računa (prijava, shramba konfiguracij, licence) in vsaka operacija CLI na ravni stroja (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) se shrani v revizijski dnevnik strežnika uporabniških računov in odda tudi kot dnevniški zapis OpenTelemetry. OpenTelemetry Collector, usmerjen na strežnik uporabniških računov, te zapise posreduje v Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch ali kateri koli drug SIEM.

Referenčna postavitev zbiralnika je v javnem repozitoriju pod [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atributi zapisa

Vrste dogodkov so zaprt seznam, dodajanje nove pa zahteva spremembo kode, ki jo nadzira CI, zato se avtorji pravil lahko zanesejo na to besedišče.

| Atribut | Pomen |
|---|---|
| `event.domain` | Vedno `rediacc.audit`; filtrirajte po njem, da prezrete druge dnevnike |
| `event.name` | Vrsta dogodka, na primer `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` in tako naprej |
| `enduser.id` | Uporabnik, ki je dejanje sprožil |
| `organization.id`, `team.id` | Obseg organizacije in ekipe |
| `audit.data.*` | Sploščene podrobnosti operacije |

## Postavitev cevovoda

1. Postavite zbiralnik:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Posluša na `:4318` (OTLP prek HTTP) in privzeto izpisuje zapise na svoj izhod, kar je uporabno za začetno preverjanje cevovoda.

2. Strežnik uporabniških računov usmerite nanj z okoljsko spremenljivko in ga nato znova zaženite. Pri strežniku na lastni infrastrukturi jo nastavite v okolju njegovega procesa.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. V `config.yaml` odkomentirajte en izvoznik in ga v cevovodu `logs` uporabite namesto `debug`, nato znova zaženite zbiralnik. Datoteka vsebuje primere za OpenSearch, Splunk HEC, AWS CloudWatch Logs in Microsoft Sentinel (prek izvoznika Azure Monitor). Deluje tudi kateri koli [izvoznik contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter), ki sprejema dnevnike.

Občutljive vrednosti, kot so gesla, žetoni in skrivnosti, se v zbiralniku pred izvozom prikrijejo.

## Pravila zaznavanja

Dogodki so primerni za pravila [Sigma](https://sigmahq.io), ki jih `sigma-cli` pretvori v izvorne poizvedbe za posamezen SIEM. To pravilo se ujema z neuspelim forkom repozitorija:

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

## Zanesljivost

Oddajanje poteka brez čakanja na potrditev. Izpad zbiralnika nikoli ne blokira zahteve Rediacc in ne povzroči njenega neuspeha, vsak dogodek pa se še vedno hrani v revizijskem dnevniku. Krajše izpade pokrijejo združevanje v svežnje in ponovni poskusi v zbiralniku.

## Skladnost

Revizijski cevovod je vhod za kontrole beleženja dostopa in spremljanja, kot so GDPR člen 30, SOC 2 CC6.1 in CC7.2, PCI DSS zahteva 10 in NIS2 člen 21. Časovnice incidentov, roki in poročila po stopnjah so ločene funkcije ([Odziv na incidente](/sl/docs/incident-response)).

## Revizija konzole

**/account/console/audit** je pogled v portalu na dejanja, izvedena prek spletne konzole, za lastnike in skrbnike. Odgovori na vprašanje, kdo je kaj zagnal, in je najhitrejše preverjanje, preden povežete SIEM.

1. Preberite zapise: zagone ukazov, shranjevanja konfiguracij in pravilnikov, dodatna preverjanja in razkritja, najnovejše najprej, s časom, vrsto, akterjem, ciljem in podrobnostmi. Akterji, ki so agenti ali podpora, so označeni.
2. Filtrirajte po vrsti dogodka ali ID uporabnika, ki je akter, in za starejše zapise izberite **Naloži več**.
3. Preverite verigo zgoščenih vrednosti. Vsak dan je prikazan kot nedotaknjen, prekinjen ali še nestrnjen, neberljivi zapisi pa so prešteti.

Organizacija na paketu brez revizije vidi predogled dnevnega števila zapisov in povezavo na stran naročnine.

## Povezane strani

- [Spremljanje](/sl/docs/monitoring)
- [Forenzika](/sl/docs/forensics)
- [Varnostni model](/sl/docs/security-model)
