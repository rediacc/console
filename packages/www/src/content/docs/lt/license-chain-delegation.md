---
title: "Delegavimo sertifikatai"
description: "Galiojimo taisyklės, vieno aktyvaus sertifikato riba ir delegavimo sertifikatų tvarkymas portale diegimams savo serveriuose."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: lt
sourceHash: "a3d1a527c6db0f6e"
---

# Delegavimo sertifikatai

Delegavimo sertifikatas įgalioja diegimą jūsų serveriuose pasirašyti licencijas savo raktu, neviršijant prenumeratos ribų. Organizacijoms, kurių įrenginiai pasiekia Rediacc paskyrų serverį, jo nereikia. Portalo puslapį **/account/delegation-certs** mato kiekvienas klientas, o nuo plano priklauso tik galiojimo ribos.

## Kas yra sertifikate

Sertifikate nurodyta prenumerata ir įrašytos jos plano ribos: įrenginiai, saugyklos dydis ir mėnesiniai išdavimai. Jame taip pat nustatyta bendra išdavimų riba, jūsų serverio viešasis raktas, grandinės pradžios taškas ir galiojimo laikotarpis. Jį pasirašo Rediacc, todėl jo redaguoti negalima.

## Galiojimas

| Planas | Numatytasis galiojimas | Didžiausias |
|---|---|---|
| Free | 15 dienų | 30 dienų |
| Professional | 60 dienų | 120 dienų |
| Business | 90 dienų | 180 dienų |
| Enterprise | 120 dienų | 365 dienos |

Numatytoji trukmė taikoma, kai trukmė nenurodyta, o didžiausia yra ilgiausia, kurios galima prašyti. Pagalbos tarnyba gali prenumeratai nustatyti savą reikšmę nuo 1 iki 365 dienų, kuri pakeičia ir numatytąją, ir didžiausią. Be to, kiekvieno sertifikato galiojimas ribojamas prenumeratos pabaigos data ir 3 dienų lengvatiniu laikotarpiu, todėl mėnesinių prenumeratų sertifikatai derinami su atsiskaitymo ciklu.

Kūrimo lange rodoma, kiek sertifikatas iš tikrųjų galios, ir nurodoma, kodėl trukmė sutrumpinta: dėl plano ribos, prenumeratos pakeistos reikšmės arba prenumeratos pabaigos.

Automatiškai pratęsiami diegimai atnaujina sertifikatą, kai lieka maždaug trečdalis galiojimo laiko, bet niekada ne anksčiau kaip likus nustatytam dienų skaičiui iki galiojimo pabaigos (numatyta 14).

## Vienas aktyvus sertifikatas

Prenumerata turi daugiausia vieną aktyvų sertifikatą. Kiekvienas diegimas kvotas tikrina pagal savo vietinį žurnalą, todėl keli sertifikatai kvotą padaugintų, o suderinti jos nebūtų kaip. Kiekvienai aplinkai, pavyzdžiui, gamybinei, bandomajai ir atkūrimo po avarijos, reikia atskiros prenumeratos.

Kuriant antrą sertifikatą, parodomas langas su dviem pasirinkimais:

- **Pratęsti (rekomenduojama).** Pratęsia esamą grandinę. Jau išduotos licencijos veikia toliau.
- **Panaikinti ir sukurti naują.** Pradeda naują grandinę. Pagal senąjį sertifikatą išduotos licencijos nustoja būti patvirtinamos, kai baigiasi jo galiojimas. Naudokite tik tada, kai pereinate į naują diegimą su kitu raktu arba kai raktas pateko į svetimas rankas.

Vienai prenumeratai per slenkančias 24 valandas leidžiama ne daugiau kaip 10 kūrimo bandymų, įskaitant nepavykusius. Portale rodoma, kada galima bandyti dar kartą.

## Kas ką gali daryti

| Veiksmas | Savininkas | Administratorius | Narys |
|---|---|---|---|
| Peržiūrėti sąrašą, sertifikatą, atsisiųsti | Taip | Taip | Taip |
| Sukurti, atšaukti, išduoti automatinio pratęsimo žetoną, apdoroti atskirto tinklo pratęsimą | Taip | Taip | Ne |

## Įjunkite automatinį pratęsimą

`rdc server install` jį įjungia, kai sertifikatą išduoda prisijungusi paskyra. Komanda sukuria žetoną ir įrašo `UPSTREAM_URL` ir `UPSTREAM_API_KEY` reikšmes į serverio nustatymus. Portale mygtuko šiam žetonui nėra.

Žetono galiojimas niekada nesibaigia, ir jis nesuteikia prieigos prie paskyros: juo galima pratęsti sertifikatą ir, jei įjungta tiesioginių (push) pranešimų perdavimo paslauga, juos siųsti. Aplinkos nustatymai aprašyti puslapyje [Diegimas savo serveriuose](/lt/docs/on-premise).

## Susiję puslapiai

- [Licencijų grandinė ir delegavimas](/lt/docs/license-chain)
- [Pratęsimas ir auditas be išorinio ryšio](/lt/docs/license-chain-air-gapped)
- [Diegimas savo serveriuose](/lt/docs/on-premise)
