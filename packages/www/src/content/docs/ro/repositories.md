---
title: "Depozite"
description: "Creați, montați, listați și ștergeți depozite criptate pe sisteme la distanță și creați forkuri ale lor."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: ro
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Depozite

Un depozit este o unitate criptată și izolată pe un sistem la distanță, cu propria cheie, care este păstrată în configurația clientului. După montare, oferă un sistem de fișiere izolat pentru datele aplicației, un daemon Docker dedicat, separat de cel al gazdei, și un interval de rețea privat, cu o adresă proprie pentru fiecare serviciu.

## Crearea unui depozit

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` și `--size` (de exemplu `5G` sau `50G`) sunt obligatorii. Comanda generează valorile depozitului, printre care:

- **GUID-ul depozitului**: identifică depozitul pe sistem.
- **Cheie de disc**: fraza de acces care deschide discul depozitului și backupurile lui. Este păstrată în configurația clientului, în câmpul `credential`, și nu este stocată pe sistem.

> **Păstrați cheia de disc în siguranță.** Dacă se pierde, datele nu mai pot fi recuperate.

## Montare și demontare

Montarea face parte din implementare: `rdc repo up` decriptează și montează depozitul, apoi rulează Rediaccfile-ul lui. Nu există o comandă separată de montare.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

Opțiunea `--checkpoint` nu este acceptată în această versiune. Aplicația pornește de pe discul ei. Vedeți [Servicii](/ro/docs/services) pentru pornire și oprire.

## Verificarea stării și listare

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Lista arată o coloană `Type`:

| Tip | Semnificație |
|---|---|
| `grand` | Un depozit de prim nivel |
| `fork` | Un fork al altui depozit |
| `unknown` | CLI-ul nu poate clasifica depozitul, de obicei o rămășiță a unei operațiuni întrerupte |

Curățați intrările necunoscute cu [`rdc machine prune --prune-unknown`](/ro/docs/pruning#delete-unknown-images-with---prune-unknown).

## Fork

Un fork este un depozit nou și independent, cu propriul GUID și propriul interval de rețea. Împarte datele nemodificate cu părintele, deci este gata în câteva secunde indiferent de dimensiune și ocupă spațiu suplimentar pe disc doar pe măsură ce se modifică.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- Un fork pornește cu cheia de disc și cu datele părintelui, inclusiv datele de autentificare stocate în fișiere. Vedeți [Ce nu izolează Rediacc](/ro/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Secretele, accesul la GPU și privilegiile acordate nu se copiază. Un fork pornește fără ele. Vedeți [Secrete](/ro/docs/repositories-secrets).
- `--no-wait` revine imediat ce containerele au pornit. Urmăriți progresul cu `rdc machine status <machine> --containers`.

Pentru a îngheța, a numi și a combina forkuri ca pe commituri git, vedeți [Ramificare în stil Git](/ro/docs/repo-branching).

## Corectarea proprietarului fișierelor

Fișierele încărcate de pe o stație de lucru rămân în proprietatea utilizatorului local. Atribuiți-le utilizatorului universal `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` stabilește un alt proprietar. `--root-owned` atribuie acelui proprietar fișierele deținute de root, cu `--dry-run` pentru previzualizare și `--undo` pentru anulare. [Ghidul de migrare](/ro/docs/migration) arată când se folosește.

## Validarea și aplicarea unui șablon

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` verifică integritatea sistemului de fișiere. `template list` arată șabloanele disponibile.

## Ștergere

```bash
rdc repo delete my-app
```

O aplicație este oprită, iar sistemul ei păstrează discul cel puțin 7 zile. Până atunci poate fi readusă cu datele, secretele și backupurile ei din cloud:

```bash
rdc repo deleted list
rdc repo undelete my-app
```

Un fork este șters imediat, iar datele lui nu pot fi readuse. O persoană poate șterge imediat și o aplicație, cu `--now` la un terminal. Un agent AI nu poate.

Adăugați `--dry-run` pentru previzualizare. Cu `--now`, adăugați `--purge-backups` pentru ca backupurile ei din cloud să fie șterse după [termenul de așteptare pentru ștergeri](/ro/docs/backup-restore-retention#delayed-destruction), implicit 7 zile, în loc să le lăsați să expire.

## Pagini conexe

- [Stocare și dimensionare](/ro/docs/repositories-storage): redimensionare, trim și creștere automată
- [Limite de resurse](/ro/docs/repositories-limits): memorie, CPU, I/O și volum în RAM
- [Secrete](/ro/docs/repositories-secrets): date de autentificare la implementare
- [Migrarea unui depozit](/ro/docs/repositories-migrate): desfășurarea unei mutări și curățare
- [Servicii](/ro/docs/services)
