---
title: "Delegačné certifikáty"
description: "Pravidlá platnosti, limit jedného aktívneho certifikátu a postup v portáli pre delegačné certifikáty pri inštaláciách on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: sk
sourceHash: "a3d1a527c6db0f6e"
---

# Delegačné certifikáty

Delegačný certifikát oprávňuje inštaláciu on-premise podpisovať licencie vlastným kľúčom v medziach predplatného. Organizácie, ktorých stroje sa dostanú k serveru účtov Rediacc, ho nepotrebujú. Stránka portálu **/account/delegation-certs** je viditeľná pre každého zákazníka a podľa balíka sa líšia iba limity platnosti.

## Čo certifikát obsahuje

Certifikát uvádza predplatné a má v sebe zapísané limity jeho balíka: stroje, veľkosť repozitára a mesačný počet vydaných licencií. Určuje aj strop celkového počtu vydaných licencií, verejný kľúč servera on-premise, začiatočný bod reťaze a obdobie platnosti. Podpisuje ho Rediacc, preto sa nedá upraviť.

## Platnosť

| Balík | Predvolená platnosť | Strop |
|---|---|---|
| Free | 15 dní | 30 dní |
| Professional | 60 dní | 120 dní |
| Business | 90 dní | 180 dní |
| Enterprise | 120 dní | 365 dní |

Predvolená hodnota platí, keď dĺžku neurčíte, a strop je najdlhšia dĺžka, o ktorú sa dá požiadať. Podpora môže pre predplatné nastaviť vlastnú hodnotu, ktorá nahradí predvolenú hodnotu aj strop, v rozsahu 1 až 365 dní. Platnosť každého certifikátu je navyše obmedzená dátumom konca predplatného plus 3-dňovou dodatočnou lehotou, takže pri mesačnom predplatnom sú certifikáty zosúladené s fakturačným cyklom.

Dialóg vytvorenia vopred ukáže výslednú dĺžku a uvedie, prečo bola skrátená: strop balíka, vlastná hodnota predplatného alebo koniec predplatného.

Inštalácie s automatickým predlžovaním si certifikát predĺžia, keď zostáva približne tretina platnosti, ale nikdy nie skôr, než je nastavený počet dní pred vypršaním (predvolene 14).

## Jeden aktívny certifikát

Predplatné má najviac jeden aktívny certifikát. Každá inštalácia vynucuje kvóty podľa vlastnej lokálnej evidencie, takže viac certifikátov by kvótu znásobilo bez možnosti ju zosúladiť. Prostredia ako produkcia, staging a obnova po havárii potrebujú každé vlastné predplatné.

Pri vytváraní druhého certifikátu sa zobrazí dialóg s dvoma možnosťami:

- **Predĺžiť (odporúčané).** Predĺži existujúcu reťaz. Už vydané licencie fungujú ďalej.
- **Odvolať a vytvoriť nový.** Začne novú reťaz. Licencie vydané pod starým certifikátom už neprejdú overením, keď sa skončí jeho platnosť. Použite iba po prechode na novú inštaláciu s iným kľúčom alebo po kompromitácii kľúča.

Vytváranie je obmedzené na 10 pokusov za plávajúcich 24 hodín na predplatné vrátane neúspešných. Portál ukáže, kedy to skúsiť znova.

## Kto čo môže

| Akcia | Vlastník | Správca | Člen |
|---|---|---|---|
| Zobraziť zoznam, prezerať, stiahnuť | Áno | Áno | Áno |
| Vytvoriť, odvolať, vygenerovať token na automatické predlžovanie, spracovať predĺženie v izolovanej sieti | Áno | Áno | Nie |

## Zapnutie automatického predlžovania

Automatické predlžovanie zapne `rdc server install`, keď certifikát vydáva prihlásený účet. Príkaz vytvorí token a zapíše hodnoty `UPSTREAM_URL` a `UPSTREAM_API_KEY` do nastavení servera. V portáli na tento token tlačidlo nie je.

Platnosť tokenu sa nikdy neskončí a token nedáva prístup k účtu: dokáže predĺžiť certifikát a pri zapnutom preposielaní push správ ich aj posielať. Nastavenia prostredia opisuje [Inštalácia on-premise](/sk/docs/on-premise).

## Súvisiace

- [Reťaz licencií a delegovanie](/sk/docs/license-chain)
- [Predĺženie a audit v izolovanej sieti](/sk/docs/license-chain-air-gapped)
- [Inštalácia on-premise](/sk/docs/on-premise)
