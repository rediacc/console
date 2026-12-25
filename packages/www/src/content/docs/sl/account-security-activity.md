---
title: Dejavnost, seje in nastavitve
description: Preglejte prijavne seje in dogodke uporabniškega računa ter upravljajte profil, geslo in dvofaktorske nastavitve.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: sl
sourceHash: "26539a11dfb215b1"
---

# Dejavnost, seje in nastavitve

Osebno varnost pokrivata dve strani portala: Dejavnost pokaže, kdo je kaj naredil in od kod, v nastavitvah uporabniškega računa pa so podatki za prijavo.

## Dejavnost in seje

Stran Dejavnost na **/account/activity** navaja vse prijavljene seje z njihovim naslovom IP in napravo.

- **Prekliči** konča eno sejo.
- **Prekliči druge seje** konča vse razen trenutne.

Pod sejami je zgodovina dogodkov s filtrom po vrsti, virom in akterjem vsakega dogodka ter možnostjo **Poglej podrobnosti** za celoten zapis.

Zgodovina ima dva obsega. Obseg Osebno prikaže samo dogodke člana. Obseg Organizacija lastnikom in skrbnikom prikaže dogodke vseh članov, izbirnik obsega pa jih zoži na trenutno ekipo ali na vse ekipe.

`rdc` v to zgodovino dodaja svoje ukaze na strojih. Tak dogodek vsebuje imeni stroja in aplikacije, ukaz, njegov rezultat in po neuspehu besedilo napake. Hrani se tri mesece. Na [strežniku uporabniških računov v lastnem gostovanju](/sl/docs/on-premise) se hrani tako dolgo kot tamkajšnji drugi dogodki.

## Nastavitve uporabniškega računa

Zavihek Uporabniški račun v oknu nastavitev na **/account/settings** vsebuje podatke za prijavo. Varnostni povzetek prikaže število aktivnih sej in zadnji varnostni dogodek s povezavo na Dejavnost.

- **Profil.** Ime podjetja in e-poštni naslov uporabniškega računa. Sprememba e-poštnega naslova se potrdi po e-pošti.
- **Prikazano ime.** Spremembo pošljete z razlogom, veljati pa začne, ko jo odobri skrbnik. Zahteva, ki čaka ali je zavrnjena, prikaže svojo opombo.
- **Geslo.** Spremenite trenutno geslo ali ga nastavite na uporabniškem računu, ki se prijavlja samo s povezavami za prijavo.
- **Dvofaktorsko preverjanje pristnosti.** Vklopite aplikacijo za preverjanje pristnosti ali jo izklopite s potrditvijo kode za preverjanje.
- **Poročila s povratnimi informacijami.** Izberite, ali se poročila o napakah iz CLI delijo s skrbniki organizacije in ali konzola ponudi pošiljanje poročila o napaki, ko neuspeh povzroči težava v Rediacc.

## Povezane strani

- [Varnost uporabniškega računa in API](/sl/docs/account-security)
- [Upravljanje uporabniškega računa](/sl/docs/account-management)
