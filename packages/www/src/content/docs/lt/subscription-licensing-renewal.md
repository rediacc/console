---
title: "Licencijų pratęsimas įrenginiuose"
description: "Kaip įrenginiai patys prasitęsia licencijas neprižiūrimoms atsarginėms kopijoms ir kaip suprasti užblokuotą atsarginę kopiją."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: lt
sourceHash: "eae778938efb6be3"
---

# Licencijų pratęsimas įrenginiuose

Suplanuotos atsarginės kopijos daromos be priežiūros, ir joms reikia nepasibaigusios licencijos. Atšakos licencija galioja daugiausia 7 dienas, o įrenginiuose nėra paskyros prisijungimo duomenų. Šią spragą užpildo savarankiškas pratęsimas: įrenginys pratęsia licenciją pagal savo įdiegtąją, be žetono ir be prisijungimo.

## Kaip veikia pratęsimas

Kiekvienoje licencijoje įrašytas ją pasirašiusio paskyrų serverio adresas. Įrenginys pateikia tam serveriui savo įdiegtą licenciją, serveris patikrina savo paties parašą ir grąžina naują, iš naujo galiojančią licenciją. Įrenginys ją įdiegia ir vėl patikrina. Įrenginys, aptarnaujantis du paskyrų serverius, pratęsia licencijas kiekviename. Po virtualiosios mašinos perkėlimo pratęsimas licenciją ir iš naujo susieja su įrenginiu.

Kiekviena suplanuota atsarginė kopija pirmiausia mėgina pratęsti licenciją. Tai tik mėginimas: atsisakymas, tinklo problema ar senesnis Rediacc agentas niekada nesutrukdo pačiai kopijai. Licencijas taip pat galima atnaujinti rankiniu būdu iš darbo kompiuterio:

```bash
rdc plan refresh -m <machine>
```

Kai esate prisijungę, komanda iš paskyros dar kartą gauna įrenginio licencijas. Neprisijungus įrenginys pats pratęsia savo licencijas, kurioms atėjo laikas, kaip ir prieš atsarginę kopiją.

Viena saugykla, kurios prenumerata nutrūkusi, neblokuoja kitų tame pačiame įrenginyje.

## Kodėl atsisakoma pratęsti

| Priežastis | Sprendimas |
|---|---|
| Prenumerata nutrūkusi, sustabdyta arba jos lengvatinis laikotarpis baigėsi | Atsiskaitymas. Pratęsimas atsinaujina, kai prenumerata vėl aktyvi |
| Delegavimo sertifikatas pasibaigęs arba atšauktas | Pratęskite sertifikatą savo serveriuose įdiegtame paskyrų serveryje |
| Įrenginys nebesutampa, o 40 dienų lengvatinis laikotarpis praėjo | Išduokite licenciją iš naujo dabartiniam įrenginiui |

Pratęsti niekada neatsisakoma dėl įrenginių skaičiaus ar dėl to, kad įrenginys buvo pašalintas.

Atsisakius pratęsti, įdiegta licencija nepakeičiama, ir įrenginys veikia su ja, kol ji galutinai nustoja galioti.

## Užblokuotos atsarginės kopijos priežastis

Kai licencijavimas neleidžia daryti atsarginės kopijos, įrenginys tai užregistruoja. Patikrinkite komanda:

```bash
rdc machine status <machine> --licenses
```

Stulpelyje `backups` rodoma `BLOCKED` su priežastimi, o tas pats tekstas po lentele išvedamas kaip klaida. Stulpelis `renewed` rodo paskutinio neprižiūrimo pratęsimo rezultatą, įskaitant serverio atsisakymo kodą, pagal kurį atsiskaitymo problemą atskirsite nuo sertifikato problemos. Sėkmingas pratęsimas arba patikrą praėjusi atsarginė kopija žymą panaikina. Nieko patvirtinti nereikia.

## Susiję puslapiai

- [Ko reikia kiekvienai operacijai](/lt/docs/subscription-licensing-operations)
- [Įrenginiai ir klasteriai](/lt/docs/subscription-licensing-slots)
- [Licencijų grandinė ir delegavimas](/lt/docs/license-chain)
