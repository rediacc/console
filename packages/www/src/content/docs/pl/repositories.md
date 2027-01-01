---
title: "Repozytoria"
description: "Twórz, montuj, wyświetlaj, forkuj i usuwaj zaszyfrowane repozytoria na zdalnych maszynach."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: pl
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Repozytoria

Repozytorium to zaszyfrowana, odizolowana jednostka na zdalnej maszynie, z własnym kluczem, który jest przechowywany w konfiguracji klienta. Po zamontowaniu daje odizolowany system plików na dane aplikacji, osobny demon Docker, niezależny od tego na hoście, oraz prywatny zakres sieci z własnym adresem dla każdej usługi.

## Utwórz repozytorium

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` i `--size` (na przykład `5G` lub `50G`) są wymagane. Polecenie generuje wartości repozytorium, w tym:

- **GUID repozytorium**: identyfikuje repozytorium na maszynie.
- **Klucz dysku**: hasło, które otwiera dysk repozytorium i jego kopie zapasowe. Jest przechowywane w konfiguracji klienta, w polu `credential`, i nie jest zapisywane na maszynie.

> **Przechowuj klucz dysku w bezpiecznym miejscu.** Utrata klucza dysku oznacza, że danych nie da się odzyskać.

## Montowanie i odmontowywanie

Montowanie jest częścią wdrożenia: `rdc repo up` odszyfrowuje i montuje repozytorium, a potem uruchamia jego Rediaccfile. Nie ma osobnego polecenia montowania.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

Opcja `--checkpoint` nie jest przyjmowana w tej wersji. Aplikacja startuje ze swojego dysku. O uruchamianiu i zatrzymywaniu zobacz [Usługi](/pl/docs/services).

## Sprawdź stan i wyświetl listę

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Lista ma kolumnę `Type`:

| Typ | Znaczenie |
|---|---|
| `grand` | Repozytorium najwyższego poziomu |
| `fork` | Fork innego repozytorium |
| `unknown` | CLI nie potrafi sklasyfikować repozytorium, zwykle to pozostałość po przerwanej operacji |

Wpisy unknown usuniesz poleceniem [`rdc machine prune --prune-unknown`](/pl/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Fork to nowe, niezależne repozytorium z własnym GUID i własnym zakresem sieci. Współdzieli niezmienione dane z oryginałem, więc jest gotowy w kilka sekund niezależnie od rozmiaru i zajmuje dodatkowe miejsce na dysku tylko w miarę zmian.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Fork zaczyna z kluczem dysku i danymi oryginału, łącznie z danymi uwierzytelniającymi zapisanymi w plikach. Zobacz [Czego Rediacc nie izoluje](/pl/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Sekrety, dostępy do GPU i przyznane uprawnienia nie są kopiowane. Fork startuje bez nich. Zobacz [Sekrety](/pl/docs/repositories-secrets).
- `--no-wait` kończy działanie, gdy kontenery się uruchomią. Postęp śledź poleceniem `rdc machine status <machine> --containers`.

Aby zamrażać, nazywać i scalać forki jak commity git, zobacz [Gałęzie jak w Git](/pl/docs/repo-branching).

## Napraw własność plików

Pliki przesłane ze stacji roboczej zachowują własność lokalnego użytkownika. Przekaż je uniwersalnemu użytkownikowi `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` ustawia innego właściciela. `--root-owned` przekazuje temu właścicielowi pliki należące do roota; `--dry-run` pokazuje podgląd, a `--undo` cofa zmianę. [Przewodnik po migracji](/pl/docs/migration) pokazuje, kiedy tego użyć.

## Sprawdź i zastosuj szablon

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` sprawdza integralność systemu plików. `template list` pokazuje dostępne szablony.

## Usuwanie

```bash
rdc repo delete my-app
```

Aplikacja zostaje zatrzymana, a jej maszyna przechowuje dysk przez co najmniej 7 dni. Do tego czasu można ją przywrócić z jej danymi, sekretami i kopiami zapasowymi w chmurze:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Fork jest usuwany od razu i jego danych nie można przywrócić. Człowiek może także usunąć od razu aplikację, z `--now` przy terminalu. Agent AI nie może.

Dodaj `--dry-run`, aby zobaczyć podgląd. Z `--now` dodaj `--purge-backups`, aby jej kopie zapasowe w chmurze zostały usunięte po [opóźnieniu usuwania](/pl/docs/backup-restore-retention#delayed-destruction), domyślnie 7 dni, zamiast czekać, aż wygasną.

## Powiązane

- [Pamięć masowa i rozmiary](/pl/docs/repositories-storage): zmiana rozmiaru, przycinanie i automatyczne powiększanie
- [Limity zasobów](/pl/docs/repositories-limits): pamięć, CPU, I/O i wolumin RAM
- [Sekrety](/pl/docs/repositories-secrets): dane uwierzytelniające na czas wdrożenia
- [Migracja repozytorium](/pl/docs/repositories-migrate): przebieg przeniesienia i porządkowanie
- [Usługi](/pl/docs/services)
