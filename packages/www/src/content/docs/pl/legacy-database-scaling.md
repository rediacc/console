---
title: "Skalowanie starszych baz danych"
description: "Skaluj starsze bazy danych bez migracji, regularnie kopiując dane na inne serwery i rozdzielając zapytania odczytu."
category: Use Cases
tags:
  - migration
  - forking
subcategory: scaling
order: 3
language: pl
sourceHash: "2655892f756dd63a"
---

> **Twoja starsza baza danych cię hamuje. Uwolnij się, nie psując jej.**

**Uwaga:** To **przykładowy scenariusz**, który pokazuje, jak Rediacc może rozwiązać ten problem. Rediacc jest startupem, a te scenariusze to możliwe zastosowania, nie zakończone studia przypadków.

**Scenariusz kryzysowy:** Mimo 10-krotnego zwiększenia liczby serwerów w Kubernetes wydajność wzrosła tylko 2-krotnie. Klienci skarżyli się na wolne zapytania, koszty rosły bez zadowalających efektów, a reputacja była zagrożona.

## Problem

Usługi organizacji w środowisku chmurowym **ledwo nadążały**. Jako rozwiązanie zespół programistów:
* Przeprowadził **skalowanie poziome w Kubernetes** i **10-krotnie zwiększył liczbę serwerów**
* Uzyskał **tylko 2-krotną** poprawę wydajności

**Wykrycie wąskiego gardła:**
* Okazało się, że źródłem problemu była **starsza baza danych, której nie da się skalować**
* Baza nie mogła działać w sposób rozproszony, jak w nowoczesnych architekturach

**Dylemat:**
* Migracja do nowoczesnej bazy **mogłaby trwać latami** → Wymagała przepisania kodu, migracji danych i testów
* Strata czasu i pieniędzy była nie do przyjęcia

## Skutki kryzysu

* Klienci skarżą się na **wolne zapytania**
* Koszty serwerów rosną, ale **wydajność jest niezadowalająca**
* Na konkurencyjnym rynku rośnie ryzyko **utraty reputacji**

## Rozwiązanie Rediacc

Inżynier systemowy Yüksel korzysta z funkcji kopii między maszynami w Rediacc:

![Skalowanie starszej bazy danych](/img/legacy-scaling.svg)

### 1. **Regularne kopie danych**
* Zmiany w starszej bazie były przenoszone na inne serwery **co 10-15 minut**
* Przesyłane są **tylko zmienione dane**, a nie cała baza

### 2. **Rozdzielanie zapytań**
* Zapytania odczytu zostały **rozdzielone na wiele maszyn**. W klastrze Rediacc rozkłada je sam. Na pojedynczych serwerach aplikacja musi je tam wysyłać
* Operacje zapisu pozostały **w głównej bazie**, aby zachować spójność

### 3. **Skalowanie niskim kosztem**
* Starszą bazę danych wsparto dodatkowymi serwerami **bez wprowadzania w niej zmian**
* Nie trzeba było kupować nowego sprzętu → Aby zoptymalizować koszty, **serwery w chmurze wynajmowano na godziny**

## Wynik

**Wzrost wydajności:**
* Zapytania odczytu rozkładają się na kilka serwerów, więc główna baza ma ich mniej do obsłużenia
* W razie potrzeby można dodać więcej serwerów do odczytu

**Kontrola kosztów:**
* Starszego systemu nie trzeba było pisać od nowa → **Zachowano środki finansowe**

**Zysk czasu:**
* Nie trzeba ani przepisywać systemu, ani przenosić się do innej bazy
* Kopie mają najwyżej 15 minut. To wystarcza do raportów i wyszukiwania, ale nie do zapytań wymagających najnowszych danych
