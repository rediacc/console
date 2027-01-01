---
title: "Shrambe podatkov"
description: "Določite velikost in zaledje bazena shrambe, ki hrani šifrirane repozitorije, in ga po potrebi povečajte."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: sl
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Shrambe podatkov

Shramba podatkov je bazen shrambe na stroju, ki hrani njegove šifrirane repozitorije. `rdc machine setup` privzeto ustvari lokalno shrambo podatkov na strežnikovem disku. To zaledje ustreza skoraj vsaki uvedbi na enem stroju in ne potrebuje ničesar razen strežnika.

## Velikost shrambe podatkov

`--datastore-size` pri `rdc machine setup` sprejme odstotek razpoložljivega diska (`95%`, privzeto) ali absolutno velikost, kot je `50G` ali `1T`. Velikost repozitorijev določite posebej ob `repo create` in jih lahko povečate med delovanjem, zato prostora ni treba dodeliti na zalogo.

Prosti prostor na stroju preverite z:

```bash
rdc machine status server-1 --system
```

## Povečanje shrambe podatkov

Dodatni lokalni shrambi podatkov, torej takšni, ki jo izpiše `rdc datastore list`, velikost spremenite, ko ne deluje. Ustavite njene repozitorije, jo odklopite, ji spremenite velikost in jo znova priklopite:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Če se spreminjanje velikosti prekine, znova zaženite isti ukaz. Dokončal bo, kar je ostalo.

Shrambo podatkov na Ceph je mogoče samo povečati, in sicer medtem ko je priklopljena. Ta ukaz zaženite na stroju, ki jo hrani:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Shrambe podatkov, ki jo ustvari `rdc machine setup`, na tem seznamu ni. Povečajte jo med uporabo, na samem stroju:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Nosilci repozitorijev znotraj shrambe podatkov se povečujejo posebej z `rdc repo expand` (delujoč) ali `rdc repo resize` (ustavljen).

## Ceph za skupno shrambo

Če potrebujete skupno ali razširljivo shrambo, shrambo podatkov ustvarite na zunanji gruči Ceph. Shramba podatkov je na bločni sliki Ceph (RBD), jo je mogoče prestavljati med stroji in forki na njej so enako hitri kot na lokalni shrambi podatkov.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Možnost | Opis |
|--------|-------------|
| `--backend <type>` | `local` (na disku stroja, ostane na stroju) ali `rbd` (Ceph, prestavljivo med stroji) |
| `--pool <name>` | Bazen Ceph, privzeto `rbd` |
| `--image <name>` | Ime slike RBD, privzeto ime shrambe podatkov |
| `--cluster <name>` | Veže shrambo podatkov na gručo Kubernetes; nato hrani samo repozitorije Kubernetes |

Konfiguracija hrani samo imeni bazena in slike. Datoteke s ključi Ceph (keyring) ostanejo na strojih.

## Ustvarjanje repozitorija na imenovani shrambi podatkov

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Premik ali ukinitev shrambe podatkov

| Naloga | Ukaz |
|------|---------|
| Prikaz stanja | `rdc datastore status <datastore>` |
| Priklop na drug stroj | `rdc datastore attach <datastore> --to <machine>` |
| Prevzem od stroja, ki ga ni več | `rdc datastore attach <datastore> --to <machine> --force` |
| Odklop od njenega stroja | `rdc datastore detach <datastore>` |
| Fork shrambe podatkov | `rdc datastore fork <datastore> --tag <tag>` |
| Izbris | `rdc datastore delete <datastore>` |

Shramba podatkov na Ceph pripada naenkrat samo enemu stroju. `--force` staremu stroju zapre dostop, in ko se ta vrne, shrambo podatkov pusti pri miru. Za to je potrebna trenutna različica na vsakem stroju, ki uporablja shrambo podatkov: vsakega posodobite z `rdc machine setup <machine>` in ga enkrat znova zaženite. Starejša različica ne ve, čigava je shramba podatkov, in jo lahko priklopi še drugič, kar uniči podatke. Poleg tega za vse svoje shrambe podatkov uporablja eno povezavo Ceph, zato zaprtje dostopa do ene ustavi tudi druge.

Kadar noben stroj ni zapisan kot lastnik, je shrambo podatkov morda nazadnje uporabljala starejša različica in samo `--force` je zavrnjen. `--old-machine-is-gone` dodajte samo, če tisti stroj ostane izklopljen ali svoje stare različice nikoli več ne zažene. Forka ni mogoče prevzeti od stroja, ki ga ni več: naredite nov fork njegovega izvirnika.

Ključ Ceph vsakega stroja potrebuje pravice `mon 'profile rbd'` in `osd 'profile rbd pool=<pool>'`. Z ožjim ključem shramba podatkov po ponovnem zagonu ostane odklopljena, `--force` pa je zavrnjen.

## Povezane strani

- [Nastavitev stroja](/sl/docs/setup) za začetek s tremi ukazi
- [Arhitektura](/sl/docs/architecture) za primerjavo obeh zaledij
- [Kubernetes](/sl/docs/kubernetes) za gruče in trajne nosilce
- [Repozitoriji](/sl/docs/repositories) za ustvarjanje in spreminjanje velikosti repozitorijev
