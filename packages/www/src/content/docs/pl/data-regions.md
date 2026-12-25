---
title: "Regiony danych"
description: "Gdzie przechowywane są dane konta, co jest gwarantowane w każdym regionie i jak działa przechowywanie danych w regionie."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: pl
sourceHash: "5f34880b7a0065fa"
---

# Regiony danych

Konto powstaje w jednym regionie danych, a jego dane są przechowywane w magazynie tego regionu. Wybór jest trwały: konta nie można przenieść do innego regionu i nie ma ścieżki migracji. Region powinien wynikać z tego, gdzie dane muszą się znajdować zgodnie z prawem, a nie z tego, gdzie dziś stoją serwery.

## Regiony

| Region | Domena | Lokalizacja |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Unia Europejska |
| Stany Zjednoczone (US) | `us.rediacc.cloud` | Wschodnia część Ameryki Północnej |
| Azja i Pacyfik | `asia.rediacc.cloud` | Azja i Pacyfik |

Lokalizacja to region Cloudflare, a nie miasto z centrum danych, a Cloudflare, firma z USA, nie obiecuje konkretnego miasta.

Produkt działa w domenach `rediacc.cloud`. Dokumentacja i strona marketingowa znajdują się pod `www.rediacc.com`, gdzie selektor regionu podpowiada region na podstawie lokalizacji odwiedzającego przy rejestracji, a przy logowaniu przekierowuje do regionu konta po krótkim odliczaniu, które można anulować. Firmy z własnym wdrożeniem korzystają w selektorze z opcji „Klient Enterprise?”. Aby znaleźć region, wysyłana jest tylko domena adresu e-mail, a sam adres służy jedynie do wstępnego wypełnienia strony logowania.

## Co pozostaje w regionie

- **Dane konta:** e-mail, imię i nazwisko, organizacja, członkostwo w zespołach, nazwy maszyn i dziennik audytu. Są czytelne w Cloudflare.
- **Dane rozliczeniowe i subskrypcji:** plan, aktywacje i wydania licencji.
- **Zaszyfrowane bloki konfiguracji:** szyfrowane po stronie klienta, serwer nie może ich odczytać.
- **Hostowane kopie zapasowe:** szyfrowane przed przesłaniem kluczami, które posiada klient.
- **E-maile transakcyjne:** resetowanie haseł, linki do logowania i powiadomienia, wysyłane z regionalnego punktu końcowego. Azja i Pacyfik korzystają z punktu końcowego w UE.

## Co jest globalne

- **Pliki wydań CLI:** publiczne binaria w globalnej sieci CDN.
- **Strona marketingowa i dokumentacja:** udostępniane na całym świecie z lokalizacji brzegowych.

## Infrastruktura w regionach

| Składnik | EU | US | Azja i Pacyfik |
|---|---|---|---|
| Baza danych | Wskazówka: Europa Wschodnia | Wskazówka: wschodnia część Ameryki Północnej | Wskazówka: Azja i Pacyfik |
| Magazyn konfiguracji, kopii i audytu | Jurysdykcja UE (gwarantowana) | Bez jurysdykcji (w miarę możliwości) | Bez jurysdykcji (w miarę możliwości) |
| E-mail | Frankfurt | Wirginia | Frankfurt |

W regionie EU magazyn konfiguracji, kopii zapasowych i dziennika audytu jest objęty gwarantowaną jurysdykcją, którą Cloudflare egzekwuje jako twarde ograniczenie. Rozmieszczenie bazy danych oraz magazynów w regionach US oraz Azja i Pacyfik korzysta ze wskazówek lokalizacji, które działają w miarę możliwości. Cloudflare nie gwarantuje, że będą one faktycznie działać we wskazanym regionie.

Cloudflare pozostaje firmą z USA podlegającą prawu USA. Każdy plan z kontem może też uruchomić usługę kont na własnym serwerze: zobacz [Instalacja on-premise](/pl/docs/on-premise).

Każdy region ma własną bazę danych i magazyn i nie ma zapytań między regionami. Granice regionów przekraczają trzy przepływy danych. E-maile dla Azji i Pacyfiku wychodzą z punktu końcowego w UE. Telemetria ze wszystkich regionów trafia do jednego punktu końcowego w UE. Jeżeli organizacja zaakceptowała tekst dotyczący Rediacc AI, jej czaty trafiają przez sieć Cloudflare o zasięgu światowym do Anthropic. Anthropic może je przetwarzać w Stanach Zjednoczonych, Europie, Azji i Australii, a dane przechowuje w Stanach Zjednoczonych. Szczegóły zawiera [Umowa powierzenia przetwarzania danych](/pl/data-processing-agreement).

## Szyfrowanie konfiguracji

Bloki konfiguracji są szyfrowane po stronie klienta przed przesłaniem, więc serwer przechowuje tylko szyfrogram. Jeden klucz organizacji szyfruje każdą konfigurację, a każdy członek otwiera go kluczem dostępu lub kodem odzyskiwania. Serwer nigdy nie przechowuje tego klucza. Zobacz [Magazyn konfiguracji](/pl/docs/config-storage).

## Na potrzeby przeglądu zgodności

- Konto użytkownika istnieje dokładnie w jednym regionie.
- Każdy region ma własną bazę danych i zasobnik magazynu.
- Rediacc przechowuje klucz organizacji tylko w postaci zapieczętowanej i nie może go otworzyć. Hostowana usługa poleceń otrzymuje klucze tych części konfiguracji, które otwiera ([które części i na jak długo](/pl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Powiązane

- [Zgodność z RODO](/pl/docs/legal-gdpr)
- [Suwerenność danych](/pl/docs/legal-data-sovereignty)
- [Magazyn konfiguracji](/pl/docs/config-storage)
- [Zarządzanie kontem](/pl/docs/account-management)
