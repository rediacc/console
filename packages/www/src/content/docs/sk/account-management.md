---
title: "Správa účtu"
description: "Organizácie, členovia, roly a tímy v Rediacc."
category: Guides
tags:
  - account
subcategory: account
order: 12
language: sk
sourceHash: "150de50f3b9d6cab"
---

# Správa účtu

Registráciou účtu sa automaticky vytvorí organizácia. Organizácia je kontajner najvyššej úrovne pre stroje, repozitáre, predplatné a ľudí pozvaných na spoluprácu. Na jeden účet pripadá presne jedna organizácia a patrí do nej každý tím aj zdroj. Balíky, fakturáciu a licencovanie opisuje [Predplatné a licencovanie](/sk/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organizácie

Každá organizácia má jedinečný názov (predvolene e-mail vlastníka), predplatné a predvolený tím, do ktorého sa každý člen pridá automaticky. Nové účty začínajú s balíkom Free. Dátový región vybraný pri registrácii je trvalý a zobrazuje ho štítok regiónu v portáli. Pozrite si [Dátové regióny](/sk/docs/data-regions).

## Limity balíkov

Každý balík určuje počet licencií v predplatnom a limity, ktoré z toho vyplývajú. Jedna licencia pokrýva najviac 5 strojov. Ako sa stroj počíta, opisujú [Stroje a klastre](/sk/docs/subscription-licensing-slots).

| Balík | Licencie | Stroje | Veľkosť repozitára (GB) | Nové servery za mesiac | Používatelia | Repozitáre | CPU na stroj |
|---|---|---|---|---|---|---|---|
| Licencia Free | 1 | Ľubovoľný počet | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 až {{limit:PROFESSIONAL.floatingMax}} | 5 na licenciu | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} na licenciu | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 až {{limit:BUSINESS.floatingMax}} | 5 na licenciu | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} na licenciu | Bez limitu | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | od {{limit:ENTERPRISE.floatingMin}} | 5 na licenciu | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} na licenciu | Bez limitu | Bez limitu | Bez limitu |

Veľkosť repozitára a počet nových serverov za mesiac sú pri Enterprise predvolené hodnoty, ktoré cenová ponuka Enterprise môže zvýšiť. Ceny nájdete v [cenníku](/sk/pricing).

## Členovia a roly

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Rola | Oprávnenia |
|---|---|
| Vlastník | Plná kontrola: fakturácia, prevod vlastníctva, všetci členovia a tímy |
| Správca | Pozývať a odoberať členov, spravovať tímy, odvolávať tokeny API |
| Člen | Zobrazovať údaje organizácie, vytvárať tokeny API, používať priradené tímy |

Fakturáciu spravuje iba vlastník: spustenie balíka, zmenu fakturačného profilu, prechod na vyšší balík alebo výpoveď. Vypovedaný balík beží do konca už zaplateného obdobia a potom účet prejde na balík Free. Pozrite si [Výpoveď a odstúpenie](/sk/docs/subscription-licensing#cancelling-and-withdrawing).

### Pozvanie člena

1. V portáli otvorte **Organizácia > Členovia**.
2. V časti **Pozvať člena** zadajte pracovný e-mail.
3. Vyberte **Poslať pozvánku**. Kým ju príjemca neprijme, pozvánka čaká na prijatie.

Čakajúce pozvánky sa započítavajú do limitu používateľov balíka. Odobratím člena sa okamžite odvolajú jeho tokeny API aj tokeny úložiska konfigurácií.

## Tímy

Tímy vymedzujú zdroje v rámci organizácie. Každá organizácia má od začiatku jeden predvolený tím.

![Team Structure](/img/account-team-structure.svg)

| Tímová rola | Oprávnenia |
|---|---|
| Správca tímu | Pridávať a odoberať členov tímu |
| Člen | Používať zdroje tímu |

Vlastníci a správcovia organizácie majú prístup do každého tímu aj bez členstva.

## Súvisiace

- [Zabezpečenie účtu a API](/sk/docs/account-security)
- [Predplatné a licencovanie](/sk/docs/subscription-licensing)
- [Delegačné certifikáty](/sk/docs/license-chain-delegation)
- [Oznámenia v portáli a e-mailové upozornenia](/sk/docs/portal-notifications)
