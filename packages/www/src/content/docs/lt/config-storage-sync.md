---
title: "Konfigūracijų duomenų saugyklos registravimas ir sinchronizavimas"
description: "Prijunkite CLI prie konfigūracijų duomenų saugyklos (taip pat serveryje be naršyklės, su įrenginio paslaptimi), skaitykite be ryšio, atkurkite versijas."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: lt
sourceHash: "50ffdebcaf94c566"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Registravimas ir sinchronizavimas

`rdc vault enable` prijungia aktyvią CLI konfigūraciją prie šifruotos duomenų saugyklos. Prijungta konfigūracija sinchronizuojama su kiekviena komanda, skaitymas veikia be ryšio, o senas versijas galima atkurti.

## CLI prijungimas

1. Prisijunkite su `rdc auth login`.
2. Įvykdykite `rdc vault enable`. CLI išveda nuorodą ir **susiejimo kodą**, pavyzdžiui, `7KQ2-M9XD-P4RT`.
3. Atverkite nuorodą naršyklėje, kurioje prisijungta prie tos pačios paskyros, ir įveskite susiejimo kodą iš terminalo.
4. Atrakinkite atrakinimo raktu.
5. CLI įrašo savo įrenginio raktą į operacinės sistemos raktų saugyklą (keyring) ir praneša apie sėkmę.

Užklausa baigia galioti po 10 minučių, o Ctrl+C ją atšaukia. CLI ir naršyklė tiesiogiai niekada nebendrauja, todėl tai veikia serveryje be naršyklės, WSL su naršykle sistemoje Windows arba naudojant telefoną. Jei nuoroda buvo sukeista, susiejimo kodas nesutampa, ir niekas neatskleidžiama.

Kai duomenų saugykla tuščia, įjungimas ją užpildo vietine konfigūracija ir parsisiunčia atgal, kad patikrintų visą ciklą. Kai serveryje esanti kopija dar tuščia, pavyzdžiui, po pirminės sąrankos portale, CLI pasiūlo į ją įkelti vietinę konfigūraciją. Kai duomenų saugykloje jau yra turinio, įjungimas suderina su juo ir nutraukia darbą esant tikram skirtumui, nebent nurodyta `--force`. `--config-id <id>` prisijungia prie esamos konfigūracijos.

## Įrenginiai be grafinės aplinkos

Serveris ar CI vykdytojas be naršyklės registruojamas su įrenginio paslaptimi.

1. Kol duomenų saugykla atrakinta, sukurkite paslaptį puslapyje **Įrenginių paslaptys**. `RM1-` paslaptis parodoma vieną kartą kartu su jos ID ir susieta su portale pasirinkta naudotojų komanda.
2. Tai pačiai naudotojų komandai sukurkite API žetoną su sritimi `config:enroll`. Kitos naudotojų komandos žetonu paslapties užregistruoti negalima.
3. Užregistruokite:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Paslaptis imama iš `REDIACC_MACHINE_SECRET`, jei jos nėra, iš standartinės įvesties, o jei ir jos nėra, paslėptoje užklausoje. Komandų eilutės argumentu ji niekada neperduodama. Įrenginio paslaptis veikia jį sukūrusio nario vardu. Ją atšaukus, su ja nebegalima registruoti ir nustoja galioti jos žetonai.

## Skaitymas ir rašymas be ryšio

- **Skaitymas veikia be ryšio** iš šifruoto podėlio, su įspėjimu apie pasenusius duomenis, nurodančiu podėlyje esančią versiją ir laiką.
- **Rašymui reikia serverio**, kitaip operacija atmetama. Sėkmingai įvykdyta komanda reiškia, kad pakeitimas yra serveryje.
- **Vienu metu daromi pakeitimai** iš dviejų įrenginių sujungiami: parsisiunčiama, pakartojama ir nusiunčiama, todėl kitur tuo pačiu metu atliktas pakeitimas neperrašomas.
- **Vietinė konfigūracija** be `remote` bloko visiškai veikia be ryšio.

## Užšifruotas vietinis podėlis

Konfigūracija su įjungta nuotoline saugykla pagal numatytuosius nustatymus diske laikoma užšifruota. Kiekviena paslaptis podėlio faile saugoma kaip šifruotas tekstas su atsitiktiniu raktu, laikomu operacinės sistemos raktų saugykloje (Secret Service, Keychain, DPAPI arba Linux branduolio raktų saugykloje). Vieši laukai, pavyzdžiui, įrenginių ir saugyklų pavadinimai, lieka skaitomi, todėl jų sąrašui rakto nereikia.

- **Užšifruojama kito įrašymo metu.** Esama nuotolinė konfigūracija užšifruojama kitą kartą ją įrašant, taip pat atnaujinant podėlį, o jos `.bak` kopija perrašoma užšifruotais baitais. Vietinė konfigūracija taip neužšifruojama.
- **Pasirenkamas pagrindinis slaptažodis.** `rdc config master-password set` prideda slaptažodį papildomai prie raktų saugyklos rakto, o `change` ir `remove` jį valdo. Slaptažodis įvedamas paprašius arba perskaitomas iš `--password-file`, niekada ne iš parinkties.
- **Atsisakymas.** `rdc config seal off` palieka konfigūraciją neužšifruotą, `rdc config seal on` vėl ją užšifruoja, o `rdc config seal status` parodo būseną.
- **Jei raktų saugyklos raktas prarastas**, pavyzdžiui, po paleidimo iš naujo, ištuštinančio Linux branduolio raktų saugyklą, CLI vėl parsisiunčia konfigūraciją iš duomenų saugyklos, užšifruoja ją nauju raktu ir išveda vieną pranešimą. Be ryšio sąrašai vis tiek veikia, o skaitant paslaptį paprašoma `rdc vault refresh`. Praradus raktą, įrašyto API žetono perskaityti nebegalima, todėl įvykdykite `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` išjungia užšifravimą.** Raktas gulėtų atviru tekstu šalia konfigūracijos, todėl įrašoma toliau neužšifruotai su pranešimu, o `rdc config seal on` nepavyksta.
- **Išjungus duomenų saugyklą** su `rdc vault disable` arba `--local`, konfigūracija iššifruojama ir įrašas iš raktų saugyklos pašalinamas.

## Kas sinchronizuojama

Sinchronizuojama viskas konfigūracijoje, išskyrus šiuos tik įrenginyje laikomus laukus: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` ir `account.e2ePublicKey`.

## Versijos ir atkūrimas

Serveris saugo 50 paskutinių kiekvienos konfigūracijos versijų.

```bash
rdc vault versions
rdc vault restore <version>
```

Atkūrimas paskelbia seną turinį kaip naują versiją virš dabartinės, ir kiekvienas įrenginys ją gauna kito parsisiuntimo metu. `rdc vault status` parodo ryšį, o `rdc vault disable` atjungia.

## Susiję puslapiai

- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Raktai ir atkūrimas](/lt/docs/config-storage-keys)
- [Konfigūracijos sandara](/lt/docs/architecture-config)
