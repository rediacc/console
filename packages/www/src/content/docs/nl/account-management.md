---
title: Accountbeheer
description: Organisaties, leden, rollen en teams in Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: nl
sourceHash: "150de50f3b9d6cab"
---

# Accountbeheer

Wanneer u een account registreert, wordt automatisch een organisatie aangemaakt. De organisatie is de bovenste container voor machines, repository's, abonnementen en de mensen die zijn uitgenodigd om eraan te werken. Er is precies één organisatie per account, en elk team en elke resource hoort bij die organisatie. Abonnementen, facturering en licenties worden behandeld in [Abonnement en licenties](/nl/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organisaties

Elke organisatie heeft een unieke naam, die standaard het e-mailadres van de eigenaar is, een abonnement en een standaardteam waar elk lid automatisch bij komt. Nieuwe accounts beginnen met het Free-abonnement. De dataregio die u bij het registreren kiest, staat vast, en de regiobadge in het portaal toont die regio. Zie [Dataregio's](/nl/docs/data-regions).

## Limieten per abonnement

Elk abonnement bepaalt het aantal licenties dat het bevat en de limieten die daaruit volgen. Eén licentie dekt maximaal 5 machines. Zie [Machines en clusters](/nl/docs/subscription-licensing-slots) voor de manier waarop een machine wordt geteld.

| Abonnement | Licenties | Machines | Repositorygrootte (GB) | Serversetups per maand | Gebruikers | Repository's | CPU's per machine |
|---|---|---|---|---|---|---|---|
| Gratis licentie | 1 | Elk aantal | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 tot {{limit:PROFESSIONAL.floatingMax}} | 5 per licentie | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} per licentie | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 tot {{limit:BUSINESS.floatingMax}} | 5 per licentie | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} per licentie | Geen limiet | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | vanaf {{limit:ENTERPRISE.floatingMin}} | 5 per licentie | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} per licentie | Geen limiet | Geen limiet | Geen limiet |

De repositorygrootte en het aantal serversetups per maand van Enterprise zijn standaardwaarden die een Enterprise-offerte kan verhogen. De prijzen staan op de [prijzenpagina](/nl/pricing).

## Leden en rollen

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Rol | Mogelijkheden |
|---|---|
| Eigenaar | Volledige controle: facturering, overdracht van eigendom, alle leden en teams |
| Beheerder | Leden uitnodigen en verwijderen, teams beheren, API-tokens intrekken |
| Lid | Organisatiegegevens bekijken, API-tokens aanmaken, toegewezen teams gebruiken |

Alleen de eigenaar beheert de facturering: een abonnement starten, het factureringsprofiel wijzigen, upgraden of opzeggen. Een opgezegd abonnement loopt door tot het einde van de periode die al is betaald, en daarna gaat het account over naar het Free-abonnement. Zie [Opzeggen en herroepen](/nl/docs/subscription-licensing#cancelling-and-withdrawing).

### Een lid uitnodigen

1. Open **Organisatie > Leden** in het portaal.
2. Voer onder **Lid uitnodigen** het zakelijke e-mailadres in.
3. Kies **Uitnodigen**. De uitnodiging blijft in afwachting tot ze is geaccepteerd.

Openstaande uitnodigingen tellen mee voor de gebruikerslimiet van het abonnement. Als u een lid verwijdert, worden diens API-tokens en tokens voor configuratieopslag direct ingetrokken.

## Teams

Teams bakenen resources binnen een organisatie af. Elke organisatie begint met een standaardteam.

![Team Structure](/img/account-team-structure.svg)

| Teamrol | Mogelijkheden |
|---|---|
| Teambeheerder | Leden van het team toevoegen en verwijderen |
| Lid | De resources van het team gebruiken |

Eigenaren en beheerders van de organisatie hebben toegang tot elk team zonder er lid van te zijn.

## Gerelateerd

- [Accountbeveiliging en API](/nl/docs/account-security)
- [Abonnement en licenties](/nl/docs/subscription-licensing)
- [Delegatiecertificaten](/nl/docs/license-chain-delegation)
- [Meldingen in het portaal en e-mailmeldingen](/nl/docs/portal-notifications)
