---
title: "Kopie między maszynami"
description: "Wyślij repozytorium na inną maszynę, pobierz je z powrotem, sprawdź, co zostawił push, i przenieś repozytorium między maszynami."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: pl
sourceHash: "5dd0a8dd9f858783"
---

# Kopie między maszynami

`rdc repo push` i `rdc repo pull` kopiują zaszyfrowane repozytorium przez SSH między dwiema maszynami, które są już w konfiguracji. Samo kopiowanie nie korzysta z serwera kont ani z magazynu w chmurze. Oba polecenia wymagają ważnej licencji repozytorium, a licencja Free wystarcza ([Czego wymaga każda operacja](/pl/docs/subscription-licensing-operations)). Jeśli potrzebujesz historii z wielu punktów w czasie, użyj [migawek](/pl/docs/backup-restore-snapshots).

Każde polecenie działa na jednym repozytorium, wskazanym przez ref (`name`, `name:tag` lub `name@machine`). Nie ma wersji dla wszystkich repozytoriów.

## Wysyłanie (push)

```bash
rdc repo push my-app --to server-1
```

Obraz jest kopiowany z tym samym GUID, więc to kopia zapasowa lub migracja, a nie fork. Jeśli potrzebujesz niezależnej kopii, najpierw uruchom `rdc repo fork` i wyślij fork. Pierwszy push przenosi cały obraz. Kolejne wysyłają tylko zmienione bloki względem zachowanego obrazu bazowego, bez dodatkowych opcji. Kopia trafia na miejsce jako artefakt kopii zapasowej, a nie jako działające repozytorium. Zamienisz ją w repozytorium poleceniem:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opcja | Działanie |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Maszyna docelowa. Nazwa magazynu kopii jest odrzucana |
| `--provision <provider>` | Tworzy maszynę docelową u dostawcy chmury, jeśli jej brakuje |
| `--checkpoint` | W tej wersji nie jest przyjmowana. Aplikacja startuje ze swojego dysku |
| `--force` | Nadpisuje istniejącą kopię zapasową |
| `--bwlimit <limit>` | Limit przepustowości, na przykład `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Jawny wybór obrazu bazowego lub strategii różnic bloków |

## Pobieranie (pull)

```bash
rdc repo pull my-app --from server-1 --up
```

1. Odmontuj repozytorium, jeśli jest zamontowane. Pull odmawia nadpisania zamontowanego repozytorium, z wyjątkiem repozytoriów opartych na katalogu.
2. Uruchom pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` i `--strategy` działają jak przy push.
3. Dodaj `--up`, aby zamontować i wdrożyć jednym poleceniem, albo uruchom potem `rdc repo up`.

## Sprawdź, co zostawił push

```bash
rdc repo list --machine server-1
```

Kopia pojawia się pod własną nazwą. Drugi wiersz z surowym GUID to zachowana baza, dzięki której następny push jest przyrostowy. `rdc backup list --machine <machine>` czyta tylko foldery `hot/` i `cold/` z zaplanowanych uruchomień, więc nie pokazuje wysłanej kopii.

## Migracja

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migracja przenosi dane w dwóch fazach: kopię masową, gdy repozytorium działa, i krótkie zatrzymanie na przesłanie różnic. Przenosi repozytorium, więc obrazy źródłowe są potem usuwane. Aby je zachować, podaj `--keep-source`. Push zostawia źródło nietknięte.

| Opcja | Działanie |
|--------|--------|
| `--provision <provider>` | Tworzy maszynę docelową u dostawcy, takiego jak `hetzner` lub `linode` |
| `--checkpoint` | W tej wersji nie jest przyjmowana. Aplikacja startuje ze swojego dysku |
| `--skip-dns` | Pomija aktualizację rekordów DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Jak przy push |

## Powiązane

- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Pobieranie kopii zapasowych](/pl/docs/backup-download)
- [Repozytoria](/pl/docs/repositories)
