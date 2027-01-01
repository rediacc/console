---
title: "Cykl życia Rediaccfile"
description: "Kontrole stanu, klasy napraw, limity czasu i kolejność zatrzymywania dla funkcji Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: pl
sourceHash: "34c86df1d8a0ed66"
---

# Cykl życia Rediaccfile

Oprócz `up()` i `down()` Rediaccfile może zgłaszać stan repozytorium i je naprawiać. Każda funkcja ma limit czasu, a `down()` zawsze ma szansę zakończyć się przed zatrzymaniem kontenerów. Podstawy opisuje strona [Usługi](/pl/docs/services).

## Stan

`health()` zgłasza stan repozytorium kodem wyjścia: `0` w porządku, `1` ostrzeżenie, `2` błąd, `75` wciąż się rozgrzewa (ostrzeżenie). Działa przy `rdc repo health`, `rdc machine health` i w bramce stanu przy wdrożeniu.

- Wykonuje się `health()` z każdego Rediaccfile i liczy się najgorszy poziom.
- Repozytorium, w którym żaden Rediaccfile nie definiuje `health()`, zgłasza brak kontroli, nigdy stan zdrowy.
- Przekroczenie limitu czasu jest błędem dla `rdc repo health` i `rdc machine health`. Bramka stanu przy wdrożeniu traktuje je jako trwające rozgrzewanie i ponawia próbę.

## Naprawa

`repair()` działa przy `rdc repo repair` oraz przy `rdc machine repair` dla repozytorium, którego `health()` nie jest w porządku. Wykonuje się tylko wtedy, gdy `health()` z tego samego pliku nie jest w porządku, a potem `health()` działa ponownie. Nieudane lub przerwane z powodu limitu czasu `repair()` jest błędem. Repozytorium, które jeszcze się rozgrzewa, należy zostawić w spokoju.

`repair()` otrzymuje `REDIACC_HEALTH_LEVEL` (`warning` lub `error`) i `REDIACC_HEALTH_OUTPUT` (końcówkę wyjścia `health()`). Wiersz z komentarzem deklaruje, na ile bezpieczna jest funkcja:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Klasa | Kto ją uruchamia |
|---|---|
| `auto-safe` | `rdc machine repair` i `rdc repo repair` uruchamiają ją samodzielnie |
| `auto-with-backup` | Działa tylko z `--with-backup`, po udanej migawce |
| `operator-only` | Nigdy sama. `rdc repo repair` najpierw pyta lub przyjmuje `--yes`, a `rdc machine repair` nigdy jej nie uruchamia |

`repair()` bez deklaracji ma klasę `operator-only`. `window=only` ogranicza uruchamianie do okna konserwacji maszyny (zobacz [Monitorowanie](/pl/docs/monitoring#repair)), chyba że podano `--window-override`. Gdy klasę deklaruje kilka wierszy, obowiązuje najbardziej restrykcyjna.

## Limity czasu

`up()` i `down()` mają po 10 minut. Rediaccfile może podnieść limit wierszem z komentarzem:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Klucz | Domyślnie | Maksimum |
|---|---|---|
| `up` | 10 minut | 60 minut |
| `down` | 10 minut | 15 minut |
| `backup` | 30 sekund | 300 sekund |
| `health` | 30 sekund | 300 sekund |
| `repair` | 5 minut | 30 minut |

Dyrektywa może tylko podnieść limit, najwyżej do maksimum, więc repozytorium nie może skrócić czasu `down()` tak, by funkcja została zabita. Nieznane klucze są ignorowane z ostrzeżeniem. Po przekroczeniu limitu funkcja jest proszona o zatrzymanie, a 10 sekund później zabijana.

## Kolejność zatrzymywania

Kontenery repozytorium nie zatrzymują się, dopóki `down()` się nie zakończy. Dotyczy to `rdc repo down --unmount`, `machine converge`, restartu usługi Docker repozytorium i wyłączania hosta, a `down()` wykonuje się raz przy każdym zatrzymaniu.

- Gdy `down()` przekroczy limit czasu podczas operacji, która musi na niego poczekać, na przykład `repo down --unmount`, kontenery nadal działają. Z `--force` operacja mimo to jest kontynuowana.
- Gdy `down()` przekroczy limit czasu podczas wyłączania hosta lub restartu usługi, zostaje zabite, a zatrzymywanie trwa dalej.
- Awaria demona Docker lub hosta albo zanik zasilania pomija `down()`.

## Powiązane

- [Usługi](/pl/docs/services)
- [Autostart i odtwarzanie](/pl/docs/autostart-recovery)
- [Monitorowanie](/pl/docs/monitoring)
