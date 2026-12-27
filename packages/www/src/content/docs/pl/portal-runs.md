---
title: Uruchomienia w portalu
description: "Historia z ostatnich 30 dni: każde polecenie wykonane na maszynach, z filtrami, wynikiem, krokami i linkiem do szczegółów."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: pl
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Uruchomienia w portalu

Uruchomienia to historia poleceń pod adresem **/account/console/runs**. Każde polecenie wykonane przez moduł wykonawczy organizacji zostawia wiersz, więc na tej stronie nie trzeba wskazywać maszyny. Nieudane uruchomienie i uruchomienie, które zakończyło się od razu, są na liście tak jak wszystkie inne.

## Przyciski filtrów

Cztery przyciski zawężają listę. Zawsze aktywny jest dokładnie jeden, a jego zmiana zaczyna listę od nowa od najnowszego uruchomienia:

- **Moje** pokazuje uruchomienia rozpoczęte przez zalogowanego użytkownika. Jest wybrany po wejściu na stronę.
- **Zespół** pokazuje uruchomienia zespołu użytkownika.
- **W toku** pokazuje uruchomienia, które jeszcze trwają.
- **Nieudane** pokazuje uruchomienia zakończone niepowodzeniem.

Pole tekstowe nad tabelą filtruje wczytane wiersze według polecenia, maszyny lub repozytorium.

## Lista uruchomień

Wiersze są ułożone od najnowszych, po 25, 50 lub 100 na stronie, a między stronami przechodzisz przyciskami **Wstecz** i **Dalej**. Strona nie pokazuje łącznej liczby, ponieważ policzenie wszystkich uruchomień organizacji kosztowałoby więcej, niż warta jest sama lista. Bieżąca strona jest odczytywana ponownie co kilka sekund, więc wiersz trwającego uruchomienia nadąża za modułem wykonawczym bez przeładowania.

Każdy wiersz pokazuje:

- **Polecenie**, czyli ścieżkę polecenia, na przykład uruchomienie `repo up`.
- **Maszyna**, na której zostało wykonane, puste dla uruchomienia bez wskazanej maszyny.
- **Stan** w postaci etykiety: W toku, Odłączone, Powodzenie, Ostrzeżenia, Niepowodzenie, Anulowane lub Utracone. Utracone oznacza, że moduł wykonawczy przestał zgłaszać to uruchomienie, więc jego wynik jest nieznany.
- **Rozpoczęto** jako czas względny.
- **Kroki**, pasek złożony z segmentów dla uruchomienia, które zgłosiło kroki z czasami. Po otwarciu kroki są wymienione od najwolniejszego.
- **Szczegóły**, link do [osobnej strony uruchomienia](/pl/docs/portal-run-detail).

Gdy żadne uruchomienie nie pasuje do przycisku i tekstu, tabela to informuje, zamiast pokazywać wiersze. Uruchomienia są przechowywane przez 30 dni, a potem usuwane, więc starsza historia nie jest widoczna.
