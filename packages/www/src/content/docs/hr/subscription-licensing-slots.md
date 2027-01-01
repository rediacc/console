---
title: "Strojevi i klasteri"
description: "Koliko strojeva pokriva licenca, zašto je novi stroj prvih 7 dana besplatan, što se događa iznad ograničenja i kako se broje klasteri."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.1
language: hr
sourceHash: "fe45ab4fe73577b3"
---

# Strojevi i klasteri

Licenca pokriva do 5 strojeva na kojima rade aplikacije kupca, sve istodobno. Novi je stroj prvih 7 dana besplatan, pa kratak test, selidba ili zamjena na drugom stroju ne trebaju dodatnu licencu. Broj licenci po paketu naveden je na [stranici s cijenama](/hr/pricing).

## Kako se stroj broji

<!-- proof: machine-limits, machine-judgement -->

- Stroj se broji od osmog dana nakon svoje prve licence za aplikaciju, sve dok neka aplikacija na njemu ima licencu čiji datum produljenja nije prošao.
- Istodobno je moguće onoliko novih strojeva koliko paket pokriva, a nikada više od 100, osim ako narudžba ne kaže drukčije. Nove radnje na još jednom stroju odbijaju se i ništa se ne stvara. Obnova vlastitih podataka kupca ondje ipak radi; uz stariji `rdc` najprije ga ažurirajte.
- Stroj se prepoznaje po identitetu hardvera i sustava. Stroj premješten na novi hardver ostaje isti stroj ako se njegova licenca osvježi u roku od 40 dana od njezina izdavanja, odnosno u roku od 72 sata na besplatnom paketu koji nikada nije plaćen. Ponovno instaliran sustav novi je stroj.
- Stroj koji samo pohranjuje poslanu kopiju, nikada pokrenutu, ne broji se.

| Paket | Pokriveni strojevi | Novi strojevi istodobno |
|---|---|---|
| Besplatni korisnički račun | 2 | 2 |
| Professional, besplatan za one koji ispunjavaju uvjete | 3 (1 dok odobrenje ne bude dovršeno) | 3 (1) |
| Professional | 5 po licenci | isti broj |
| Business | 5 po licenci | isti broj, najviše 100 |
| Enterprise | 5 po licenci ili broj iz narudžbe | 100 ili broj iz narudžbe |

## Uklanjanje stroja

<!-- proof: new-work-judgement -->

Uklonite stroj koji se više ne koristi i njegovo je mjesto odmah slobodno. Sve na njemu nastavlja raditi: aplikacije, produljenja licenci, sigurnosne kopije i obnova vlastitih podataka kupca. Samo nove radnje ondje čekaju 7 dana. Ako je stroj nakon 7 dana još u upotrebi, sam se vraća i ponovno se broji. Isključen stroj ostaje uklonjen. Vlasnik ili administrator može ukloniti bilo koji stroj i to poništiti u roku od 24 sata. Tijekom prvih 7 dana stroj može ukloniti i onaj tko ga je dodao te to poništiti na isti način.

## Iznad ograničenja

<!-- proof: machine-judgement, new-work-judgement -->

Kada je strojeva više nego što paket pokriva, ništa što radi ne staje i nema dodatne naplate.

| Kada | Što čeka | Što se nastavlja |
|---|---|---|
| Od dana kada se stroj počne brojati, a paket je popunjen | Nove radnje na prekobrojnim strojevima: stvaranje, kopiranje, premještanje na njih, probna obnova | Aplikacije koje rade, ponovna pokretanja, produljenja, sigurnosne kopije |
| Nakon 30 dana | Iste radnje na svim strojevima | Isto, i premještanje aplikacije na pokriveni stroj |
| Obnova vlastitih podataka kupca | Nikada ne čeka. Uz stariji `rdc` najprije ga ažurirajte | Radi na svakom stroju, i na uklonjenom |
| Ponovno unutar paketa, nakon uklanjanja stroja ili dodavanja licence | Ništa | Sve, odmah |

Prekobrojni su strojevi oni dodani posljednji, osim ako vlasnik ili administrator ne odabere druge. Vlasnik dobiva e-poruku 5. dana novog stroja koji će biti prekobrojan, na dan kada se paket prekorači te 7 i 23 dana poslije. Posljednje tri navode prekobrojne strojeve i dan od kojeg nove radnje čekaju na svim strojevima. To razdoblje počinje e-porukom o prekoračenju paketa. Ako se broj čini pogrešnim, odgovorite na e-poruku ili pišite [podršci](/hr/contact): provjerit će ga osoba. Do odgovora nijedna radnja ne čeka zbog tog broja, a razdoblje od 30 dana miruje.

## Mjesečna izdavanja licenci repozitorija

Stranica o potrošnji na portalu i `rdc plan status -m <machine>` prikazuju broj za tekući kalendarski mjesec (UTC). Aplikacija se broji jednom po stroju i mjesecu. Daljnja licenca za nju na tom stroju, na primjer iz `rdc plan refresh`, ne broji se. Ne broje se ni vlastita produljenja stroja ni neuspjeli pokušaji.

## Klasteri

Rad s klasterima dio je ugovora Enterprise, putem certificiranog lokalnog partnera ili izravno od tvrtke Rediacc. Kupac ga ne može uključiti sam.

1. **Čvor je stroj.** Sam se klaster ne broji, ali broji se svaki čvor na kojem rade aplikacije.
2. **Izgradnja je besplatna.** Stvaranje klastera, pridruživanje čvorova i podizanje upravljačke ravnine ne trebaju licencu. Čvor se broji kada se na njega postavi aplikacija, a njegovih je prvih 7 dana besplatno kao i za svaki stroj.
3. **Fork klastera na postojećim čvorovima** ne dodaje stroj. Svaki repozitorij u forkanom klasteru dobiva vlastitu licencu pri prvoj upotrebi.
4. **Smanjivanje klastera** ili njegovo uništavanje oslobađa mjesta njegovih čvorova.
5. **Rast ne zaustavlja ništa.** Klaster s više čvorova nego što paket pokriva nastavlja raditi. Nove radnje čekaju kako je opisano pod [Iznad ograničenja](#over-the-limit).

Broj strojeva za klastere dogovara se u narudžbi. Za početak tog razgovora pogledajte [Kontakt](/hr/contact).

## Povezano

- [Pretplata i licenciranje](/hr/docs/subscription-licensing)
- [Produljenje licenci na strojevima](/hr/docs/subscription-licensing-renewal)
