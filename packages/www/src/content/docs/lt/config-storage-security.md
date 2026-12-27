---
title: Konfigūracijų duomenų saugyklos saugumas
description: "Ar Rediacc gali perskaityti išsaugotus slaptažodžius ir raktus? Ką apsaugo konfigūracijų duomenų saugykla, ko ji apsaugoti negali ir kaip ištaisyti dažnas klaidas."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: lt
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Konfigūracijų duomenų saugyklos saugumas

Rediacc negali perskaityti slaptažodžių, raktų ar kitų reikšmių iš išsaugotos konfigūracijos, nes jos serveryje nėra rakto, kuris ją atvertų. Kitaip yra su komanda ar pokalbiu, kurie vykdomi debesijos komandų paslaugoje: ši paslauga reikalingas dalis ribotam laikui atveria savo darbinėje atmintyje ([ką ji atveria ir kiek laikui](/lt/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Konfigūracijų duomenų saugykla sukurta taip, kad serveryje saugomų duomenų pažeidimas neatskleistų konfigūracijos. Pakeistą žiniatinklio programą teikiantis serveris yra kitas atvejis. Šiame puslapyje nurodyta, kas apsaugota, ko negali sustabdyti joks sprendimas ir kaip išspręsti dažnas klaidas.

## Kas apsaugota

Išsaugotos konfigūracijos išlieka konfidencialios net pažeidus serverį: jame nėra organizacijos rakto, atrakinimo paslapties ar privačiojo rakto. Kiekviena konfigūracija susieta su savo duomenų saugykla, komanda ir versija, todėl serveris negali nepastebėtai sukeisti ar pakeisti konfigūracijos.

Pagal numatytuosius nustatymus komandos atskiriamos **serverio prieigos kontrole, o ne kriptografine izoliacija**: visų komandų konfigūracijas šifruoja vienas organizacijos raktas, o kurių komandų duomenis narys gali skaityti, užtikrina serveris. Įjungus [komandų izoliaciją](/lt/docs/config-storage#team-isolation), kiekviena komanda turi savo raktą; organizacijos perėjimas prie jos šioje versijoje negalimas.

## Ko negali sustabdyti joks sprendimas

Programuotojo įrankiai paties žmogaus atrakintoje naršyklėje, scenarijus, veikiantis puslapyje, kol šis atrakintas, kenkėjiška žiniatinklio programa, kurią pateikia nepatikimas serveris, ir prieigą prie puslapio turintys naršyklės plėtiniai.

## Ką serveris gali ir ko negali

| Serveris gali | Serveris negali |
|---|---|
| Matyti konfigūracijų ID, komandas, versijų numerius, laiko žymas, duomenų blokų (blob) dydžius, laukų skaičių ir tipus, klientų IP adresus | Matyti įrenginių, saugyklų ar duomenų saugyklų pavadinimus (jie paslėpti) ar bet kurią konfigūracijos reikšmę |
| Matyti konfigūracijos šifruotų dalių skaičių (kiekvienas įrenginys, saugykla ir DI tiekėjas yra atskira dalis, kaip ir nustatymai bei raktai), taigi matyti, kad dalis buvo pridėta ar pašalinta | Matyti dalies pavadinimą |
| Atmesti, uždelsti ar ištrinti konfigūracijas ir jų istoriją | Pateikti vienos konfigūracijos turinį kaip kitos ar jį redaguoti taip, kad įrenginys to nepastebėtų |
| Pateikti seną versiją įrenginiui, niekada nemačiusiam naujesnės | Pateikti CLI senesnę versiją nei ta, kurią ji jau matė |
| Nuslėpti nuo jūsų versiją arba pasilikti jūsų ištrintos versijos kopiją | Pateikti vieną versiją kaip kitą |

## Naršyklėje

- Organizacijos raktas lieka viename naršyklės foniniame procese (worker), ir jo negalima eksportuoti. Vienas atrakinimas galioja visiems atvertiems skirtukams.
- Paslaptys rodomos paslėptos, o atskleidžiama po vieną reikšmę 2 minutėms.
- Konfigūracija užsirakina paprašius, atsijungus arba praėjus nario pasirinktam neveiklumo laikui (nuo 5 minučių iki 4 valandų, numatyta 30 minučių), kurį riboja organizacija. Užrakinimas taip pat baigia komandų seansus ir režimą „Leisti rizikingai“.

## Kitos apsaugos priemonės

- **Trinti galima tik žinant.** Norint pašalinti įrašytą reikšmę, reikia įrodyti, kad ji buvo žinoma, todėl dalinę prieigą turintis agentas negali tyliai pašalinti laukų.
- **Keičiami žetonai.** Konfigūracijos žetonai keičiami su kiekviena užklausa, susieti su pirmojo naudojimo IP adresu ir nustoja galioti po 7 dienų nenaudojimo.
- **Užšifruota ir saugant.** Vietinio podėlio ir žetonų failuose paslaptys laikomos tik šifruotu tekstu su raktu iš operacinės sistemos raktų saugyklos (keyring), todėl nukopijuotas konfigūracijos failas ar atsarginė kopija jų neatskleidžia, kol įjungtas užšifravimas (jį išjungia `rdc config seal off` ir `REDIACC_SECRET_STORE=file`; žr. [Konfigūracijų duomenų saugyklos registravimas ir sinchronizavimas](/lt/docs/config-storage-sync)).
- **Atšaukimas.** Pašalinus narį, jo raktai ir žetonai ištrinami iš karto. Tai, ką jis jau atsisiuntė, lieka jo įrenginyje, o kitas rakto pakeitimas neleidžia senuoju raktu atverti vėlesnių versijų.

## Trikčių šalinimas

| Klaida | Priežastis | Sprendimas |
|---|---|---|
| PRF not supported | Prieigos raktas negali sukurti PRF paslapties | Naudokite jį kaip tvirtinimo raktą, o atrakinkite su PRF teikėju arba telefonu per QR |
| X25519 not supported | Naršyklė per sena | Atnaujinkite į Chrome 133+, Edge 133+, Firefox 130+ arba Safari 17+ |
| Already configured | Organizacija jau turi duomenų saugyklą | Tvarkykite ją adresu `/account/config-storage` |
| Token expired | 7 dienas nebuvo veiklos arba pasikeitė tinklas | Paleiskite `rdc auth login` arba `rdc vault enable` |
| Config came back at an older version | Serveris grąžino senesnę kopiją nei ta, kurią įrenginys jau matė | Bandykite dar kartą, o jei kartojasi, praneškite |
| Cannot remove last member | Duomenų saugykla būtų užrakinta visam laikui | Pirmiausia pridėkite kitą narį |
| Approval refused | Komanda pasikeitė po patvirtinimo arba patvirtinimas jau panaudotas | Paleiskite komandą dar kartą ir ją patvirtinkite |

## Susiję puslapiai

- [Konfigūracijų duomenų saugykla](/lt/docs/config-storage)
- [Saugumo modelis](/lt/docs/security-model)
- [Tarpinis serveris ir vykdytojas](/lt/docs/proxy-and-executor)
