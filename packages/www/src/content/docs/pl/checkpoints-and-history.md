---
title: "Punkty kontrolne i historia"
description: "Co zapisuje punkt kontrolny, jak czytać historię i zmiany, jak wrócić na nowej kopii i ile kosztuje każdy punkt kontrolny w twoim planie."
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: pl
sourceHash: "895d77c23b59d58b"
---

# Punkty kontrolne i historia

**Punkt kontrolny** to zapisany stan całego repozytorium: aplikacji, jej bazy danych i plików razem. `rdc repo commit` tworzy go w jednej chwili przy dowolnym rozmiarze repozytorium, ponieważ punkt kontrolny współdzieli z kopią roboczą wszystkie niezmienione dane. Punkty kontrolne dają operatorowi, albo pracującemu dla niego agentowi AI, historię do czytania, sposób sprawdzenia, co się zmieniło, i bezpieczną drogę powrotu.

## Czym jest punkt kontrolny

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

Kopia robocza musi być zamontowana i może działać. Punkt kontrolny zapisuje opis, autora, czas i nadrzędny punkt kontrolny, więc punkty kontrolne tworzą historię. Kopia robocza działa dalej bez zmian. Polecenie wypisuje GUID punktu kontrolnego i zapisuje w lokalnej konfiguracji, gdzie się on znajduje.

Punkt kontrolny jest tylko do odczytu. Nie można go zamontować ani uruchomić i nic nie może go później zmienić, dlatego jest pewnym miejscem powrotu. Aby go uruchomić lub edytować, zrób jego checkout do nowej kopii (zobacz [Powrót](#go-back)).

## Spójność jak po awarii

Punkt kontrolny działającej aplikacji jest spójny jak po awarii: zawiera to, co nagły zanik zasilania zostawiłby na dysku. Bazy danych z dziennikiem lub dziennikiem zapisu z wyprzedzeniem (PostgreSQL, MySQL, SQLite i większość innych) odtwarzają się z tego stanu przy następnym starcie, tak jak po zaniku zasilania. Zapisy, które są jeszcze w pamięci aplikacji, nie trafiają do punktu kontrolnego. Jeśli stan ma być w pełni spójny, przed utworzeniem punktu kontrolnego zatrzymaj aplikację poleceniem `rdc repo down`.

## Czytanie historii

```bash
rdc repo log my-app:work
```

`log` wypisuje punkty kontrolne z historii kopii roboczej, od najnowszego, z opisem, autorem i czasem. Czyta tylko zapisy historii, więc niczego nie odblokowuje i działa szybko niezależnie od liczby punktów kontrolnych.

## Sprawdzanie zmian

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` wypisuje pliki dodane, zmienione, usunięte lub o zmienionej nazwie między dwoma powiązanymi stanami, na przykład między punktem kontrolnym a kopią roboczą albo między dwoma punktami kontrolnymi. Działa bez odczytu danych repozytorium, więc jego koszt zależy od rozmiaru zmiany, a nie od rozmiaru repozytorium. `--content <path>` pokazuje różnice w wierszach jednego pliku tekstowego. Wszystkie opcje opisuje strona [rdc repo diff](/pl/docs/repo-diff).

## Powrót

Powrót nigdy niczego nie nadpisuje. `checkout` kopiuje punkt kontrolny do **nowej** kopii z prawem zapisu, a kopia robocza i wszystkie punkty kontrolne zostają bez zmian:

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

Pierwszy argument to nazwa gałęzi w kopii roboczej (zobacz [Nazwy gałęzi](#branch-names)) albo, bez `--from`, pełny GUID punktu kontrolnego, taki jak wypisują `rdc repo commit` i `rdc repo log`. Zapisany jako `<guid>@<machine>` wskazuje też maszynę, na której jest punkt kontrolny. Uruchom nową kopię, sprawdź ją i zachowaj lub usuń. Gdy ma zastąpić produkcję, `rdc repo promote my-app:rollback-test` czyni ją repozytorium produkcyjnym. Promote jest destrukcyjne, ponieważ zastępuje zawartość produkcji, więc zmienia repozytorium nadrzędne i zawsze wymaga zatwierdzenia, czyli potwierdzenia kluczem dostępu, gdy konfiguracja jest w [magazynie konfiguracji](/pl/docs/config-storage).

## Scalanie

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

Scalanie celowo działa na całych plikach. Bez `--resolve` cel przejmuje cały stan źródła. Z `--resolve ours` lub `--resolve theirs` pliki zmienione po jednej stronie pochodzą z tej strony, a pliki zmienione po obu stronach są brane w całości ze strony wskazanej w opcji. Nie ma scalania na poziomie wierszy ani znaczników konfliktów. Zobacz [Scalanie i porządkowanie](/pl/docs/repo-branching-merge).

## Porządkowanie

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Nic nie jest usuwane automatycznie: nie ma zasad retencji. Punkt kontrolny zajmuje miejsce na dysku tylko na dane, które zmieniły się po nim, ale to się sumuje, więc zajęte miejsce rośnie z każdym punktem kontrolnym, dopóki nie uruchomisz `gc`. `gc` usuwa punkty kontrolne, do których nie prowadzi żadna nazwa gałęzi ani `HEAD`, i tylko z `--apply`. Nie rusza tego, co zostało zastąpione przez promote, czyli wpisów oznaczonych `pre-promote-`.

## Nazwy gałęzi

```bash
rdc repo branch my-app:work --branch before-migration
```

Nazwa gałęzi wskazuje najnowszy punkt kontrolny kopii roboczej, więc `checkout` może użyć jej zamiast GUID. Nazwy gałęzi, `HEAD` i zapis wcześniejszych pozycji znajdują się w lokalnej konfiguracji CLI, a nie na maszynie, podobnie jak git rozdziela obiekty i referencje. Wysłanie punktu kontrolnego na inną maszynę przesyła punkt kontrolny, a nie jego nazwy gałęzi.

## Dla agentów AI

[Serwer MCP](/pl/docs/ai-agents-mcp) udostępnia te same operacje jako narzędzia: `repo_commit`, `repo_log`, `repo_diff` i `repo_checkout`. Agent może utworzyć punkt kontrolny przed ryzykownym krokiem, sprawdzić, co zmieniła jego praca, i zacząć od nowa z punktu kontrolnego na nowej kopii, bez dotykania produkcji. Zmiana repozytorium produkcyjnego pozostaje odrzucana, dopóki człowiek na to nie zezwoli; zobacz [bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety).

## Ile kosztuje punkt kontrolny

Każdy punkt kontrolny to nowe repozytorium z własną licencją, tak samo jak każdy checkout.

- **Z kontem** (konto Free lub płatny plan) każdy punkt kontrolny i każdy checkout zużywa jedną konfigurację serwera z miesięcznej puli planu. Liczbę konfiguracji na miesiąc podają [limity planów](/pl/docs/subscription-licensing). Jeden punkt kontrolny zużywa dokładnie jedną konfigurację, a późniejsze odnowienie jego licencji nie zużywa żadnej.
- **Punkty kontrolne nie wliczają się do limitu repozytoriów.** Limit liczy tylko repozytoria oryginalne, więc długa historia nigdy nie powoduje przekroczenia limitu planu.
- **Bez konta** (licencja Free) każdy punkt kontrolny i każdy checkout zużywa jedną z 3 bezpłatnych licencji, które maszyna może mieć jednocześnie. Każda jest ważna przez 48 godzin.

Większa liczba punktów kontrolnych to jeden z powodów, by przejść na płatny plan: większa pula konfiguracji wystarcza na częste punkty kontrolne, na przykład jeden przed każdym uruchomieniem agenta.

**Powiązane:** [Gałęzie jak w Git](/pl/docs/repo-branching), [rdc repo diff](/pl/docs/repo-diff), [Samouczek o gałęziach](/pl/docs/tutorial-branching), [Bezpieczeństwo agentów AI](/pl/docs/ai-agents-safety).
