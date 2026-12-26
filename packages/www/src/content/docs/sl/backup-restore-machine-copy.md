---
title: "Kopije med stroji"
description: "Potisnite repozitorij na drug stroj, ga povlecite nazaj, izpišite, kaj je potiskanje pustilo, in preselite repozitorij med stroji."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: sl
sourceHash: "5dd0a8dd9f858783"
---

# Kopije med stroji

`rdc repo push` in `rdc repo pull` prek SSH kopirata šifriran repozitorij med dvema strojema, ki sta že v konfiguraciji. Pri samem kopiranju ne sodelujeta ne strežnik uporabniških računov ne shramba v oblaku. Oba ukaza potrebujeta veljavno licenco repozitorija, zadošča pa brezplačna licenca ([Kaj potrebuje posamezna operacija](/sl/docs/subscription-licensing-operations)). Za zgodovino po časovnih točkah namesto tega uporabite [posnetke stanja](/sl/docs/backup-restore-snapshots).

Vsak ukaz deluje na enem repozitoriju, podanem s sklicem (`name`, `name:tag` ali `name@machine`). Oblike za vse repozitorije ni.

## Potiskanje

```bash
rdc repo push my-app --to server-1
```

Slika se kopira z istim GUID, zato je to varnostna kopija ali selitev, ne fork. Za neodvisno kopijo najprej zaženite `rdc repo fork` in potisnite fork. Prvo potiskanje prenese celotno sliko. Poznejša potiskanja brez dodatnih zastavic pošljejo samo spremenjene bloke glede na ohranjeno osnovno sliko. Kopija pristane kot artefakt varnostne kopije, ne kot tekoč repozitorij. V repozitorij ga spremenite z:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Možnost | Učinek |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Cilj. Ime shrambe je zavrnjeno |
| `--provision <provider>` | Če cilj manjka, ga ustvari prek ponudnika oblaka |
| `--checkpoint` | V tej različici ni sprejeta. Aplikacija se zažene s svojega diska |
| `--force` | Prepiše obstoječo varnostno kopijo |
| `--bwlimit <limit>` | Omejitev prenosa, na primer `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Izrecna izbira osnovne slike ali strategije za razlike blokov |

## Vlečenje

```bash
rdc repo pull my-app --from server-1 --up
```

1. Če je repozitorij priklopljen, ga odklopite. Ukaz za vlečenje zavrne prepis priklopljenega repozitorija, razen repozitorijev, ki temeljijo na mapi.
2. Zaženite ukaz za vlečenje. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` in `--strategy` so enake kot pri potiskanju.
3. Podajte `--up` za priklop in uvedbo v istem ukazu ali pozneje zaženite `rdc repo up`.

## Poglejte, kaj je pustilo potiskanje

```bash
rdc repo list --machine server-1
```

Kopija se prikaže pod svojim imenom. Druga vrstica s surovim GUID je ohranjena osnova, zaradi katere je naslednje potiskanje inkrementalno. `rdc backup list --machine <machine>` bere samo mapi `hot/` in `cold/` načrtovanih zagonov, zato potisnjene kopije ne prikaže.

## Selitev

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Selitev prenaša v dveh fazah: množično kopiranje, medtem ko repozitorij teče, in kratka ustavitev za razlike. Repozitorij premakne, zato se izvorne slike potem izbrišejo. Če jih želite ohraniti, podajte `--keep-source`. Potiskanje vira ne spremeni.

| Možnost | Učinek |
|--------|--------|
| `--provision <provider>` | Ustvari cilj prek ponudnika, kot je `hetzner` ali `linode` |
| `--checkpoint` | V tej različici ni sprejeta. Aplikacija se zažene s svojega diska |
| `--skip-dns` | Preskoči posodobitev zapisov DNS |
| `--bwlimit`, `--delta-base`, `--strategy` | Kot pri potiskanju |

## Povezane strani

- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Prenos varnostnih kopij](/sl/docs/backup-download)
- [Repozitoriji](/sl/docs/repositories)
