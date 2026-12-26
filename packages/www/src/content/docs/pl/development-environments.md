---
title: Środowiska deweloperskie uruchamiane w kilka sekund
description: Utwórz w kilka sekund fork repozytorium produkcyjnego jako odizolowane, jednorazowe środowisko deweloperskie z tymi samymi danymi i usługami.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: pl
sourceHash: "18f994c9e44e7db7"
---

# Środowiska deweloperskie uruchamiane w kilka sekund

Środowiska testowe oddalają się od produkcji z powodu ręcznych zmian, niezgodnych wersji i nieaktualnych danych. [Fork](/pl/docs/repositories) temu zapobiega: to kopia repozytorium, która współdzieli niezmienione dane ze źródłem, więc środowisko startuje w kilka sekund z prawdziwymi danymi i prawdziwymi definicjami usług i prawie nie zajmuje dodatkowego miejsca na dysku, dopóki dane się nie rozejdą.

> Ta strona opisuje przykład zastosowania, a nie studium przypadku klienta.

## Co fork daje programiście

- **Zgodność z produkcją.** Fork ma pliki, bazy danych i definicje compose oryginału z chwili utworzenia forka.
- **Szybkość.** Utworzenie forka trwa mniej więcej tyle samo dla repozytorium o rozmiarze 1 GB i 100 GB. `--up` montuje i uruchamia usługi w tym samym kroku.
- **Izolacja.** Fork ma własny demon Docker i własne prywatne adresy. Praca w nim nie może naruszyć oryginału.
- **Niski koszt.** Wspólne bloki są zapisane raz, więc miejsce zajmują tylko zmiany.
- **Bezpieczne poświadczenia.** [Sekrety repozytorium](/pl/docs/repositories-secrets) nie są kopiowane do forków, więc kopia deweloperska nie może działać wobec usług zewnętrznych jako tożsamość produkcyjna.

Poświadczenia zapisane w plikach wewnątrz repozytorium są kopiowane razem z danymi. Zobacz [Czego Rediacc nie izoluje](/pl/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Tworzenie i usuwanie środowiska

1. Utwórz fork repozytorium i go uruchom:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Odczytaj trasy proxy z wyniku polecenia lub uruchom `rdc machine status server-1 --containers`. Trasy forków leżą w subdomenie oryginału, na przykład `api-fork-feature-x.my-app.server-1.example.com`.
3. Pracuj w forku. `rdc repo diff my-app:feature-x` pokazuje, które pliki się zmieniły.
4. Po zakończeniu usuń go:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Te same polecenia działają ze skryptu lub zadania CI, ponieważ `rdc` to narzędzie wiersza poleceń. Dodaj `--no-wait` do `--up`, gdy następny krok nie wymaga gotowych usług.

## Zachowanie stanu wartego zachowania

Fork, który się sprawdził, można zamrozić w nazwanym commicie i później wrócić do niego przez checkout. Zobacz [Gałęzie jak w Git](/pl/docs/repo-branching).

## Powiązane

- [Repozytoria](/pl/docs/repositories)
- [Gałęzie jak w Git](/pl/docs/repo-branching)
- [rdc repo diff](/pl/docs/repo-diff)
- [Odzyskiwanie z przeszłości](/pl/docs/time-travel-recovery)
- [Aktualizacje bez ryzyka](/pl/docs/risk-free-upgrades)
