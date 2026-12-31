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
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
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

Programa perkeliama kartu su savo atšakomis. Pirmiausia visos jos nukopijuojamos, kol veikia. Tada kiekviena atskirai sustabdoma, perkeliama ir paleidžiama, pirma programa. Kai diskas užšifruotas, o konfigūracijoje nėra jo slaptažodžio, slaptažodžio paprašoma prieš ką nors kopijuojant.

Abiejuose įrenginiuose reikia Rediacc versijos, kuri moka atlikti šį perkėlimą. Kai viename iš jų yra senesnė versija, niekas nekopijuojama, o komanda įvardija atnaujintiną įrenginį: `rdc machine setup <machine>`.

## Senasis diskas

Senasis įrenginys saugo kiekvienos programos diską bent 7 dienas po jos paleidimo naujajame įrenginyje. Diskas lieka ilgiau, kai senasis įrenginys tuo laikotarpiu būna išjungtas, nes skaičiuojamos tik tos valandos, kai jis veikia. Iš jo niekas nepaleidžiama. `rdc repo deleted list` parodo jį kartu su jo saugojimo pabaiga. Su `--keep-source` jis lieka tol, kol žmogus jį ištrina terminale: `rdc repo delete my-app@server-1 --now`.

Norėdami perkelti programą atgal su viskuo, kas buvo įrašyta nuo tada, naudokite tą pačią komandą atvirkščia kryptimi. Tai galima iš karto. Kol senasis diskas yra, perduodami tik skirtumai:

```bash
rdc repo migrate my-app --to server-1
```

Senasis diskas tam tik skaitomas. Jo saugojimo pabaiga nesikeičia, todėl senajame įrenginyje tada yra du programos diskai: naudojamas ir senesnis. `rdc repo deleted list` įvardija abu. Senesnįjį žmogus prie terminalo ištrina komanda `rdc repo delete my-app@server-1 --old-disk`. Iki tol programos negalima ištrinti ar vėl perkelti kitur.

Norėdami paimti senąjį diską tokį, koks jis yra, be to, kas buvo įrašyta nuo tada, pirmiausia ištrinkite programą naujajame įrenginyje, kad du jos egzemplioriai niekada vienu metu nepriimtų naujų duomenų, o tada susigrąžinkite senąjį diską:

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

Programa, turinti atšakų, trynimo komandoje nurodoma su žyma, čia `my-app:latest@server-2`.

## Kai perkėlimas nutrūksta

Komanda pasako, kur yra programa ir kiekviena atšaka: senajame įrenginyje, naujajame ar sustabdyta pusiaukelėje su visais duomenimis. Prie kiekvienos nurodyta komanda, kuria tęsiama. Dažniausiai tai vėl ta pati `rdc repo migrate`, kuri paklausia abiejų įrenginių ir tęsia nuo ten, kur perkėlimas sustojo. `rdc repo status my-app` parodo ir dar nebaigtą perkėlimą su abiem tolesniais keliais: komanda, kuri jį užbaigia, ir komanda, kuria jo atsisakoma.

Norėdami atsisakyti perkėlimo, kol programa dar yra senajame įrenginyje, nurodykite tą pačią paskirtį su `--abandon`:

```bash
rdc repo migrate my-app --to server-2 --abandon
```

Programa lieka ten, kur yra, o paskirties vietoje laukianti kopija ištrinama. Komanda taip pat pasako, ar veikia programa ir kurios jos atšakos veikia. Nutrūkęs perkėlimas palieka sustabdytą tai, kas buvo sustabdyta prieš jį. Iškart po nutrūkimo įrenginys dar gali iš naujo paleidinėti programą: tada komanda paprašo pakartoti ją po kelių minučių. Jei perkėlimas jau pažengęs toliau, atsisakyti neleidžiama ir nurodoma komanda, kuri jį užbaigia. `--abandon` veikia ir programai, kuri per tą laiką buvo ištrinta savo senajame įrenginyje. Tokio perkėlimo atsisakyti gali tik žmogus ir tik tol, kol senasis įrenginys įrodo, kad jame vis dar yra visas diskas.

![Repository Live Migration](/img/repo-migrate-flow.svg)

## Parinktys

| Parinktis | Aprašymas |
|---|---|
| `--to <place>` | Paskirties įrenginys arba klasteris |
| `--provision <provider>` | Pirmiausia parengti paskirties įrenginį per debesijos tiekėją, pavyzdžiui, `hetzner` arba `linode` |
| `--checkpoint` | Šioje versijoje nepriimama. Programa paleidžiama iš savo disko |
| `--bwlimit <limit>` | Perdavimo spartos riba, pavyzdžiui, `12.5M`, `12Mi` arba `100Mbps` |
| `--skip-dns` | Nekeisti DNS įrašų |
| `--keep-source` | Laikyti senąjį diską, kol žmogus jį ištrins. Be šios parinkties jis pašalinamas ne anksčiau kaip po 7 dienų |
| `--abandon` | Atsisakyti nutrūkusio perkėlimo, kol programa dar yra senajame įrenginyje |
| `--delta-base <guid>`, `--strategy <strategy>` | Išplėstinis perjungimo skirtumo valdymas. Žr. [Delta perkėlimas (push ir pull)](/lt/docs/repo-branching-delta) |

## Kopijuoti (push) ar perkelti (migrate)

| | `repo push` | `repo migrate` |
|---|---|---|
| Operacija | Kopijavimas | Perkėlimas |
| Šaltinis po operacijos | Nepakinta | Sustabdytas, jo diskas laikomas bent 7 dienas, o su `--keep-source`, kol žmogus jį ištrins |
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
