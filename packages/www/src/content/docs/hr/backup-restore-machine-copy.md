---
title: "Kopije između strojeva"
description: "Pošaljite repozitorij na drugi stroj, povucite ga natrag, pogledajte što je push ostavio i premjestite repozitorij s jednog stroja na drugi."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: hr
sourceHash: "5dd0a8dd9f858783"
---

# Kopije između strojeva

`rdc repo push` i `rdc repo pull` kopiraju šifrirani repozitorij preko SSH-a između dva stroja koja su već u konfiguraciji. U samo kopiranje nisu uključeni ni poslužitelj korisničkih računa ni pohrana u oblaku. Obje naredbe zahtijevaju valjanu licencu repozitorija, a dovoljna je besplatna licenca ([Što je potrebno za svaku operaciju](/hr/docs/subscription-licensing-operations)). Za povijest stanja u određenim trenucima upotrijebite [snimke stanja](/hr/docs/backup-restore-snapshots).

Svaka naredba djeluje na jedan repozitorij, naveden referencom (`name`, `name:tag` ili `name@machine`). Ne postoji oblik za sve repozitorije.

## Push

```bash
rdc repo push my-app --to server-1
```

Slika se kopira s istim GUID-om, pa je to sigurnosna kopija ili premještanje, a ne fork. Za neovisnu kopiju najprije pokrenite `rdc repo fork` pa pošaljite fork. Prvi push prenosi cijelu sliku. Kasniji pushevi šalju samo promijenjene blokove u odnosu na zadržanu osnovnu sliku, bez ikakvih zastavica. Kopija na odredište stiže kao artefakt sigurnosne kopije, a ne kao pokrenuti repozitorij. U repozitorij je pretvorite ovako:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Opcija | Učinak |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Odredište. Naziv pohrane se odbija |
| `--provision <provider>` | Stvara odredište kod pružatelja usluga u oblaku ako ne postoji |
| `--checkpoint` | U ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska |
| `--force` | Prepisuje postojeću sigurnosnu kopiju |
| `--bwlimit <limit>` | Ograničenje prijenosa, primjerice `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Izričit odabir osnovne slike ili strategije prijenosa promijenjenih blokova |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Ako je repozitorij montiran, daemontirajte ga. Pull odbija prepisati montiran repozitorij, osim repozitorija temeljenih na direktoriju.
2. Pokrenite pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` i `--strategy` isti su kao kod pusha.
3. Dodajte `--up` da istom naredbom montirate i postavite repozitorij ili nakon toga pokrenite `rdc repo up`.

## Pogledajte što je push ostavio

```bash
rdc repo list --machine server-1
```

Kopija se pojavljuje pod vlastitim nazivom. Drugi redak, samo s GUID-om, zadržana je osnovna slika, zahvaljujući kojoj sljedeći push šalje samo promjene. `rdc backup list --machine <machine>` čita samo mape `hot/` i `cold/` zakazanih izvođenja, pa ne prikazuje kopiju poslanu pushem.

## Premještanje

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Premještanje prenosi podatke u dvije faze: glavnina se kopira dok repozitorij radi, a zatim se on nakratko zaustavlja radi prijenosa razlika. Repozitorij se premješta, pa se izvorne slike nakon toga brišu. Dodajte `--keep-source` kako biste ih zadržali. Push ne dira izvor.

| Opcija | Učinak |
|--------|--------|
| `--provision <provider>` | Stvara odredište kod pružatelja usluga kao što je `hetzner` ili `linode` |
| `--checkpoint` | U ovoj se verziji ne prihvaća. Aplikacija se pokreće sa svojeg diska |
| `--skip-dns` | Preskače ažuriranje DNS zapisa |
| `--bwlimit`, `--delta-base`, `--strategy` | Kao kod pusha |

## Povezano

- [Sigurnosno kopiranje i obnova](/hr/docs/backup-restore)
- [Preuzimanje sigurnosne kopije](/hr/docs/backup-download)
- [Repozitoriji](/hr/docs/repositories)
