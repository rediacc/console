---
title: "Polityka zgłaszania podatności"
description: "Jak zgłosić podatność bezpieczeństwa w Rediacc: zakres, bezpieczna przystań, sposób zgłoszenia i oczekiwane czasy odpowiedzi."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 9
language: pl
sourceHash: "4ffe6edec047bdfd"
---

Rediacc z zadowoleniem przyjmuje zgłoszenia podatności bezpieczeństwa w swoich produktach i usługach. Ta polityka określa, co jest objęte zakresem, jak zgłaszać i czego może oczekiwać zgłaszający. Plik kontaktowy do odczytu maszynowego znajduje się pod `/.well-known/security.txt` (RFC 9116).

## Zakres

W zakresie:

- CLI `rdc` i agent Rediacc na serwerze.
- Serwer kont, jego portal internetowy i API.
- Witryny Rediacc w domenach `rediacc.com` i `rediacc.cloud`.
- Artefakty wydań: pliki binarne, obrazy kontenerów i instalatory.

Poza zakresem:

- Znaleziska wymagające fizycznego dostępu do maszyny albo urządzenia końcowego, które zgłaszający już kontroluje.
- Odmowa usługi przez zalewanie ruchem, spam i socjotechnika wobec pracowników.
- Raporty z automatycznych skanerów bez wykazanego wpływu.
- Podatności w oprogramowaniu firm trzecich, które Rediacc rozpowszechnia bez zmian. Zgłasza się je do projektu źródłowego, a kopia jest tu mile widziana.

## Jak zgłaszać

Wyślij zgłoszenie na adres [security@rediacc.com](mailto:security@rediacc.com), w miarę możliwości po angielsku, i podaj:

1. Produkt i wersję, których dotyczy problem, albo adres URL.
2. Kroki do odtworzenia lub dowód koncepcji.
3. Spodziewany wpływ.
4. Czy problem jest już publiczny lub wykorzystywany.
5. Adres kontaktowy i czy chcesz być wymieniony jako autor.

Nie umieszczaj w zgłoszeniu prawdziwych danych klientów: wystarczy minimalny dowód dostępu.

## Bezpieczna przystań

Rediacc nie będzie prowadzić ani popierać działań prawnych wobec zgłaszającego, który działa w dobrej wierze, czyli:

- Testuje tylko własne konta, maszyny i dane albo zasoby należące do Rediacc.
- Kończy na udowodnieniu problemu, bez czytania, zmieniania, kopiowania i usuwania cudzych danych.
- Nie pogarsza działania usługi dla innych użytkowników.
- Zgłasza szybko i zachowuje szczegóły w poufności do daty ujawnienia.

Działania w tych granicach są traktowane jako dozwolone i Rediacc potwierdzi to stronie trzeciej, która o to zapyta.

## Czasy odpowiedzi

| Etap | Cel |
|---|---|
| Potwierdzenie przyjęcia | 2 dni robocze |
| Pierwsza ocena wraz z poziomem istotności | 5 dni roboczych |
| Informacje o stanie, dopóki sprawa jest otwarta | Co najmniej co 14 dni |
| Poprawka lub środek zaradczy, problem krytyczny | 14 dni od oceny |
| Poprawka lub środek zaradczy, inne potwierdzone problemy | 90 dni od oceny |

Zgłoszenie, które wymaga więcej czasu, dostaje wyjaśnienie i nową datę.

## Skoordynowane ujawnienie

Szczegóły są publikowane wraz z poprawką, zwykle w ciągu 90 dni od pierwszej oceny. Zgłaszający, który chce wcześniejszej lub późniejszej publikacji, proponuje datę, a obie strony uzgadniają jedną. Podatność już wykorzystywana w praktyce jest obsługiwana jak incydent ([Reagowanie na incydenty bezpieczeństwa](/pl/docs/security-incident-response)).

## Uznanie

Potwierdzone zgłoszenie jest wymieniane w informacjach o wydaniu lub w ostrzeżeniu pod imieniem i nazwiskiem albo pseudonimem wybranym przez zgłaszającego. Rediacc nie prowadzi płatnego programu nagród.

## Powiązane

- [Reagowanie na incydenty bezpieczeństwa](/pl/docs/security-incident-response)
- [Bezpieczeństwo konta i API](/pl/docs/account-security)
