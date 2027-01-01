---
title: "Posnetki stanja za varnostne kopije"
description: "Kako delujejo posnetki stanja v shrambi kosov, koliko porabijo kvote in česa ne obljubljajo."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: sl
sourceHash: "0d7c86a79b40bf93"
---

# Posnetki stanja za varnostne kopije

Posnetek stanja je popolna šifrirana kopija repozitorija v določenem trenutku. Podatki, ki jih shramba varnostnih kopij že ima, se nikoli ne naložijo dvakrat. Spodnje lastnosti izhajajo iz tega.

## Lastnosti

- **Stanejo samo spremembe.** Prvi zagon naloži vse zapisane podatke. Poznejši zagoni naložijo samo podatke, ki so se spremenili in jih shramba še nima.
- **Enaki podatki se shranijo enkrat.** Posnetki stanja si delijo nespremenjene podatke, prav tako repozitorij in njegovi [forki](/sl/docs/tutorial-forking).
- **Obnovitve se s starostjo ne upočasnijo.** Vsak posnetek stanja se obnovi neposredno, brez ponavljanja verige prirastkov. Prostor, ki ni bil nikoli zapisan, ostane prazen, zato obnovitev zasede le toliko diska, kolikor ga potrebujejo podatki.
- **Vsak posnetek stanja stoji samostojno.** Ni treba hraniti popolne varnostne kopije in noben pokvarjen prirastek ne razveljavi poznejših.
- **Preverjanje preveri vsak shranjeni kos glede na njegovo kontrolno vsoto.** Glejte [Preverjanje in popravilo](/sl/docs/backup-restore-verify).
- **Prekinjen zagon se nadaljuje.** Podatki, ki so že prispeli, se ne pošljejo znova.

## Ukazi

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| Možnost | Učinek |
|--------|--------|
| `--dry-run` | Samo načrt. Še vedno potrebuje licenco in strežnik uporabniških računov |
| `--cold` | Med zamrznitvijo ustavi vsebnike. Glejte [Hladni posnetki stanja](/sl/docs/backup-restore-cold). Ni združljiva z `--dry-run` |
| `--reseed` | Prezre lokalno sidro in naloži celoten popis. Kvoto obračuna znova |
| `--accept-identity-change` | Po spremembi šifrirne identitete repozitorija ali po skrčitvi repozitorija vzame sliko kot novo izhodišče. Načrtovani zagon te možnosti nikoli ne uporabi |
| `--bwlimit <rate>` | Omejitev hitrosti nalaganja, privzeto neomejena |
| `--read-bwlimit <rate>` | Omejitev hitrosti branja slike z diska (privzeto `50M`, `0` = neomejeno) |
| `--parallelism <n>` | Število hkrati naloženih kosov (privzeto 4) |
| `--hash-parallelism <n>` | Število procesov za izračun zgoščenih vrednosti (privzeto 1, `0` = po eden na procesor, največ 16) |
| `--cpu-limit <percent>` | Zgornja meja porabe procesorja, 1-100 (privzeto 50) |

## Strošek

Kvota šteje fizične edinstvene shranjene bajte po odstranitvi podvojenih podatkov, zato trideset posnetkov stanja repozitorija, ki se počasi spreminja, stane skoraj toliko kot en sam. `rdc backup usage` pokaže shranjene bajte v primerjavi s kvoto. Kvote po paketih so na [strani s cenami](/sl/pricing). Stroj z brezplačno licenco nima gostovane varnostne kopije in ukazi za varnostno kopiranje ga zavrnejo s sporočilom o nadgradnji.

## Česa posnetek stanja ne obljublja

- **En repozitorij naenkrat.** Dva odvisna repozitorija nista zajeta kot usklajen par.
- **Ni neprekinjena replikacija.** Zapisi od zadnjega posnetka stanja se lahko izgubijo.
- **Ni certificiran WORM.** Celice je mogoče samo ustvariti, ne pa prepisati, dovoljenje stroja ne omogoča brisanja, briše pa samo strežnik po pravilih hrambe. To ogroženemu stroju prepreči, da bi uničil svoje varnostne kopije, ni pa certifikat skladnosti.

## Povezane strani

- [Varnostno kopiranje in obnovitev](/sl/docs/backup-restore)
- [Cilji varnostnih kopij](/sl/docs/backup-destinations)
- [Hramba varnostnih kopij in prostor](/sl/docs/backup-restore-retention)
