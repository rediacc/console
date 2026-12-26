---
title: "Ściągawka: kopie zapasowe"
description: "Krótki przegląd poleceń rdc do kopii zapasowych, przywracania, retencji, harmonogramów i migracji."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: pl
sourceHash: "5b16280c66b92352"
---

# Ściągawka: kopie zapasowe

Polecenia do migawek, przywracania, retencji, harmonogramów i przenoszenia repozytoriów między maszynami. Migawki trafiają do magazynu fragmentów, który wymaga serwera kont i licencjonowanego repozytorium. Uruchom dowolne polecenie z `--help`, aby zobaczyć wszystkie opcje. Polecenia ogólne są w [ściągawce RDC CLI](/pl/docs/rdc-cheat-sheet).

## Migawki i przywracanie

| Polecenie | Opis |
|---------|-------------|
| `rdc backup snapshot <repo>` | Wyślij migawkę: najpierw pełny spis, potem zmienione dane |
| `rdc backup snapshot <repo> --dry-run` | Pokaż, co zostałoby wysłane |
| `rdc backup manifests <repo> -o json` | Wyświetl zapisane migawki wraz z repozytorium i maszyną |
| `rdc backup browse <repo>` | Wyświetl pliki zawarte w repozytorium |
| `rdc backup verify <repo>` | Sprawdź kopię zapasową względem magazynu fragmentów |
| `rdc backup usage` | Zapisane bajty w porównaniu z przydziałem |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Przywróć migawkę pod nową nazwą i uruchom repozytorium |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Usuń jedną migawkę; następne odśmiecanie zwolni jej dane |

## Retencja

| Polecenie | Opis |
|---------|-------------|
| `rdc backup retention <repo>` | Pokaż zasady egzekwowane dla linii repozytorium |
| `rdc backup retention preview <repo>` | Pokaż, co usunęłoby następne czyszczenie |
| `rdc backup retention set <repo> --keep-daily 7` | Zadeklaruj zasady; `--stream <id>` ogranicza je do jednego strumienia |
| `rdc backup retention clear <repo>` | Usuń zasady, wtedy każda migawka jest zachowywana |

## Strategie i harmonogramy

Strategia łączy miejsce docelowe, harmonogram i tryb. `backup schedule` wdraża przypisane strategie na maszynę jako timery.

| Polecenie | Opis |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Utwórz lub zaktualizuj strategię |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Sprawdź lub usuń strategie |
| `rdc backup schedule -m <machine>` | Wdróż strategie; `--dry-run` pokazuje podgląd timerów |
| `rdc backup run [<name>] -m <machine>` | Uruchom strategie teraz |
| `rdc backup status [<name>] -m <machine>` | Stan timerów, ostatnie wyniki i repozytoria, których kopia zapasowa się zatrzymała |
| `rdc backup cancel [<name>] -m <machine>` | Anuluj trwające kopie zapasowe |

## Przenoszenie repozytoriów między maszynami

| Polecenie | Opis |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Skopiuj na inną maszynę jako artefakt kopii zapasowej |
| `rdc repo pull <repo>@<machine> --from <machine>` | Pobierz z innej maszyny; `--up` uruchamia repozytorium |
| `rdc repo migrate <repo> --to <machine>` | Przenieś repozytorium i zaktualizuj DNS |
| `--checkpoint` | W tej wersji nie jest przyjmowana. Aplikacja startuje ze swojego dysku |
| `--provision <provider>` | Utwórz maszynę docelową u dostawcy chmury |
| `--bwlimit <limit>` | Ogranicz przepustowość przesyłania, na przykład `10M` |
| `--skip-dns` | Przy migrate: zostaw DNS bez zmian |

Wypchnięta kopia to artefakt kopii zapasowej. Uruchom ją poleceniem `rdc backup restore`.

## Powiązane

- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations)
- [Ściągawka RDC CLI](/pl/docs/rdc-cheat-sheet)
