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
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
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

O aplicație se mută împreună cu forkurile ei. Mai întâi sunt copiate toate, cât timp rulează. Apoi fiecare se oprește, se mută și pornește separat, aplicația prima. Când discul este criptat, iar configurația nu are o parolă pentru el, parola este cerută înainte să se copieze ceva.

Ambele sisteme au nevoie de o versiune Rediacc care cunoaște această mutare. Când unul are o versiune mai veche, nu se copiază nimic, iar comanda numește sistemul de actualizat: `rdc machine setup <machine>`.

## Discul vechi

Vechiul sistem păstrează discul fiecărei aplicații cel puțin 7 zile de la pornirea ei pe noul sistem. Discul rămâne mai mult timp când vechiul sistem este oprit între timp, pentru că se numără doar orele în care funcționează. Nimic nu pornește de pe el. `rdc repo deleted list` îl arată cu termenul lui. Cu `--keep-source` rămâne până când o persoană îl șterge, la un terminal: `rdc repo delete my-app@server-1 --now`.

Pentru a muta aplicația înapoi cu tot ce s-a scris de atunci, folosiți aceeași comandă în sens invers. Acest lucru este posibil imediat. Cât timp discul vechi există, se transferă doar diferențele:

```bash
rdc repo migrate my-app --to server-1
```

Pentru aceasta, discul vechi este doar citit. El își păstrează propriul termen, așa că vechiul sistem are atunci două discuri ale aplicației: cel în uz și cel mai vechi. `rdc repo deleted list` le numește pe amândouă. O persoană la un terminal îl șterge pe cel mai vechi cu `rdc repo delete my-app@server-1 --old-disk`. Până atunci, aplicația nu poate fi ștearsă și nici mutată din nou.

Pentru a prelua discul vechi așa cum este, fără ce s-a scris de atunci, ștergeți mai întâi aplicația de pe noul sistem, astfel încât să nu existe niciodată două copii ale ei care primesc date noi, apoi readuceți discul vechi:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

O aplicație care are forkuri se numește în comanda de ștergere cu tagul ei, aici `my-app:latest@server-2`.

## Când o mutare se întrerupe

Comanda spune unde se află aplicația și fiecare fork: pe vechiul sistem, pe cel nou sau oprit între ele, cu datele complete. Lângă fiecare stă comanda care continuă. În cele mai multe cazuri este din nou aceeași `rdc repo migrate`, care întreabă ambele sisteme și continuă de unde s-a oprit mutarea. `rdc repo status my-app` numește și o mutare încă deschisă, cu ambele căi de urmat: comanda care o finalizează și cea care renunță la ea.

Pentru a renunța la o mutare cât timp aplicația este încă pe vechiul sistem, indicați aceeași destinație cu `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Aplicația rămâne unde este, iar copia care așteaptă pe destinație este ștearsă. Comanda spune și care dintre aplicație și forkurile ei rulează. O mutare care se întrerupe lasă oprit ceea ce era oprit înainte de ea. Imediat după o întrerupere, este posibil ca sistemul să nu fi terminat încă repornirea aplicației: comanda cere atunci să fie repetată peste câteva minute. Când mutarea a ajuns mai departe, renunțarea este refuzată și se indică comanda care finalizează mutarea. `--abandon` funcționează și pentru o aplicație care între timp a fost ștearsă de pe vechiul sistem. Doar o persoană poate renunța la o astfel de mutare, și numai cât timp vechiul sistem dovedește că mai are întregul disc.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Opțiuni

| Opțiune | Descriere |
|---|---|
| `--to <place>` | Sistemul sau clusterul de destinație |
| `--provision <provider>` | Provizionează mai întâi destinația printr-un furnizor de cloud, de exemplu `hetzner` sau `linode` |
| `--checkpoint` | Nu este acceptată în această versiune. Aplicația pornește de pe discul ei |
| `--bwlimit <limit>` | Limita de transfer, de exemplu `12.5M`, `12Mi` sau `100Mbps` |
| `--skip-dns` | Lasă înregistrările DNS neschimbate |
| `--keep-source` | Păstrează discul vechi până când o persoană îl șterge. Fără această opțiune, el dispare după cel puțin 7 zile |
| `--abandon` | Renunță la o mutare care s-a întrerupt, cât timp aplicația este încă pe vechiul sistem |
| `--delta-base <guid>`, `--strategy <strategy>` | Control avansat al deltei de comutare. Consultați [transferul delta](/ro/docs/repo-branching-delta) |

## Push sau migrare

| | `repo push` | `repo migrate` |
|---|---|---|
| Operațiune | Copiere | Mutare |
| Sursa, după operațiune | Neschimbată | Oprită, cu discul păstrat cel puțin 7 zile, sau cu `--keep-source` până când o persoană îl șterge |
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
