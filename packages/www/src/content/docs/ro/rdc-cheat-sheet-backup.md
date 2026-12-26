---
title: Fișă rapidă pentru backup
description: "Referință rapidă pentru comenzile rdc de backup, restaurare, păstrare, programare și migrare."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: ro
sourceHash: "5b16280c66b92352"
---

# Fișă rapidă pentru backup

Comenzi pentru instantanee, restaurări, păstrare, programări și mutarea depozitelor între sisteme. Instantaneele ajung în spațiul de fragmente (chunk store), care are nevoie de un server de conturi și de un depozit licențiat. Rulați orice comandă cu `--help` pentru toate opțiunile. Comenzile generale se află în [Fișa rapidă RDC CLI](/ro/docs/rdc-cheat-sheet).

## Instantanee și restaurare

| Comandă | Descriere |
|---------|-------------|
| `rdc backup snapshot <repo>` | Încarcă un instantaneu: mai întâi inventarul complet, apoi datele modificate |
| `rdc backup snapshot <repo> --dry-run` | Arată ce s-ar încărca |
| `rdc backup manifests <repo> -o json` | Listează instantaneele stocate, cu depozitul și sistemul lor |
| `rdc backup browse <repo>` | Listează fișierele dintr-un depozit |
| `rdc backup verify <repo>` | Verifică backupul pe baza datelor din spațiul de fragmente |
| `rdc backup usage` | Octeții stocați față de cotă |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Restaurează un instantaneu sub un nume nou și îl pornește |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Șterge un instantaneu; următoarea colectare a datelor nefolosite îi eliberează spațiul |

## Păstrare

| Comandă | Descriere |
|---------|-------------|
| `rdc backup retention <repo>` | Arată politica aplicată unui depozit și forkurilor lui |
| `rdc backup retention preview <repo>` | Arată ce ar șterge următoarea curățare |
| `rdc backup retention set <repo> --keep-daily 7` | Declară o politică; `--stream <id>` o limitează la un singur flux |
| `rdc backup retention clear <repo>` | Elimină politica, astfel că toate instantaneele se păstrează |

## Strategii și programări

O strategie leagă o destinație, o programare și un mod. `backup schedule` implementează pe un sistem strategiile legate, sub formă de temporizatoare.

| Comandă | Descriere |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Creează sau actualizează o strategie |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Inspectează sau șterge strategii |
| `rdc backup schedule -m <machine>` | Implementează strategiile; `--dry-run` previzualizează temporizatoarele |
| `rdc backup run [<name>] -m <machine>` | Rulează strategiile acum |
| `rdc backup status [<name>] -m <machine>` | Starea temporizatoarelor, rezultatele recente și depozitele al căror backup s-a oprit |
| `rdc backup cancel [<name>] -m <machine>` | Anulează backupurile în curs |

## Mutarea depozitelor între sisteme

| Comandă | Descriere |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Copiază pe alt sistem ca artefact de backup |
| `rdc repo pull <repo>@<machine> --from <machine>` | Preia de pe alt sistem; `--up` îl pornește |
| `rdc repo migrate <repo> --to <machine>` | Mută un depozit și actualizează DNS |
| `--checkpoint` | Nu este acceptată în această versiune. Aplicația pornește de pe discul ei |
| `--provision <provider>` | Creează destinația la un furnizor de cloud |
| `--bwlimit <limit>` | Limitează lățimea de bandă a transferului, de exemplu `10M` |
| `--skip-dns` | La migrate: lasă DNS neschimbat |

O copie trimisă prin push este un artefact de backup. Porniți-o cu `rdc backup restore`.

## Pagini conexe

- [Backup și restaurare](/ro/docs/backup-restore)
- [Destinații de backup](/ro/docs/backup-destinations)
- [Fișa rapidă RDC CLI](/ro/docs/rdc-cheat-sheet)
