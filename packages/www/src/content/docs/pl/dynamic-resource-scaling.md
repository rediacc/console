---
title: Dynamiczne skalowanie zasobów
description: Buduj architekturę chmurową o nieograniczonej elastyczności dla trenowania AI i zmiennych obciążeń.
category: Use Cases
tags:
  - storage
  - operations
subcategory: scaling
order: 1
language: pl
sourceHash: "ba3896538af7b133"
---

> **Twoja architektura chmurowa jest sztywna? Buduj bez ograniczeń.**

**Uwaga:** To **przykładowy scenariusz**, który pokazuje, jak Rediacc może rozwiązać ten problem. Rediacc jest startupem, a te scenariusze to możliwe zastosowania, nie zakończone studia przypadków.

**Scenariusz kryzysowy:** czas trenowania AI **wydłużył się 2-3 razy**, co opóźniło projekty. Inżynierowie, czekając na zasoby, znacząco stracili na produktywności, co zagroziło przewadze konkurencyjnej organizacji.

## Problem

Programiści w organizacji mają problemy z wydajnością serwerów **lokalnych (on-premise)** używanych do **trenowania modeli AI**:
* W **godzinach pracy** (08:00-17:00) obciążenie serwerów sięga 99%
* Trenowanie wymaga dużej mocy obliczeniowej, a sprzęt **do tego nie wystarcza**

**Szukanie rozwiązania:**
* Koszt rozbudowy serwerów **uznano za nieopłacalny**, bo są potrzebne przez **6-7 godzin dziennie**
* Rozważana jest migracja do chmury, ale przeszkodą są **koszt transferu danych** i **trudności z synchronizacją**

## Skutki kryzysu

* Czas trenowania AI **wydłuża się 2-3 razy**, projekty się opóźniają
* Inżynierowie **tracą na produktywności**, czekając na zasoby
* Organizacji grozi **stopniowa utrata przewagi konkurencyjnej**

## Rozwiązanie z Rediacc

Inżynier systemowy Yüksel tworzy z Rediacc **model hybrydowy**:

![Hybrydowe skalowanie w chmurze](/img/hybrid-cloud-scaling.svg)

### 1. **Natychmiastowe przeniesienie do chmury**
* W godzinach pracy usługi lokalne są klonowane do chmury **ze wszystkimi danymi i konfiguracją**

### 2. **Dynamiczne skalowanie**
* Serwery w chmurze są wynajmowane **w takiej liczbie, jakiej wymaga trenowanie AI**
* Moc obliczeniowa rośnie wraz z liczbą wynajętych serwerów

### 3. **Nocna synchronizacja**
* Na koniec dnia pracy zespół **ściąga kopię z chmury** z powrotem do środowiska lokalnego
* Inżynierowie pracujący w nocy działają dalej na **aktualnych danych**

## Wynik

**Przewaga kosztowa:**
* Serwery w chmurze są wynajmowane **na godziny**, tylko wtedy, gdy są potrzebne
* Potrzeba rozbudowy serwerów lokalnych **zniknęła**

**Wzrost wydajności:**
* Trenowanie działa na wynajętych serwerach i nie czeka już na lokalne
* Inżynierowie nie czekają już w godzinach pracy na wolny serwer

**Elastyczna praca:**
* Ściągnięta kopia zastępuje lokalną, więc praca toczy się **po jednej stronie naraz**
* Nocna zmiana pracuje na **stanie z ostatniego pobrania**
