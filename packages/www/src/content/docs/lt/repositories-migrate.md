---
title: "Saugyklos perkėlimas"
description: "Perkelkite saugyklą į kitą įrenginį su trumpa prastova ir išvalykite likučius po nepavykusių operacijų."
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: lt
sourceHash: "43077971f9f377e3"
---

# Saugyklos perkėlimas

`rdc repo migrate` perkelia saugyklą iš vieno įrenginio į kitą. Pirmoji kopija daroma programai veikiant. Tada programa sustabdoma, perkeliami per tą laiką atsiradę pakeitimai, ir ji paleidžiama naujame įrenginyje. Prastovą sudaro programos sustabdymas, šis paskutinis kopijavimas ir paleidimas naujame įrenginyje, paprastai nuo kelių sekundžių iki kelių minučių.

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## Kaip vyksta perkėlimas

1. **Išankstinis kopijavimas.** Duomenys perduodami, kol saugykla tebeveikia šaltinyje.
2. **Perjungimas.** Saugykla šaltinyje sustabdoma, paskutinį kartą sinchronizuojami likę pakeitimai, ir saugykla paleidžiama paskirties vietoje.
3. **Nukreipimas.** Maršrutai nukreipiami į naują įrenginį ir atnaujinamas DNS, nebent nurodyta `--skip-dns`.

Pagal numatytuosius nustatymus, perkėlimui pavykus, šaltinio atvaizdai ištrinami. Norėdami juos palikti, perduokite `--keep-source`.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Parinktys

| Parinktis | Aprašymas |
|---|---|
| `--to <place>` | Paskirties įrenginys arba klasteris |
| `--provision <provider>` | Pirmiausia parengti paskirties įrenginį per debesijos tiekėją, pavyzdžiui, `hetzner` arba `linode` |
| `--checkpoint` | Kol kas nepriimama. Paskirties įrenginyje programa paleidžiama iš naujo iš savo disko |
| `--bwlimit <limit>` | Perdavimo spartos riba, pavyzdžiui, `12.5M`, `12Mi` arba `100Mbps` |
| `--skip-dns` | Nekeisti DNS įrašų |
| `--keep-source` | Palikti šaltinio atvaizdus po sėkmingo perkėlimo |
| `--delta-base <guid>`, `--strategy <strategy>` | Išplėstinis perjungimo skirtumo valdymas. Žr. [Delta perkėlimas (push ir pull)](/lt/docs/repo-branching-delta) |

## Kopijuoti (push) ar perkelti (migrate)

| | `repo push` | `repo migrate` |
|---|---|---|
| Operacija | Kopijavimas | Perkėlimas |
| Šaltinis po operacijos | Nepakinta | Pašalinamas, nebent `--keep-source` |
| Prastova | Nėra | Trumpas perjungimas |
| DNS atnaujinimas | Ne | Taip, nebent `--skip-dns` |
| Įprastas naudojimas | Atsarginė kopija, bandomasis klonas | Įrenginio keitimas |

## Likučių išvalymas

Ištrynus saugyklas ar atsikuriant po nepavykusių operacijų, gali likti niekam nepriklausančių prijungimo katalogų ir užrakto failų. Pirmiausia peržiūrėkite, tada pašalinkite:

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

Pašalinami tik ištekliai, neturintys atitinkamo saugyklos atvaizdo, o netušti prijungimo katalogai niekada nešalinami. Visas parinktis rasite puslapyje [Išvalymas](/lt/docs/pruning).

## Susiję puslapiai

- [Saugyklos](/lt/docs/repositories)
- [Perkėlimo veikiant pamoka](/lt/docs/tutorial-live-migration)
- [Perkėlimo vadovas](/lt/docs/migration)
