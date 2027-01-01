---
title: "rdc repo diff"
description: "Pokaż w stylu git różnice na poziomie plików między dwoma sforkowanymi repozytoriami, bez ręcznego montowania i przeglądania obu drzew."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: pl
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` wypisuje pliki, które zmieniły się między dwoma spokrewnionymi repozytoriami: forkiem i jego oryginałem albo dowolnymi dwoma repozytoriami sforkowanymi od wspólnego przodka. Polecenie tylko odczytuje dane. Działa na maszynie, a jego koszt zależy od ilości zmienionych danych, a nie od rozmiaru repozytorium, więc porównanie repozytoriów 1 GB i 100 GB z tymi samymi zmianami trwa tyle samo.

## Kiedy używać tego polecenia

- Sprawdź, które pliki w forku produkcji zmienił agent AI, zanim scalisz zmianę z powrotem.
- Po przywróceniu potwierdź, że wrócił oczekiwany zestaw plików i nic innego się nie zmieniło.
- Przejrzyj rozbieżności, które narosły w długo działającym forku.

Obie strony muszą mieć wspólnego przodka forka, więc nie można porównywać niespokrewnionych repozytoriów.

## Uruchom porównanie

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Argument pozycyjny to cel (nowa strona). `--base` to stara strona i domyślnie jest to oryginał zapisany w lokalnej konfiguracji.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` oznacza dodany, `M` zmodyfikowany, `D` usunięty, a `R` przemianowany.

## Opcje

| Opcja | Opis |
|---|---|
| `--base <ref>` | Repozytorium, z którym porównać |
| `--name-only` | Jedna ścieżka w wierszu, bez litery stanu |
| `--stat` | Zmiany w bajtach i blokach dla każdego pliku, z sumą |
| `--content [path]` | Ujednolicony diff jednego pliku tekstowego. Pliki binarne zgłaszają `Binary files differ` |
| `--fast` | Pomiń potwierdzanie treści. Szybciej, ale plik może zostać błędnie zgłoszony jako zmodyfikowany |
| `-o json` | Ustrukturyzowane wyniki dla skryptów i agentów |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Wyjście JSON

Wynik znajduje się w `data` standardowej koperty ([Dokumentacja wyjścia JSON](/pl/docs/ai-agents-json-output)): liczniki `added`, `modified`, `deleted` i `renamed`, `total_bytes_changed` oraz tablica `entries`. Postęp trafia na stderr, więc stdout pozostaje czysty dla `jq`.

| Pole wpisu | Opis |
|---|---|
| `status` | `A`, `M`, `D` lub `R` |
| `path`, `old_path` | Ścieżka po stronie celu. `old_path` pojawia się przy zmianie nazwy |
| `type` | `file`, `dir`, `symlink` lub `other` |
| `old_size`, `size` | Rozmiar w bajtach po każdej stronie |
| `bytes_changed`, `blocks_changed` | Ilość zmienionych danych, zaokrąglona w górę do pełnych bloków |
| `content_changed` | Czy zmieniła się treść, a nie tylko metadane |
| `mode_changed`, `uid_changed`, `gid_changed` | Zmiany metadanych, ze starą i nową wartością obok, gdy pole ma wartość true |
| `old_target`, `new_target` | Cele dowiązań symbolicznych, dla zmienionych dowiązań |

## Ograniczenia

- Zmiana nazwy jest wykrywana tylko wtedy, gdy ten sam plik zachowuje tożsamość. Usunięcie i ponowne utworzenie pokazuje się jako usunięcie i dodanie.
- `--content` obsługuje tylko pliki tekstowe.
- Mocno pofragmentowany system plików wydłuża działanie, nawet gdy zmieniło się niewiele bajtów.

## Powiązane

- [Gałęzie jak w Git](/pl/docs/repo-branching)
- [Repozytoria](/pl/docs/repositories)
- [Git diff dla zaszyfrowanych obrazów dysków](/pl/blog/git-diff-for-encrypted-disk-images)
