---
title: "Zimne migawki"
description: "Zatrzymaj repozytorium na czas zamrożenia, aby zapisany obraz był spójny na poziomie aplikacji, i sprawdź, co zimna migawka odrzuca."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.2
language: pl
sourceHash: "2836918c2216fdac"
---

# Zimne migawki

Gorąca migawka jest spójna tak jak po awarii: to stan po odcięciu zasilania, bez przestoju. Większość baz danych i kolejek potrafi się z niego odtworzyć. Zimna migawka zatrzymuje kontenery repozytorium przed zamrożeniem, więc aplikacja otwiera obraz bez wcześniejszego odtwarzania. Zimna migawka kosztuje krótką przerwę w działaniu w zamian za tę gwarancję.

```bash
rdc backup snapshot my-app --cold
```

## Co robi zimna migawka

Dla każdego wybranego repozytorium:

1. Zatrzymuje jego kontenery przez funkcję `down()` z pliku Rediaccfile.
2. Zapisuje dane repozytorium na dysk.
3. Potwierdza, że kontenery się zatrzymały.
4. Tworzy natychmiastową kopię repozytorium z danej chwili.
5. Ponownie uruchamia kontenery.

Przesyłanie zaczyna się dopiero wtedy, gdy wszystkie repozytoria znów działają. Przerwa obejmuje zatrzymanie i uruchomienie kontenerów. Nie rośnie wraz z rozmiarem repozytorium, ponieważ kopia zawsze powstaje równie szybko. Migawka repozytorium bez działających kontenerów nie powoduje żadnej przerwy.

Typowy czas zatrzymania i uruchomienia jednego repozytorium: 5-15 s dla małego, 20-45 s dla aplikacji webowej z pamięcią podręczną, 60-120 s dla bazy danych z kolejkami i pocztą. Repozytoria uruchamiają się równolegle, więc łączny czas całej operacji zależy od hosta.

## Co zimna migawka odrzuca

Zimna migawka nigdy nie jest po cichu zamieniana na gorącą.

- **Kontenery, które się nie zatrzymały.** Repozytorium zostaje odrzucone. Brak potwierdzenia liczy się jako brak zatrzymania.
- **Nieczytelna licencja.** Takie repozytorium jest pomijane bez zatrzymywania. Jeśli żadnej licencji nie da się odczytać, cała operacja zostaje odrzucona, zanim cokolwiek się zatrzyma.
- **Druga zimna migawka na tym samym magazynie danych.** Zajęta blokada od razu ją odrzuca.

Jeśli operacja zostanie przerwana, gdy kontenery są zatrzymane, przed zakończeniem uruchomi je ponownie. Jeśli sam proces zniknął, kontenery uruchomi mechanizm odtwarzania maszyny.

## Sprawdź wynik

Jeśli po migawce `up()` się nie powiedzie, kontenery są uruchamiane bezpośrednio, a mechanizm nadzorczy ponawia próby, aż zaczną działać, niezależnie od ich polityki restartu.

1. Uruchom `rdc machine status <machine> --containers` i porównaj wynik z oczekiwanym zestawem.
2. Przeczytaj ostatni wiersz dziennika uruchomienia, `Cold backup: post-snapshot restart summary`. Niepuste `failed_repos` wskazuje repozytoria do sprawdzenia.

## Nakładające się harmonogramy

Uruchomienie, które trwa dłużej niż odstęp w harmonogramie, nie ustawia kolejnego w kolejce. Wywołania timera w trakcie uruchomienia są pomijane, bez alarmu i bez nadrabiania, a `Persistent=true` ich nie powtarza. Sprawdź `systemctl show <unit> -p ActiveEnterTimestamp`, jeśli usługa uruchamia się dłużej niż oczekiwano. Aby wykonać każdy cykl, użyj `OnUnitInactiveSec` zamiast `OnCalendar`: każde uruchomienie zaczyna się po zakończeniu poprzedniego, a godzina w ciągu dnia się przesuwa.

## Gorąca czy zimna

| | Gorąca | Zimna |
|---|-----|------|
| Spójność | Jak po awarii | Na poziomie aplikacji |
| Przestój | Brak | Zatrzymanie i uruchomienie każdego repozytorium |
| Częstotliwość | Co godzinę lub częściej | Codziennie lub co tydzień |

Obie zapisują do tego samego magazynu fragmentów, a dane, które są w obu, są przechowywane tylko raz. Repozytorium może mieć cogodzinną strategię gorącą i cotygodniową zimną. Strategie opisuje strona [Zaplanowane kopie zapasowe](/pl/docs/backup-restore-schedules).

## Powiązane

- [Migawki kopii zapasowych](/pl/docs/backup-restore-snapshots)
- [Autostart i odtwarzanie](/pl/docs/autostart-recovery)
