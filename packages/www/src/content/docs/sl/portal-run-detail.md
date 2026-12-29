---
title: Podrobnosti zagona v portalu
description: Stran enega zagona s stanjem, avtorjem, trajanjem, koraki in izpisom ter gumboma Zaženi znova in Zaženi zdaj.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: sl
sourceHash: "774576272a299b44"
---

# Podrobnosti zagona v portalu

Vsak shranjen zagon ima stran na **/account/console/runs/:runId**, ki jo odprete s povezavo **Podrobnosti zagona** v vrstici na strani [Zagoni](/sl/docs/portal-runs). Njen naslov se glasi »ukaz na stroju«, pod njim pa je z drobnimi črkami ID zagona.

## Zaklenjena konfiguracija

Izpis zagona je šifriran s konfiguracijskim ključem organizacije. Dokler je konfiguracija zaklenjena, stran pokaže samo ključavnico in **Odklenite za ogled tega zagona** s pozivom za odklepanje. Dokler konfiguracija ni odklenjena, se o zagonu nič ne prebere in ne prikaže, saj bi že ukaz in stanje razkrila, kaj se je izvajalo.

## Dejstva

Po odklepanju stran navede:

- **Stanje** kot besedilo in značko.
- **Zagnal**, prijavljenega uporabnika ali sodelavca.
- **Začetek** v lokalnem času brskalnika.
- **Trajanje** ali **V teku**, dokler zagon še traja.
- **Koda napake** za neuspel zagon.

Pod dejstvi je kartica zagona. Klepet in stran ukaza prikažeta zagon z isto kartico.

## Rezultat in izpis

Kartica ima dva zavihka:

- **Zagon** pokaže korake s časom vsakega koraka, ki ga je sporočil, in rezultat. Neuspel zagon pove, zakaj ni uspel in kaj je za njim ostalo.
- **Izpis** pokaže besedilo tako, kot je bilo izpisano, največ zadnjih 8 KB. **Kopiraj** ga prenese v odložišče, če je bil izpis daljši, pa na gumbu piše **Kopiraj (delno)**.

Shranjeni izpis ukaza, ki ga je zagnal pomočnik, se odpre z enim pritiskom na **Prikaži izpis**, saj lahko vsebuje vrednosti, ki so bile pomočniku skrite. Če zagon ni izpisal ničesar, piše **Izpis ni bil zabeležen.** Če izpisa s trenutnim ključem ni mogoče odpreti, piše **Izpisa ni bilo mogoče odpreti.**

## Opravilo, ki še teče

Odklopljen zagon, ki še teče, spremlja svoje opravilo na stroju, koraki pa se na kartici pojavljajo sproti. Končan zagon izvajalnika nikoli ne vpraša, zato stroj, ki opravila ne pozna več, shranjenega odgovora ne more spremeniti v napako.

## Zaženi znova in Zaženi zdaj

**Zaženi znova** vpiše shranjeno ukazno vrstico v besedilno polje pomočnika in ne zažene ničesar, zato ob pritisku tipke Enter še vedno veljajo vsa običajna preverjanja. Možnosti, ki jih je odstranilo zakrivanje skrivnosti, ostanejo prazne in so navedene pod **Vnesite znova**, možnosti, ki jih ta različica nima več, pa se izpustijo in navedejo. Gumb počaka, da zagon odgovori, in je onemogočen z navedenim razlogom, če ukaz ne obstaja več.

**Zaženi zdaj** se pokaže samo avtorju zagona in samo za ukaz, ki ni uničujoč in ni imel zakritega argumenta. En klik pošlje shranjene argumente in odpre stran novega zagona. Zagon, ki ga je začel pomočnik, namesto tega ponuja **Odpri pogovor**.

## Zagoni, ki niso na voljo

Zagon, ki je bil po 30 dneh izbrisan, ni nikoli obstajal ali pripada ekipi, ki je gledalec ne vidi, dobi eno nevtralno stran: **Ta zagon ni na voljo. Zagoni se hranijo 30 dni.** s povezavo **Nazaj na zagone**. Odgovor je v vseh primerih enak, zato o zagonih drugih ekip ne razkrije ničesar. Če branje ne uspe iz drugega razloga, se prikažeta pojasnilo in **Znova naloži**, ki podatke samo znova prebere.
