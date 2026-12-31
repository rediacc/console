---
title: "Czyszczenie"
description: "Usuń osierocone artefakty magazynu danych, nieznane obrazy repozytoriów i pozostałości w lokalnej konfiguracji, aby odzyskać miejsce na dysku i zachować spójny stan."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: pl
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Czyszczenie

Czyszczenie usuwa stan, który nie odpowiada już żadnemu istniejącemu zasobowi. Dwa polecenia obejmują dwa zakresy i każde działa bez drugiego. Oba domyślnie wprowadzają zmiany, więc najpierw uruchom je z `--dry-run`. Przebieg próbny niczego nie zapisuje, ani na maszynie, ani w konfiguracji.

| Polecenie | Co czyści |
|---|---|
| `rdc machine prune <machine>` | Artefakty magazynu danych na maszynie oraz opcjonalnie osierocone lub nieznane obrazy repozytoriów |
| `rdc config prune` | Pozostałości w lokalnej konfiguracji: pamięć podręczną certyfikatów, wygasłe archiwa, wiszące odwołania |

Migawki w magazynie fragmentów nie są tu czyszczone. Serwer usuwa je zgodnie z [zasadami retencji](/pl/docs/backup-restore-retention). Aby odzyskać miejsce wewnątrz istniejących repozytoriów, użyj [`rdc repo trim`](/pl/docs/repositories-storage#reclaim-space-with-trim).

## Czyszczenie maszyny

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Podstawowe uruchomienie sprząta to, co zostaje po usuniętych repozytoriach: puste katalogi montowania, nieaktualne pliki blokad, migawki po przerwanych kopiach, osierocone piaskownice VS Code, osierocone łańcuchy zapory i osierocone wpisy SSH `authorized_keys` repozytoriów, które nie są już aktywne. Niektóre kategorie odsłaniają inne, więc drugie uruchomienie wychwytuje resztę. Czysty magazyn danych kończy przebieg próbny komunikatem `No orphaned resources found. Datastore is clean.`

### Usuwanie obrazów repozytoriów

Dwie dodatkowe opcje usuwają także obrazy repozytoriów. Obie najpierw sprawdzają: repozytorium zamontowane lub działające na maszynie jest zgłaszane i pomijane, a `--force-delete-mounted` wyłącza to zabezpieczenie.

- `--orphaned-repos` działa szeroko. Usuwa każdy obraz, którego nie wymienia żaden plik konfiguracji w `~/.config/rediacc/`, łącznie z forkami utworzonymi przez inne narzędzia.
- `--prune-unknown` działa precyzyjnie i nadaje się do rutynowego sprzątania. Usuwa tylko obrazy, których nie ma w żadnym z tych plików konfiguracji i które nie mają oznaczenia forka w lustrze stanu na maszynie.

Obraz, który wymienia konfiguracja, nigdy nie jest usuwany, podobnie jak obraz, od którego pochodzi fork zapisany w konfiguracji. Aby usunąć obraz takiego oryginału, usuń najpierw jego forki: polecenie je wymienia. Obraz usuniętego repozytorium jest kasowany tylko na maszynie, na której je usunięto. Na innej maszynie zostaje, cokolwiek mówią `--force` czy `--grace-days`, a przebieg podaje polecenie, które usuwa go tam: `rdc repo admin orphan delete <guid>@<machine>`. Tak samo jest, gdy zarchiwizowany wpis nie mówi, gdzie usunięto repozytorium. `--force` tylko kończy okres ochronny zarchiwizowanych obrazów. Nie pomija żadnego pytania. W przypadku konfiguracji przechowywanej na serwerze kont odczytywane są zarówno kopia na serwerze, jak i plik lokalny, więc liczy się też lokalna zmiana, która nie została jeszcze przesłana. Konfiguracja, której nie da się odczytać, powoduje odmowę uruchomienia, także z `--force`, a polecenie kończy się kodem różnym od zera.

Tuż przed każdym usunięciem maszyna i wszystkie konfiguracje są odczytywane ponownie. Obraz, który w międzyczasie został zamontowany, przywrócony lub zarejestrowany, jest pomijany, a polecenie podaje dlaczego. Gdy w trakcie nie da się już odczytać którejś konfiguracji, polecenie zatrzymuje się, podaje, co usunęło i co zostawiło, także w formacie JSON, i kończy się kodem 1.

W konsoli internetowej oraz przez `rdc serve` polecenie odczytuje tylko jedną konfigurację. Wypisuje obrazy, które ta konfiguracja sama zarchiwizowała, i żadnego nie usuwa. Aby je usunąć, uruchom polecenie przez `rdc` na komputerze.

### Usuwanie nieznanych obrazów opcją `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repozytoria utworzone przed wprowadzeniem lustra stanu i niemontowane od tego czasu mają w `rdc repo list -m` stan `unknown`, niezależnie od tego, czym są. Przed usunięciem przejrzyj przebieg próbny.

Uruchomienie forka poleceniem `rdc repo up` zapisuje, że jest to fork, a `--prune-unknown` nigdy nie usuwa zapisanego forka. W ten sposób można uruchomić tylko repozytorium wymienione w konfiguracji. Oryginalne repozytorium chroni wyłącznie konfiguracja, którą ten komputer potrafi odczytać. Gdy obraz z listy należy do konfiguracji na innym komputerze, nie uruchamiaj tu polecenia bez `--dry-run`: takie uruchomienie może usunąć ten obraz.

Przebieg wyświetla GUID, rozmiar i wiek każdego obrazu oraz odczytane konfiguracje. Nie ma wśród nich konfiguracji z innych komputerów, więc na liście może się znaleźć obraz używany przez jedną z nich.

### Usuwanie tego, co zachowały operacje push

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

Push na inną maszynę zachowuje kopię obrazu na obu maszynach, dzięki czemu następny push wysyła tylko różnicę. `--push-bases` wyświetla te kopie i nie usuwa niczego innego. Usuwana jest tylko kopia, która na pewno nią jest: maszyna lub któraś konfiguracja ma zapis o tym pushu. Kopia, którą ktoś otworzył jako aplikację, zostaje, podobnie jak wszystko, co do czego przebieg nie ma pewności. Najpierw wyświetla ilość miejsca i pyta o zgodę. Następny push tych aplikacji wyśle raz cały obraz. AI oraz uruchomienie w konsoli internetowej otrzymują tylko listę. Usunięte repozytorium zabiera ze sobą swoje kopie z obu maszyn i podaje, które z nich maszyna zachowała. Te usuwa później `--push-bases`.

## Czyszczenie konfiguracji

`rdc config prune` działa tylko na lokalnym pliku konfiguracji, bez SSH. Czyści trzy grupy:

1. **Wpisy pamięci podręcznej certyfikatów**, których repozytorium, maszyny lub GUID nie ma już w konfiguracji.
2. **Wygasłe zarchiwizowane repozytoria**, usunięte ponad 90 dni temu, jeśli inny wpis konfiguracji ma ten sam klucz dysku. Wpis, który zawiera jedyną kopię klucza dysku, zostaje, bez względu na to, jak jest stary, a polecenie go wymienia. Młodsze wpisy są wyświetlane z liczbą pozostałych dni.
3. **Wiszące odwołania**: maszynę przypisaną do strategii, która już nie istnieje, oraz filtry strategii wskazujące repozytorium, którego już nie ma. Repozytorium z listy `--include` strategii kopii zapasowej jest z niej usuwane tylko wtedy, gdy zostało usunięte, albo po zadaniu pytania, ponieważ aplikacja o zmienionej nazwie straciłaby swoją kopię zapasową. Gdy jej nowa nazwa jest pewna, lista zostaje do niej dostosowana. Ostatnia nazwa na liście zawsze zostaje, ponieważ pusta lista oznacza wszystkie oryginały.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Opcja | Działanie |
|------|--------|
| `--purge-archived` | Usuwa każde zarchiwizowane repozytorium wraz z kluczem dysku, niezależnie od wieku. Kopii zapasowych tych repozytoriów nie da się potem otworzyć. Polecenie wyświetla każde z nich, oznacza jedyne kopie klucza i prosi osobę o wpisanie liczby wpisów. Agentom odmawia |
| `--orphan-repos` | Przenosi do archiwum wpisy repozytoriów nieprzypisanych do żadnej maszyny. Każdy zachowuje swój klucz dysku i sekrety repozytorium. AI robi to tylko po zatwierdzeniu przez osobę. Najpierw uruchom `rdc config reconcile` |
| `--gone-machine-repos` | Archiwizuje wpisy przypisane do maszyny, której nie ma już w konfiguracji. Wybiera tylko tę grupę |

Aktywne zasoby, poświadczenia, blok konta i znane hosty zawsze pozostają nietknięte.

## Bezpieczeństwo

- **Wiele konfiguracji.** Obie opcje odczytują każdy plik konfiguracji na komputerze, więc repozytorium z `production.json` przetrwa czyszczenie uruchomione z konfiguracją `staging.json`. Nieaktualna konfiguracja traci tę ochronę.
- **Wpisy zarchiwizowane.** Repozytorium usunięte z `--archive-config` można przywrócić poleceniem `rdc repo admin archive restore <guid>`. Po 90 dniach oba polecenia czyszczenia usuwają wpis, chyba że zawiera on jedyną kopię swojego klucza dysku. Taki wpis znika tylko wtedy, gdy osoba usunie go trwale poleceniem `rdc repo admin archive purge <guid>`.
- **Okres ochronny obrazów.** Obie opcje zostawiają obraz zarchiwizowanego repozytorium na maszynie, na której je usunięto, przez 7 dni, chyba że podano `--force`. `--grace-days` ma pierwszeństwo przed `defaults.pruneGraceDays`, a to przed wartością 7. Domyślną wartość ustawisz poleceniem `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. Nie skraca to 90 dni. Gdy zegary komputera i maszyny się różnią, liczy się wcześniejszy czas.
- **Całe maszyny i magazyny danych.** `rdc machine deprovision` i `rdc datastore delete` są odrzucane, dopóki w środku jest obraz, którego bieżąca konfiguracja nie wymienia, dopóki przechowywana jest tam usunięta aplikacja, lub gdy nie da się wyświetlić listy obrazów. `--force` tego nie zmienia. Maszynę, której już nie ma lub która przestała odpowiadać, usuwa się z konfiguracji poleceniem `rdc machine remove`, które niczego nie niszczy.

## Powiązane

- [Retencja i pamięć masowa](/pl/docs/backup-restore-retention)
- [Repozytoria](/pl/docs/repositories)
- [Pobieranie kopii zapasowych](/pl/docs/backup-download)
