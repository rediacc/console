---
title: "Reguli pentru migrarea live"
description: "Memoria containerelor nu este salvată în această versiune: ce face --checkpoint și ce înseamnă asta pentru o aplicație."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: ro
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Reguli pentru migrarea live

> În această versiune, memoria containerelor pornite nu este nici salvată, nici pusă la loc. Fiecare aplicație pornește de pe discul ei.

| Comandă | Efect |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Este refuzată în această versiune. Aplicația pornește de pe discul ei. |
| `rdc repo up <repo> --skip-checkpoint` | Nu are niciun efect în această versiune: aplicația pornește întotdeauna de pe discul ei. |
| `renet hub start --checkpoint` și eticheta `rediacc.hub.checkpoint` | Nu are niciun efect în această versiune: un container inactiv este eliminat, iar spațiul lui de lucru rămâne. |
| Eticheta `rediacc.checkpoint=true` | Nu are niciun efect în această versiune: nu salvează nimic și nu îi dă containerului niciun drept în plus. Pornirea aplicației anunță acest lucru. |

## Ce înseamnă asta pentru o aplicație

- **Memoria se pierde la oprire.** Ce ține un container numai în memorie dispare după o oprire, o mutare sau o pornire pe alt sistem, iar un fork nu primește acele date. Păstrați într-un volum tot ce trebuie să supraviețuiască.
- **Și conexiunile se întrerup.** Fiecare conexiune de durată (pool-uri de baze de date, websocket-uri, cozi) trebuie să se reconecteze singură. Folosiți biblioteci care fac acest lucru.
- **O copie a unei aplicații pornite** conține ce se află pe disc în acel moment, ca după o pană de curent. Pentru o copie care conține tot, opriți mai întâi aplicația.
- **Drepturi.** Un serviciu care are nevoie pentru el însuși de o capabilitate precum `NET_ADMIN` o specifică în fișierul său compose cu `cap_add`. [Etichete de capabilități](/ro/docs/services-privileges#capability-labels) arată care sunt acceptate.
- **Politicile de repornire** sunt gestionate automat. Nu le modificați.
- **Adrese.** Conectați-vă la alte servicii după numele serviciului, nu după numele DNS din Docker.

## Memoria salvată de o versiune anterioară

O aplicație poate păstra încă memoria salvată de o versiune anterioară. Următoarea pornire nu o folosește: o pune deoparte în volum, iar aplicația pornește de pe discul ei. La pornire este indicată comanda care o șterge.

## Pagini conexe

- [Regulile Rediacc](/ro/docs/rules-of-rediacc)
- [Backup și restaurare](/ro/docs/backup-restore)
- [Depozite](/ro/docs/repositories)
- [Tutorial de migrare live](/ro/docs/tutorial-live-migration)
