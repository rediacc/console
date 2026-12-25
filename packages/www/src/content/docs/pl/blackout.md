---
title: "Ciągłość bankowości podczas blackoutu"
description: "Utrzymaj działanie banku podczas przerw w dostawie prądu dzięki międzykontynentalnemu kopiowaniu danych."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 6
language: pl
sourceHash: "deb68d9e91d5ad5a"
---

> **Gdy gasną światła, twoja firma działa dalej.**

**Uwaga:** To **przykładowy scenariusz**, który pokazuje, jak Rediacc może rozwiązać ten problem. Rediacc jest startupem, a te scenariusze to możliwe zastosowania, nie zakończone studia przypadków.

**Scenariusz kryzysowy:** 28 kwietnia 2025 r. rozległy blackout dotknął Hiszpanię i Portugalię. Poprzedził go szybki wzrost napięcia w hiszpańskiej sieci. Przerwa w dostawie prądu unieruchomiła krytyczną infrastrukturę IT, przez co duże banki i firmy technologiczne straciły dostęp do swoich systemów.

## Problem

Iberyjska sieć energetyczna doznała katastrofalnej kaskady awarii:

* **Napięcie w sieci wzrosło** szybko i w sposób niekontrolowany
* Elektrownie, w większości w Hiszpanii, **odłączały się jedna po drugiej**
* Hiszpania i Portugalia zostały **elektrycznie odizolowane** od europejskiej sieci

**Wpływ na firmy:**
* Centra danych w całej Hiszpanii **natychmiast straciły zasilanie**
* W kilku miejscach generatory zapasowe nie włączyły się z powodu awarii systemów sterowania
* Systemy bankowe przestały działać, uniemożliwiając transakcje w całym kraju

**Wyzwania dla infrastruktury IT:**
* **Lokalne systemy kopii zapasowych** były nieskuteczne, bo znajdowały się w tym samym regionie objętym awarią
* **Procedury awaryjnego odtwarzania** wymagały lokalnego dostępu do serwerów fizycznych
* **Plany ciągłości działania** nie uwzględniały ogólnokrajowej przerwy w zasilaniu trwającej ponad 4 godziny

## Skutki kryzysu

Zakłócenie usług IT doprowadziło do tego, że:
* **Transakcje finansowe były opóźnione** w całym kraju
* Krytyczne dane firm były niedostępne przez wiele godzin
* Duże platformy e-commerce całkowicie przestały działać
* Systemy obsługi klienta zawodziły w wielu branżach

## Rozwiązanie Rediacc

Tak bank mógłby się przygotować, mając drugi ośrodek na innym kontynencie:

![Ciągłość bankowości podczas blackoutu](/img/blackout-continuity.svg)

### 1. **Międzykontynentalne kopiowanie danych**
* Kopie głównych baz danych banku trafiają do centrów danych w Stanach Zjednoczonych **według harmonogramu**
* Każda kopia jest tak stara jak jej ostatnie uruchomienie. Późniejszych zmian w niej nie ma

### 2. **Płynne przejście operacyjne**
* Gdy serwery w Hiszpanii tracą zasilanie, zespół **uruchamia kopie** na serwerach w USA i kieruje na nie domenę
* Klienci odczuwają przerwę, dopóki kopie się nie uruchomią i domena nie zostanie przełączona

### 3. **Kontynuacja usług zdalnych**
* Centra obsługi w krajach nieobjętych awarią mogłyby korzystać z replikowanych systemów i nadal obsługiwać klientów
* Mobilne aplikacje bankowe działałyby dalej, łącząc się z alternatywnymi centrami danych

## Możliwy efekt

**Ciągłość działania:**
* Bank z kopią w innym regionie może znów obsługiwać klientów, gdy lokalnie nadal nie ma prądu

**Ciągłość usług:**
* Mógłby dalej przetwarzać transakcje, podczas gdy instytucje bez drugiego regionu nie mogłyby

**Ochrona finansowa:**
* Uniknąłby strat z nieudanych transakcji, które narastają z każdą godziną przestoju systemu płatności
* Zmiany dokonane po ostatniej kopii zostają na serwerach w Hiszpanii do czasu przywrócenia zasilania
