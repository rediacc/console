---
title: "Verificarea și repararea backupurilor"
description: "Verificați că instantaneele se restaurează, dovediți că cheia de disc funcționează, reparați fragmentele deteriorate, salvați ce a rămas și citiți alertele de eșec."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.5
language: ro
sourceHash: "c85e91efbd4a61a6"
---

# Verificarea și repararea backupurilor

Un instantaneu încărcat nu este încă un instantaneu despre care știți că poate fi restaurat. Fiecare instantaneu are o stare de verificare, iar verificările de mai jos o schimbă.

| Stare | Stabilită de | Dovedește |
|-------|--------|--------|
| `unverified` | Orice instantaneu nou | Încă nimic |
| `verified` | Verificarea prin sondaj de după o execuție, `--deep` sau o trecere `--store` fără probleme | Ancora sau fragmentele stocate corespund hashurilor lor |
| `proven` | `rdc backup check` sau `--restore-test` | Cheia de disc deschide conținut real |
| `failed` | Orice verificare care a găsit o problemă | Nu vă puteți baza pe el |

Un instantaneu `failed` rămâne eșuat până când trece o verificare care a citit aceleași date. Regulile de păstrare mențin și cel mai nou instantaneu `verified` și cel mai nou instantaneu `proven` din fiecare flux, iar ștergerea oricăruia dintre ele este refuzată.

## Rularea unei verificări

```bash
rdc backup verify my-app --deep
rdc backup verify my-app --store
rdc backup verify my-app --restore-test
rdc backup check my-app
```

- `--deep` recalculează hashul fiecărei celule de pe sistem.
- `--store` cere serverului să recalculeze hashul fiecărui fragment stocat și să indice orice fragment lipsă sau corupt. Sunt incluse depozitul cu forkurile lui și copiile sale de pe alte sisteme, pentru că folosesc în comun fragmente.
- `--restore-test` restaurează din spațiul de backup instantaneul ancorei sub un nume temporar, îl compară și șterge copia. `--restore-to <machine>` execută testul în altă parte când sursa nu are spațiu liber suficient.
- `rdc backup check` ia cel mai nou instantaneu al acestui depozit care provine de pe sistemul lui, îi deschide cu cheia de disc lista de conținut și restaurează un fișier într-un director temporar. Verificați un fork ca `name:tag`. `--path <file>` alege fișierul. Un instantaneu fără listă stocată nu devine `proven`.

Primele trei nu pot fi combinate. Unitățile programate nu dețin nicio cheie de disc, așa că `check` și `--restore-test` se rulează din CLI. Un ritm rezonabil este un `check` în fiecare lună și un `--restore-test` în fiecare trimestru.

## Verificare programată

`rdc backup schedule` adaugă o verificare prin sondaj a unor celule aleatorii după fiecare execuție și un temporizator zilnic care verifică integral un depozit la fiecare execuție, trecând pe rând prin toate. Blocul `verify` al unei strategii permite ajustarea.

## Dovediți restaurarea pe fiecare sistem

Un sistem pe care nu s-a făcut niciodată ciclul complet de backup și restaurare nu are backup.

1. Rulați `rdc backup snapshot my-app`.
2. Confirmați-l cu `rdc backup manifests my-app -o json`.
3. Rulați `rdc backup restore my-app@server-1 -m server-1 --as my-app-drill --at <snapshot-id>`.
4. Comparați copia, apoi rulați `rdc repo delete my-app-drill --yes`.

Depozitul în producție rămâne neatins. Păstrați orice soluție de backup mai veche până când acest test a trecut.

## Reparare și salvare

```bash
rdc backup repair my-app --dry-run
rdc backup repair my-app
rdc backup restore my-app@server-1 -m server-1 --at <snapshot-id> --as my-app-salvage --salvage
```

`repair` cere serverului să recitească fiecare obiect deteriorat, îl șterge numai dacă este în continuare greșit și reîncarcă celula din ancora sistemului. Refuză să ruleze cât timp un backup ocupă depozitul sau un fork înrudit, marchează instantaneele afectate ca `failed` și se încheie cu cod diferit de zero când ancorei îi lipsește un fragment. `--dry-run` nu modifică nimic.

`--salvage` este pentru instantaneele care nu pot fi reparate. Restaurează numai sub un nume nou, scrie celulele defecte ca goluri, le listează pe intervale de octeți și se încheie cu cod diferit de zero și `restored-damaged`. Un gol în antetul de criptare al depozitului face imaginea imposibil de deschis, dar un fișier care nu se află într-o celulă defectă se poate restaura în continuare cu `--path`.

## Cheile listelor de conținut

Listele de conținut ale instantaneelor sunt sigilate pentru o cheie publică pe care CLI-ul o instalează la implementarea programării. `rdc backup toc-key sync my-app --dry-run` o verifică, iar `--replace` înlocuiește una diferită. Un instantaneu fără listă se restaurează totuși integral.

## Alerte de eșec

Un instantaneu sau o verificare care eșuează, ori un flux care nu mai raportează, ajunge la cont într-un singur e-mail rezumat zilnic pe abonament, controlat de preferința pentru starea backupurilor din pagina Preferințe de notificare a portalului. `rdc machine health` afișează o verificare eșuată și se încheie cu cod diferit de zero. Țintele adaugă propriile alerte, consultați [Backupuri de nivel critic](/ro/docs/backup-restore-critical).

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Instantanee de backup](/ro/docs/backup-restore-snapshots)
