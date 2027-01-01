---
title: Limity i przydział kopii zapasowych
description: Limity równoczesności, retencji i przydziału miejsca dla kopii zapasowych Rediacc.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: pl
sourceHash: "d244d01bbed443e3"
---

# Limity i przydział kopii zapasowych

Kopie zapasowe są ograniczone regułami równoczesności, zasadami retencji i przydziałem miejsca w ramach subskrypcji.

## Limity

| Limit | Wartość |
|---|---|
| Migawki na repozytorium | Brak limitu poza przydziałem miejsca. Każdą migawkę można przywrócić niezależnie |
| Równoczesne migawki jednego repozytorium | 1. Drugie uruchomienie jest pomijane, nie trafia do kolejki. Uruchom je ponownie później |
| Równoczesne zimne migawki | 1 na magazyn danych. Drugie `rdc backup snapshot --cold` jest natychmiast odrzucane i niczego nie zatrzymuje |
| Częstotliwość kopii | Brak minimalnego odstępu. Prędkość wysyłania ograniczysz poleceniem `rdc backup strategy set <name> --bwlimit "6M"` |
| Kopia między maszynami | Obsługiwana. Magazyn danych na maszynie docelowej musi mieć dość miejsca |

## Retencja

Retencję ustawiasz poleceniem `rdc backup retention set` z opcjami `--keep-last`, `--keep-hourly`, `--keep-daily`, `--keep-weekly`, `--keep-monthly`, `--keep-yearly` lub `--keep-within`. Retencja jest egzekwowana po stronie serwera. Podgląd zasad daje `rdc backup retention preview`. `rdc backup retention clear` usuwa zasady i znowu obowiązuje wartość domyślna planu lub serwera. Każdy plan ma własny górny limit tych wartości.

## Przydział miejsca

Migawki trafiają do hostowanego magazynu fragmentów. Zużycie jest liczone dla każdej subskrypcji według **fizycznie unikalnych zapisanych bajtów**: tego, co zostaje po deduplikacji. Dane wspólne dla wielu migawek i repozytoriów z jednej rodziny forków są liczone raz. Przydział dla każdego planu podaje [cennik](/pl/pricing). Subskrypcja może mieć własną, indywidualną wartość, więc sprawdź faktyczny stan:

```bash
rdc backup usage
```

Zarejestrowane (bezpłatne) konta nie mają hostowanego magazynu kopii i tworzą kopie we własnym magazynie S3.

Przydział jest sprawdzany przed przesłaniem danych. Migawka, która by go przekroczyła, zostaje odrzucona już wtedy, gdy maszyna prosi o zgodę na przesłanie. Dokładne wypełnienie przydziału jest dozwolone, a jeden bajt więcej jest odrzucany. Trwające przesyłania liczą się jako zajęte miejsce. Przekroczenie przydziału nigdy niczego nie usuwa: nowe przesyłania zostają zatrzymane, a istniejące migawki pozostają.

## Po wygaśnięciu subskrypcji

Magazyn kopii staje się tylko do odczytu. Istniejące migawki można nadal odczytywać, a nowe nie są przesyłane. Gdy płatny plan się kończy i konto przechodzi na plan Free, dane są przechowywane przez co najmniej **30 dni**, a potem usuwane. Gdy subskrypcja wygasa bez takiego przejścia, dane są przechowywane przez **60 dni**. Samo zawieszenie niczego nie usuwa. Zwrot płatności za subskrypcję wstrzymuje usuwanie.

Kopie między maszynami tworzone poleceniem `rdc repo push` nie zużywają tego przydziału. Trafiają do docelowego magazynu danych i ogranicza je jego wolne miejsce.

## Powiązane

- [Miejsca docelowe kopii zapasowych](/pl/docs/backup-destinations)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Limity i przydziały](/pl/docs/limits)
