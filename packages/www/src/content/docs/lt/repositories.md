---
title: "Saugyklos"
description: "Kurkite, prijunkite, peržiūrėkite, atšakokite ir ištrinkite šifruotas saugyklas nuotoliniuose įrenginiuose."
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: lt
sourceHash: "25834c9293c1dd8c"
---

# Saugyklos

Saugykla yra šifruotas, izoliuotas vienetas nuotoliniame įrenginyje, turintis savo raktą, kuris laikomas kliento konfigūracijoje. Prijungta ji suteikia izoliuotą failų sistemą programos duomenims, atskirą nuo pagrindinio kompiuterio Docker demoną ir privatų tinklo adresų rėžį, kuriame kiekviena paslauga turi savo adresą.

## Saugyklos sukūrimas

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` ir `--size` (pavyzdžiui, `5G` ar `50G`) yra privalomi. Komanda sugeneruoja saugyklos reikšmes, tarp jų:

- **Saugyklos GUID**: identifikuoja saugyklą įrenginyje.
- **Disko raktas**: slaptafrazė, atverianti saugyklos diską ir jos atsargines kopijas. Ji laikoma kliento konfigūracijoje, lauke `credential`, ir nesaugoma įrenginyje.

> **Saugiai laikykite disko raktą.** Praradus disko raktą, duomenų atkurti neįmanoma.

## Prijungimas ir atjungimas

Prijungimas yra diegimo dalis: `rdc repo up` iššifruoja ir prijungia saugyklą, tada paleidžia jos Rediaccfile. Atskiros prijungimo komandos nėra.

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` prieš atjungdama išsaugo konteinerių, pažymėtų `rediacc.checkpoint=true`, veikimo būseną. Apie paleidimą ir stabdymą žr. [Paslaugos](/lt/docs/services).

## Būsenos tikrinimas ir sąrašas

```bash
rdc repo status my-app
rdc repo list -m server-1
```

Sąraše yra stulpelis `Type`:

| Tipas | Reikšmė |
|---|---|
| `grand` | Pagrindinė saugykla |
| `fork` | Kitos saugyklos atšaka |
| `unknown` | CLI negali nustatyti saugyklos tipo; paprastai tai nutrauktos operacijos likutis |

Nežinomus įrašus išvalykite su [`rdc machine prune --prune-unknown`](/lt/docs/pruning#delete-unknown-images-with---prune-unknown).

## Atšaka

Atšaka yra nauja, nepriklausoma saugykla su savo GUID ir savo tinklo adresų rėžiu. Nepasikeitusiais duomenimis ji dalijasi su pirmine saugykla, todėl bet kokio dydžio atšaka paruošiama per kelias sekundes ir papildomos vietos diske užima tik tiek, kiek keičiasi.

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- Atšaka iš pradžių turi pirminės saugyklos disko raktą ir duomenis, įskaitant failuose laikomus prisijungimo duomenis. Žr. [Ko Rediacc neizoliuoja](/lt/docs/ai-agents-safety#what-rediacc-does-not-isolate).
- Paslaptys, GPU leidimai ir privilegijų leidimai nekopijuojami. Atšaka iš pradžių jų neturi. Žr. [Saugyklos paslaptys](/lt/docs/repositories-secrets).
- Su `--no-wait` komanda baigiasi, kai tik konteineriai paleidžiami. Eigą stebėkite su `rdc machine status <machine> --containers`.

Kaip atšakas užfiksuoti, pavadinti ir sulieti kaip git įrašus, žr. [Šakojimas kaip su Git](/lt/docs/repo-branching).

## Failų nuosavybės sutvarkymas

Iš darbo kompiuterio įkelti failai išlaiko vietinio naudotojo nuosavybę. Perduokite juos universaliam naudotojui `rediacc`:

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` nustato kitą savininką. `--root-owned` tam savininkui perduoda root priklausančius failus; `--dry-run` parodo, kas būtų pakeista, o `--undo` pakeitimą atšaukia. Kada tai naudoti, paaiškina [Perkėlimo vadovas](/lt/docs/migration).

## Tikrinimas ir šablono pritaikymas

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` patikrina failų sistemos vientisumą. `template list` parodo galimus šablonus.

## Ištrynimas

```bash
rdc repo delete my-app
```

Ištrynimas sunaikina saugyklą ir jos duomenis, ir to atšaukti negalima. Atšakos konfigūracijos įrašas archyvuojamas, ir jį galima atkurti su `rdc repo admin archive restore`. Pagrindinės (grand) saugyklos įrašą taip pat archyvuoja `--archive-config`. Pridėkite `--dry-run`, kad pamatytumėte, kas būtų ištrinta, arba `--purge-backups`, kad jos debesijos atsarginės kopijos būtų ištrintos po [trynimo atidėjimo](/lt/docs/backup-restore-retention#delayed-destruction), kuris pagal numatytuosius nustatymus trunka 7 dienas, užuot laukus, kol baigsis jų galiojimas.

## Susiję puslapiai

- [Saugyklos vieta ir dydis](/lt/docs/repositories-storage): dydžio keitimas, trim ir automatinis didinimas
- [Saugyklos išteklių ribos](/lt/docs/repositories-limits): atmintis, CPU, I/O ir RAM tomas
- [Saugyklos paslaptys](/lt/docs/repositories-secrets): diegimo metu naudojami prisijungimo duomenys
- [Saugyklos perkėlimas](/lt/docs/repositories-migrate): perkėlimas jai veikiant ir išvalymas
- [Paslaugos](/lt/docs/services)
