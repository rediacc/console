---
title: Ostrzeżenia bezpieczeństwa
description: Jak ostrzeżenia bezpieczeństwa docierają do zespołu, jak sprawdza się narażenie, kto zatwierdza poprawkę i jak sterować tym, co się otrzymuje.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: pl
sourceHash: "07c071a3bfbb96a4"
---

# Ostrzeżenia bezpieczeństwa

Rediacc obserwuje publiczne źródła informacji o podatnościach, wybiera ważne wpisy i dostarcza je każdemu zespołowi jako sprawę. Sprawa zapisuje, czy kontenery zespołu są podatne, kto się nią zajmuje oraz którą poprawkę wybrano i zatwierdzono.

## Źródła i redagowany kanał

- **Rekordy źródłowe** pochodzą z bazy OSV i listy CISA Known Exploited Vulnerabilities. Źródło, z którym nie można się połączyć, jest pokazywane jako niepobrane od określonego czasu, nigdy jako czyste.
- **Ostrzeżenia redagowane** to wpisy publikowane przez Rediacc: podatne komponenty i wersje, sonda narażenia, prompt naprawczy, waga i znacznik aktywnego wykorzystywania. Przychodzą jako podpisany kanał, a podpis każdego wpisu jest weryfikowany przed użyciem.

Instalacje bez dostępu do sieci importują plik kanału poleceniem `rdc advisory import <file>`.

## Preferencje

Karta **Ostrzeżenia bezpieczeństwa** w ustawieniach określa minimalną wagę, pomijane komponenty i to, czy otrzymywać rozgłoszenia. Rozgłoszenie trafia do każdego zespołu, bo nie wiadomo, kogo dotyczy, dopóki tego nie sprawdzono. Domyślnie dociera ono do właściciela i administratorów zespołu, a każdy użytkownik może z niego zrezygnować. Zespoły z etykietami stosu otrzymują też pasujące ostrzeżenia ([Operacje agentowe](/pl/docs/agentic-operations#stack-labels)).

## Tablica spraw

`/account/advisories` zawiera sprawy zespołu z wagą, stanem, podatnymi repozytoriami i werdyktami, osobą, która przejęła sprawę, wspólnym czatem i oczekującymi pytaniami.

| Działanie | Efekt |
|---|---|
| **Sprawdź teraz** | Uruchamia sprawdzenie narażenia |
| **Napraw z AI** | Kliknięcie ze zgodą, które uruchamia model u własnego dostawcy członka |
| **Przejmij** | Oznacza członka jako pracującego nad sprawą; inni widzą, kto ją przejął, i dołączają do czatu |
| **Pomiń**, **Odłóż** | Zamyka sprawę z powodem albo ukrywa ją na 1, 7 lub 30 dni |

## Sprawdzenie narażenia

`rdc advisory check <advisory-id> [<repo-ref>...]` uruchamia sondę ostrzeżenia na kontenerach, bez wywoływania modelu, i daje każdemu kontenerowi werdykt: narażony, podatny, ale nieosiągalny, niepodatny albo nieznany (nigdy nie traktowany jako bezpieczny). Zobacz [Ostrzeżenia bezpieczeństwa: sprawdzanie i naprawa](/pl/docs/security-advisories-fixes#exposure-check).

## Strategie naprawy

[Strategie](/pl/docs/security-advisories-fixes#strategies) są zdefiniowane, a przy każdej podana jest związana z nią utrata danych. Karta z pytaniem, która je proponuje, jest zaplanowana i jeszcze niepodłączona.

## Zatwierdzenia

Dziś asystent działa w czacie sprawy jak w każdym innym czacie: przed niektórymi krokami pyta, a inne kroki mogą się wykonać bez pytania ([Czat z asystentem](/pl/docs/ai-console#assistant-chat)). Zaplanowane i jeszcze niepodłączone: administrator zespołu odpowiada na pytania o strategię, zakres zatwierdzenia i każdy wybór związany z utratą danych, a pierwsza odpowiedź wygrywa i jest zapisywana z nazwiskiem osoby, która jej udzieliła.

Gdy zostanie to podłączone, jedno zatwierdzenie będzie obejmować pojedynczy krok, wszystkie bezpieczne dla danych kroki wybranej strategii w jednym repozytorium, tę samą strategię we wszystkich podatnych repozytoriach albo stałą zgodę na bezpieczne kroki ostrzeżenia we wskazanych repozytoriach. Zatwierdzenie jest związane z planem, więc inny plan wymaga osobnego, i wygasa po 24 godzinach. Krok, który może spowodować utratę danych, nigdy nie jest zatwierdzany z góry: pyta w chwili uruchomienia i żadna stała zgoda go nie przepuszcza.

### Zatwierdzanie z alertu

1. Otwórz alert, który prowadzi do `/account/approve/` z żądaniem.
2. Przeczytaj plan, pokazany, zanim zostaniesz o cokolwiek zapytany.
3. Zatwierdź kluczem dostępu związanym z tym żądaniem. Bez klucza dostępu używane są zalogowana sesja i dodatkowe potwierdzenie tożsamości.

Ta sama strona zatwierdza polecenia zgłaszane przez CLI, z kodem zgodności. Zatwierdź tylko wtedy, gdy zgadza się z kodem pokazanym tam, gdzie uruchomiono polecenie. Wygasłego żądania nie można zatwierdzić.

## Redakcja (root)

`/account/admin/advisories` to strona redakcyjna instalacji głównej. Wyświetla rekordy źródłowe, pozwala edytować ostrzeżenia redagowane, przeglądać ich podgląd na testowych danych sondy oraz publikować je lub wycofywać. **Szkic z AI** zużywa kredyty Rediacc. Znacznik rozgłoszenia otwiera sprawę dla każdego zespołu.

## Powiązane

- [Ostrzeżenia bezpieczeństwa: sprawdzanie i naprawa](/pl/docs/security-advisories-fixes)
- [Operacje agentowe](/pl/docs/agentic-operations)
- [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety)
