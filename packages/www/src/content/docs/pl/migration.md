---
title: "Przewodnik po migracji"
description: "Przenieś istniejący projekt wraz z plikami, usługami Dockera i bazami danych do zaszyfrowanego repozytorium Rediacc."
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: pl
sourceHash: "4501bb7c04b05623"
---

# Przewodnik po migracji

Istniejący projekt, czy to na tradycyjnym serwerze, czy na maszynie deweloperskiej, przeniesiesz do zaszyfrowanego repozytorium w sześciu krokach: utwórz repozytorium, prześlij pliki, popraw właściciela plików, dodaj Rediaccfile, dostosuj plik compose i uruchom usługi. Potrzebujesz zainstalowanego [CLI rdc](/pl/docs/installation) i maszyny przygotowanej według strony [Konfiguracja maszyny](/pl/docs/setup).

Repozytorium zawiera aplikację i jej dane. System operacyjny serwera źródłowego nie jest przenoszony.

## Najpierw sprawdź aplikację

`rdc repo import-check` sprawdza aplikację tam, gdzie działa dzisiaj, i przygotowuje jej przeniesienie. Tylko odczytuje: niczego nie zmienia na źródle, niczego tam nie instaluje i nie wykonuje żadnego z kroków, które wypisuje.

```bash
rdc machine add old-server --ip 192.0.2.10 --user admin
rdc repo import-check -m old-server --to server-1
```

Źródłem jest maszyna z Linuksem, która przyjmuje klucz SSH z konfiguracji. Nie wymaga `rdc machine setup`. Bez `-m` polecenie sprawdza komputer, na którym działa, a `--path <dir>` sprawdza drzewo źródeł.

Raport zaczyna się od jednego wiersza dla każdej aplikacji z jej oceną:

| Ocena | Znaczenie |
|---------|---------|
| ready | Repozytorium przyjmie plik compose bez zmian |
| needs changes | Repozytorium przyjmie go po wprowadzeniu wymienionych zmian |
| needs a container first | Aplikacja działa poza kontenerem albo jej źródło nie ma pliku Dockerfile |
| cannot be moved as it is | Repozytorium odrzuca ustawienie używane przez aplikację albo aplikacja działa tylko w Windows |
| unknown | Czegoś nie udało się odczytać, a raport mówi czego |

Aplikacja z oceną ready lub needs changes otrzymuje także rozmiar repozytorium, szkic Rediaccfile i polecenia przeniesienia w kolejności. Raport podaje nazwy sekretów i nigdy nie pokazuje ich wartości. Kończy się listą tego, czego nie sprawdzono. Z `-o json` ten sam raport odczyta agent AI.

Nie wolno kopiować bazy danych plik po pliku, dopóki zapisuje ona dane. Kroki zatrzymują aplikację na czas kopiowania i potem uruchamiają ją ponownie.

Maszyny z Windows nie można sprawdzić. Polecenie informuje o tym i zamiast raportu wypisuje listę kontrolną. Z `--path` odczytuje projekty .NET z drzewa źródeł i mówi, które z nich mogą działać w Linuksie.

## 1. Utwórz repozytorium

Dobierz rozmiar na projekt oraz obrazy Dockera i dane kontenerów.

```bash
rdc repo create my-project -m server-1 --size 20G
```

Zatrzymane repozytorium powiększysz poleceniem `rdc repo resize`, a działające poleceniem `rdc repo expand`.

## 2. Prześlij pliki

Zamontuj repozytorium bez uruchamiania usług, zrób podgląd przesyłania, a potem prześlij.

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

Przy późniejszych synchronizacjach, które mają dokładnie odpowiadać katalogowi lokalnemu, dodaj `--mirror`. Usuwa ono zdalne pliki, których nie ma lokalnie. Najpierw uruchom je z `--dry-run`. Więcej opcji znajdziesz w [Narzędziach](/pl/docs/tools).

## 3. Popraw właściciela plików

Przesłane pliki mają właściciela z twojego komputera. Pliki repozytorium mają jednego wspólnego właściciela, dzięki czemu VS Code, terminale i narzędzia mają ten sam dostęp. Ustawia go to polecenie:

```bash
rdc repo admin ownership my-project
```

Gdy istnieją kontenery Dockera, polecenie wykrywa ich zapisywalne katalogi danych i pomija je, ponieważ pliki usług takich jak MariaDB czy Nextcloud należą do własnych użytkowników tych usług.

- Uruchom je po przesłaniu plików.
- Uruchom je ponownie po pierwszym `repo up`, jeśli katalogi danych mają zostać wykluczone. Dopóki kontenery nie zostały uruchomione, nic nie jest wykluczane, a kontenery odtwarzają swoje dane przy pierwszym starcie.
- `--uid <uid>` wybiera innego właściciela dla starszych plików. W nowych repozytoriach zostaw wartość domyślną.

## 4. Dodaj Rediaccfile

Plik `Rediaccfile` w katalogu głównym projektu określa, jak usługi się uruchamiają i zatrzymują.

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

Używaj `renet compose --`, polecenia agenta Rediacc na maszynie, nigdy `docker compose` ani `sudo docker`. Ta nakładka dodaje sieć hosta, adresy dla poszczególnych usług i wykrywanie usług, na których opierają się repozytoria, a samo `docker compose` jest odrzucane podczas walidacji. `sudo` usuwa też `DOCKER_HOST`, przez co kontenery trafiają do demona systemowego. Szczegóły cyklu życia opisuje strona [Usługi](/pl/docs/services).

## 5. Dostosuj plik compose

Usuń mapowania `ports:` i `network_mode`, a usługi łącz po nazwie. Szczegóły i przykład przed i po znajdziesz w [Migracji plików Compose](/pl/docs/migration-compose).

## 6. Uruchom usługi

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` montuje repozytorium, uruchamia jego demona Docker i wykonuje `up()` z plików Rediaccfile. Aby usługi startowały automatycznie po restarcie serwera, uruchom `rdc repo admin autostart enable my-project`. Polecenie zapisuje na serwerze klucz, więc każdy z uprawnieniami root może zamontować repozytorium. Zobacz [Autostart przy starcie systemu](/pl/docs/services-autostart).

## Bazy danych i zależności

W projektach z bazą danych, na przykład WordPress z MariaDB albo API z Redisem, prześlij pliki, uruchom `repo up`, aby kontenery utworzyły swoje katalogi danych, a potem uruchom poprawianie właściciela. Bazę, która już zawiera dane, zatrzymaj na źródle przed skopiowaniem jej plików albo przenieś ją jej własnym narzędziem do zrzutu. Przy przesyłaniu pomiń `node_modules` i zainstaluj zależności w `up()`.

## Rozwiązywanie problemów

| Objaw | Rozwiązanie |
|---------|-----|
| Odmowa dostępu po przesłaniu | Uruchom `rdc repo admin ownership my-project` |
| Kontener przestał działać po poprawieniu właściciela | Zatrzymaj poleceniem `rdc repo down`, usuń katalog danych tego kontenera i uruchom `rdc repo up`; kontener utworzy go od nowa |
| Kontener się nie uruchamia | Przeczytaj `rdc repo logs my-project -c <container>` i upewnij się, że usługa została uruchomiona przez `renet compose` |

## Powiązane

- [Migracja plików Compose](/pl/docs/migration-compose)
- [Usługi](/pl/docs/services)
- [Zasady Rediacc](/pl/docs/rules-of-rediacc)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
