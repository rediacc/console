---
title: "Arkusz informacji o dostawcy na potrzeby DORA"
description: "Dane dostawcy, które podmiot finansowy przepisuje do rejestru informacji DORA: tożsamość prawna, usługi, lokalizacje danych, podwykonawcy, terminy powiadomień i prawo właściwe."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: pl
sourceHash: "2e99d5a345f79c07"
---

Ten arkusz zawiera dane, które podmiot finansowy w rozumieniu [rozporządzenia (UE) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) zwykle przepisuje do swojego rejestru informacji o zewnętrznym dostawcy usług ICT (rozporządzenie wykonawcze (UE) 2024/2956, wzory B_02.02, B_05.01 i B_05.02). Opisuje to, co Rediacc oferuje dzisiaj. Elementy zaplanowane, ale jeszcze niewdrożone, są oznaczone jako zaplanowane. Klasyfikacja usługi, ocena krytyczności i sam rejestr pozostają po stronie podmiotu finansowego. Odwzorowanie na przepisy opisuje strona [NIS2 i DORA](/pl/docs/legal-nis2-dora).

## Tożsamość dostawcy

<!-- proof: provider-entity -->

| Pole | Wartość |
|---|---|
| Nazwa prawna | {{legalName}} |
| Kraj rejestracji | Estonia |
| Rejestr | {{registerName}} |
| Numer rejestrowy | {{registryCode}} |
| EUID | Do potwierdzenia na podstawie wyciągu z estońskiego rejestru przedsiębiorców; udostępniany na żądanie |
| Numer VAT | {{vatNumber}} |
| Adres siedziby | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonia |
| LEI | Brak |

## Usługi i lokalizacje danych

<!-- proof: region-hosts -->

### Usługi i typy w rejestrze

| Usługa | Czym jest | Typ usługi w rejestrze |
|---|---|---|
| Hostowana usługa kont | Portal konta i API pod `<region>.rediacc.cloud`: logowanie, organizacje, subskrypcje, wydawanie licencji, zaszyfrowany magazyn konfiguracji, hostowany magazyn kopii, zapisy incydentów, hostowana usługa poleceń i Asystent AI. | S19, usługa hostowana |
| Oprogramowanie lokalne (on-premise) | CLI `rdc` i agent Rediacc na serwerze, uruchamiane przez podmiot finansowy na jego własnych maszynach. Dane repozytoriów pozostają na tych maszynach. | S13 (licencja na oprogramowanie) z S03 (zarządzanie projektami ICT i wsparcie), gdy wykupiona jest pomoc techniczna |

To, które wiersze mają zastosowanie, zależy od tego, z czego korzysta podmiot finansowy. Typy w rejestrze to proponowane przyporządkowanie. Ostateczny wybór należy do podmiotu zgodnie z zasadami jego rejestru.

### Wariant lokalny

Repozytoria, ich demony Docker i ich dane działają na maszynach obsługiwanych przez podmiot finansowy, a `rdc` łączy się z nimi przez SSH. Rediacc przetwarza dane działających repozytoriów tylko wtedy, gdy podmiot korzysta z [hostowanej usługi poleceń](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) lub Asystenta AI. Hostowane kopie zapasowe, jeśli są używane, Rediacc przechowuje zaszyfrowane kluczami, które ma klient. Korzystanie z hostowanej usługi kont pozostaje opcjonalne dla funkcji licencji, konfiguracji i kopii zapasowych. Zobacz [Architekturę](/pl/docs/architecture) i [Suwerenność danych](/pl/docs/legal-data-sovereignty).

### Lokalizacje danych

Konto znajduje się w jednym regionie i w nim pozostaje. Region wybiera się przy rejestracji i później nie można go zmienić.

| Region | Domena | Lokalizacja | Gwarancja umieszczenia |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Unia Europejska | Konfiguracja, hostowane kopie zapasowe i pliki audytu w jurysdykcji UE, egzekwowanej przez Cloudflare. Umieszczenie bazy danych to wskazówka lokalizacji. |
| Stany Zjednoczone | `us.rediacc.cloud` | Wschodnia Ameryka Północna | Wskazówki lokalizacji, w miarę możliwości |
| Azja i Pacyfik | `asia.rediacc.cloud` | Azja i Pacyfik | Wskazówki lokalizacji, w miarę możliwości |

Lokalizacje to regiony Cloudflare, a nie konkretne centra danych. E-maile transakcyjne dla regionu Azji i Pacyfiku wychodzą z punktu końcowego w UE. Szczegóły są na stronie [Regiony danych](/pl/docs/data-regions).

## Podwykonawcy i terminy powiadomień

<!-- proof: dpa-subprocessors -->

### Podwykonawcy

Lista odpowiada sekcji 7 [Umowy powierzenia przetwarzania danych](/pl/data-processing-agreement). Wszystkie pozycje to bezpośredni podwykonawcy Rediacc (poziom 1 w łańcuchu). Umowa powierzenia nie wymienia dalszych poziomów.

| Podwykonawca | Kraj | Poziom | Funkcja |
|---|---|---|---|
| Cloudflare, Inc. | Stany Zjednoczone; sieć globalna | 1 | Hosting portalu konta i API (Workers), bazy danych kont (D1), magazynu kopii hostowanego przez Rediacc i magazynu obiektów (R2), dostarczanie treści, DNS, ochrona formularzy przed botami (Turnstile), kontenery hostowanej usługi poleceń i Asystenta AI oraz przechowywanie raportów o aktywności (Analytics Engine). Tylko gdy klient zaakceptował tekst dotyczący Rediacc AI: przekazywanie czatu do Anthropic (AI Gateway) oraz dziennik tych wywołań, bez pytań i odpowiedzi |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Region AWS obsługujący region konta | 1 | Dostarczanie e-maili transakcyjnych, takich jak linki do logowania, powiadomienia i faktury |
| Hostinger | Unia Europejska (serwery wirtualne) | 1 | Punkt końcowy telemetrii i obserwowalności, który odbiera dane telemetryczne i dzienniki usług |
| Anthropic Ireland, Limited | Irlandia; przetwarzanie w Stanach Zjednoczonych, Europie, Azji i Australii, przechowywanie w Stanach Zjednoczonych; na potrzeby kontroli bezpieczeństwa, pomocy technicznej i incydentów bezpieczeństwa także w innych krajach, w których działa Anthropic lub jego grupa | 1 | Tylko gdy klient zaakceptował tekst dotyczący Rediacc AI: odpowiadanie na czat za pomocą modelu AI |

Dostawca modelu, którego klient podłącza do Asystenta AI lub do własnego agenta AI, nie jest podwykonawcą, ponieważ to klient go wybiera i ma z nim umowę. Dostawcy Rediacc AI są podwykonawcami, ponieważ to Rediacc ich wybiera i ma z nimi umowę.

### Terminy powiadomień

| Zdarzenie | Termin |
|---|---|
| Dodanie lub zmiana podwykonawcy | Co najmniej 30 dni przed zmianą, przez aktualizację Umowy powierzenia i powiadomienie na adres e-mail konta. Uzasadniony sprzeciw w tym okresie może prowadzić do zakończenia usług, których dotyczy zmiana, ze zwrotem opłat wniesionych z góry. W przypadku Rediacc AI właściciel lub administrator, akceptując jego tekst, upoważnia dwie wymienione w nim firmy, które mogą działać od tej chwili. |
| Istotna zmiana Regulaminu | Co najmniej 30 dni przed wejściem w życie |
| Zmiana ceny | Co najmniej 30 dni (płatność miesięczna) lub 60 dni (roczna) przed okresem rozliczeniowym, w którym zaczyna obowiązywać |
| Usunięcie istotnego naruszenia przed wypowiedzeniem | 30 dni od zawiadomienia w formie dokumentowej |
| Eksport danych konta po zakończeniu umowy | W ciągu 30 dni, potem usunięcie z aktywnych systemów |
| Incydent bezpieczeństwa w Rediacc | Wczesne ostrzeżenie w ciągu 24 godzin i zgłoszenie w ciągu 72 godzin, oba liczone od chwili, gdy Rediacc się o nim dowie, oraz raport końcowy w ciągu miesiąca od zgłoszenia. Zobacz [Reagowanie na incydenty bezpieczeństwa](/pl/docs/security-incident-response). |

Pierwsze powiadomienie w miarę możliwości w ciągu 4 godzin od chwili, gdy Rediacc dowie się o incydencie, dla organizacji z profilem DORA, jest zaplanowane i niewdrożone. Pozostanie działaniem w miarę możliwości, a nie gwarancją, dopóki nie będzie wyznaczonego zastępcy i drugiej ścieżki powiadamiania. Do czasu wdrożenia każdą organizację obejmuje 24-godzinne wczesne ostrzeżenie.

## Prawo właściwe

<!-- proof: terms-governing-law -->

Regulamin podlega prawu Republiki Estońskiej. Z zastrzeżeniem postanowień Regulaminu o sporach wyłączną właściwość ma sąd okręgowy Harju (Harju Maakohus) w Tallinnie. Część o arbitrażu dotyczy tylko klientów, których główne miejsce prowadzenia działalności znajduje się w Stanach Zjednoczonych.

## Powiadomienia o incydentach i kontakt

<!-- proof: stage-deadlines -->

### Kontakt w sprawie incydentów

| Cel | Kontakt |
|---|---|
| Incydenty bezpieczeństwa i zgłoszenia podatności | [security@rediacc.com](mailto:security@rediacc.com) |
| Pytania o umowę, ochronę danych i podwykonawców | [contact@rediacc.com](mailto:contact@rediacc.com) |

Powiadomienia o incydentach od Rediacc trafiają do właścicieli, administratorów i kontaktu ds. bezpieczeństwa organizacji, której dotyczy incydent, w portalu i e-mailem. Osobny adres kontaktowy DORA dla każdej organizacji jest zaplanowany i niewdrożony.

### Zaplanowane i niewdrożone

- Pierwsze powiadomienie w miarę możliwości w ciągu 4 godzin od uzyskania informacji o incydencie dla organizacji z profilem DORA.
- Adres kontaktowy DORA dla każdej organizacji jako odbiorca powiadomień o incydentach.
- Projekty raportów o incydentach DORA na wzorach Komisji, na potrzeby raportowania samego podmiotu finansowego.
- Blok identyfikacyjny Rediacc (nazwa prawna, numer rejestrowy, EUID, LEI, gdy zostanie nadany) drukowany na każdym powiadomieniu o incydencie.

### Co pozostaje po stronie podmiotu finansowego

- Rejestr informacji i jego ocena krytyczności.
- Klasyfikacja incydentów i decyzja, co zgłosić właściwemu organowi.
- Warunki umowne wykraczające poza ten arkusz, program testów i informacje o organie zarządzającym.
