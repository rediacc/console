---
title: Portalo inventorius
description: "Ar kiekvienas serveris sveikas, matyti iš karto: kortelė kiekvienam įrenginiui ir kiek naudojama atsarginių kopijų duomenų saugyklos, įrenginių, DI kreditų."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: lt
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portalo inventorius

„Inventorius“ yra pradinis portalo puslapis adresu **/account/dashboard**. Jis iš pirmo žvilgsnio atsako į du klausimus: kiek plano išnaudota ir ar gera kiekvieno įrenginio būklė.

## Naudojimo juosta

Juostoje virš kortelių yra trys plytelės tokia tvarka:

- **Kopijų duomenų saugykla** rodo, kiek panaudota debesijos atsarginių kopijų vietos iš plano kvotos. Kai įrenginiai per pastarąsias 24 valandas praneša apie nepavykusias atsargines kopijas, plytelėje pridedamas jų skaičius ir kiek įrenginių atsakė.
- **Įrenginiai** rodo, kiek įskaičiuojamų įrenginių yra iš plane numatyto skaičiaus ir kiek iš jų nauji. Naujas įrenginys pradedamas įskaičiuoti po 7 dienų.
- **DI kreditai** rodo likusius kreditus arba „Naudojamas jūsų teikėjas“ (`Using your own provider`), kai organizacija naudoja savo modelių teikėją.

Kiekviena plytelė užsipildo atėjus jos atsakymui, todėl lėtas atsakymas niekada nestabdo kitų.

## Įrenginių kortelės

Po juosta kiekvienas atrakintos konfigūracijos įrenginys turi po kortelę. Prisijungusio įrenginio kortelėje rodoma:

- Matuokliai **Duomenų talpykla**, **Atmintis** ir **Konteineriai**.
- Operacinė sistema, vCPU skaičius ir veikimo trukmė.
- Saugyklos, sugrupuotos pagal būseną: veikiančios, prijungtos arba sustabdytos.
- **Atsarginės kopijos**: saugyklų, kurių atsarginės kopijos padarytos ir patikrintos, skaičius, paskutinio vykdymo senumas ir įspėjimas, kai veikianti saugykla neturi atsarginės kopijos.
- Ženkliukai: sertifikatai ir artimiausia jų galiojimo pabaiga, paskutinis duomenų saugyklos patikrinimas (scrub) ir galiojančios licencijos.

Neatsakantis įrenginys rodo kortelę „Nepasiekiamas“ su užuomina patikrinti, ar jis įjungtas ir pasiekiamas. Atnaujinimo mygtukas kortelėje iš naujo nuskaito tik tą įrenginį. **Rodyti įrenginį** atveria paties įrenginio puslapį.

Kortelėms reikia atrakintos konfigūracijos. Kol ji užrakinta, puslapyje rodomas pranešimas apie tai. Kai planas neapima žiniatinklio konsolės, puslapyje rodoma nuoroda į planą, o kai atrakintoje konfigūracijoje nėra nė vieno įrenginio, apie tai pranešama.

## Įrenginio arba saugyklos puslapis

Abu puslapiai prasideda nuo to, kokia yra padėtis. Skaičiai gaunami iš paties įrenginio praėjus kelioms sekundėms po puslapio atvėrimo.

Žemiau pateikti dažniausiai atliekami veiksmai, pavyzdžiui, kopija, atsarginė kopija su bandymu ar žvilgsnis į žurnalą. Šis įrenginys ar saugykla jau įrašyti. Toliau įrenginio puslapyje išvardytos jo saugyklos, o saugyklos puslapyje rodomi naujausi jos vykdymai. Visas komandų sąrašas atveriamas iš vienos eilutės dar žemiau.

**Pavadinimai be programos** išvardija saugyklas, kurias nustatymai nurodo įrenginiui, o įrenginys jų neturi. **Pašalinti pavadinimą** dar kartą patikrina įrenginį ir prieš ką nors pakeisdamas paklausia.

## Prašyti daugiau

Kiekvienoje naudojimo plytelėje organizacijos administratoriams yra mygtukas **Prašyti daugiau**. Jis atveria langą, kuriame nurodomas norimas kiekis ir neprivaloma pastaba. Pateikus prašymą, plytelėje vietoj mygtuko rodomas laukiantis kiekis. Vienu metu kiekvienos rūšies gali būti atviras tik vienas prašymas.
