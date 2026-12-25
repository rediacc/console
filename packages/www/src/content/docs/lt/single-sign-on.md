---
title: Bendrasis prisijungimas ir susietos paskyros
description: Prisijunkite su Google, GitHub, Microsoft ar GitLab, susiekite šias paskyras su viena Rediacc paskyra ir sužinokite, kaip seansai priskiriami vienai organizacijai.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: lt
sourceHash: "8e3fac202dd4dc98"
---

# Bendrasis prisijungimas ir susietos paskyros

Socialinis prisijungimas leidžia patekti į portalą su jau turima Google, GitHub, Microsoft ar GitLab paskyra. Jis prieinamas visuose planuose. Tiekėjas prisijungimo puslapyje rodomas tik tada, kai serveryje jis sukonfigūruotas.

## Socialinis prisijungimas

1. Prisijungimo puslapyje pasirinkite mygtuką **Tęsti su** su norimo tiekėjo pavadinimu.
2. Tiekėjas paprašo sutikimo ir grąžina į Rediacc.
3. Trumpas patvirtinimo puslapis **/account/sso/continue** užbaigia prisijungimą.

Kiekvienas tiekėjas turi patvirtinti el. pašto adresą, o tiekėjo paskyra, kuri to negali, atmetama:

- **Google.** El. paštas turi būti patvirtintas.
- **GitHub.** Paskyroje turi būti patvirtintas pagrindinis el. paštas, o pati paskyra turi būti sukurta bent prieš 7 dienas.
- **Microsoft.** Priimamos asmeninės ir darbo paskyros. Paskyra atpažįstama pagal jos nuomininką (tenant) ir objekto identifikatorių, todėl tas pats žmogus dviejuose nuomininkuose laikomas dviem paskyromis.
- **GitLab.** El. paštas turi būti patvirtintas gitlab.com.

Paskyra atpažįstama pagal pastovų tiekėjo identifikatorių, niekada pagal el. paštą, todėl pakeitus el. paštą pas tiekėją, atveriama ta pati Rediacc paskyra.

## Susiejimas su esama paskyra

Kai tiekėjo el. paštas sutampa su esamos Rediacc paskyros, niekas nesusiejama automatiškai. Susiejimas užbaigiamas tik įvykdžius vieną iš šių sąlygų:

- Naršyklėje jau yra tos paskyros seansas.
- Įvedamas 6 skaitmenų kodas, išsiųstas paskyros el. pašto adresu.

Jei paskyros su tokiu el. paštu nėra, o registracija atvira, paskyra sukuriama, ir el. paštas pažymimas kaip patvirtintas. Iš [uždarytos šalies](/lt/docs/installation#closed-countries) paskyra nesukuriama. Šalyje, kurioje paskyra skirta tik darbui, prisijungus socialine paskyra Rediacc paskyra nesukuriama: pirmajai registracijai reikia el. pašto adreso ir patvirtinimo, kad ji bus naudojama darbui. Įmonės režimu veikiančiame egzemplioriuje registracija uždaryta, o socialinis prisijungimas išjungtas, kol savininkas jo neįjungia.

**Nustatymai** išvardija susietas paskyras. Atsiejus paskyrą baigiami visi seansai, pradėti prisijungus per tą tiekėją. Vienintelio likusio prisijungimo būdo atsieti negalima, todėl pirmiausia turi būti slaptažodis ar kitas tiekėjas.

## Prisijungimo duomenų užraktas

Socialine paskyra pradėtas seansas nėra prisijungimo duomenimis patvirtintas seansas. Prašymas pakeisti slaptažodį, užregistruoti prieigos raktą, nustatyti ar išjungti dviejų veiksnių autentifikavimą, pakeisti el. paštą, keisti atkūrimo duomenis ar atsieti paskyrą atmetamas su 403 `LOCAL_FACTOR_REQUIRED`, kol seanse nepatvirtintas vietinis veiksnys. Naujas autentifikavimo programėlės kodas ar prieigos rakto patikra tame pačiame seanse panaikina užraktą 10 minučių. Prisijungimo nuoroda (magic link) ar slaptažodis neįskaitomi, o kito seanso įrodymas nieko neleidžia.

Be to, socialiniai seansai baigiasi praėjus 12 valandų po prisijungimo, kad ir kiek jais naudotasi.

## Organizacijai priskirti seansai

Kiekvienas seansas priklauso vienai organizacijai, pasirenkamai prisijungiant. Jei organizacijų kelios ir nė viena nenurodyta, seansas priskiriamas paskutinei naudotai.

- Į užklausą, kurioje nurodyta kita organizacija, atsakoma 403 `ORG_SESSION_MISMATCH`, o portalas užrakina visas atrakintas konfigūracijų duomenų saugyklas.
- Portalo darbo srities meniu pasirinkus kitą organizaciją, atveriamas naujas jai priskirtas seansas, o senasis baigiamas. Socialinio seanso perjungti negalima, o organizacija, reikalaujanti savo prisijungimo, atsako 403 `SSO_REQUIRED` ir pateikia prisijungimo URL.
- Į serverio atšauktą seansą atsakoma 401 `SESSION_REBIND`. Seansai, sukurti iki šio priskyrimo atsiradimo, turi prisijungti dar kartą.

CLI šiuos atsakymus paverčia suprantamais pranešimais. Po tokio pranešimo vėl prisijunkite su `rdc auth login` arba pranešime pateiktu prisijungimo URL ir pakartokite komandą.
