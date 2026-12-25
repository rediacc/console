---
title: "Monitorowanie: stan pamięci masowej i scrub"
description: "Czytaj raport o stanie pamięci masowej z limitami, miejscem współdzielonym i do odzyskania oraz sprawdzaj cotygodniową kontrolę integralności magazynu danych (scrub)."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: pl
sourceHash: "11b9b44331887555"
---

# Monitorowanie: stan pamięci masowej i scrub

Repozytorium zajmuje na dysku tylko tyle, ile ma danych, a forki współdzielą niezmienione dane z oryginałem. Raport o stanie pamięci masowej pokazuje, ile każde repozytorium naprawdę kosztuje pulę, a cotygodniowy scrub wykrywa ciche uszkodzenia danych.

## Raport o stanie pamięci masowej

```bash
rdc machine status server-1 --storage-health
```

| Kolumna | Znaczenie |
|---|---|
| Quota | Maksymalny rozmiar, do którego repozytorium może urosnąć |
| Allocated | Ile repozytorium zajmuje teraz w puli |
| Unique | Dane należące tylko do tego repozytorium |
| Shared | Dane współdzielone z forkami i innymi powiązanymi repozytoriami |
| Reclaimable | Przydzielone miejsce, które nie jest już używane; zwraca je [`rdc repo trim`](/pl/docs/repositories-storage#reclaim-space-with-trim). `-`, gdy repozytorium jest odmontowane |
| Discards | Czy miejsce zwolnione w repozytorium wraca do puli |
| Divergence | Część repozytorium należąca tylko do niego |
| Frag | Wskaźnik fragmentacji; informacyjny |

Limit i przydział celowo się różnią. Repozytorium z limitem 20 GB, które przechowuje 6 GB, kosztuje pulę około 6 GB, więc suma limitów może przekraczać rozmiar puli.

Pod tabelą podsumowanie puli pokazuje stopień zapełnienia i ilość miejsca zatrzymanego przez migawki kopii zapasowych. W czasie tworzenia kopii jej migawka nadal odwołuje się do współdzielonych danych, więc usuwanie i trim zwalniają mniej miejsca do końca cyklu. Nieaktualne migawki po przerwanych kopiach są usuwane automatycznie albo poleceniem `rdc machine prune`. Drugie podsumowanie podaje rozmiar wirtualny, dane unikalne, dane współdzielone i efektywność. Efektywność bliska 100% jest normalna przy wielu forkach jednego repozytorium.

Skanowanie trwa od 5 do 15 sekund.

### O fragmentacji

Kolumna Frag pokazuje wysokie wartości przy bazach danych i kontenerach i nie pozwala przewidzieć szybkości odczytu z dysków SSD. Celowo nie ma polecenia defragmentacji: defragmentacja sprawiłaby, że forki i migawki przestałyby współdzielić dane, i mogłaby znacznie zwiększyć zużycie puli.

## Cotygodniowy scrub

Każda maszyna co tydzień przeprowadza scrub, czyli kontrolę integralności swojego magazynu danych: w niedzielę o 02:00 czasu maszyny, z losowym opóźnieniem do godziny, z priorytetem I/O idle. Na dysku SSD trwa to około 8 minut na każde 100 GB. Harmonogram jest ustawiany automatycznie podczas instalacji lub aktualizacji agenta Rediacc.

Ostatni wynik to pole `scrub_status` w `rdc machine status server-1 --system --output json`.

| Stan | Znaczenie |
|---|---|
| `ok` | Ostatni scrub nie znalazł błędów |
| `never_run` | Scrub jest zaplanowany, ale jeszcze się nie odbył |
| `overdue` | Ostatni scrub był ponad 14 dni temu |
| `errors_found` | Niezgodności sum kontrolnych; zobacz `total_errors` i `uncorrectable` |
| `failed` | Scrub zakończył się błędem |

Bloków oznaczonych jako uncorrectable nie da się naprawić, ponieważ magazyn danych na jednym dysku nie ma drugiej kopii. Przywróć uszkodzone repozytorium z najnowszej kopii zapasowej ([Kopie zapasowe i przywracanie](/pl/docs/backup-restore)).

### Uruchamianie scrub od razu

Po awarii zasilania lub migracji dysku:

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

Polecenie kończy się po zakończeniu scruba i nie wypisuje wyniku. Wynik odczytasz w `scrub_status`.

## Powiązane

- [Monitorowanie](/pl/docs/monitoring)
- [Repozytoria](/pl/docs/repositories)
- [Limity i przydziały](/pl/docs/limits)
