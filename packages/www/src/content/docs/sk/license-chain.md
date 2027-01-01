---
title: "Reťaz licencií a delegovanie"
description: "Ako Rediacc zabezpečuje, že sa dá zistiť manipulácia s vydávaním licencií, a ako funguje delegované podpisovanie pri nasadeniach on-premise."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8
language: sk
sourceHash: "b022967ff67ec012"
---

# Reťaz licencií a delegovanie

Každá licencia, ktorú vydá server účtov, sa zapíše do evidencie, do ktorej sa dá len pridávať, a každý záznam je kryptograficky previazaný s predchádzajúcim. Manipuláciu, opakované použitie a zdieľanie licencií tak možno zistiť priamo na stroji. Nasadenia on-premise to rozširujú o delegačný certifikát, ktorý umožňuje lokálnemu serveru podpisovať licencie v medziach predplatného.

## Pred čím reťaz chráni

- **Preskočené alebo preusporiadané záznamy.** Poradové čísla v rámci predplatného len rastú.
- **Upravená história.** Každý záznam je viazaný na všetky predchádzajúce, takže zmena starej licencie zneplatní všetky nasledujúce.
- **Návrat servera do minulosti.** Agent Rediacc na každom serveri si pre každý repozitár pamätá najvyššie číslo, aké videl, takže server, ktorý sa vráti v čase, bude odmietnutý.

Stroj odmietne licenciu, ktorá nevyhovie niektorej z týchto kontrol, a uvedie dôvod. Opätovné overenie už nainštalovanej licencie sa prijíma, takže repozitáre sa vždy normálne spustia.

## Čo stroj kontroluje

| Kontrola | Zlyhanie znamená |
|---|---|
| Podpis je platný | Licencia bola sfalšovaná alebo pozmenená |
| Poradové číslo nie je nižšie ako posledné videné | Server vrátil reťaz späť |
| Opakované poradové číslo nesie rovnaký hash reťaze | Rozvetvená reťaz použila číslo znova |
| Hash reťaze zodpovedá obsahu licencie | Záznam reťaze bol upravený |

Zaznamenaný stav reťaze čítajú alebo posúvajú len operácie, ktoré overujú na plnej úrovni. Spustenie repozitára ho nikdy nemení. Pozrite si [Čo ktorá operácia vyžaduje](/sk/docs/subscription-licensing-operations).

## Ako sa licencia vydáva a predlžuje

Pracovná stanica si licenciu vyžiada po overení a server ju podpíše s ďalším poradovým číslom. Predĺženie prebieha zo stroja, ktorý nemá žiadne prihlasovacie údaje k účtu: dôkazom oprávnenia je samotná nainštalovaná licencia. Predĺženie zachová identitu repozitára a dostane nové obdobia platnosti. Predĺženie sa nikdy neodmietne pre počet strojov, novú licenciu však možno odmietnuť. Pozrite si [Predlžovanie licencií na strojoch](/sk/docs/subscription-licensing-renewal).

Predĺženie sa môže odmietnuť s jedným z týchto kódov. Odmietnutie ponechá nainštalovanú licenciu bez zmeny.

| Kód | Význam |
|---|---|
| `INVALID_LICENSE_SIGNATURE` | Podpis alebo hash reťaze nezodpovedá záznamu servera |
| `INVALID_LICENSE_PAYLOAD` | Licencia má chybný formát |
| `DELEGATION_CERT_INVALID`, `DELEGATION_CERT_EXPIRED`, `DELEGATION_CERT_REVOKED` | Priložený delegačný certifikát neprešiel overením, vypršal alebo bol odvolaný |
| `LICENSE_IDENTITY_MISMATCH` | Stroj nie je ten licencovaný a 40-dňová dodatočná lehota uplynula |
| `SUBSCRIPTION_LAPSED`, `GRACE_PERIOD_ENDED` | Predplatné vyžaduje pozornosť |
| `MACHINE_REMOVED` | Stroj bol odstránený z účtu. Pozrite si [Prečo sa predĺženie odmieta](/sk/docs/subscription-licensing-renewal#why-a-renewal-is-refused) |
| `REPO_GUID_OWNERSHIP_CONFLICT` | Repozitár patrí k inému predplatnému |
| `LICENSE_RENEWAL_FAILED` | Akékoľvek iné zlyhanie |

## Delegovanie pre on-premise

Server on-premise podpisuje licencie vlastným kľúčom, na ktorý ho oprávňuje delegačný certifikát z nadradeného servera účtov. Agent Rediacc overuje obe úrovne: certifikát voči Rediacc a potom licenciu voči certifikátu. Stroj odmietne licenciu, ktorá prekračuje balík, veľkosť repozitára alebo celkový počet vydaní v certifikáte, alebo ktorá sa použije po vypršaní certifikátu. Stroje a mesačné vydania počíta samotný server on-premise. Každé predplatné má jeden aktívny certifikát a zákazníci ho spravujú v portáli na adrese **/account/delegation-certs**.

Platnosť, predvolené hodnoty balíkov, pravidlo jedného aktívneho certifikátu a postup v portáli opisuje stránka [Delegačné certifikáty](/sk/docs/license-chain-delegation). Predlžovanie bez pripojenia, zisťovanie rozvetvenia a audity sú na stránke [Predĺženie a audit v izolovanej sieti](/sk/docs/license-chain-air-gapped).

## Súvisiace

- [Delegačné certifikáty](/sk/docs/license-chain-delegation)
- [Predĺženie a audit v izolovanej sieti](/sk/docs/license-chain-air-gapped)
- [Inštalácia on-premise](/sk/docs/on-premise)
- [Predplatné a licencovanie](/sk/docs/subscription-licensing)
- [Kanály vydaní](/sk/docs/release-channels)
