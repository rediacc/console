---
title: "Aktywność, sesje i ustawienia"
description: "Przeglądaj sesje logowania i zdarzenia na koncie oraz zarządzaj profilem, hasłem i uwierzytelnianiem dwuskładnikowym."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: pl
sourceHash: "26539a11dfb215b1"
---

# Aktywność, sesje i ustawienia

Bezpieczeństwo osobiste obejmują dwie strony portalu: Aktywność pokazuje, kto, co i skąd zrobił, a ustawienia konta zawierają dane logowania.

## Aktywność i sesje

Strona Aktywność pod adresem **/account/activity** wyświetla wszystkie zalogowane sesje wraz z adresem IP i urządzeniem.

- **Zakończ** kończy jedną sesję.
- **Zakończ inne sesje** kończy wszystkie sesje poza bieżącą.

Pod sesjami znajduje się historia zdarzeń z filtrem typu, źródłem i sprawcą każdego zdarzenia oraz opcją **Zobacz szczegóły**, która pokazuje pełny wpis.

Historia ma dwa zakresy. Zakres Osobiste pokazuje tylko zdarzenia danego członka. Zakres Organizacja pokazuje właścicielom i administratorom zdarzenia wszystkich członków, a selektor zakresu zawęża je do bieżącego zespołu lub do wszystkich zespołów.

`rdc` dodaje do tej historii swoje polecenia wykonane na maszynach. Takie zdarzenie zawiera nazwy maszyny i aplikacji, polecenie, jego wynik, a po niepowodzeniu także tekst błędu. Jest przechowywane przez trzy miesiące. Na [własnym serwerze kont](/pl/docs/on-premise) jest przechowywane tak długo jak pozostałe zdarzenia na tym serwerze.

## Ustawienia konta

Karta Konto w oknie ustawień, pod adresem **/account/settings**, zawiera dane logowania. Podsumowanie bezpieczeństwa pokazuje liczbę aktywnych sesji i ostatnie zdarzenie bezpieczeństwa wraz z linkiem do strony Aktywność.

- **Profil.** Nazwa firmy i adres e-mail konta. Zmianę adresu potwierdza się w wiadomości e-mail.
- **Nazwa wyświetlana.** Zmianę zgłasza się z uzasadnieniem i zaczyna ona obowiązywać po zatwierdzeniu przez administratora. Przy oczekującym lub odrzuconym wniosku widać dołączoną notatkę.
- **Hasło.** Zmień obecne hasło albo ustaw je na koncie, do którego logujesz się tylko przez linki do logowania.
- **Uwierzytelnianie dwuskładnikowe.** Włącz aplikację uwierzytelniającą albo wyłącz ją, potwierdzając kod weryfikacyjny.
- **Zgłoszenia z opiniami.** Wybierz, czy raporty o błędach z CLI są udostępniane administratorom organizacji i czy konsola proponuje wysłanie zgłoszenia błędu, gdy problem po stronie Rediacc powoduje niepowodzenie.

## Powiązane

- [Bezpieczeństwo konta i API](/pl/docs/account-security)
- [Zarządzanie kontem](/pl/docs/account-management)
