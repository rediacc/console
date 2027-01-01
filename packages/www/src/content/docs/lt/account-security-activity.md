---
title: Veikla, seansai ir nustatymai
description: Peržiūrėkite prisijungimo seansus ir paskyros įvykius, tvarkykite profilį, slaptažodį ir dviejų veiksnių nustatymus.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: lt
sourceHash: "26539a11dfb215b1"
---

# Veikla, seansai ir nustatymai

Asmeniniam saugumui skirti du portalo puslapiai: „Veikla“ rodo, kas, ką ir iš kur padarė, o paskyros nustatymuose yra prisijungimo duomenys.

## Veikla ir seansai

Puslapyje „Veikla“, adresu **/account/activity**, išvardyti visi aktyvūs seansai su jų IP adresu ir įrenginiu.

- **Atšaukti** užbaigia vieną seansą.
- **Atšaukti kitus seansus** užbaigia visus, išskyrus dabartinį.

Po seansais yra įvykių istorija su tipo filtru, kiekvieno įvykio šaltiniu ir vykdytoju, o **Išsamiau** atveria visą įrašą.

Istorija turi dvi apimtis. „Asmeninė“ rodo tik paties nario įvykius. „Organizacija“ savininkams ir administratoriams rodo visų narių įvykius, o apimties parinkiklis susiaurina juos iki dabartinės komandos arba visų komandų.

`rdc` į šią istoriją įrašo savo komandas įrenginiuose. Tokiame įvykyje yra įrenginio ir programos pavadinimai, komanda, jos rezultatas, o nepavykus, ir klaidos tekstas. Jis saugomas tris mėnesius. [Savo valdomame paskyrų serveryje](/lt/docs/on-premise) jis saugomas tiek pat, kiek ir kiti ten esantys įvykiai.

## Paskyros nustatymai

Nustatymų lango skirtuke „Paskyra“, adresu **/account/settings**, yra prisijungimo duomenys. Saugumo suvestinėje rodomas aktyvių seansų skaičius ir naujausias saugumo įvykis su nuoroda į puslapį „Veikla“.

- **Profilis.** Įmonės pavadinimas ir paskyros el. paštas. El. pašto pakeitimas patvirtinamas laišku.
- **Rodomas vardas.** Pakeitimas pateikiamas nurodant priežastį ir įsigalioja, kai jį patvirtina administratorius. Prie laukiančio ar atmesto prašymo rodoma jo pastaba.
- **Slaptažodis.** Pakeiskite dabartinį slaptažodį arba nustatykite jį paskyroje, į kurią jungiamasi tik prisijungimo nuorodomis.
- **Dviejų veiksnių autentifikavimas.** Įjunkite autentifikavimo programėlę arba išjunkite ją įvesdami patvirtinimo kodą.
- **Atsiliepimų ataskaitos.** Pasirinkite, ar CLI klaidų ataskaitomis dalijamasi su organizacijos administratoriais ir ar konsolė siūlo išsiųsti pranešimą apie klaidą, kai gedimą sukelia Rediacc problema.

## Susiję puslapiai

- [Paskyros saugumas ir API](/lt/docs/account-security)
- [Paskyros tvarkymas](/lt/docs/account-management)
