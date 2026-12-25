---
title: "Pratęsimas ir auditas be išorinio ryšio"
description: "Pratęskite delegavimo sertifikatą be išeinančio ryšio, aptikite bendrai naudojamus sertifikatus ir sukonfigūruokite vietinio diegimo serverių el. paštą."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.2
language: lt
sourceHash: "e0bfa479a963d287"
---

# Pratęsimas ir auditas be išorinio ryšio

Vietinio diegimo, neturinčio išeinančios HTTPS prieigos, delegavimo sertifikatas pratęsiamas pasirašytu failu, kurį perkeliate rankiniu būdu.

## Sertifikato pratęsimas be interneto

1. Vietinio diegimo administratoriaus puslapyje pasirinkite **Download renewal request**. Faile yra vietinės grandinės padėtis, ir jį pasirašo diegimas.
2. Perkelkite failą į įrenginį, turintį prieigą prie portalo, naudodami USB laikmeną arba šifruotą el. laišką.
3. Portalo puslapyje **/account/delegation-certs** pasirinkite **Upload renewal request** ir nurodykite failą.
4. Atsisiųskite naują sertifikatą ir perkelkite jį atgal į vietinio diegimo serverį.
5. Įkelkite jį vietinio diegimo administratoriaus puslapyje.

Aukštesnio lygio serveris atmeta užklausą, jei ji senesnė nei 7 dienos, pasirašyta kitu raktu nei aktyvus sertifikatas arba jei nėra aktyvaus sertifikato, kurį būtų galima pratęsti. Jei užklausa atmesta dėl grandinės neatitikimo, aptiktas išsišakojimas (žr. toliau). Atmetus užklausą, dabartinis sertifikatas lieka galioti.

Kol failas perkeliamas, diegimas toliau išduoda licencijas. Įkėlus naują sertifikatą, diegimas jį priima, jei jis susiejamas su žinomu vietinio registro tašku. Sertifikatas, kuris lenkia vietinę grandinę arba jai prieštarauja, atmetamas su `chain-ahead` arba `chain-fork`. Įrašymo stabdyti nereikia.

## Išsišakojimo aptikimas

Du serveriai, veikiantys su vienu sertifikatu, sukuria dvi skirtingas grandines. Pratęstame sertifikate nurodoma jo paprašiusio serverio grandinės padėtis, o serveris, kurio grandinė tos padėties neatitinka, jį atmeta su `chain-ahead` arba `chain-fork`. Aukštesnio lygio serveris atmeta pratęsimą su `CHAIN_FORK_DETECTED`, kai pranešta padėtis prieštarauja licencijai, kurią jis pats išdavė tai prenumeratai. Vietinio diegimo serverio išduodamų licencijų jis nemato, todėl pastebi ne kiekvieną bendrai naudojamą sertifikatą.

## Auditas pagal užklausą

Tarp pratęsimų automatinio audito nėra. Jei dėl grandinės kyla abejonių, Rediacc pagalba gali palyginti kliento pateiktas grandinės padėtis su savo įrašais. Atsakymas būna vienas iš dviejų: grandinė galioja arba nurodomas pirmasis eilės numeris, ties kuriuo jos skiriasi.

## El. pašto perdavimas

Vietinio diegimo serveris paskyros el. laiškus (prisijungimo nuorodas, slaptažodžio atkūrimą, saugumo pranešimus) siunčia vienu iš dviejų perdavimo būdų, kuris pasirenkamas paleidžiant su `EMAIL_TRANSPORT`.

| Perdavimo būdas | Nustatymai |
|---|---|
| `ses` (numatytasis) | `AWS_SES_ACCESS_KEY_ID`, `AWS_SES_SECRET_ACCESS_KEY`, `AWS_SES_REGION`, `AWS_SES_FROM` |
| `smtp` | `EMAIL_TRANSPORT=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` |

Tinka bet kuris SMTP serveris, pavyzdžiui, Exchange, Postfix, SendGrid ar Mailgun. Abiem perdavimo būdais šablonai tie patys.

## Susiję puslapiai

- [Delegavimo sertifikatai](/lt/docs/license-chain-delegation)
- [Licencijų grandinė ir delegavimas](/lt/docs/license-chain)
- [Diegimas savo serveriuose](/lt/docs/on-premise)
