---
title: Aktualizacje bez ryzyka
description: Testuj aktualizacje baz danych bez ryzyka dzięki natychmiastowym forkom, zaplanowanym kopiom zapasowym i promowaniu forka.
category: Use Cases
tags:
  - forking
  - backup
subcategory: resilience
order: 4
language: pl
sourceHash: "723b6fe2c2aba9e6"
---

> **Testuj wszystko. Niczego nie ryzykuj. Aktualizuj z pewnością.**

Krótka uwaga: Rediacc nie ma jeszcze klientów produkcyjnych. To przykładowy scenariusz, który pokazuje, jak architektura radzi sobie w praktyce, a nie studium przypadku z prawdziwego wdrożenia. Taki rozmiar wymaga zamówienia Enterprise, które na to pozwala: bez niego aplikacja może mieć do 1 TB.

**Scenariusz kryzysowy:** podczas aktualizacji bazy danych wystąpił **nieoczekiwany błąd**, który uniemożliwił powrót do starej wersji i przejście na nową. Klienci nie mieli dostępu do systemów, a ponad 5000 pracowników nie mogło pracować. Jedynym wyjściem było pełne przywrócenie systemu, które kosztowało wiele godzin pracy inżynierów, gdy firma stała.

## Problem

Mehmet zarządza produkcyjnymi bazami danych, których jego zespół nie może wyłączyć. Dziś aktualizuje **bazę PostgreSQL o rozmiarze 100 TB z wersji 13 do 14**. Jego plan:

1. **Zrobić kopię zapasową** → tyle że przy takim rozmiarze danych trwa to **kilka dni**
2. **Przeprowadzić aktualizację w weekend** → działy są powiadomione o przerwie w **sobotę 01:00-05:00**

## Skutki kryzysu

* Podczas aktualizacji pojawia się **nieoczekiwany błąd**
* Bazy danych **nie można ani cofnąć do starej wersji, ani przenieść na nową**
* Nawet zewnętrzne zespoły wsparcia nie potrafią rozwiązać problemu

**Następstwa:**
* Klienci **nie mają dostępu do systemów płatności i zamówień**
* Pracownicy organizacji (**ponad 5000 osób**) nie mogą pracować
* Zaczyna się **utrata reputacji** i rośnie liczba skarg

**Rozwiązanie tymczasowe:**
* Ostatnia kopia zapasowa trafia na **nowy serwer** → **koszt sprzętu się podwaja**
* Dane z czwartku i piątku są **tylko w działającym środowisku**, więc dochodzi do utraty danych
* Powstają **dwie bazy danych w różnych wersjach** → rosną niespójności

## Rozwiązanie z Rediacc

Oto, co zmienia Rediacc:

![Aktualizacje bez ryzyka](/img/risk-free-upgrades.svg)

### 1. **Natychmiastowe klonowanie**
* **Klon bazy danych o rozmiarze 100 TB powstaje w kilka sekund**
* Testy aktualizacji odbywają się **bez wpływu na działający system**

### 2. **Zaplanowane kopie zapasowe**
* Cogodzinna [strategia kopii zapasowych](/pl/docs/backup-restore-schedules) zachowuje punkt przywracania dla każdej godziny, a każde uruchomienie przesyła tylko zmienione komórki
* Nieudany krok próby powtarza się na świeżym forku; kopie zapasowe to punkty przywracania działającego systemu, a nie zapis tego, który krok się nie powiódł

### 3. **Promowanie**
* Jeśli aktualizacja nie powiedzie się na forku, **działające środowisko pozostaje nietknięte**
* Jeśli się powiedzie, `rdc repo promote` podmienia dane pod tożsamością działającego repozytorium na dane forka i zachowuje stare dane jako zapasowy fork, więc promowanie tego forka cofa zmianę
* Promowanie zatrzymuje oba repozytoria na czas podmiany, a zapisy, które działający system przyjął po utworzeniu forka, nie znajdą się w promowanych danych, chyba że aktualizację powtórzy się na działającym repozytorium albo najpierw zamrozi zapisy (`rdc repo freeze`)

## Wynik

**Oszczędność czasu i kosztów:**
* Pełna kopia do prób powstała w **kilka sekund zamiast w kilkudniowej kopii zapasowej**; pierwsza kopia zapasowa 100 TB nadal trwa tyle, ile przesyłanie

**Aktualizacja bez ryzyka:**
* Błędy wykryto najpierw na forku, **zanim cokolwiek dotknęło działającego systemu**

**Krótki, zaplanowany przestój:**
* Jedyna przerwa to zatrzymanie i podmiana przy promowaniu, zamiast weekendowego okna
