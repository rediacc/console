---
title: "Predlžovanie licencií na strojoch"
description: "Ako si stroje samy predlžujú licencie pre zálohy bez dozoru a ako čítať zablokovanú zálohu."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: sk
sourceHash: "eae778938efb6be3"
---

# Predlžovanie licencií na strojoch

Plánované zálohy bežia bez dozoru a potrebujú licenciu, ktorá nevypršala. Licencia forku platí najviac 7 dní a stroje nemajú prihlasovacie údaje k účtu. Tento problém rieši samočinné predlžovanie: stroj si predĺži licenciu na základe vlastnej nainštalovanej licencie, bez tokenu a bez prihlásenia.

## Ako predĺženie funguje

Každá licencia obsahuje adresu servera účtov, ktorý ju podpísal. Stroj predloží nainštalovanú licenciu tomuto serveru, ten overí svoj vlastný podpis a vráti novú licenciu s novou platnosťou. Stroj ju nainštaluje a znova overí. Stroj, ktorý obsluhuje dva servery účtov, si predlžuje licencie na oboch. Predĺženie po migrácii virtuálneho stroja zároveň znova naviaže licenciu na stroj.

Každá plánovaná záloha sa najprv pokúsi o predĺženie. Je to pokus bez záruky, takže odmietnutie, problém so sieťou ani starší agent Rediacc samotnej zálohe nikdy nezabránia. Licencie môžete obnoviť aj ručne z pracovnej stanice:

```bash
rdc plan refresh -m <machine>
```

Ak ste prihlásení, príkaz znova získa licencie stroja z účtu. Bez prihlásenia si stroj sám predĺži vlastné licencie, ktorým už nadišiel čas, rovnako ako pred zálohou.

Jeden repozitár so skončenou platnosťou neblokuje ostatné na tom istom stroji.

## Prečo sa predĺženie odmietne

| Príčina | Riešenie |
|---|---|
| Predplatné sa skončilo, je pozastavené alebo mu uplynula dodatočná lehota | Fakturácia. Predlžovanie sa obnoví, keď je predplatné aktívne |
| Delegačný certifikát vypršal alebo bol odvolaný | Predĺžte platnosť certifikátu na serveri on-premise |
| Stroj už nesedí a 40-dňová dodatočná lehota uplynula | Nechajte licenciu vydať znova z aktuálneho stroja |

Predĺženie sa nikdy neodmietne pre počet strojov ani preto, že bol niektorý stroj odobratý.

Odmietnuté predĺženie nechá nainštalovanú licenciu bez zmeny a stroj na nej beží ďalej, kým definitívne nevyprší.

## Čítanie zablokovanej zálohy

Keď licencovanie odmietne zálohu, stroj to zaznamená. Skontrolujete to príkazom:

```bash
rdc machine status <machine> --licenses
```

Stĺpec `backups` uvádza `BLOCKED` s dôvodom a rovnaký text sa vypíše pod tabuľkou ako chyba. Stĺpec `renewed` ukazuje výsledok posledného predĺženia bez dozoru vrátane kódu odmietnutia zo servera, ktorý rozlišuje problém s fakturáciou od problému s certifikátom. Značku zruší úspešné predĺženie alebo záloha, ktorá prejde kontrolou. Netreba nič potvrdzovať.

## Súvisiace

- [Čo ktorá operácia vyžaduje](/sk/docs/subscription-licensing-operations)
- [Stroje a klastre](/sk/docs/subscription-licensing-slots)
- [Reťaz licencií a delegovanie](/sk/docs/license-chain)
