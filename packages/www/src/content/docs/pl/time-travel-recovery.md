---
title: Odzyskiwanie z przeszłości
description: "Odzyskaj z migawek repozytorium dane usunięte kilka tygodni temu, nawet gdy zwykłe kopie zapasowe już ich nie obejmują."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 2
language: pl
sourceHash: "e627d20115d988d3"
---

> **Gdy inni tracą dane na zawsze, ty możesz cofnąć się w czasie.**

**Uwaga:** To **przykład zastosowania**, który pokazuje, jak Rediacc radzi sobie z takim problemem. Rediacc jest startupem. To realistyczne scenariusze, dla których zbudowano produkt, a nie zakończone studia przypadków.

**Scenariusz kryzysowy:** Nowy pracownik 3 tygodnie temu **przypadkowo usunął** ważne wiersze z produkcyjnej bazy danych. Twój system kopii zapasowych przechowuje tylko 2 tygodnie historii. W zwykłej konfiguracji te dane przepadły.

## Problem

Mehmet prowadzi bazę danych dużej platformy e-commerce. Pewnego ranka klienci zaczynają zgłaszać, że wpisy dawnych zamówień **przestały być widoczne**. Zaczyna szukać przyczyny. Nowo zatrudniony inżynier 3 tygodnie temu **przypadkowo usunął** ważne wiersze z produkcyjnej bazy danych, bo **połączył się z bazą produkcyjną zamiast ze środowiskiem testowym**. Klasyczny błąd. Każdy administrator baz danych albo sam go popełnił, albo widział, jak popełnia go nowa osoba.

**Dotychczasowy system kopii zapasowych:**
* Pełne kopie są tworzone raz w tygodniu
* Codziennie zapisywane są **kopie przyrostowe**

**Dylemat:** usunięcie nastąpiło **przed powstaniem najstarszej kopii, która jest jeszcze przechowywana**, więc utraconych danych nie ma w żadnym pliku kopii. Kopie codzienne zawierają **tylko zmiany z ostatnich 2 tygodni**, więc **usuniętych wierszy nie da się odzyskać**.

## Skutki kryzysu

Z powodu utraty danych:
* Firma **nie może obsłużyć wniosków klientów o zwrot pieniędzy**
* W systemie płatności pojawiają się niespójności
* Skargi szybko rozchodzą się w mediach społecznościowych

**Efekty:**
* Zespół obsługi klienta jest pod **ogromną presją**
* Reputacja organizacji **szybko się pogarsza**
* Ręczne odzyskiwanie przywraca **tylko część danych**

**Dodatkowe utrudnienie:**
* Aby obniżyć koszty pamięci masowej, organizacja przechowuje **tylko kopie z ostatnich 2 tygodni**
* Usuniętych danych nie ma w **ostatnich kopiach**

## Rozwiązanie z Rediacc

Oto wehikuł czasu, który Mehmet buduje z Rediacc:

![Odzyskiwanie z przeszłości](/img/time-travel-recovery.svg)

### 1. **Migawki**
* Strategia kopii zapasowych co godzinę tworzy migawkę repozytorium, a zasady retencji zachowują migawki dłużej niż 3 tygodnie
* Te migawki obejmują też chwile tuż przed usunięciem danych

### 2. **Cofnięcie w czasie**
* Mehmet wybiera moment tuż przed usunięciem, używając `rdc backup restore --at`
* Migawka sprzed 3 tygodni zostaje przywrócona pod nową nazwą, obok bazy produkcyjnej. Czas trwania zależy od jej rozmiaru

### 3. **Pełne odzyskanie**
* Przywrócona kopia nadal zawiera usunięte wiersze. Mehmet kopiuje je z powrotem do bazy produkcyjnej
* Przywracanie nie odtwarza sekretów przechowywanych w Rediacc. Te, których potrzebuje kopia, Mehmet ustawia ponownie poleceniem `rdc repo secret set`

## Rezultat

* Usunięte wiersze są **z powrotem w bazie produkcyjnej**
* Baza produkcyjna **działała bez przerwy** podczas przywracania
* Każda godzinowa migawka zapisywała **tylko dane, które się zmieniły**
