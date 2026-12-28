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
sourceHash: "6b4e354e9c6350ca"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopie między maszynami

`rdc repo push` i `rdc repo pull` kopiują zaszyfrowane repozytorium przez SSH między dwiema maszynami, które są już w konfiguracji. Samo kopiowanie nie korzysta z serwera kont ani z magazynu w chmurze. Oba polecenia wymagają ważnej licencji repozytorium, a licencja Free wystarcza ([Czego wymaga każda operacja](/pl/docs/subscription-licensing-operations)). Jeśli potrzebujesz historii z wielu punktów w czasie, użyj [migawek](/pl/docs/backup-restore-snapshots).

Każde polecenie działa na jednym repozytorium, wskazanym przez ref (`name`, `name:tag` lub `name@machine`). Nie ma wersji dla wszystkich repozytoriów.

## Fork na innej maszynie

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

To polecenie tworzy tymczasowy fork, wysyła go na `server-1`, usuwa tymczasowy fork z pierwszej maszyny i uruchamia kopię na drugiej. Konfiguracja zapisuje ją jako `my-app-server-1:staging`. Bez `--up` kopia nie jest uruchamiana.

- Oryginał działa dalej i pozostaje bez zmian.
- Przenoszone są wszystkie dane aplikacji, także zapisane hasła. Limity zasobów nie są przenoszone.
- Po przerwaniu uruchom to samo polecenie jeszcze raz. Ruszy od miejsca, w którym stanęło.

Jeśli `server-1` nie ma domeny, kopia nie ma publicznego adresu. Aby go nadać:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Wysyłanie (push)

```bash
rdc repo push my-app --to server-1
```

Obraz jest kopiowany z tym samym GUID, więc to kopia zapasowa lub migracja, a nie fork. Jeśli potrzebujesz niezależnej kopii, [zrób fork na drugiej maszynie](#a-fork-on-another-machine). Pierwszy push przenosi cały obraz. Kolejne wysyłają tylko zmienione bloki względem zachowanego obrazu bazowego, bez dodatkowych opcji. Kopia trafia na miejsce jako artefakt kopii zapasowej, a nie jako działające repozytorium. Zamienisz ją w repozytorium poleceniem:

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

1. Odmontuj repozytorium, jeśli jest zamontowane. Pull odmawia zastąpienia repozytorium, które jest w użyciu, także opartego na katalogu.
2. Uruchom pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` i `--strategy` działają jak przy push.
3. Dodaj `--up`, aby zamontować i wdrożyć jednym poleceniem, albo uruchom potem `rdc repo up`.

## Gdy kopia w miejscu docelowym może być nowsza

Push lub pull zastępuje kopię w miejscu docelowym tylko wtedy, gdy ta kopia jest wcześniejszym stanem tego, co jest wysyłane. Tak jest przy każdym zwykłym odświeżeniu i nie pojawia się żadne pytanie.

| Kopia w miejscu docelowym | Co się dzieje |
|-----------------------------|--------------|
| Jest tym, co zostawił tam wcześniejszy transfer stąd | Zostaje zastąpiona |
| Była tam od tamtej pory używana albo w jej miejsce trafiło coś innego | Transfer zostaje odrzucony, zanim cokolwiek zostanie wysłane, także z `--force` |
| Nic nie dowodzi, która jest starsza | Zostaje odłożona na bok, a transfer trwa dalej |

Wynik transferu wymienia kopię odłożoną na bok, z jej rozmiarem i czasem ostatniego zapisu. Zostaje ona, dopóki nie usunie jej człowiek. `rdc machine health` zgłasza ją, a także odrzucone transfery, z kodem wyjścia 1, dopóki ktoś nie podejmie decyzji. Na maszynie, która przechowuje kopię, to polecenie pokazuje każdą z nich wraz z poleceniami, które ją przywracają lub usuwają:

```bash
sudo renet repository put-aside --list
```

Pierwszy transfer po aktualizacji może raz odłożyć kopię na bok, ponieważ żaden wcześniejszy nie zostawił zapisu. Dla każdego repozytorium przechowywana jest jedna taka kopia. Gdy wątpliwości budzi druga, transfer zostaje odrzucony.

Uruchomienie kopii rezerwowej (standby) liczy się jako jej użycie i następny push do niej zostaje odrzucony. Aby wypróbować taką kopię, zrób tam jej fork i uruchom fork.

Zapis liczy się według swojego czasu. rdc nie widzi zapisu, który przywraca plikowi w repozytorium opartym na katalogu dokładnie dawny czas, co potrafi `rsync --inplace -t` lub kontener VeraCrypt.

Pull nie sprawdza najpierw wolnego miejsca. Na maszynie, która pobiera, potrzebuje go nawet tyle, ile wynosi rozmiar repozytorium. Gdy dysk się zapełni, pull kończy się błędem, to, co pobrał, zostaje usunięte, a tamtejsza kopia pozostaje bez zmian.

Decyduje o tym rdc, który rozpoczyna transfer, więc każdy komputer i każde zadanie, które wykonuje push, potrzebuje aktualnego rdc.

## Sprawdź, co zostawił push

```bash
rdc repo list --machine server-1
```

Kopia pojawia się pod własną nazwą. Drugi wiersz z surowym GUID to zachowana baza, dzięki której następny push jest przyrostowy. `rdc backup list --machine <machine>` czyta tylko foldery `hot/` i `cold/` z zaplanowanych uruchomień, więc nie pokazuje wysłanej kopii.

## Migracja

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migracja przenosi dane w dwóch fazach: kopię masową, gdy repozytorium działa, i krótkie zatrzymanie na przesłanie różnic. Przenosi repozytorium: potem na starej maszynie nic już nie działa. Jego dysk jest tam przechowywany przez co najmniej 7 dni, a z `--keep-source` do czasu, aż usunie go człowiek. Zobacz [stary dysk](/pl/docs/repositories-migrate#the-old-disk). Push zostawia źródło nietknięte.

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
