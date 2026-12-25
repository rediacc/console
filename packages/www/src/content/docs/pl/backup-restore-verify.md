---
title: "Weryfikacja i naprawa kopii zapasowych"
description: "Sprawdź, czy migawki da się przywrócić, potwierdź klucz dysku, napraw uszkodzone fragmenty, odzyskaj to, co zostało, i czytaj alerty o błędach."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: pl
sourceHash: "c85e91efbd4a61a6"
---

# Weryfikacja i naprawa kopii zapasowych

Przesłana migawka to jeszcze nie migawka, którą da się przywrócić. Każda migawka ma stan weryfikacji, który zmieniają poniższe kontrole.

| Stan | Kto ustawia | Czego dowodzi |
|-------|--------|--------|
| `unverified` | Każda nowa migawka | Na razie niczego |
| `verified` | Kontrola wyrywkowa po uruchomieniu, `--deep` lub udany przebieg `--store` | Kotwica lub przechowywane fragmenty zgadzają się ze skrótami |
| `proven` | `rdc backup check` lub `--restore-test` | Klucz dysku otwiera prawdziwą zawartość |
| `failed` | Każda kontrola, która znalazła problem | Nie można na niej polegać |

Migawka `failed` pozostaje w tym stanie, dopóki nie powiedzie się kontrola, która czytała te same dane. Retencja zachowuje też najnowszą migawkę `verified` i najnowszą `proven` każdego strumienia, a usunięcie którejkolwiek z nich jest odrzucane.

## Uruchom kontrolę

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` ponownie liczy skrót każdej komórki na maszynie.
- `--store` każe serwerowi ponownie policzyć skrót każdego przechowywanego fragmentu i wskazać brakujące lub uszkodzone. Obejmuje to repozytorium wraz z jego forkami i kopiami na innych maszynach, ponieważ mają one wspólne fragmenty.
- `--restore-test` przywraca z magazynu migawkę kotwicy pod tymczasową nazwą, porównuje ją i usuwa kopię. `--restore-to <machine>` wykonuje to gdzie indziej, gdy na maszynie źródłowej brakuje wolnego miejsca.
- `rdc backup check` bierze najnowszą migawkę tego repozytorium pochodzącą z jego maszyny, otwiera kluczem dysku jej listę plików i przywraca jeden plik do katalogu roboczego. Fork sprawdzisz, podając go jako `name:tag`. `--path <file>` wybiera plik. Migawka bez zapisanej listy nie jest `proven`.

Pierwszych trzech nie można łączyć. Zaplanowane jednostki nie przechowują klucza dysku, więc `check` i `--restore-test` uruchamia się z CLI. Rozsądny rytm to `check` co miesiąc i `--restore-test` co kwartał.

## Weryfikacja według harmonogramu

`rdc backup schedule` dodaje po każdym uruchomieniu kontrolę wyrywkową losowych komórek oraz codzienny timer, który przy każdym uruchomieniu w pełni weryfikuje jedno repozytorium, kolejno przechodząc przez wszystkie. Reguluje to blok `verify` w strategii.

## Potwierdź przywracanie na każdej maszynie

Maszyna, na której nigdy nie sprawdzono pełnego cyklu kopii i przywracania, nie ma kopii zapasowej.

1. Uruchom `rdc backup snapshot my-app`.
2. Potwierdź ją poleceniem `rdc backup manifests my-app -o json`.
3. Uruchom `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Porównaj kopię, a potem uruchom `rdc repo delete my-app-drill --yes`.

Działające repozytorium pozostaje nietknięte. Utrzymuj starsze rozwiązanie kopii zapasowych, dopóki ten test nie przejdzie.

## Naprawa i ratowanie danych

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` każe serwerowi ponownie odczytać każdy uszkodzony obiekt, usunąć go tylko wtedy, gdy nadal jest błędny, i ponownie przesłać komórkę z kotwicy na maszynie. Polecenie odmawia działania, gdy linię repozytorium zajmuje trwająca kopia zapasowa, oznacza dotknięte migawki jako `failed` i kończy się kodem różnym od zera, gdy kotwicy brakuje fragmentu. `--dry-run` niczego nie zmienia.

`--salvage` służy do migawek, których nie da się naprawić. Przywraca tylko pod nową nazwą, zapisuje uszkodzone komórki jako dziury, wypisuje je według zakresów bajtów i kończy się kodem różnym od zera ze statusem `restored-damaged`. Dziura w nagłówku szyfrowania repozytorium sprawia, że obrazu nie da się otworzyć, ale pojedynczy plik z dala od uszkodzonej komórki nadal można przywrócić przez `--path`.

## Klucze list plików

Listy plików migawek są zapieczętowane kluczem publicznym, który CLI instaluje przy wdrażaniu harmonogramu. `rdc backup toc-key sync my-app --dry-run` go sprawdza, a `--replace` podmienia, jeśli jest inny. Migawkę bez listy nadal można przywrócić w całości.

## Alerty o błędach

Nieudana migawka lub weryfikacja albo strumień, który przestał się zgłaszać, trafia do konta jako jeden codzienny e-mail zbiorczy na subskrypcję, sterowany preferencją „Stan kopii zapasowych” na stronie Ustawienia powiadomień w portalu. `rdc machine health` pokazuje nieudaną weryfikację i kończy się kodem różnym od zera. Cele dodają własne alerty, zobacz [Kopie zapasowe klasy krytycznej](/pl/docs/backup-restore-critical).

## Powiązane

- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Migawki kopii zapasowych](/pl/docs/backup-restore-snapshots)
