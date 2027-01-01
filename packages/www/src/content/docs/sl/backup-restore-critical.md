---
title: "Varnostne kopije kritične ravni"
description: "Določite cilj zaščite za repozitorij, ki sme izgubiti minute in ne celega dne, umirite aplikacijo s kljuko in prilagodite velikost celice."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: sl
sourceHash: "ee55e3ed023ec27a"
---

# Varnostne kopije kritične ravni

Repozitorij, ki sme izgubiti minute in ne celega dne, ima določen cilj zaščite. Posnetki stanja nato nastajajo v kratkih razmikih, nalagajo se samo spremenjene celice, v uporabniškem računu pa se spremlja, ali je cilj dosežen.

## Določite cilj

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. Z `rdc backup churn` izmerite, koliko se repozitorij spreminja. Rezultat poda projekcijo in priporočilo za velikost celice.
2. Določite cilj za en repozitorij z `--repo-rpo <repo>=<duration>` ali za vse repozitorije, ki jih strategija zajema, z `--rpo <duration>` (najmanj `5m`, `none` ga počisti).
3. Preberite oceno mesečnih stroškov, ki jo izpiše ukaz. Repozitorij brez meritve je zavrnjen, dokler `churn` ne steče ali dokler ne podate `--no-estimate`. `--dry-run` prikaže spremembo, ne da bi jo zapisal.

Cilj je okno izgube: čas med zadnjo spremembo, ki jo obnovitev lahko vrne, in odpovedjo, vključno s časom nalaganja. Zagon, ki se konča pozneje od cilja, šteje kot zgrešen, tudi če posnetek stanja uspe. `rdc machine health` ob cilju prikaže doseženo vrednost.

Nespremenjen repozitorij namesto novega posnetka stanja zabeleži zagon `unchanged`. Vsak zagon ima časovno omejitev, zato se obtičal zagon prekine in šteje kot zgrešen. Repozitoriji enega stroja si delijo eno mesto za zagon.

## Opozorila o zgrešenem cilju

Tok s ciljem pošlje lastno opozorilo, ko njegov naslednji zagon zamuja ali so bili zgrešeni zadnji trije zagoni, največ enkrat na tok na 6 ur. Opozorilo navaja cilj, doseženo vrednost in razlog. Zaznavanje teče vsako uro, zato lahko opozorilo za zgrešenim zagonom zaostane do ene ure. Tok brez cilja ostane v dnevnem povzetku.

## Kljuka pred varnostnim kopiranjem

Repozitorij lahko aplikacijo okoli zamrznitve umiri z dvema neobveznima funkcijama v datoteki Rediaccfile.

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

Pri vročem zagonu steče `backup_prepare`, datotečni sistem se zamrzne, `backup_finish` pa nato vedno steče, tudi po neuspeli pripravi. Nalaganje se začne šele, ko se `backup_finish` vrne, zato aplikacija med nalaganjem nikoli ni zadržana. Privzeta časovna omejitev vsake funkcije je 30 sekund (največ 300), po njej se funkcija prekine. Posnetek stanja, ki je uporabil kljuko, je zabeležen kot `app-quiesced`, posnetek brez nje pa kot `crash-consistent`. Hladni zagon kljuke nikoli ne uporabi.

Kljuka je koda repozitorija in teče brez poverilnic za varnostno kopiranje. Kljuka, ki ne uspe ali preseže čas, se zabeleži in sporoči, če pa čas preseže `backup_finish`, se opozorilo sproži takoj, ker je aplikacija morda še vedno umirjena.

## Velikost celice

Privzeta celica je velika 4 MiB. Repozitorij z majhnimi razpršenimi zapisi, na primer poštna shramba, pri 1 MiB naloži veliko manj bajtov, velikim strnjenim zapisom pa manjša celica ne prinese nič. `rdc backup churn` priporoči velikost, `--repo-cell-size mail=1M` pa jo uporabi pri `strategy set`.

Po spremembi velikosti celice se repozitorij naloži od začetka: vsaka celica se naloži znova in se obračunava kot živa, dokler hramba ne zavrže stare verige, forki na stari mreži pa ne uporabljajo več deduplikacije. Načrtovani zagon mreže nikoli ne spremeni sam. Velikost, ki bi sliko razrezala na več kot 262.144 celic, je zavrnjena.

## Povezane strani

- [Hramba varnostnih kopij in prostor](/sl/docs/backup-restore-retention)
- [Načrtovane varnostne kopije](/sl/docs/backup-restore-schedules)
- [Preverjanje in popravilo](/sl/docs/backup-restore-verify)
