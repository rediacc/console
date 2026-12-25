---
title: "Integracja z SIEM"
description: "Przesyłaj zdarzenia audytu Rediacc do Splunk, OpenSearch, Sentinel lub dowolnego SIEM zgodnego z OpenTelemetry i czytaj te same zdarzenia w portalu."
category: Guides
tags:
  - security
  - operations
subcategory: operations
order: 15
language: pl
sourceHash: "5dfa78d5ae8a4ca6"
---

# Integracja z SIEM

Każde zdarzenie na poziomie konta (logowanie, magazyn konfiguracji, licencje) i każda operacja CLI na poziomie maszyny (`cli.repo.up`, `cli.repo.fork`, `cli.backup.push`, `cli.term.session`) jest zapisywane w dzienniku audytu serwera kont i jednocześnie emitowane jako rekord logu OpenTelemetry. OpenTelemetry Collector skierowany na serwer kont przekazuje te rekordy do Splunk, OpenSearch, Microsoft Sentinel, AWS CloudWatch lub dowolnego innego SIEM.

Referencyjne wdrożenie kolektora znajduje się w publicznym repozytorium, w katalogu [`compose/otel-collector/`](https://github.com/rediacc/console/tree/main/compose/otel-collector).

## Atrybuty rekordów

Typy zdarzeń tworzą zamkniętą listę, a dodanie nowego wymaga zmiany w kodzie kontrolowanej przez CI, więc autorzy reguł mogą polegać na tym słownictwie.

| Atrybut | Znaczenie |
|---|---|
| `event.domain` | Zawsze `rediacc.audit`; filtruj po nim, aby pominąć inne logi |
| `event.name` | Typ zdarzenia, na przykład `cli.repo.up` |
| `event.source` | `cli`, `api`, `system` i tak dalej |
| `enduser.id` | Użytkownik, który zainicjował zdarzenie |
| `organization.id`, `team.id` | Zakres organizacji i zespołu |
| `audit.data.*` | Spłaszczone szczegóły operacji |

## Konfiguracja potoku

1. Wdróż kolektor:

   ```bash
   git clone https://github.com/rediacc/console
   cd console/compose/otel-collector
   docker compose up -d
   ```

   Nasłuchuje na `:4318` (OTLP przez HTTP) i domyślnie wypisuje rekordy na własne wyjście, co pozwala najpierw sprawdzić potok.

2. Skieruj na niego serwer kont zmienną środowiskową, a potem zrestartuj serwer. Na serwerze on-premise ustaw ją w środowisku swojego procesu.

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
   ```

3. W `config.yaml` odkomentuj jeden eksporter, użyj go zamiast `debug` w potoku `logs`, a potem zrestartuj kolektor. Plik zawiera przykłady dla OpenSearch, Splunk HEC, AWS CloudWatch Logs i Microsoft Sentinel (przez eksporter Azure Monitor). Działa też każdy [eksporter contrib](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/main/exporter), który przyjmuje logi.

Wrażliwe klucze, takie jak hasła, tokeny i sekrety, są ukrywane w kolektorze przed eksportem.

## Reguły wykrywania

Zdarzenia nadają się do reguł [Sigma](https://sigmahq.io), które `sigma-cli` przekształca w natywne zapytania każdego SIEM. Ta reguła wykrywa nieudany fork repozytorium:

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

## Niezawodność

Emisja odbywa się bez czekania na potwierdzenie. Awaria kolektora nigdy nie blokuje żądania Rediacc ani nie powoduje jego niepowodzenia, a każde zdarzenie i tak pozostaje w dzienniku audytu. Grupowanie w partie i ponawianie w kolektorze wystarczają przy krótkich awariach.

## Zgodność

Potok audytu zasila zabezpieczenia dotyczące rejestrowania dostępu i monitorowania, takie jak art. 30 RODO, SOC 2 CC6.1 i CC7.2, wymaganie 10 PCI DSS oraz art. 21 NIS2. Osie czasu incydentów, terminy i etapowe raporty to osobne funkcje ([Reagowanie na incydenty](/pl/docs/incident-response)).

## Audyt konsoli

**/account/console/audit** to widok w portalu z działaniami wykonanymi przez konsolę internetową, dla właścicieli i administratorów. Odpowiada na pytanie, kto co uruchomił, i jest najszybszym sposobem sprawdzenia przed podłączeniem SIEM.

1. Przejrzyj rekordy: uruchomienia poleceń, zapisy konfiguracji i zasad, dodatkowe potwierdzenia i ujawnienia, od najnowszych, z czasem, typem, sprawcą, celem i szczegółami. Działania agentów i pomocy technicznej są oznaczone.
2. Filtruj według typu zdarzenia lub identyfikatora użytkownika sprawcy i wybierz **Wczytaj więcej**, aby zobaczyć starsze rekordy.
3. Sprawdź łańcuch skrótów. Każdy dzień pokazuje, czy łańcuch jest nienaruszony, przerwany czy jeszcze nieskompaktowany, a nieczytelne rekordy są liczone.

Organizacja z planem bez audytu widzi podgląd dziennych liczb rekordów i link do strony subskrypcji.

## Powiązane

- [Monitorowanie](/pl/docs/monitoring)
- [Analiza śledcza](/pl/docs/forensics)
- [Model bezpieczeństwa](/pl/docs/security-model)
