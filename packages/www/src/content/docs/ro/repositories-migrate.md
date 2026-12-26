---
title: "Migrarea unui depozit"
description: "Mutați un depozit pe alt sistem, cu o scurtă indisponibilitate, și curățați resturile rămase după operațiuni eșuate."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: ro
sourceHash: "43077971f9f377e3"
---

# Migrarea unui depozit

`rdc repo migrate` mută un depozit de pe un sistem pe altul. Prima copie se face cât timp aplicația rulează. Apoi aplicația se oprește, se transferă modificările făcute de la prima copie, iar aplicația pornește pe noul sistem. Indisponibilitatea înseamnă închiderea aplicației, această ultimă copie și pornirea pe noul sistem, de obicei între câteva secunde și câteva minute.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Cum decurge o migrare

1. **Precopiere.** Datele sunt transferate în timp ce depozitul continuă să ruleze pe sursă.
2. **Comutare.** Depozitul se oprește pe sursă, o ultimă trecere sincronizează modificările rămase și depozitul pornește pe destinație.
3. **Redirecționare.** Rutarea indică noul sistem, iar DNS este actualizat, cu excepția cazului în care folosiți `--skip-dns`.

Implicit, imaginile de pe sursă sunt șterse după ce mutarea reușește. Transmiteți `--keep-source` pentru a le păstra.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opțiuni

| Opțiune | Descriere |
|---|---|
| `--to <place>` | Sistemul sau clusterul de destinație |
| `--provision <provider>` | Provizionează mai întâi destinația printr-un furnizor de cloud, de exemplu `hetzner` sau `linode` |
| `--checkpoint` | Deocamdată nu este acceptată. Pe sistemul țintă, aplicația pornește de la zero, de pe discul ei |
| `--bwlimit <limit>` | Limita de transfer, de exemplu `12.5M`, `12Mi` sau `100Mbps` |
| `--skip-dns` | Lasă înregistrările DNS neschimbate |
| `--keep-source` | Păstrează imaginile de pe sursă după o mutare reușită |
| `--delta-base <guid>`, `--strategy <strategy>` | Control avansat al deltei de comutare. Consultați [transferul delta](/ro/docs/repo-branching-delta) |

## Push sau migrare

| | `repo push` | `repo migrate` |
|---|---|---|
| Operațiune | Copiere | Mutare |
| Sursa, după operațiune | Neschimbată | Eliminată, dacă nu folosiți `--keep-source` |
| Indisponibilitate | Deloc | O comutare scurtă |
| Actualizare DNS | Nu | Da, dacă nu folosiți `--skip-dns` |
| Utilizare tipică | Backup, clonă de test | Înlocuirea unui sistem |

## Curățarea resturilor

După ștergerea depozitelor sau după recuperarea din operațiuni eșuate, pot rămâne directoare de montare și fișiere de blocare orfane. Previzualizați, apoi eliminați-le:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Sunt eliminate numai resursele fără o imagine de depozit corespunzătoare, iar directoarele de montare care nu sunt goale nu sunt eliminate niciodată. Consultați [Curățare](/ro/docs/pruning) pentru toate opțiunile.

## Pagini conexe

- [Depozite](/ro/docs/repositories)
- [Tutorial de migrare live](/ro/docs/tutorial-live-migration)
- [Ghid de migrare](/ro/docs/migration)
