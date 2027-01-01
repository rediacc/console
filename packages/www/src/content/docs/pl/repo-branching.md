---
title: "Gałęzie jak w Git"
description: "Traktuj forki jak commity w git: zamroź fork w niezmienny commit, nazywaj gałęzie, twórz z commitów zapisywalne forki przez checkout i przeglądaj historię."
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: pl
sourceHash: "bc3cbc366cf18cbc"
---

# Gałęzie jak w Git

Rediacc zamienia natychmiastowe forki w historię podobną do historii git. **Commit** to zamrożony fork, niezmienny co do bajta, którego nie można zamontować. **Gałąź** to nazwa wskazująca commit. `rdc repo checkout` zamienia commit z powrotem w zapisywalny fork, a `rdc repo merge` łączy dwie linie historii.

Maszyna przechowuje commity. Lokalna konfiguracja CLI przechowuje nazwy gałęzi, `HEAD` i reflog, czyli tak samo, jak git dzieli dane na obiekty i referencje.

## Kiedy tego używać

- Zamroź fork warty zachowania, na przykład wynik pracy agenta AI w forku produkcji, i nazwij go.
- Zrób commit przed ryzykowną migracją, aby mieć punkt powrotu, który nie może się zmienić.
- Porównaj dowolne dwa commity za pomocą [`rdc repo diff`](/pl/docs/repo-diff).
- Scal sprawdzoną linię pracy z powrotem za pomocą [`rdc repo merge`](/pl/docs/repo-branching-merge).

Do jednorazowej kopii wystarczy zwykłe `rdc repo fork`. Commity opłacają się, gdy stan warto nazwać lub przekazać dalej.

## Commit

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

Fork musi być zamontowany. Commit zapisuje komunikat, autora, czas i commit nadrzędny, a roboczy fork działa dalej bez zmian. Commit niezmiennego repozytorium jest odrzucany: najpierw utwórz z niego zapisywalny fork przez checkout.

## Gałąź

```bash
rdc repo branch my-app:work --branch staging
```

Zapisuje to tylko nazwę w lokalnej konfiguracji. Fork musi mieć co najmniej jeden commit.

## Checkout

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

Pierwsza forma wskazuje commit pełnym GUID, który wypisuje `rdc repo commit`. Skrócony GUID nie zostanie znaleziony. Z `--from` pierwszy argument to nazwa gałęzi w tym roboczym forku. Checkout trwa niemal natychmiast przy każdym rozmiarze repozytorium.

## Przeglądanie historii

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` czyta łańcuch commitów nadrzędnych zapisany przy tworzeniu commitów, niczego nie montując, od najnowszego. Wynik JSON zawiera `success`, `start` i tablicę `entries`. Każdy wpis ma `guid`, `parent`, `immutable` oraz, jeśli są ustawione, `message`, `author` i `committed_at`.

## Niezmienne forki

`rdc repo fork --immutable` tworzy zamrożony fork w jednym kroku, bez osobnego commita. Przydaje się jako baza, która musi być identyczna na dwóch maszynach na potrzeby [przesyłania przyrostowego](/pl/docs/repo-branching-delta).

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## Ograniczenia

- Nazwy gałęzi, `HEAD` i reflog znajdują się w lokalnej konfiguracji, nie na maszynie. Wysłanie commita przesyła commit, a nie nazwę gałęzi.
- Commita nie można zamontować. Aby go uruchomić lub edytować, zrób checkout.
- Historia to pojedynczy łańcuch commitów nadrzędnych. `log` zatrzymuje się na commicie, którego metadanych brakuje na odpytywanej maszynie.

## Powiązane

- [Scalanie i porządkowanie](/pl/docs/repo-branching-merge)
- [Przyrostowe push i pull](/pl/docs/repo-branching-delta)
- [rdc repo diff](/pl/docs/repo-diff)
- [Repozytoria](/pl/docs/repositories)
- [Samouczek o gałęziach](/pl/docs/tutorial-branching)
