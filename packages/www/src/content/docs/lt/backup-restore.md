---
title: "Atsarginės kopijos ir atkūrimas"
description: "Darykite šifruotų saugyklų momentines kopijas į fragmentų duomenų saugyklą, kur įkeliamos tik pasikeitę langeliai ir kiekviena momentinė kopija atkuriama tiesiogiai, arba laikykite kopiją kitame įrenginyje."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7
language: lt
sourceHash: "0d2da61a5cca09fd"
---

# Atsarginės kopijos ir atkūrimas

Rediacc daro šifruotų saugyklų atsargines kopijas ir atkuria jas tame pačiame arba kitame įrenginyje. Iš įrenginio išsiunčiami tik šifruoti duomenys, o atkurti galima tik turint saugyklos disko raktą iš konfigūracijos.

Yra du nepriklausomi keliai. Jei saugyklos atsarginė kopija padaryta vienu būdu, kitu būdu ji nepadaroma.

| Kelias | Komanda | Paskirtis |
|------|---------|-----|
| Momentinės kopijos į fragmentų duomenų saugyklą | `rdc backup snapshot` | Istorija, į kurią galima grįžti. Pagrindinis kelias |
| Kopija kitame įrenginyje | `rdc repo push`, `rdc repo pull` | Dabartinė būsena tiesiogiai jūsų valdomoje aparatinėje įrangoje. Be debesijos paskyros |

## Padarykite momentinę kopiją

```bash
rdc backup snapshot my-app
rdc backup manifests my-app
rdc backup usage
```

Pirmas paleidimas įkelia visus įrašytus langelius. Vėlesni įkelia tik tuos langelius, kurių duomenų saugykloje dar nėra, ir kiekviena momentinė kopija atkuriama tiesiogiai, be pokyčių grandinės. Momentinėms kopijoms reikia paskyrų serverio, kurį įrenginys pasiekia, ir licencijuotos saugyklos; be jų komanda atmetama, įskaitant `--dry-run`. Žr. [Momentinės kopijos](/lt/docs/backup-restore-snapshots).

## Atkūrimas

`rdc backup restore` paverčia atsarginę kopiją veikiančia saugykla. Ta pati komanda naudojama ir fragmentų duomenų saugyklai, ir kopijai, kurią įrenginyje paliko siuntimas (push).

**Pirmoji atkūrimo taisyklė:** niekada nedirbkite su vienintele kliento kopija. Pirmiausia pasidarykite kopiją ir atkurkite į naują vietą.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-yesterday --at <snapshot-id> --up
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

1. Pilnus momentinių kopijų ID peržiūrėkite su `rdc backup manifests my-app -o json`; lentelėje rodoma sutrumpinta forma. Sąraše yra ir saugyklos atšakų bei įrenginių, kuriuose ji buvo anksčiau, momentinės kopijos, prie kiekvienos nurodant saugyklą ir įrenginį.
2. Laiko momentą pasirinkite su `--at`, kuris priima momentinės kopijos ID arba RFC 3339 laiką. Pagal laiką parenkama naujausia šios saugyklos momentinė kopija iš šio įrenginio, padaryta tuo metu ar anksčiau, o laikas, iki kurio nėra jokios kopijos, atmetamas. Prieš ką nors nuskaitydamas, atkūrimas praneša, kurios saugyklos, kurio įrenginio ir kokio laiko yra momentinė kopija. Jei momentinė kopija yra kitos saugyklos, pavyzdžiui, atšakos, pirmiausia paklausiama, o be terminalo atkūrimas sustoja.
3. Rezultatą pavadinkite su `--as`. Atkūrimas nauju pavadinimu nieko neperrašo, o jau esantis pavadinimas atmetamas.
4. Pridėkite `--up`, kad po perdavimo saugykla būtų įdiegta.

Prieš ką nors įrašant, surinktą atvaizdą bandoma atverti disko raktu iš konfigūracijos. Nepavykus niekas neįrašoma, o atsisiųsti duomenys lieka paruošti bandyti dar kartą. `--allow-unopenable` įdeda atvaizdą, padarytą prieš pakeičiant disko raktą.

Rediacc saugomos paslaptys atkuriant negrįžta: `--up` nenurodykite, nustatykite jas iš naujo su `rdc repo secret set <repo> --key <KEY> --value - --current ""`, tada paleiskite saugyklą su `rdc repo up <repo>`. Žr. [Saugyklos paslaptys](/lt/docs/repositories-secrets).

| Parinktis | Poveikis |
|------|--------|
| `--from <storeId>` | Skaityti vieną nurodytą duomenų saugyklą, be atsarginio varianto. Žr. [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations) |
| `--any-stream` | Su `--at`, išvardyti ir atšakų bei kitų įrenginių atsargines kopijas ir paklausti, kurią naudoti. Be terminalo komanda parodo sąrašą ir sustoja, o su momentinės kopijos ID ši parinktis patvirtina, kad turima omenyje kita saugykla |
| `--path <file-or-dir>` | Atkurti tik šį kelią, su `--at` |
| `--to <dir>` | Su `--path`, kur jį įdėti |
| `--no-seed` | Visus fragmentus parsisiųsti iš duomenų saugyklos, taip įrodant, kad ją galima perskaityti |
| `--salvage` | Tęsti nepaisant prarastų fragmentų, su `--as`. Žr. [Patikra ir taisymas](/lt/docs/backup-restore-verify) |

[Konfigūracijų duomenų saugykla](/lt/docs/config-storage) sugrąžina disko raktą naujame įrenginyje.

Atsarginė kopija atveriama tik su jos saugyklos disko raktu, o paskyra niekada neturi jo skaitomu pavidalu. Disko raktas yra konfigūracijoje to darbo kompiuterio, iš kurio saugykla buvo sukurta.

- **Su konfigūracijų duomenų saugykla.** Paleiskite `rdc auth login`, tada `rdc vault enable`, pridėkite naują įrenginį ir atkurkite. Duomenų saugyklą galima atverti atrakinimo raktu arba atkūrimo kodu.
- **Be jos.** Nukopijuokite senojo darbo kompiuterio konfigūracijos failą arba to failo atsarginę kopiją į konfigūracijų katalogą ir nurodykite tą failą su `--config <name>`. Kai nebelieka nė vieno šio failo egzemplioriaus, saugyklų atsarginių kopijų niekas negali atverti. `rdc vault enable` nuo to apsaugo, jei buvo paleista iki praradimo.

## Saugojimo laikas

Serveris išvalo momentines kopijas pagal kiekvienos saugyklos linijos saugojimo politiką. Ją nustatykite su `rdc backup retention set my-app --keep-daily 7 --keep-weekly 4`. Taisyklės, peržiūros ir atidėtas trynimas aprašyti puslapyje [Atsarginių kopijų saugojimo trukmė ir vieta](/lt/docs/backup-restore-retention).

## Rediacc debesijos atsarginių kopijų duomenų saugykla

Portalo puslapis „Duomenų saugykla“ adresu `/account/backup-storage` rodo, kiek Rediacc debesijos atsarginių kopijų vietos sunaudota, palyginti su plano apimtimi, ir kurios saugyklos ją naudoja. Įrenginys su nemokama licencija neturi Rediacc debesijos atsarginių kopijų. Viršijus apimtį, esamos atsarginės kopijos išlaikomos, o nauji įkėlimai blokuojami, kol naudojimas sumažės arba pereisite į aukštesnį planą.

## Šiame skyriuje

- [Momentinės kopijos](/lt/docs/backup-restore-snapshots): kaip jos veikia, kaina ir ribos.
- [Šaltosios momentinės kopijos](/lt/docs/backup-restore-cold): su programa suderintos kopijos.
- [Kopijos tarp įrenginių](/lt/docs/backup-restore-machine-copy): push, pull ir perkėlimas.
- [Atsarginių kopijų saugojimo trukmė ir vieta](/lt/docs/backup-restore-retention): politika, atidėtas trynimas, naudojimas.
- [Patikra ir taisymas](/lt/docs/backup-restore-verify): pakopos, disko rakto patikra, gelbėjimas.
- [Kritinio lygio atsarginės kopijos](/lt/docs/backup-restore-critical): tikslai, kabliai, langelio dydis.
- [Atsarginės kopijos pagal tvarkaraštį](/lt/docs/backup-restore-schedules): strategijos ir laikmačiai.

## Susiję puslapiai

- [Atsarginių kopijų paskirties vietos](/lt/docs/backup-destinations)
- [Atsarginės kopijos atsisiuntimas](/lt/docs/backup-download)
- [Išvalymas](/lt/docs/pruning)
