---
title: Hitri pregled ukazov za varnostne kopije
description: "Hitri priročnik za ukaze rdc za varnostno kopiranje, obnovitev, hrambo, urnike in selitev."
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: sl
sourceHash: "5b16280c66b92352"
---

# Hitri pregled ukazov za varnostne kopije

Ukazi za posnetke stanja, obnovitve, hrambo, urnike in premikanje repozitorijev med stroji. Posnetki stanja gredo v shrambo kosov, ki potrebuje strežnik uporabniških računov in licenciran repozitorij. Za vse možnosti kateri koli ukaz zaženite z `--help`. Splošni ukazi so v [hitrem pregledu ukazov RDC CLI](/sl/docs/rdc-cheat-sheet).

## Posnetki stanja in obnovitev

| Ukaz | Opis |
|---------|-------------|
| `rdc backup snapshot <repo>` | Naloži posnetek stanja: najprej celoten popis, nato spremenjene podatke |
| `rdc backup snapshot <repo> --dry-run` | Sporoči, kaj bi se naložilo |
| `rdc backup manifests <repo> -o json` | Izpiše shranjene posnetke stanja z njihovim repozitorijem in strojem |
| `rdc backup browse <repo>` | Izpiše datoteke v repozitoriju |
| `rdc backup verify <repo>` | Preveri varnostno kopijo v primerjavi s shrambo kosov |
| `rdc backup usage` | Shranjeni bajti glede na kvoto |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | Obnovi posnetek stanja pod novim imenom in ga zažene |
| `rdc backup snapshots delete <repo> <snapshot-id>` | Izbriše en posnetek stanja; naslednje čiščenje neuporabljenih podatkov sprosti njegove podatke |

## Hramba

| Ukaz | Opis |
|---------|-------------|
| `rdc backup retention <repo>` | Pokaže pravila hrambe, ki se uveljavljajo za linijo repozitorija |
| `rdc backup retention preview <repo>` | Pokaže, kaj bi izbrisalo naslednje čiščenje |
| `rdc backup retention set <repo> --keep-daily 7` | Določi pravilo; `--stream <id>` ga omeji na en tok |
| `rdc backup retention clear <repo>` | Odstrani pravilo, zato se ohrani vsak posnetek stanja |

## Strategije in urniki

Strategija povezuje cilj, urnik in način. `backup schedule` povezane strategije uvede na stroj kot časovnike.

| Ukaz | Opis |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | Ustvari ali posodobi strategijo |
| `rdc backup strategy list`, `show <name>`, `remove <name>` | Pregleda ali izbriše strategije |
| `rdc backup schedule -m <machine>` | Uvede strategije; `--dry-run` pokaže predogled časovnikov |
| `rdc backup run [<name>] -m <machine>` | Takoj zažene strategije |
| `rdc backup status [<name>] -m <machine>` | Stanje časovnikov, zadnji rezultati in repozitoriji, katerih varnostno kopiranje se je ustavilo |
| `rdc backup cancel [<name>] -m <machine>` | Prekliče tekoča varnostna kopiranja |

## Premikanje repozitorijev med stroji

| Ukaz | Opis |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | Kopira na drug stroj kot artefakt varnostne kopije |
| `rdc repo pull <repo>@<machine> --from <machine>` | Prevzame z drugega stroja; `--up` ga zažene |
| `rdc repo migrate <repo> --to <machine>` | Premakne repozitorij in posodobi DNS |
| `--checkpoint` | V tej različici ni sprejeta. Aplikacija se zažene s svojega diska |
| `--provision <provider>` | Ustvari cilj pri ponudniku oblaka |
| `--bwlimit <limit>` | Omeji pasovno širino prenosa, na primer `10M` |
| `--skip-dns` | Pri migrate: pusti DNS nespremenjen |

Potisnjena kopija je artefakt varnostne kopije. Zaženite jo z `rdc backup restore`.

## Povezane strani

- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Cilji varnostnih kopij](/sl/docs/backup-destinations)
- [Hitri pregled ukazov RDC CLI](/sl/docs/rdc-cheat-sheet)
