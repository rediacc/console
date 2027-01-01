---
title: "Zasady migracji na żywo"
description: "Pamięć kontenerów nie jest zapisywana w tej wersji: co robi --checkpoint i co to oznacza dla aplikacji."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: pl
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Zasady migracji na żywo

> Pamięć działających kontenerów nie jest w tej wersji ani zapisywana, ani przywracana. Każda aplikacja startuje ze swojego dysku.

| Polecenie | Efekt |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc repo push <repo> --to <machine> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | W tej wersji polecenie jest odrzucane. Aplikacja startuje ze swojego dysku. |
| `rdc repo up <repo> --skip-checkpoint` | Nie ma efektu w tej wersji: aplikacja zawsze startuje ze swojego dysku. |
| `renet hub start --checkpoint` i etykieta `rediacc.hub.checkpoint` | Nie ma efektu w tej wersji: bezczynny kontener jest usuwany, a jego przestrzeń robocza pozostaje. |
| Etykieta `rediacc.checkpoint=true` | Nie ma efektu w tej wersji: niczego nie zapisuje i nie daje kontenerowi żadnych dodatkowych uprawnień. Informuje o tym start aplikacji. |

## Co to oznacza dla aplikacji

- **Pamięć znika wraz z zatrzymaniem.** To, co kontener trzyma tylko w pamięci, przepada po zatrzymaniu, przeniesieniu lub uruchomieniu na innej maszynie, a fork tego nie dostaje. Wszystko, co musi przetrwać, przechowuj w woluminie.
- **Połączenia też się kończą.** Każde trwałe połączenie (pule baz danych, websockety, kolejki) musi samo połączyć się ponownie. Używaj bibliotek, które to robią.
- **Kopia działającej aplikacji** zawiera to, co w tym momencie jest na dysku, tak jak po nagłym zaniku zasilania. Aby kopia zawierała wszystko, najpierw zatrzymaj aplikację.
- **Uprawnienia.** Usługa, która potrzebuje dla siebie capability takiej jak `NET_ADMIN`, wymienia ją w swoim pliku compose za pomocą `cap_add`. Które są akceptowane, opisują [Etykiety capabilities](/pl/docs/services-privileges#capability-labels).
- **Polityki restartu** są zarządzane automatycznie. Nie zmieniaj ich.
- **Adresy.** Łącz się z innymi usługami po nazwie usługi, a nie po nazwach DNS Dockera.

## Pamięć zapisana przez wcześniejszą wersję

Aplikacja może nadal mieć pamięć zapisaną przez wcześniejszą wersję. Następny start jej nie używa: odkłada ją na bok w woluminie, a aplikacja startuje ze swojego dysku. Przy starcie podawane jest polecenie, które ją usuwa.

## Powiązane

- [Zasady Rediacc](/pl/docs/rules-of-rediacc)
- [Kopie zapasowe i przywracanie](/pl/docs/backup-restore)
- [Repozytoria](/pl/docs/repositories)
- [Samouczek migracji na żywo](/pl/docs/tutorial-live-migration)
