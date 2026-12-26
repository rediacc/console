---
title: "Analiza śledcza: wykrywanie"
description: "Jak analiza śledcza oznacza nietypowy ruch, przełącza repozytorium na pełne przechwytywanie i alarmuje właścicieli i administratorów."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9.1
language: pl
sourceHash: "1863590d94209bbb"
---

# Analiza śledcza: wykrywanie

Samo przechwytywanie pokazuje, co się stało, dopiero gdy ktoś zajrzy. Wykrywanie analizuje zapisy w chwili ich napływania, więc repozytorium, które zaczyna wyprowadzać dane, zostaje oznaczone jeszcze w trakcie. Każde repozytorium jest porównywane z własną historią, nigdy ze stałym progiem wspólnym dla wszystkich. Na kontach hostowanych przez Rediacc wykrywanie jest planowane i nie jest jeszcze dostępne.

## Wyzwalacz skoku ruchu

Na każdym poziomie rejestrowania wyzwalacz śledzi liczbę bajtów wychodzących na minutę. Gdy ruch w jednej minucie przekroczy dziesięciokrotność średniej kroczącej tego repozytorium oraz 50 MiB, repozytorium przechodzi na rejestrowanie `full` na 24 godziny. Wyzwalacz potrzebuje najpierw 24 godzin obserwacji. Minuta, która go uruchomiła, nie zasila średniej, więc jeden wyciek nie może podnieść linii bazowej, która ma wychwycić następny.

Wyzwalacz działa na maszynie, więc reaguje od razu, nawet bez sieci.

## Detektory po stronie serwera

Serwer kont uruchamia własne detektory na napływających zapisach, więc wykrywanie działa także po przejęciu maszyny. Żaden model językowy nie czyta pojedynczych zapisów.

| Detektor | Czego szuka |
|---|---|
| Linie bazowe dla godziny tygodnia | Bajty, połączenia, adresy docelowe, nazwy DNS i procesy poza zwykłym rytmem repozytorium dla danej godziny |
| Nowość przepływu | Przepływ niepodobny do wcześniej widzianych |
| Partie odstające | Partia przepływów oceniona jako odstająca, z cechami, które zdecydowały o ocenie |
| Pierwsze wystąpienie | Proces otwierający wrażliwy plik, którego wcześniej nie otwierał |

Każda wykryta anomalia zawiera listę powodów, które ją wywołały, a jej wyjaśnienie powstaje z tych powodów.

## Alerty

Wykryta anomalia staje się powiadomieniem w portalu i e-mailem do właścicieli, administratorów i kontaktu ds. bezpieczeństwa. Anomalia na maszynie bez sieci przełącza jej repozytorium na `full` i jest zgłaszana po przywróceniu łączności, z pierwotnym czasem wykrycia.

## Aktualizacje detektorów

Parametry detektorów są dostarczane w podpisanych pakietach, a pakiet bez podpisu lub starszy jest odrzucany. Instalacje odcięte od sieci otrzymują ten sam podpisany pakiet przez `rdc server bundle`, chyba że podano `--no-models`.

## Następne kroki

1. Otwórz dochodzenie dla repozytorium, aby zobaczyć oznaczone przepływy na osi czasu.
2. Ogłoś incydent, aby zabezpieczyć dowody ([Reagowanie na incydenty](/pl/docs/incident-response)).

## Powiązane

- [Analiza śledcza](/pl/docs/forensics)
- [Reagowanie na incydenty](/pl/docs/incident-response)
