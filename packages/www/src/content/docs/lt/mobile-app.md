---
title: Mobilioji programėlė
description: Įspėjimai naršyklėje ir parduotuvės programėlėje, serverio nustatymas, atrakinimas telefonu ir nepasirašytos bandomosios Rediacc programėlės versijos.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: lt
sourceHash: "3f0caea4971b12db"
---

# Mobilioji programėlė

Rediacc programėlė yra paprasta telefono sistemos programa, kurioje veikia žiniatinklio portalas. Ji atveria to serverio, kuriame yra paskyra, portalą, todėl kiekvienas ekranas atitinka tą serverį.

## Įspėjimai

Įspėjimuose perduodami tik identifikatoriai, niekada ne saugyklų duomenys, o juos palietus atveriamas nurodytas patvirtinimas, byla ar automatinis pokalbis.

- **Naršyklės įspėjimai** veikia visuose diegimuose. Portalą galima įdiegti iš naršyklės kaip programą, o naršyklė rodo sistemos pranešimą net užvėrus skirtuką. Įjunkite juos nustatymų kortelėje.
- **Parduotuvės programėlės įspėjimai** yra telefono sistemos pranešimai, siunčiami iš Rediacc debesijos. Įmonės valdomi diegimai juos persiunčia tik administratoriui įjungus persiuntimą. Persiunčiamas tik diegimo identifikatorius ir nieko neatskleidžiantis pranešimo identifikatorius, niekada ne turinys.

## Serverio pasirinkimas

Pirmame ekrane klausiama, kuriame Rediacc serveryje yra paskyra. Rediacc debesija siūlo eu, us ir asia. Įmonė, Rediacc laikanti savo serveriuose, įveda savo adresą, pavyzdžiui, `https://portal.example.com`. Prieš įrašant adresas patikrinamas pagal viešą serverio informaciją ir jo API versiją. Galima įrašyti kelis serverius, o programėlė atveria pasirinktąjį.

## Atrakinimas telefonu

Konfigūracija atrakinama prieigos raktu telefone. Raktas atrakinamas telefone, ir serveris jo niekada nemato. Naudojant savo serverį, iOS prisijungia per sistemos žiniatinklio autentifikavimo langą paties serverio puslapiuose.

## Nepasirašytos versijos

Kol nėra parduotuvių paskyrų, bandomosios versijos yra nepasirašytos: Android derinimo APK, Android paketas (bundle) ir iOS simuliatoriaus versija. [Atsisiuntimų puslapyje](/lt/downloads) jos pateiktos su SHA-256 kontrolinėmis sumomis; prieš diegiant versiją reikia patikrinti pagal jos kontrolinę sumą. Android versijos veikia emuliatoriuje su bandomuoju prisijungimo duomenų teikėju, todėl atrakinimo eiga išbandoma be fizinio telefono.
