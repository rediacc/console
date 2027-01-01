---
title: "Reagavimas į saugumo incidentus"
description: "Kaip Rediacc tvarko savo saugumo incidentus: etapais teikiami pranešimai klientams, BDAR 33 straipsnio 3 dalies laukai, pranešimo pagal CRA kelias ir ką gauna klientai."
category: "Legal"
tags:
  - security
  - compliance
subcategory: foundations
order: 10
language: lt
sourceHash: "5872c4e2491707fc"
---

Šiame puslapyje aprašoma, kas vyksta, kai saugumo incidentas ištinka pačią Rediacc, pavyzdžiui, pažeidžiamos jos sistemos arba aktyviai išnaudojamas jos produktų pažeidžiamumas. Incidentus kliento saugyklose tiria ir apie juos praneša pats klientas, o Rediacc suteikia įrodymų rinkimo priemones ([Reagavimas į incidentus](/lt/docs/incident-response)). Išorės pranešimai apie pažeidžiamumus tvarkomi pagal [atskleidimo politiką](/lt/docs/security-disclosure-policy).

## Etapai

Kiekvieno incidento laikas pradedamas skaičiuoti, kai Rediacc apie jį sužino. Informacija teikiama etapais, nes visas vaizdas retai žinomas pirmąją dieną, o BDAR 33 straipsnio 4 dalis leidžia informaciją teikti dalimis.

| Etapas | Terminas | Turinys |
|---|---|---|
| Ankstyvasis įspėjimas | Per 24 valandas | Kas kol kas žinoma ir ar įtariami piktavališki veiksmai |
| Pranešimas | Per 72 valandas | Incidento pobūdis, pradinis įvertinimas ir priimtos priemonės |
| Galutinė ataskaita | Per vieną mėnesį nuo pranešimo; 14 dienų nuo tada, kai atsiranda aktyviai išnaudojamo pažeidžiamumo taisomoji ar poveikį mažinanti priemonė | Išsamus aprašymas, pagrindinė priežastis, taikytos ir tebetaikomos priemonės |

## 33 straipsnio 3 dalies laukai

Kiekviename etape pateikiami keturi BDAR 33 straipsnio 3 dalies punktai:

1. Pažeidimo pobūdis su duomenų subjektų ir įrašų kategorijomis ir apytiksliu skaičiumi.
2. Kontaktinio asmens ar punkto vardas ir kontaktiniai duomenys.
3. Tikėtinos pasekmės.
4. Priimtos ar siūlomos priemonės, įskaitant priemones neigiamam poveikiui sumažinti.

Dar nežinoma reikšmė taip ir pažymima, nurodant datą, iki kurios ji bus žinoma.

## Ką gauna klientai

Kai incidentas paveikia organizaciją:

- Kiekvienas etapas pateikiamas kaip pranešimas portale ir el. laiškas savininkams, administratoriams ir saugumo kontaktui. Pranešimų nuostatos netaikomos, nes tai saugumo pranešimai.
- Portalo juosta nukreipia į incidento puslapį, kuriame rodomi visi paskelbti etapai.
- Kiekviename etape siūlomas STIX 2.1 paketas su pažeidimo požymiais saugumo įrankiams.

Nepaveikta organizacija nieko negauna. Saugumo kontaktą portale nustato savininkai ir administratoriai.

## Pranešimas priežiūros institucijoms

- **BDAR.** Kai Rediacc yra duomenų tvarkytojas, duomenų valdytojas nepagrįstai nedelsiant informuojamas etapais teikiamu pranešimu (33 straipsnio 2 dalis), o ar pranešti savo institucijai, sprendžia duomenų valdytojas. Kai Rediacc yra duomenų valdytojas, apie incidentą, jei įmanoma, per 72 valandas pranešama kompetentingai priežiūros institucijai (33 straipsnio 1 dalis).
- **Kibernetinio atsparumo aktas.** Nuo 2026 m. rugsėjo 11 d. Reglamento (ES) 2024/2847 14 straipsnis reikalauja, kad gamintojas apie aktyviai išnaudojamą pažeidžiamumą ar didelį incidentą praneštų paskirtajai CSIRT ir ENISA per bendrą pranešimų platformą tais pačiais 24 valandų, 72 valandų ir galutinio pranešimo etapais. Vienas incidento įrašas naudojamas ir pranešimui klientui, ir pateikimui institucijoms.

## Pranešimas apie įtariamą incidentą

Kiekvienas, įtariantis su Rediacc susijusį incidentą, įskaitant klientą, pastebėjusį netikėtą Rediacc komponento elgesį, rašo adresu [security@rediacc.com](mailto:security@rediacc.com).

## Susiję puslapiai

- [Pažeidžiamumų atskleidimo politika](/lt/docs/security-disclosure-policy)
- [Reagavimas į incidentus](/lt/docs/incident-response)
- [Incidentų ataskaitos](/lt/docs/incident-reports)
