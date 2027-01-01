---
title: "Skladnost s PCI DSS"
description: "Kako se šifriranje, izolacija posameznih repozitorijev in revizijski dnevnik Rediacc ujemajo z zahtevami PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: sl
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 velja za vsako organizacijo, ki shranjuje, obdeluje ali prenaša podatke imetnikov kartic. Referenca: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc je infrastrukturno orodje in ni storitev s certifikatom PCI. Izolacija repozitorijev in šifriranje lahko zožita nabor sistemov, ki hranijo podatke imetnikov kartic. Določitev obsega, dokazi in presoja ostajajo delo organizacije z njenim presojevalcem.

## Preslikava zahtev

| Zahteva | Zmožnost Rediacc |
|-------------|--------------------|
| Req 1, ukrepi za varnost omrežja | Vsak repozitorij teče v svojem demonu Docker in omrežju, vsebniki različnih repozitorijev pa ne komunicirajo. |
| Req 2, varne konfiguracije | S kljukami življenjskega cikla v Rediaccfile je konfiguracija ponovljiva. Šifrirne poverilnice so naključne. |
| Req 3, zaščita shranjenih podatkov o računih | Vsak repozitorij je v mirovanju šifriran s svojim ključem. |
| Req 4, zaščita podatkov med prenosom | Oddaljene operacije tečejo prek SSH, varnostne kopije pa prenašajo šifrirane nosilce. |
| Req 6, varen razvoj | Fork da testno okolje brez povezave s produkcijo. Fork še vedno vsebuje produkcijske podatke, zato jih očistite ali ga obravnavajte kot del obsega. |
| Req 7, omejitev dostopa | Dostop do enega repozitorija ne daje dostopa do drugega. Preverjanje pristnosti s ključem SSH. |
| Req 8, prepoznavanje in preverjanje pristnosti | Ključi SSH, žetoni API z omejenim obsegom in vezavo na IP, možnost dvofaktorskega preverjanja pristnosti. |
| Req 9, fizični dostop | Stroje nadzoruje stranka. Šifriranih nosilcev brez poverilnic ni mogoče prebrati. |
| Req 10, beleženje in spremljanje | Revizijski dnevnik beleži preverjanja pristnosti, žetone API, shrambo konfiguracij, licenciranje in operacije na strojih, s filtri po uporabniku, ekipi, vrsti in datumu ter z izvozom JSON. |
| Req 12.8, zunanji ponudniki | Rediacc ne obdeluje podatkov v repozitorijih, razen gostovanih varnostnih kopij, ki jih hrani šifrirane, in tistega, kar [gostovana ukazna storitev](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) in klepet z UI prebereta, kadar ju organizacija uporablja. |

## Segmentacija omrežja

Vsak repozitorij je privzeto izoliran. Nabora pravil požarnega zidu za to ni treba vzdrževati. Repozitorij za obdelavo plačil ima svoj demon Docker in svoje omrežje, ločena od drugih aplikacij na istem stroju.

Ali ta segmentacija izpolnjuje Req 1 za določeno okolje s podatki imetnikov kartic, odloči presojevalec. Ukrepi na ravni gostitelja, lastni požarni zid stroja in dostop do stroja so zunaj meje repozitorija.

## Obseg

Lastno gostovanje lahko zmanjša obseg na te načine:

- V toku podatkov imetnikov kartic prek Rediacc ni ponudnika v oblaku.
- Šifrirne poverilnice so shranjene v strankini konfiguraciji.
- Za fizično varnost skrbi stranka.

Storitev uporabniških računov Rediacc obdeluje podatke o uporabniških računih in licencah, ne vsebine repozitorijev. Podatkov imetnikov kartic ne vnašajte v vnose shrambe konfiguracij, imena repozitorijev in oznake.

## Povezane strani

- [Pregled skladnosti](/sl/docs/legal-overview)
- [Arhitektura](/sl/docs/architecture)
- [Varnost uporabniškega računa](/sl/docs/account-security)
