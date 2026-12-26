---
title: "Migracja repozytorium"
description: "Przenieś repozytorium na inną maszynę z krótkim przestojem i usuń pozostałości po nieudanych operacjach."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: pl
sourceHash: "43077971f9f377e3"
---

# Migracja repozytorium

`rdc repo migrate` przenosi repozytorium z jednej maszyny na drugą. Pierwsza kopia powstaje, gdy aplikacja działa. Potem aplikacja się zatrzymuje, następnie przesyłane są zmiany, które zaszły od tego czasu, i aplikacja startuje na nowej maszynie. Przestój to zamknięcie aplikacji, ta ostatnia kopia i start na nowej maszynie, zwykle od kilku sekund do kilku minut.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Jak przebiega migracja

1. **Kopiowanie wstępne.** Dane są przesyłane, a repozytorium nadal działa na maszynie źródłowej.
2. **Przełączenie.** Repozytorium zatrzymuje się na maszynie źródłowej, końcowy przebieg synchronizuje pozostałe zmiany i repozytorium uruchamia się na maszynie docelowej.
3. **Przekierowanie.** Routing wskazuje nową maszynę, a DNS zostaje zaktualizowany, chyba że podano `--skip-dns`.

Domyślnie obrazy źródłowe są usuwane po udanym przeniesieniu. Aby je zachować, podaj `--keep-source`.

![Migracja repozytorium na żywo](/img/repo-migrate-flow.svg)

## Opcje

| Opcja | Opis |
|---|---|
| `--to <place>` | Maszyna lub klaster docelowy |
| `--provision <provider>` | Najpierw utwórz maszynę docelową u dostawcy chmury, na przykład `hetzner` lub `linode` |
| `--checkpoint` | Na razie ta opcja nie jest przyjmowana. Na maszynie docelowej aplikacja startuje od nowa ze swojego dysku |
| `--bwlimit <limit>` | Limit przesyłania, na przykład `12.5M`, `12Mi` lub `100Mbps` |
| `--skip-dns` | Nie zmieniaj rekordów DNS |
| `--keep-source` | Zachowaj obrazy źródłowe po udanym przeniesieniu |
| `--delta-base <guid>`, `--strategy <strategy>` | Zaawansowane sterowanie przyrostem przy przełączeniu. Zobacz [przesyłanie przyrostowe](/pl/docs/repo-branching-delta) |

## Push czy migracja

| | `repo push` | `repo migrate` |
|---|---|---|
| Operacja | Kopiowanie | Przeniesienie |
| Źródło po operacji | Bez zmian | Usuwane, chyba że podano `--keep-source` |
| Przestój | Brak | Krótkie przełączenie |
| Aktualizacja DNS | Nie | Tak, chyba że podano `--skip-dns` |
| Typowe użycie | Kopia zapasowa, klon testowy | Wymiana maszyny |

## Usuń pozostałości

Po usunięciu repozytoriów lub naprawie po nieudanych operacjach mogą zostać osierocone katalogi montowania i pliki blokad. Najpierw je podejrzyj, a potem usuń:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Usuwane są tylko zasoby, którym nie odpowiada żaden obraz repozytorium, a niepuste katalogi montowania nigdy nie są usuwane. Wszystkie opcje opisuje strona [Czyszczenie](/pl/docs/pruning).

## Powiązane

- [Repozytoria](/pl/docs/repositories)
- [Samouczek migracji na żywo](/pl/docs/tutorial-live-migration)
- [Przewodnik po migracji](/pl/docs/migration)
