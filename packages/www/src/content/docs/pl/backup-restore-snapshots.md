---
title: "Migawki kopii zapasowych"
description: "Jak działają migawki w magazynie fragmentów, ile zajmują z limitu i czego nie obiecują."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: pl
sourceHash: "0d7c86a79b40bf93"
---

# Migawki kopii zapasowych

Migawka to pełna, zaszyfrowana kopia repozytorium z określonego momentu. Dane, które magazyn kopii już ma, nigdy nie są przesyłane ponownie. Z tego wynikają poniższe właściwości.

## Właściwości

- **Kosztują tylko zmiany.** Pierwsze uruchomienie przesyła wszystkie zapisane dane. Kolejne przesyłają tylko dane, które się zmieniły i których magazyn jeszcze nie ma.
- **Identyczne dane są przechowywane raz.** Migawki współdzielą niezmienione dane, podobnie jak repozytorium i jego [forki](/pl/docs/tutorial-forking).
- **Przywracanie nie zwalnia z upływem czasu.** Każda migawka przywraca się bezpośrednio, bez odtwarzania łańcucha przyrostów. Przestrzeń, która nigdy nie została zapisana, pozostaje pusta, więc przywracanie zajmuje tylko tyle dysku, ile potrzebują dane.
- **Każda migawka jest samodzielna.** Nie trzeba zachowywać pełnej kopii zapasowej, a uszkodzony przyrost nie unieważnia późniejszych.
- **Weryfikacja sprawdza każdy zapisany fragment z jego sumą kontrolną.** Zobacz [Weryfikacja i naprawa](/pl/docs/backup-restore-verify).
- **Przerwane uruchomienie zostaje wznowione.** Dane, które już dotarły, nie są wysyłane ponownie.

## Polecenia

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Opcja | Działanie |
|--------|--------|
| `--dry-run` | Tylko plan. Nadal wymaga licencji i serwera kont |
| `--cold` | Zatrzymuje kontenery na czas zamrożenia. Zobacz [Zimne migawki](/pl/docs/backup-restore-cold). Nie można łączyć z `--dry-run` |
| `--reseed` | Nie ufa lokalnej kotwicy i przesyła pełną zawartość. Ponownie obciąża limit |
| `--accept-identity-change` | Przyjmuje obraz jako nowy punkt odniesienia po zmianie tożsamości szyfrowania repozytorium lub po zmniejszeniu repozytorium. Zaplanowane uruchomienie nigdy nie używa tej opcji |
| `--bwlimit <rate>` | Limit przesyłania, domyślnie bez limitu |
| `--read-bwlimit <rate>` | Limit odczytu obrazu z dysku (domyślnie `50M`, `0` = bez limitu) |
| `--parallelism <n>` | Liczba fragmentów przesyłanych jednocześnie (domyślnie 4) |
| `--hash-parallelism <n>` | Liczba wątków obliczających skróty (domyślnie 1, `0` = po jednym na procesor, maksymalnie 16) |
| `--cpu-limit <percent>` | Górny limit użycia procesora, 1-100 (domyślnie 50) |

## Koszt

Do limitu liczą się fizycznie unikalne zapisane bajty po deduplikacji, więc trzydzieści migawek wolno zmieniającego się repozytorium kosztuje prawie tyle co jedna. `rdc backup usage` pokazuje zapisane bajty w porównaniu z limitem. Przydziały w planach są podane na [stronie cennika](/pl/pricing). Maszyna z licencją Free nie ma hostowanej kopii zapasowej, a polecenia kopii zapasowych odmawiają z komunikatem o przejściu na wyższy plan.

## Czego migawka nie obiecuje

- **Jedno repozytorium naraz.** Dwa zależne od siebie repozytoria nie są zapisywane jako spójna para.
- **To nie jest ciągła replikacja.** Zapisy od ostatniej migawki mogą zostać utracone.
- **Brak certyfikowanego WORM.** Komórki zapisuje się w trybie tylko tworzenia, dostęp maszyny nie pozwala na usuwanie, a usuwanie odbywa się po stronie serwera zgodnie z retencją. Dzięki temu przejęta maszyna nie może zniszczyć swoich kopii zapasowych, ale nie jest to certyfikacja zgodności.

## Powiązane

- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations)
- [Retencja i pamięć masowa](/pl/docs/backup-restore-retention)
