---
title: "Forenzika: dokazi iznutra kompromitiranog repozitorija"
description: "Bilježite mrežne tokove i otvaranja osjetljivih datoteka po repozitoriju na odabranoj razini, kao potpisane i ulančane dokaze koji preživljavaju kompromitaciju."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 9
language: hr
sourceHash: "a4fb641949a85020"
---

# Forenzika

Forenzika odgovara na dva pitanja nakon što je softver unutar repozitorija kompromitiran: kada su podaci odneseni i koji podaci. Rediacc ne može zatvoriti propust u softveru treće strane, pa bilježi dokaze koji preživljavaju kompromitaciju. Sakupljač na stroju sprema zapise izvan repozitorija, a oni se šalju u pohranu koju administratori kupca ne mogu mijenjati. Na korisničkim računima koje hostira Rediacc ta je pohrana planirana i još nije dostupna, pa se ondje zapisi ne čuvaju.

Zapisi dokazuju količinu, odredište i vrijeme, a ne sadržaj. [Postupak za incidente](/hr/docs/incident-response) čita ih, a [izvješća o incidentima](/hr/docs/incident-reports) pretvaraju ih u potpisane dokumente za regulatora.

## Što se bilježi

Bilježenje je po repozitoriju.

| Zapis | Sadržaj |
|---|---|
| Mrežni tok | Vrijeme, proces, odredišna adresa i port, protokol, odlazni i dolazni bajtovi, DNS naziv, ASN i država kad su poznati |
| Otvaranje datoteke | Vrijeme, proces i putanja, za putanju s popisa osjetljivih |
| Signal prisutnosti | Potpisana oznaka u svakom paketu, pa se zaustavljen sakupljač vidi kao praznina, a ne kao tišina |

Zadani popis osjetljivih datoteka obuhvaća datoteke `.env`, ključeve, certifikate, baze lozinki i izvoze baza podataka. Repozitorij može proširiti ili zamijeniti popis. Sadržaj paketa i datoteka nikada se ne bilježi.

## Postavite razinu bilježenja

Svaki repozitorij ima jednu razinu. Viša razina bilježi sve što bilježi niža.

| Razina | Bilježi se |
|---|---|
| `basic` | Sažetak svakih 5 minuta po odredištu, portu i protokolu |
| `standard` | Zapis o toku svake minute, s procesom i DNS nazivom |
| `full` | Sve iz razine standard, uz otvaranja datoteka na osjetljivim putanjama |

```bash
rdc forensics level mail standard
```

Razina je ograničena onim što paket uključuje, a paket bez kvote za forenziku ne bilježi ništa. Forenzika je samo za plaćene pakete, a nadogradnja počinje bez povijesti. Kvota za forenziku iznosi četvrtinu kvote pohrane sigurnosnih kopija tog paketa ([Cijene](/hr/pricing)).

Repozitorij čiji odlazni promet skoči daleko iznad vlastite uobičajene razine automatski prelazi na `full` na 24 sata ([Forenzika: otkrivanje](/hr/docs/forensics-detection)).

## Kvota i čuvanje

Kada je kvota puna, najprije se uklanjaju najstariji zapisi. Najnovijih 7 dana zaključano je i nikada se ne uklanja. Ako sami zaključani zapisi premašuju kvotu, novi se paketi odbijaju, a razina pada na `basic` kada predviđeni priljev ne bi stao. Vlasnici i administratori dobivaju obavijest pri 80 posto kvote, pri padu na `basic` i pri odbijanju.

Zapisi unutar prijavljenog incidenta čuvaju se do 30 dana nakon zatvaranja incidenta ([Odgovor na incident](/hr/docs/incident-response)).

## Cjelovitost

Zapisi se šalju u paketima svakih 30 sekundi. Svaki paket potpisuje stroj i ulančava ga s prethodnim, pa uklonjen ili izmijenjen paket prekida lanac. Stroj može dodavati zapise, ali ih ne može prepisivati ni brisati. Pri gubitku veze paketi čekaju lokalno. Dnevne revizijske datoteke ulančane su na isti način.

`rdc forensics verify` i gumb **Provjeri dokaze** na stranici istrage ponovno izračunavaju lance i ispisuju svaku prazninu ili izmjenu.

## Što Rediacc može pročitati

Poslužitelj korisničkih računa čita odredišta, portove, nazive procesa, DNS nazive, broj bajtova i putanje osjetljivih datoteka, jer su potrebni za vremensku crtu i otkrivanje. Adrese dolaznih klijenata pohranjuju se skraćene i potpuno se brišu nakon 30 dana, a lanac se i dalje može potvrditi. Odlazna odredišta ostaju cjelovita jer su ona dokaz.

Kupci čitaju zapise putem istrage, za koju su potrebni plaćeni paket, uloga vlasnika ili administratora i nedavna ponovna potvrda identiteta. Svaki se pregled bilježi u revizijskom dnevniku. Podrška tvrtke Rediacc vidi forenzičke podatke samo uz vremenski ograničeno ovlaštenje koje izdaje kupac. Uvjeti obrade nalaze se u [ugovoru o obradi podataka](/hr/data-processing-agreement).

## Povezano

- [Forenzika: otkrivanje](/hr/docs/forensics-detection)
- [Odgovor na incident](/hr/docs/incident-response)
- [Izvješća o incidentima](/hr/docs/incident-reports)
