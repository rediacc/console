---
title: "Copii între sisteme"
description: "Trimiteți un depozit pe alt sistem, aduceți-l înapoi, listați ce a lăsat un push și migrați un depozit între sisteme."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: ro
sourceHash: "5dd0a8dd9f858783"
---

# Copii între sisteme

`rdc repo push` și `rdc repo pull` copiază prin SSH un depozit criptat între două sisteme deja prezente în configurație. Copierea în sine nu implică niciun server de conturi și nicio stocare în cloud. Ambele comenzi au nevoie de o licență de depozit validă, iar o licență Free este suficientă ([De ce are nevoie fiecare operațiune](/ro/docs/subscription-licensing-operations)). Pentru un istoric la momente precise, folosiți în schimb [instantaneele](/ro/docs/backup-restore-snapshots).

Fiecare comandă acționează asupra unui singur depozit, adresat printr-o referință (`name`, `name:tag` sau `name@machine`). Nu există o formă pentru toate depozitele.

## Push

```bash
rdc repo push my-app --to server-1
```

Imaginea este copiată cu același GUID, deci este un backup sau o migrare, nu un fork. Pentru o copie independentă, rulați mai întâi `rdc repo fork` și trimiteți forkul. Primul push transferă întreaga imagine. Cele următoare trimit numai blocurile modificate față de o imagine de bază păstrată, fără opțiuni suplimentare. Copia ajunge ca artefact de backup, nu ca depozit în funcțiune. Pentru a o transforma într-un depozit în funcțiune, rulați:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opțiune | Efect |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destinația. Un nume de stocare este refuzat |
| `--provision <provider>` | Creează ținta printr-un furnizor cloud, dacă lipsește |
| `--checkpoint` | Nu este acceptată în această versiune. Aplicația pornește de pe discul ei |
| `--force` | Suprascrie un backup existent |
| `--bwlimit <limit>` | Limita de transfer, de exemplu `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Alegeți explicit imaginea de bază sau strategia delta pe blocuri |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Demontați depozitul dacă este montat. Pull refuză să suprascrie un depozit montat, cu excepția celor bazate pe directoare.
2. Rulați pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` și `--strategy` funcționează ca la push.
3. Adăugați `--up` pentru montare și implementare în aceeași comandă sau rulați apoi `rdc repo up`.

## Ce lasă un push

```bash
rdc repo list --machine server-1
```

Copia apare sub propriul nume. Un al doilea rând, cu un GUID brut, este baza păstrată care face ca următorul push să fie incremental. `rdc backup list --machine <machine>` citește numai folderele `hot/` și `cold/` ale execuțiilor programate, așa că nu afișează o copie trimisă prin push.

## Migrare

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migrarea transferă în două faze: o copiere masivă în timp ce depozitul rulează și o oprire scurtă pentru delta. Ea mută depozitul, așa că imaginile sursă sunt șterse ulterior. Adăugați `--keep-source` pentru a le păstra. Push lasă sursa neatinsă.

| Opțiune | Efect |
|--------|--------|
| `--provision <provider>` | Creează ținta printr-un furnizor precum `hetzner` sau `linode` |
| `--checkpoint` | Nu este acceptată în această versiune. Aplicația pornește de pe discul ei |
| `--skip-dns` | Sare peste actualizarea înregistrărilor DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Ca la push |

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Descărcarea backupului](/ro/docs/backup-download)
- [Depozite](/ro/docs/repositories)
