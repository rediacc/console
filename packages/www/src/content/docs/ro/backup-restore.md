---
title: "Backup și restaurare"
description: "Salvați instantanee ale depozitelor criptate într-un spațiu de fragmente, unde se încarcă doar celulele modificate și fiecare instantaneu se restaurează direct, sau păstrați o copie pe alt sistem."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: ro
sourceHash: "0d2da61a5cca09fd"
---

# Backup și restaurare

Rediacc face backup depozitelor criptate și le restaurează pe același sistem sau pe altul. Ce părăsește sistemul este text cifrat, iar pentru restaurare este necesară cheia de disc a depozitului, păstrată în configurație.

Există două căi independente. Un depozit cu backup pe o cale nu are backup și pe cealaltă.

| Cale | Comandă | Utilizare |
|------|---------|-----|
| Instantanee în spațiul de fragmente | `rdc backup snapshot` | Istoric în care vă puteți întoarce. Calea principală |
| O copie pe alt sistem | `rdc repo push`, `rdc repo pull` | Starea curentă, pe hardware aflat sub control direct. Fără cont de cloud |

## Crearea unui instantaneu

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Prima execuție încarcă toate celulele scrise. Execuțiile următoare încarcă doar celulele pe care spațiul nu le are deja, iar fiecare instantaneu se restaurează direct, fără un lanț de incremente. Instantaneele necesită un server de conturi la care sistemul să poată ajunge și un depozit licențiat; fără acestea comanda este refuzată, inclusiv cu `--dry-run`. Consultați [Instantanee](/ro/docs/backup-restore-snapshots).

## Restaurare

`rdc backup restore` transformă un backup într-un depozit activ. Este aceeași comandă pentru spațiul de fragmente și pentru o copie lăsată de un push pe un sistem.

**Prima regulă a recuperării:** Nu lucrați niciodată pe singura copie a unui client. Faceți mai întâi o copie și restaurați într-un loc nou.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Listați id-urile complete ale instantaneelor cu `rdc backup manifests my-app -o json`; tabelul arată o formă scurtă. Lista conține și instantaneele forkurilor depozitului și pe cele de pe sistemele pe care acesta s-a aflat înainte, fiecare cu depozitul și sistemul său.
2. Alegeți momentul cu `--at`, care primește un id de instantaneu sau o oră în format RFC 3339. O oră duce la cel mai nou instantaneu al acestui depozit de pe acest sistem de la acel moment sau dinaintea lui, iar o oră fără niciun instantaneu anterior este refuzată. Înainte de a citi ceva, restaurarea spune din ce depozit, de pe ce sistem și din ce moment este instantaneul. Dacă instantaneul este al altui depozit, de exemplu al unui fork, întreabă mai întâi, iar fără terminal se oprește.
3. Dați un nume rezultatului cu `--as`. O restaurare sub un nume nou nu suprascrie nimic, iar un nume care există deja este refuzat.
4. Adăugați `--up` pentru a implementa depozitul după transfer.

Înainte de a plasa ceva, restaurarea deschide de probă imaginea asamblată, cu cheia de disc din configurație. Dacă eșuează, nu se plasează nimic, iar descărcarea rămâne pregătită pentru o nouă încercare. `--allow-unopenable` plasează o imagine dinainte de schimbarea cheii de disc.

Secretele stocate în Rediacc nu revin odată cu restaurarea: omiteți `--up`, setați-le din nou cu `rdc repo secret set <repo> --key <KEY> --value - --current ""`, apoi porniți depozitul cu `rdc repo up <repo>`. Consultați [Secretele depozitului](/ro/docs/repositories-secrets).

| Opțiune | Efect |
|------|--------|
| `--from <storeId>` | Citește numai spațiul indicat, fără a trece la altul. Consultați [Destinații de backup](/ro/docs/backup-destinations) |
| `--any-stream` | Cu `--at`, listează și backupurile forkurilor și ale altor sisteme și întreabă pe care să îl folosească. Fără terminal, comanda se oprește cu lista, iar cu un id de instantaneu opțiunea confirmă că este vizat alt depozit |
| `--path <file-or-dir>` | Restaurează doar acea cale, cu `--at` |
| `--to <dir>` | Cu `--path`, unde să o plaseze |
| `--no-seed` | Preia fiecare fragment din spațiu, ceea ce dovedește că spațiul poate fi citit |
| `--salvage` | Continuă peste fragmentele pierdute, cu `--as`. Consultați [Verificare și reparare](/ro/docs/backup-restore-verify) |

[Stocarea configurațiilor](/ro/docs/config-storage) readuce cheia de disc pe un sistem nou.

Un backup se deschide numai cu cheia de disc a depozitului său, iar contul nu o are niciodată în formă lizibilă. Cheia de disc se află în configurația stației de lucru care a creat depozitul.

- **Cu stocarea configurațiilor.** Rulați `rdc auth login`, apoi `rdc vault enable`, adăugați sistemul nou și restaurați. O cheie de deblocare sau codul de recuperare deschide spațiul de configurații.
- **Fără ea.** Copiați fișierul de configurație al vechii stații de lucru, sau un backup al acelui fișier, în directorul de configurații și indicați-l cu `--config <name>`. Când nu mai există nicio copie, nimeni nu poate deschide backupurile. `rdc vault enable` previne acest lucru, dacă a fost rulată înainte de pierdere.

## Păstrare

Serverul elimină instantaneele conform unei politici de păstrare pentru fiecare linie de depozit. Declarați una cu `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Regulile, previzualizările și ștergerea amânată sunt descrise la [Păstrare și stocare](/ro/docs/backup-restore-retention).

## Stocare de backup găzduită

Pagina Stocare din portal, la `/account/backup-storage`, arată utilizarea backupului găzduit față de limita planului și depozitele care îl folosesc. Un sistem cu licență Free nu are backup găzduit. Peste limită, backupurile existente se păstrează, iar încărcările noi sunt blocate până când utilizarea scade sau treceți la un plan superior.

## În această secțiune

- [Instantanee](/ro/docs/backup-restore-snapshots): cum funcționează, cost și limite.
- [Instantanee la rece](/ro/docs/backup-restore-cold): execuții consistente la nivelul aplicației.
- [Copii între sisteme](/ro/docs/backup-restore-machine-copy): push, pull și migrare.
- [Păstrare și stocare](/ro/docs/backup-restore-retention): politică, ștergere amânată, utilizare.
- [Verificare și reparare](/ro/docs/backup-restore-verify): trepte de verificare, verificarea cheii de disc, salvare de date.
- [Backupuri de nivel critic](/ro/docs/backup-restore-critical): ținte, hook-uri, dimensiunea celulei.
- [Backupuri programate](/ro/docs/backup-restore-schedules): strategii și temporizatoare.

## Pagini conexe

- [Destinații de backup](/ro/docs/backup-destinations)
- [Descărcarea backupului](/ro/docs/backup-download)
- [Curățare](/ro/docs/pruning)
