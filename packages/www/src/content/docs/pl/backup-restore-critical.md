---
title: "Kopie zapasowe klasy krytycznej"
description: "Zadeklaruj cel ochrony dla repozytorium, które może stracić najwyżej minuty, a nie dzień, wstrzymaj aplikację hakiem i dobierz rozmiar komórki."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: pl
sourceHash: "ee55e3ed023ec27a"
---

# Kopie zapasowe klasy krytycznej

Repozytorium, które może stracić najwyżej minuty, a nie dzień, deklaruje cel ochrony. Migawki powstają wtedy w krótkich odstępach, przesyłane są tylko zmienione komórki, a konto pilnuje celu.

## Zadeklaruj cel

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Zmierz za pomocą `rdc backup churn`, jak bardzo zmienia się repozytorium. Wynik podaje prognozę i zalecany rozmiar komórki.
2. Zadeklaruj cel dla jednego repozytorium przez `--repo-rpo <repo>=<duration>` albo dla wszystkich repozytoriów objętych strategią przez `--rpo <duration>` (co najmniej `5m`, `none` go usuwa).
3. Przeczytaj szacunek miesięcznego kosztu, który wypisuje polecenie. Repozytorium bez pomiaru jest odrzucane, dopóki nie uruchomisz `churn` albo nie podasz `--no-estimate`. `--dry-run` pokazuje zmianę bez jej zapisywania.

Cel to okno utraty danych: czas między ostatnią zmianą, którą da się przywrócić, a awarią, razem z czasem przesyłania. Uruchomienie, które kończy się później niż cel, jest niedotrzymaniem celu, nawet gdy migawka się powiedzie. `rdc machine health` pokazuje osiągniętą wartość obok celu.

Repozytorium bez zmian zapisuje uruchomienie `unchanged` zamiast nowej migawki. Każde uruchomienie ma termin, więc zawieszone uruchomienie jest przerywane i liczy się jako niedotrzymanie. Repozytoria jednej maszyny dzielą jedno miejsce na uruchomienie.

## Alerty o niedotrzymanym celu

Strumień z celem wysyła własny alert, gdy następne uruchomienie jest spóźnione albo trzy ostatnie uruchomienia nie dotrzymały celu, najwyżej raz na strumień w ciągu 6 godzin. Alert podaje cel, osiągniętą wartość i przyczynę. Wykrywanie działa co godzinę, więc alert może się opóźnić względem niedotrzymania nawet o godzinę. Strumień bez celu pozostaje w codziennym zestawieniu.

## Hak przed kopią zapasową

Repozytorium może wstrzymać aplikację na czas zamrożenia za pomocą dwóch opcjonalnych funkcji w Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Przy gorącej kopii uruchamia się `backup_prepare`, system plików zostaje zamrożony, a potem zawsze uruchamia się `backup_finish`, nawet gdy przygotowanie się nie powiodło. Przesyłanie zaczyna się dopiero po zakończeniu `backup_finish`, więc aplikacja nigdy nie jest wstrzymana podczas przesyłania. Każda funkcja ma domyślnie limit czasu 30 sekund (najwyżej 300) i po jego przekroczeniu jest przerywana. Migawka, która użyła haka, jest zapisywana jako `app-quiesced`, a bez niego jako `crash-consistent`. Zimna kopia nigdy nie używa haka.

Hak to kod repozytorium i działa bez danych uwierzytelniających kopii zapasowych. Hak, który się nie powiedzie lub przekroczy limit czasu, jest zapisywany i zgłaszany, a `backup_finish` po przekroczeniu limitu wysyła alert od razu, bo aplikacja może być nadal wstrzymana.

## Rozmiar komórki

Domyślna komórka ma 4 MiB. Repozytorium z małymi, rozproszonymi zapisami, na przykład magazyn poczty, przy 1 MiB przesyła znacznie mniej bajtów, a przy dużych, skupionych zapisach mniejsza komórka nic nie daje. `rdc backup churn` zaleca rozmiar, a `--repo-cell-size mail=1M` stosuje go przy `strategy set`.

Zmiana rozmiaru komórki zasiewa repozytorium od nowa: wszystkie komórki przesyłane są ponownie, są naliczane jako używane, dopóki retencja nie usunie starego łańcucha, a forki na starej siatce przestają być deduplikowane. Zaplanowane uruchomienie nigdy samo nie zmienia siatki. Rozmiar, który podzieliłby obraz na więcej niż 262 144 komórki, jest odrzucany.

## Powiązane

- [Retencja i pamięć masowa](/pl/docs/backup-restore-retention)
- [Zaplanowane kopie zapasowe](/pl/docs/backup-restore-schedules)
- [Weryfikacja i naprawa](/pl/docs/backup-restore-verify)
