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
sourceHash: "a0edcb303573dd26"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# Kopije med stroji

`rdc repo push` in `rdc repo pull` prek SSH kopirata šifriran repozitorij med dvema strojema, ki sta že v konfiguraciji. Pri samem kopiranju ne sodelujeta ne strežnik uporabniških računov ne shramba v oblaku. Oba ukaza potrebujeta veljavno licenco repozitorija, zadošča pa brezplačna licenca ([Kaj potrebuje posamezna operacija](/sl/docs/subscription-licensing-operations)). Za zgodovino po časovnih točkah namesto tega uporabite [posnetke stanja](/sl/docs/backup-restore-snapshots).

Vsak ukaz deluje na enem repozitoriju, podanem s sklicem (`name`, `name:tag` ali `name@machine`). Oblike za vse repozitorije ni.

## Fork na drugem stroju

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

Ukaz naredi začasen fork, ga pošlje na `server-1`, odstrani začasni fork s prvega stroja in zažene kopijo na drugem. Konfiguracija jo zabeleži kot `my-app-server-1:staging`. Brez `--up` se kopija ne zažene.

- Izvirnik teče naprej in ostane nespremenjen.
- Prenesejo se vsi podatki aplikacije, tudi shranjena gesla. Prenesejo se tudi omejitve virov.
- Po prekinitvi znova zaženite isti ukaz. Nadaljuje tam, kjer je ostal.

Če `server-1` nima domene, kopija nima javnega naslova. Dodelite ga tako:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Potiskanje

```bash
rdc repo push my-app --to server-1
```

Slika se kopira z istim GUID, zato je to varnostna kopija ali selitev, ne fork. Za neodvisno kopijo [naredite fork na drugem stroju](#a-fork-on-another-machine). Prvo potiskanje prenese celotno sliko. Poznejša potiskanja brez dodatnih zastavic pošljejo samo spremenjene bloke glede na ohranjeno osnovno sliko. Kopija pristane kot artefakt varnostne kopije, ne kot tekoč repozitorij. V repozitorij ga spremenite z:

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

1. Če je repozitorij priklopljen, ga odklopite. Vlečenje zavrne zamenjavo repozitorija, ki je v uporabi, tudi repozitorija na osnovi mape.
2. Zaženite ukaz za vlečenje. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` in `--strategy` so enake kot pri potiskanju.
3. Podajte `--up` za priklop in uvedbo v istem ukazu ali pozneje zaženite `rdc repo up`.

## Kadar je kopija na cilju morda novejša

Potiskanje ali vlečenje zamenja kopijo na cilju samo takrat, ko je ta kopija zgodnejše stanje tega, kar se pošilja. Vsaka običajna osvežitev je tak primer in poteka brez vprašanj.

| Kopija na cilju | Kaj se zgodi |
|-----------------------------|--------------|
| Je taka, kot jo je tam pustil prejšnji prenos od tukaj | Zamenja se |
| Je bila tam od takrat uporabljena ali pa je bilo na njeno mesto postavljeno nekaj drugega | Prenos je zavrnjen, še preden se kar koli pošlje, tudi z `--force` |
| Nič ne dokazuje, katera je starejša | Umakne se na stran, prenos pa se nadaljuje |

Rezultat prenosa navede kopijo, ki je bila umaknjena na stran, z njeno velikostjo in zadnjim zapisom. Ostane, dokler je oseba ne izbriše. `rdc machine health` poroča o njej in tudi o zavrnjenih prenosih, z izhodno kodo 1, dokler se nekdo ne odloči. Na stroju, ki hrani kopijo, ta ukaz prikaže vsako tako kopijo z ukazi, ki jo vrnejo ali izbrišejo:

```bash
sudo renet repository put-aside --list
```

Prvi prenos po posodobitvi lahko enkrat umakne kopijo na stran, ker prejšnji prenosi niso pustili zapisa. Za vsak repozitorij se hrani ena taka kopija. Ko je dvomljiva še druga, je prenos zavrnjen.

Zagon rezervne kopije (standby) šteje kot njena uporaba, zato je naslednje potiskanje nanjo zavrnjeno. Če želite rezervno kopijo preizkusiti, tam naredite njen fork in zaženite fork.

Zapis se presoja po svojem času. rdc ne opazi zapisa, ki datoteki v repozitoriju na osnovi mape vrne natanko njen stari čas, kar lahko naredi `rsync --inplace -t` ali vsebnik VeraCrypt.

Vlečenje prostega prostora ne preveri vnaprej. Na stroju, ki vleče, potrebuje do toliko prostora, kolikor je velik repozitorij. Če se disk napolni, vlečenje ne uspe, preneseno se odstrani, tamkajšnja kopija pa ostane, kakršna je bila.

O tem odloča rdc, ki zažene prenos, zato vsak računalnik in vsako opravilo, ki potiska, potrebuje trenutno različico rdc.

## Poglejte, kaj je pustilo potiskanje

```bash
rdc repo list --machine server-1
```

Kopija se prikaže pod svojim imenom. Druga vrstica s surovim GUID je ohranjena osnova, zaradi katere je naslednje potiskanje inkrementalno. `rdc backup list --machine <machine>` bere samo mapi `hot/` in `cold/` načrtovanih zagonov, zato potisnjene kopije ne prikaže.

## Selitev

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Selitev prenaša v dveh fazah: množično kopiranje, medtem ko repozitorij teče, in kratka ustavitev za razlike. Repozitorij premakne: na starem stroju potem nič več ne teče. Njegov disk se tam hrani vsaj 7 dni, z `--keep-source` pa, dokler ga oseba ne izbriše. Glejte [stari disk](/sl/docs/repositories-migrate#the-old-disk). Potiskanje vira ne spremeni.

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
