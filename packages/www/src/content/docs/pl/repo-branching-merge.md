---
title: "Scalanie i porządkowanie commitów"
description: "Scal jeden fork lub commit z drugim bez zmieniania działającego repozytorium, a potem usuń nieosiągalne commity i sprawdź referencje."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: pl
sourceHash: "825a40ffd0b50bf9"
---

# Scalanie i porządkowanie commitów

`rdc repo merge` przenosi źródłowy commit lub fork do docelowego forka roboczego. Wynik powstaje w kopii i dopiero potem jest podstawiany, więc przerwane scalanie zostawia pierwotny cel nienaruszony. `rdc repo gc` i `rdc repo admin fsck` utrzymują porządek w magazynie commitów. Model commitów i gałęzi opisuje strona [Gałęzie jak w Git](/pl/docs/repo-branching).

## Scalanie

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| Opcja | Opis |
|---|---|
| `--from <source>` | Źródłowy commit lub fork. Wymagane |
| `--force` | Najpierw wyłącza zamontowany lub działający cel, potem scala. Bez tej opcji taki cel jest odrzucany |
| `--resolve <ours\|theirs>` | Scalanie trójstronne plik po pliku. Pliki zmienione po obu stronach zachowują wersję celu (`ours`) albo przyjmują wersję źródła (`theirs`) |
| `--base <guid>` | Wspólny przodek dla scalania trójstronnego. Domyślnie commit nadrzędny źródłowego commita albo bieżący commit celu |

Bez `--resolve` scalanie przejmuje cały obraz źródła, więc cel staje się jego kopią. Z `--resolve` pliki zmienione tylko po jednej stronie są brane z tej strony, a pliki zmienione po obu stronach zależą od opcji. Pliki w konflikcie są zgłaszane:

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

Konflikty są rozwiązywane dla całych plików. Nie ma scalania poszczególnych wierszy ani znaczników konfliktów.

## Usuwanie nieosiągalnych commitów

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

Commit jest osiągalny, gdy koniec gałęzi lub `HEAD` prowadzi do niego przez łańcuch commitów nadrzędnych. `gc` wyświetla commity na maszynie, do których nie prowadzi żadna referencja, i usuwa je tylko z `--apply`. Zamontowany commit ani fork roboczy nigdy nie są usuwane. Nie są też usuwane dane zastąpione przez promote: `gc` wymienia te wpisy `pre-promote-` osobno, a `rdc repo delete <name>:pre-promote-<date>` usuwa ten, który nie jest już potrzebny. Zawsze podawaj część po dwukropku: bez niej nazwa oznacza samą aplikację. Polecenie jest wtedy odrzucane, dopóki konfiguracja zawiera fork tej aplikacji, a w przeciwnym razie usuwa aplikację.

## Sprawdzanie referencji

```bash
rdc repo admin fsck -m server-1
```

`fsck` działa tylko do odczytu. Zgłasza wiszące referencje (gałąź lub `HEAD` wskazujące commit, którego nie ma na maszynie) oraz osierocone commity (commity, do których nie prowadzi żadna referencja). Aby usunąć osierocone commity, najpierw przejrzyj podgląd `rdc repo gc -m server-1`, a potem dodaj `--apply`.

## Powiązane

- [Gałęzie jak w Git](/pl/docs/repo-branching)
- [rdc repo diff](/pl/docs/repo-diff)
