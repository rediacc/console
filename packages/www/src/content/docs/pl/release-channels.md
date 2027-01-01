---
title: "Kanały wydań"
description: "Czym różnią się Edge i Stable i który kanał wybrać."
category: "Concepts"
tags:
  - cli
  - operations
subcategory: platform
order: 2
language: pl
sourceHash: "ae269d80d87b7991"
---

Rediacc dostarcza aktualizacje CLI dwoma kanałami, **Stable** i **Edge**. Oba łączą się z tym samym produktem, więc konto, jego plan i limity są w obu identyczne. Kanały różnią się tylko tym, jak szybko wydanie trafia do instalacji.

## Porównanie kanałów

| | Stable | Edge |
|---|---|---|
| **Rytm wdrożeń** | Po 7 dniach sprawdzania na Edge | Każde scalenie do main |
| **Najlepszy do** | Produkcji i płatnych obciążeń | Wczesnego dostępu i oceny |
| **Kompromis** | Najnowsze funkcje docierają z opóźnieniem do 7 dni | Nowszy, mniej przetestowany kod |
| **Plany, limity, konto i dane** | Takie same | Takie same |

Edge jest domyślny: skrypty instalacyjne i `rdc update` używają go, chyba że wybrano kanał lub jest już zapisany w konfiguracji. Do produkcji i płatnych obciążeń wybierz Stable. Krytyczne poprawki mogą trafić do Stable bez czekania na koniec okresu sprawdzania.

## Jak działa promowanie

1. Każde scalenie do main jest od razu wydawane do Edge.
2. Po 7 dniach na Edge wydanie jest promowane do Stable.
3. Krytyczna poprawka może trafić do obu kanałów naraz.

Stable jest więc co najwyżej 7 dni za Edge, a okres sprawdzania wyłapuje regresje, zanim do niego dotrą.

## Jeden produkt, dwa kanały

Konto należy do swojego regionu danych (`eu.rediacc.cloud`, `us.rediacc.cloud` lub `asia.rediacc.cloud`) niezależnie od kanału. Zmiana kanału nie dotyka konta, jego danych ani subskrypcji. Zobacz [Regiony danych](/pl/docs/data-regions).

## Zmiana kanału

CLI używa kanału wybranego przy instalacji. Polecenia instalacji, konfigurację menedżera pakietów i tagi Docker dla każdego kanału opisuje [Instalacja](/pl/docs/installation). Aby zmienić kanał zainstalowanego CLI:

```bash
rdc update --channel edge
rdc update --channel stable
```

## Zasady wersji

Administrator główny wdrożenia ustawia najstarsze wersje klientów akceptowane przez usługę pod adresem **/account/admin/version-policy**, więc wydanie można wycofać bez czekania, aż zaktualizują się wszystkie instalacje. Każdy typ klienta (CLI, aplikacja desktopowa i webowa) ma własny wiersz.

1. **Add** z nazwą typu klienta, obok napisu **Add policy for:**, otwiera nowy wiersz dla typu klienta, który go nie ma.
2. **Edit** ustawia **Min Version**, poniżej której usługa odrzuca klienta, i **Warn Version**, poniżej której klient dostaje prośbę o aktualizację.
3. **Save**, a w nowym wierszu **Add**, zapisuje zmianę z czasem i administratorem, który ją wprowadził.

## Powiązane

- [Instalacja](/pl/docs/installation)
- [Regiony danych](/pl/docs/data-regions)
