---
title: "Kopie zapasowe, które kopiują tylko zmiany"
description: "Twórz codziennie kopię zapasową dużej bazy danych i przechowuj tylko dane, które zmieniły się od poprzedniego uruchomienia."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: pl
sourceHash: "c81d9aebd85c1470"
---

> **Twórz kopie codziennie, kopiuj tylko zmiany.**

**Uwaga:** To **przykład zastosowania** pokazujący, jak Rediacc tworzy kopię zapasową dużej bazy danych. Jesteśmy startupem i nie mamy jeszcze płacących klientów, więc traktuj to jako scenariusz, z myślą o którym zaprojektowaliśmy produkt, a nie jako gotowe studium przypadku. Taki rozmiar wymaga zamówienia Enterprise, które na to pozwala: bez niego aplikacja może mieć do 1 TB.

## Problem

Mehmet odpowiada za DevOps w firmie z branży e-commerce. Zespół codziennie robi **pełną kopię** swojej bazy danych o rozmiarze 10 TB.

**Gdzie dotychczasowe podejście zawodzi:**
* Każda pełna kopia od nowa odczytuje, przesyła i zapisuje **całe 10 TB**
* Magazyn się zapełnia, choć z dnia na dzień zmienia się niewiele
* Kopiowanie trwa godzinami i zachodzi na godziny pracy

## Skutki

* Koszty pamięci masowej stały się dla budżetu IT **nie do udźwignięcia**
* Okna tworzenia kopii przekraczały dostępny czas na prace konserwacyjne
* Wydajność systemu spadała podczas tworzenia kopii
* Ryzyko utraty danych rosło z powodu niekompletnych kopii

## Rozwiązanie z Rediacc

Mehmet znalazł Rediacc. Dzięki niemu:

![Schemat tworzenia kopii zapasowych](/img/backup-optimization.svg)

### Inteligentne tworzenie kopii
* Każdą kopię można przywrócić tak jak **pełną kopię zapasową**, ale fizycznie zapisywane są tylko **zmienione dane**
* Na przykład, jeśli w bazie o rozmiarze 10 TB zmienia się **średnio 100 GB dziennie**, system **zapisuje tylko te 100 GB**
* Każdą migawkę **przywraca się bezpośrednio**, bez łańcucha przyrostów. Sekrety przechowywane w Rediacc nie wracają razem z nią i ustawia się je ponownie poleceniem `rdc repo secret set`

### Najważniejsze zalety

**1. Oszczędność kosztów**
* Przy **100 GB** zmian dziennie miesiąc codziennych kopii dodaje **około 3 TB** do pierwszych 10 TB, zamiast **300 TB** codziennych pełnych kopii

**2. Działa z każdym stosem technologicznym**
* Rediacc zabezpiecza cały dysk repozytorium, więc działa z każdą bazą danych, która jest w nim uruchomiona, na przykład **MySQL, PostgreSQL, MongoDB** lub SQL Server
* Nie potrzeba **osobnej wiedzy** dla różnych systemów

**3. Szybsze cykle, mniej sprzętu**
* Kolejne kopie przesyłają tylko zmiany, więc trwają krócej niż pierwsza
* W tym przykładzie każda kolejna kopia przenosi **o 99% mniej danych** niż pełna kopia (100 GB zamiast 10 TB)

## Efekt

Dzięki Rediacc zespół:
* W tym przykładzie po miesiącu przechowuje **około 13 TB** zamiast 300 TB
* Ujednolicił procesy tworzenia i przywracania kopii
* Zaspokoił wszystkie potrzeby **jednym rozwiązaniem** dla różnych systemów baz danych
