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
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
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

Aplikacja przenosi się razem ze swoimi forkami. Najpierw wszystkie są kopiowane, podczas gdy działają. Potem aplikacja, a po niej każdy fork, osobno zatrzymuje się, przenosi i uruchamia. Gdy dysk jest zaszyfrowany, a konfiguracja nie ma do niego hasła, pytanie o hasło pada, zanim cokolwiek zostanie skopiowane.

Obie maszyny potrzebują wersji Rediacc, która obsługuje to przenoszenie. Gdy któraś ma starszą wersję, nic nie jest kopiowane, a polecenie wskazuje maszynę do zaktualizowania: `rdc machine setup <machine>`.

## Stary dysk

Stara maszyna zachowuje dysk każdej aplikacji przez co najmniej 7 dni od jej uruchomienia na nowej maszynie. Dysk zostaje dłużej, gdy stara maszyna jest w tym czasie wyłączona, ponieważ liczą się tylko godziny, w których działa. Nic się z niego nie uruchamia. `rdc repo deleted list` pokazuje go razem z najwcześniejszym terminem usunięcia. Z `--keep-source` pozostaje, dopóki nie usunie go człowiek przy terminalu: `rdc repo delete my-app@server-1 --now`.

Aby przenieść aplikację z powrotem ze wszystkim, co od tego czasu zapisano, użyj tego samego polecenia w przeciwnym kierunku. Można to zrobić od razu. Dopóki stary dysk istnieje, przesyłane są tylko różnice:

```bash
rdc repo migrate my-app --to server-1
```

Stary dysk jest przy tym tylko odczytywany. Jego termin usunięcia się nie zmienia, więc stara maszyna ma potem dwa dyski aplikacji: ten w użyciu i ten starszy. `rdc repo deleted list` wymienia oba. Starszy usuwa człowiek przy terminalu poleceniem `rdc repo delete my-app@server-1 --old-disk`. Do tego czasu aplikacji nie można usunąć ani ponownie przenieść gdzie indziej.

Aby wrócić do starego dysku w takim stanie, w jakim jest, bez tego, co zapisano później, najpierw usuń aplikację na nowej maszynie, tak aby nowe dane nigdy nie były zapisywane w dwóch jej kopiach jednocześnie, a potem przywróć stary dysk:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Aplikację, która ma forki, w poleceniu usuwania podaje się razem z tagiem, tutaj `my-app:latest@server-2`.

## Gdy przenoszenie zostanie przerwane

Polecenie informuje, gdzie jest aplikacja i każdy fork: na starej maszynie, na nowej albo zatrzymane po drodze z kompletnymi danymi. Przy każdej pozycji stoi polecenie, które prowadzi dalej. Zwykle jest to ponownie to samo `rdc repo migrate`, które pyta obie maszyny i kontynuuje od miejsca, w którym przenoszenie się zatrzymało. `rdc repo status my-app` wymienia też przenoszenie, które jest jeszcze otwarte, z obiema drogami dalej: poleceniem, które je kończy, i poleceniem, które z niego rezygnuje.

Aby zrezygnować z przenoszenia, gdy aplikacja jest jeszcze na starej maszynie, podaj ten sam cel z `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Aplikacja zostaje tam, gdzie jest, a kopia czekająca na maszynie docelowej jest usuwana. Polecenie informuje też, co z aplikacji i jej forków działa. Przerwane przenoszenie zostawia zatrzymane to, co było zatrzymane przed nim. Tuż po przerwaniu maszyna może jeszcze ponownie uruchamiać aplikację: polecenie prosi wtedy o powtórzenie go za kilka minut. Rezygnacja z przenoszenia, które zaszło dalej, jest odrzucana, a komunikat podaje polecenie, które je kończy. `--abandon` działa też dla aplikacji, którą w międzyczasie usunięto na jej starej maszynie. Z takiego przenoszenia może zrezygnować tylko człowiek i tylko dopóki stara maszyna potwierdza, że nadal ma cały dysk.

![Migracja repozytorium na żywo](/img/repo-migrate-flow.svg)

## Opcje

| Opcja | Opis |
|---|---|
| `--to <place>` | Maszyna lub klaster docelowy |
| `--provision <provider>` | Najpierw utwórz maszynę docelową u dostawcy chmury, na przykład `hetzner` lub `linode` |
| `--checkpoint` | W tej wersji nie jest przyjmowana. Aplikacja startuje ze swojego dysku |
| `--bwlimit <limit>` | Limit przesyłania, na przykład `12.5M`, `12Mi` lub `100Mbps` |
| `--skip-dns` | Nie zmieniaj rekordów DNS |
| `--keep-source` | Zachowaj stary dysk, dopóki nie usunie go człowiek. Bez tej opcji znika po co najmniej 7 dniach |
| `--abandon` | Zrezygnuj z przerwanego przenoszenia, gdy aplikacja jest jeszcze na starej maszynie |
| `--delta-base <guid>`, `--strategy <strategy>` | Zaawansowane sterowanie przyrostem przy przełączeniu. Zobacz [przesyłanie przyrostowe](/pl/docs/repo-branching-delta) |

## Push czy migracja

| | `repo push` | `repo migrate` |
|---|---|---|
| Operacja | Kopiowanie | Przeniesienie |
| Źródło po operacji | Bez zmian | Zatrzymane, jego dysk zachowany przez co najmniej 7 dni, a z `--keep-source` do czasu, aż usunie go człowiek |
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
