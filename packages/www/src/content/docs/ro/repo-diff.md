---
title: "rdc repo diff"
description: "Arată diferențele la nivel de fișier, în stil git, dintre două depozite legate prin fork, fără să montați sau să parcurgeți manual ambii arbori."
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: ro
sourceHash: "32fe1604fed68367"
---

# rdc repo diff

`rdc repo diff` listează fișierele care s-au schimbat între două depozite înrudite: un fork și părintele lui, sau oricare două depozite create prin fork dintr-un strămoș comun. Comanda doar citește. Rulează pe sistem, iar costul ei depinde de cantitatea de date modificate, nu de dimensiunea depozitului, deci un depozit de 1 GB și unul de 100 GB cu aceleași modificări durează la fel.

## Când se folosește

- Vedeți ce fișiere a atins un agent AI într-un fork al producției, înainte de a integra modificarea înapoi.
- După o restaurare, confirmați că a revenit setul de fișiere așteptat și că nimic altceva nu s-a schimbat.
- Inspectați divergența adunată într-un fork cu viață lungă.

Ambele părți trebuie să provină prin fork dintr-un strămoș comun, deci depozitele fără legătură nu pot fi comparate.

## Rularea unui diff

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

Referința pozițională este ținta (partea nouă). `--base` este partea veche și este implicit părintele înregistrat în configurația locală.

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` înseamnă adăugat, `M` modificat, `D` șters și `R` redenumit.

## Opțiuni

| Opțiune | Descriere |
|---|---|
| `--base <ref>` | Depozitul cu care se compară |
| `--name-only` | O cale pe fiecare rând, fără litera de stare |
| `--stat` | Modificarea în octeți și blocuri pentru fiecare fișier, cu un total |
| `--content [path]` | Diff unificat al unui singur fișier text. Fișierele binare raportează `Binary files differ` |
| `--fast` | Omite confirmarea conținutului. Mai rapid, dar un fișier poate fi raportat ca modificat deși nu este |
| `-o json` | Ieșire structurată pentru scripturi și agenți |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## Ieșirea JSON

Rezultatul se află în `data` din plicul standard ([referința ieșirii JSON](/ro/docs/ai-agents-json-output)): contoarele `added`, `modified`, `deleted` și `renamed`, `total_bytes_changed` și un tablou `entries`. Progresul merge la stderr, deci stdout rămâne curat pentru `jq`.

| Câmp de intrare | Descriere |
|---|---|
| `status` | `A`, `M`, `D` sau `R` |
| `path`, `old_path` | Calea pe partea țintă. `old_path` apare la redenumiri |
| `type` | `file`, `dir`, `symlink` sau `other` |
| `old_size`, `size` | Dimensiunea în octeți pe fiecare parte |
| `bytes_changed`, `blocks_changed` | Cantitatea de date modificate, rotunjită în sus la blocuri întregi |
| `content_changed` | Arată dacă s-a schimbat conținutul, nu doar metadatele |
| `mode_changed`, `uid_changed`, `gid_changed` | Modificări de metadate, cu valoarea veche și cea nouă alături când sunt adevărate |
| `old_target`, `new_target` | Țintele legăturilor simbolice, pentru legăturile modificate |

## Limitări

- O redenumire este detectată numai când același fișier își păstrează identitatea. Ștergerea și recrearea apar ca o ștergere plus o adăugare.
- `--content` tratează numai fișiere text.
- Un sistem de fișiere foarte fragmentat prelungește execuția chiar dacă s-au schimbat puțini octeți.

## Pagini conexe

- [Ramificare în stil Git](/ro/docs/repo-branching)
- [Depozite](/ro/docs/repositories)
- [Git diff pentru imagini de disc criptate](/ro/blog/git-diff-for-encrypted-disk-images)
