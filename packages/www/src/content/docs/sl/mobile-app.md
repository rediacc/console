---
title: Mobilna aplikacija
description: Opozorila v brskalniku in aplikaciji iz trgovine, nastavitev strežnika, odklepanje s telefonom in nepodpisane preizkusne gradnje aplikacije Rediacc.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: sl
sourceHash: "3f0caea4971b12db"
---

# Mobilna aplikacija

Aplikacija Rediacc je tanka izvorna lupina okoli spletnega portala. Odpre portal strežnika, na katerem je uporabniški račun, zato se vsak zaslon ujema s tem strežnikom.

## Opozorila

Opozorila vsebujejo samo identifikatorje, nikoli podatkov repozitorijev, in odprejo odobritev, zadevo ali samodejni klepet, na katerega se nanašajo.

- **Opozorila v brskalniku** delujejo v vsaki postavitvi. Portal lahko iz brskalnika namestite kot aplikacijo, brskalnik pa pokaže sistemsko obvestilo, tudi ko je zavihek zaprt. Vklopite jih na kartici z nastavitvami.
- **Opozorila aplikacije iz trgovine** so izvorna obvestila, ki jih pošilja oblak Rediacc. Postavitve, ki jih upravlja podjetje, jih posredujejo šele, ko skrbnik vklopi posredovanje. Posredovanje prenaša identifikator postavitve in neprepoznaven identifikator, nikoli vsebine.

## Izbira strežnika

Prvi zaslon vpraša, na katerem strežniku Rediacc je uporabniški račun. Oblak Rediacc ponuja eu, us in asia. Podjetje, ki Rediacc poganja samo, vnese svoj naslov, na primer `https://portal.example.com`. Naslov se pred shranjevanjem preveri z javnimi podatki strežnika in njegovo različico API. Shranite lahko več strežnikov, aplikacija pa odpre izbranega.

## Odklepanje s telefonom

Za odklepanje konfiguracije se uporabi ključ za dostop na telefonu. Ključ se odklene na telefonu in strežnik ga nikoli ne vidi. Pri lastnem strežniku se iOS prijavi prek sistemskega okna za spletno preverjanje pristnosti na straneh tega strežnika.

## Nepodpisane gradnje

Preizkusne gradnje so nepodpisane, dokler ni računov v trgovinah: razhroščevalni APK za Android, sveženj za Android in gradnja za simulator iOS. Na [strani Prenosi](/sl/downloads) so navedene s kontrolnimi vsotami SHA-256, in preden gradnjo namestite, jo preverite z njeno kontrolno vsoto. Gradnje za Android tečejo na emulatorju s preizkusnim ponudnikom poverilnic, zato se potek odklepanja preizkusi brez fizičnega telefona.
