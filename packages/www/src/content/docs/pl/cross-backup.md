---
title: Strategia krzyżowych kopii zapasowych
description: "Twoja kopia zapasowa zawodzi w chwili, gdy zawodzi maszyna, na której leży. Rediacc replikuje migawki na osobną maszynę, więc awaria jednego dysku nie zabiera wszystkiego ze sobą."
category: Use Cases
tags:
  - backup
  - migration
subcategory: resilience
order: 5
language: pl
sourceHash: "f117f85c835ef55c"
---

> **Czy twoje dane przetrwają katastrofę? Trzymaj kopię na innej maszynie.**

**Uwaga:** To **przykładowy przypadek użycia**, który pokazuje, jak Rediacc może rozwiązać ten problem. Te scenariusze to możliwe zastosowania, a nie ukończone studia przypadków.

**Scenariusz kryzysowy:** Telefon od klienta ujawnia awarię: **uszkodzenie dysku**. Ostatnia kopia na zdalnym serwerze kopii zapasowych miała **3 tygodnie**. To tygodnie danych, które przepadły.

## Problem

Trzymanie jedynej kopii zapasowej na tej samej maszynie co chronione dane to nie strategia. Jedno zdarzenie może zniszczyć jedno i drugie:
* Awarie sprzętu
* Cyberataki
* Katastrofy fizyczne, takie jak wojna, trzęsienie ziemi, pożar, powódź
* Błąd, który wymazuje całą maszynę

**Szukanie rozwiązania:**
* Zapada decyzja o tworzeniu kopii 20 TB danych na **zdalnym serwerze**
* Jednak pełna kopia tradycyjnymi metodami trwa **2 tygodnie** i zapycha łącze

## Skutki kryzysu

Po telefonie od klienta:
* Okazuje się, że **usługi nie działają**
* Wykryta zostaje **awaria dysku**
* Po sprawdzeniu zdalnego serwera kopii zapasowych okazuje się, że **ostatnia kopia powstała 3 tygodnie temu**

**Efekty:**
* Ręczne próby odzyskania danych z dysku **kończą się niepowodzeniem**
* Z powodu utraty danych z 3 tygodni **klienci wypowiadają umowy**
* **Reputacja organizacji poważnie cierpi**

## Rozwiązanie z Rediacc

![Strategia krzyżowych kopii zapasowych](/img/cross-backup.svg)

### 1. **Pierwsza kopia zapasowa**
* Pierwsze przesłanie 20 TB danych na zdalny serwer trwa 2 tygodnie

### 2. **Krzyżowe kopie co godzinę**
* Co godzinę kopia na drugiej maszynie jest **aktualizowana**, ale przesyłane są **tylko zmienione dane**

### 3. **Przygotowanie na scenariusze katastrofy**
* Kopie danych można tworzyć nawet na serwerach **na innym kontynencie**
* Jeśli główna maszyna ulegnie awarii, na drugiej można uruchomić ostatnią cogodzinną kopię

## Rezultat

**Oszczędność czasu:**
* Po pierwszym przesłaniu każde uruchomienie wysyła **tylko zmienione dane**, a nie ponownie 20 TB
* Awaria może spowodować utratę zmian od ostatniego uruchomienia, **do 1 godziny**, gdy uruchomienia kończą się na czas

**Niższe koszty:**
* Każda cogodzinna kopia zużywa tylko tyle przepustowości, ile wymagają zmiany

**Ciągłość działania:**
* Jeśli główny serwer ulegnie awarii, kopia startuje na drugim serwerze. Czas, jaki to zajmie, zależy od aplikacji
