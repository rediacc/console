---
title: "Prenos varnostnih kopij"
description: "Kopirajte šifrirano sliko repozitorija v lokalno mapo ali na zunanji disk, hranite po eno datoteko za vsak posnetek stanja ali jo brez stroja sestavite iz shrambe varnostnih kopij."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: sl
sourceHash: "081d4435f059ca03"
---

# Prenos varnostnih kopij

`rdc backup download` shrani kopijo šifrirane slike repozitorija v lokalno mapo ali na zunanji disk. Kopija je enako šifrirano besedilo, kot je na stroju, ključ diska, ki jo odpre, pa ostane v konfiguraciji. Zato ga varno hranite z vpisom v [shrambo konfiguracij](/sl/docs/config-storage). Brez ključa diska slike ni mogoče odpreti.

## Prenos s stroja

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Priklopite disk. `--to` mora biti obstoječa mapa, v katero je mogoče pisati, in se nikoli ne ustvari.
2. Zaženite ukaz. Vsak zagon začasno naredi posnetek stanja repozitorija, z rsync pošlje razlike in primerja sha256 s posnetkom na stroju.
3. Sliko najdete na `<machine>/<name>.<tag>.<time>.img`, poleg nje pa datoteko `.state.json`.

Vsak zagon zapiše svojo datoteko, zato prejšnje kopije ostanejo. Če želite prihraniti prenos in prostor, dodajte `--update`: zagon takrat z razliko rsync spremeni najnovejšo prejšnjo kopijo v nov posnetek, na cilju pa zadošča prostor za eno kopijo, ne za dve. Starejše kopije potem ni več, izpis pa navede oba posnetka. `--update <file>` izbere drugo kopijo. Prosti prostor se preveri vnaprej.

Uporabne zastavice: `--all -m <machine>` kopira vse glavne repozitorije na stroju (`--include-forks` doda forke), `--bwlimit <rate>` omeji pasovno širino (`100Mbps`, `12.5M`), `--checkpoint` najprej zamrzne repozitorij, `--retries <n>` določi število ponovnih poskusov po napaki omrežja (privzeto 3), `--skip-verify` preskoči primerjavo sha256, `--skip-space-check` pa ob morebitnem pomanjkanju prostora samo opozori, namesto da bi zavrnil.

### Prekinjeni zagoni

Datoteka stanja beleži `status`, ki ostane `incomplete` (neuporabno), dokler zagon ni preverjen. Po prekinitvi znova zaženite isti ukaz. Pošljejo se samo razlike, ukaz pa se konča s kodo 0, ko je stanje `complete`.

### Zahteve in diski

Prenos potrebuje lokalno rsync 3.1.3 ali novejši, rezervne poti prek SFTP ni. V sistemu macOS zaženite `brew install rsync`, ker vgrajeni openrsync tega ne zmore. V sistemu Windows namestite MSYS2 z rsync ali uporabite namizno aplikacijo. FAT32 ne more shraniti datoteke, večje od 4 GiB, zato se zagon zavrne. exFAT brez podpore za redke datoteke shrani celotno navidezno velikost.

## Prenos iz shrambe varnostnih kopij

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` sestavi sliko iz shrambe kosov, brez sodelovanja stroja. Sprejme natanko eno ime repozitorija in nobene od zgornjih zastavic za prenos s stroja, ker prenos iz shrambe preveri vsak kos in se sam nadaljuje.

- **Žeton.** `REDIACC_TOKEN` potrebuje obsega `backup:read` in `backup:restore`. Prijava CLI nikoli nima obsega `backup:restore`, zato kot lastnik ali skrbnik organizacije ustvarite žeton na strani Žetoni API v portalu, za ekipo.
- **Posnetek stanja.** Prenese se najnovejši posnetek imenovanega repozitorija. Fork ima svoje posnetke stanja, zato ga navedite kot `name:tag`. `--at <time|snapshot>` izbere drugega, `--from <storeId>` pa bere iz ene poimenovane [shrambe](/sl/docs/backup-destinations).
- **Skript.** Kadar varnostne kopije repozitorija prihajajo z dveh strojev in `rdc` ne more ugotoviti, kateri stroj je mišljen, je skript zavrnjen. Stroj navedite enkrat, kot `mail@<machine>`, in isti ukaz bo deloval vsako noč. Za stroj, ki ga ni v konfiguraciji, sporočilo o zavrnitvi izpiše kodo, ki jo uporabite namesto njegovega imena.
- **Nadaljevanje.** Prekinjeni prenos ohrani delno kopijo, isti ukaz pa ga nadaljuje.

Slika se zapiše v `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` je čas posnetka v UTC in kratek ID, zato ima vsak posnetek svojo datoteko in en prenos nikoli ne spremeni drugega. Zunaj sistema Linux slika ostane šifrirana in je lokalno ni mogoče odpreti, zato jo z `rdc backup upload` pošljite na stroj s sistemom Linux.

Če želite prihraniti prenos in prostor, `--update <file>` spremeni starejšo sliko v isti mapi v preneseni posnetek. Starejše slike potem ni več, izpis pa navede oba posnetka.

## Nalaganje kopije nazaj

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` pošlje preneseno sliko na stroj in jo registrira kot nov repozitorij. Prenos se po prekinitvi nadaljuje, stroj pa pred umestitvijo preveri sha256 in potrdi, da je slika veljaven šifriran repozitorij. Ključ diska da datoteka stanja poleg slike. Če se datoteka izgubi, z `--from-repo <name>` navedite repozitorij, ki ga ima. Druge zastavice: `--as <name>` poimenuje repozitorij, `--datastore <name>` izbere shrambo podatkov, `--up` ga zažene, `--bwlimit` in `--retries` delujeta kot pri prenosu, `--skip-verify` pa preskoči primerjavo sha256.

Naložena slika so strankini lastni podatki, ki se vračajo. Njena prva licenca nikoli ne čaka na število strojev, tudi če se repozitorij zažene nekaj dni pozneje ali z drugega računalnika z isto konfiguracijo. Če uporabniški račun ne pozna repozitorija, iz katerega je bila slika kopirana, se licenca šteje kot novo delo in `rdc` to pove pred prenosom. Starejši `rdc`, ki spremeni konfiguracijo pred to prvo licenco, izgubi podatek o izvoru in licenca se nato šteje kot novo delo: najprej posodobite vsak `rdc`, ki uporablja to konfiguracijo.

## Zastareli posnetki prenosa

Prenos, ki je bil nasilno prekinjen, lahko pusti za seboj svoj posnetek stanja. Odstrani ga `rdc machine prune <machine>` (`--dry-run` ga najprej izpiše).

## Povezane strani

- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Kopije med stroji](/sl/docs/backup-restore-machine-copy)
- [Čiščenje](/sl/docs/pruning)
