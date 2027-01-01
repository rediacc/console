---
title: Aktivnost, sesije i postavke
description: Pregledajte sesije prijave i događaje korisničkog računa te upravljajte profilom, lozinkom i dvofaktorskom autentifikacijom.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: hr
sourceHash: "26539a11dfb215b1"
---

# Aktivnost, sesije i postavke

Osobnu sigurnost pokrivaju dvije stranice portala: Aktivnost pokazuje tko je što učinio i odakle, a postavke korisničkog računa sadrže podatke za prijavu.

## Aktivnost i sesije

Stranica Aktivnost na adresi **/account/activity** prikazuje sve prijavljene sesije s IP adresom i uređajem.

- **Opozovi** prekida jednu sesiju.
- **Opozovi ostale sesije** prekida sve osim trenutačne.

Ispod sesija nalazi se povijest događaja s filtrom po vrsti, izvorom i počiniteljem svakog događaja te naredbom **Prikaži pojedinosti** za cijeli zapis.

Povijest ima dva opsega. Osobno prikazuje samo događaje samog člana. Organizacija vlasnicima i administratorima prikazuje događaje svih članova, a izbornik opsega sužava ih na trenutačni tim ili na sve timove.

`rdc` u tu povijest dodaje svoje naredbe na strojevima. Takav događaj sadrži nazive stroja i aplikacije, naredbu, njezin rezultat i, nakon neuspjeha, tekst pogreške. Čuva se tri mjeseca. Na [vlastitom poslužitelju korisničkih računa](/hr/docs/on-premise) čuva se jednako dugo kao i ostali događaji ondje.

## Postavke korisničkog računa

Kartica Korisnički račun u dijaloškom okviru postavki, na adresi **/account/settings**, sadrži podatke za prijavu. Sigurnosni sažetak prikazuje broj aktivnih sesija i najnoviji sigurnosni događaj, s poveznicom na Aktivnost.

- **Profil.** Naziv tvrtke i adresa e-pošte korisničkog računa. Promjena adrese e-pošte potvrđuje se e-poštom.
- **Prikazani naziv.** Promjena se šalje s obrazloženjem i stupa na snagu kada je administrator odobri. Za zahtjev na čekanju ili odbijen zahtjev prikazuje se pripadajuća napomena.
- **Lozinka.** Promijenite trenutačnu lozinku ili je postavite na korisničkom računu koji se prijavljuje samo poveznicama za prijavu.
- **Dvofaktorska autentifikacija.** Omogućite aplikaciju za autentifikaciju ili je onemogućite potvrdom koda za provjeru.
- **Prijave pogrešaka.** Odaberite dijele li se izvješća o neuspjesima iz CLI-ja s administratorima organizacije i nudi li konzola slanje prijave pogreške kada neuspjeh uzrokuje problem u sustavu Rediacc.

## Povezano

- [Sigurnost korisničkog računa i API](/hr/docs/account-security)
- [Upravljanje korisničkim računom](/hr/docs/account-management)
