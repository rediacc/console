---
title: Kontohantering
description: Organisationer, medlemmar, roller och team i Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: sv
sourceHash: "150de50f3b9d6cab"
---

# Kontohantering

När du registrerar ett konto skapas en organisation automatiskt. Organisationen är den översta behållaren för maskiner, repositoryn, abonnemang och de personer som bjuds in att arbeta med dem. Varje konto har exakt en organisation, och alla team och resurser hör till den. Planer, fakturering och licensiering beskrivs i [Abonnemang och licensiering](/sv/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organisationer

Varje organisation har ett unikt namn, som från början är ägarens e-postadress, ett abonnemang och ett standardteam som alla medlemmar går med i automatiskt. Nya konton börjar med Free-planen. Dataregionen som väljs vid registreringen är permanent, och regionmärket i portalen visar den. Se [Dataregioner](/sv/docs/data-regions).

## Gränser för planerna

Varje plan bestämmer hur många licenser ett abonnemang innehåller och vilka gränser som följer av dem. En licens täcker upp till 5 maskiner. Se [Maskiner och kluster](/sv/docs/subscription-licensing-slots) för hur en maskin räknas.

| Plan | Licenser | Maskiner | Repositorystorlek (GB) | Serveruppsättningar per månad | Användare | Repositoryn | CPU:er per maskin |
|---|---|---|---|---|---|---|---|
| Gratislicens | 1 | Valfritt antal | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 till {{limit:PROFESSIONAL.floatingMax}} | 5 per licens | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} per licens | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 till {{limit:BUSINESS.floatingMax}} | 5 per licens | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} per licens | Ingen gräns | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} och fler | 5 per licens | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} per licens | Ingen gräns | Ingen gräns | Ingen gräns |

Repositorystorleken och serveruppsättningarna per månad för Enterprise är standardvärden som en Enterprise-offert kan höja. Priserna finns på [prissidan](/sv/pricing).

## Medlemmar och roller

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Roll | Behörigheter |
|---|---|
| Ägare | Full kontroll: fakturering, överlåtelse av ägarskap, alla medlemmar och team |
| Administratör | Bjuda in och ta bort medlemmar, hantera team och återkalla API-tokens |
| Medlem | Se organisationens data, skapa API-tokens, använda tilldelade team |

Bara ägaren hanterar faktureringen: starta en plan, ändra faktureringsprofilen, uppgradera eller säga upp. En uppsagd plan gäller till slutet av den period som redan är betald, och kontot går sedan över till Free-planen. Se [Säga upp och ångra](/sv/docs/subscription-licensing#cancelling-and-withdrawing).

### Bjud in en medlem

1. Öppna **Organisation > Medlemmar** i portalen.
2. Ange personens e-postadress i arbetet under **Bjud in medlem**.
3. Välj **Skicka inbjudan**. Inbjudan är väntande tills den accepteras.

Väntande inbjudningar räknas mot planens användargräns. När en medlem tas bort återkallas medlemmens API-tokens och tokens för konfigurationslagringen direkt.

## Team

Team avgränsar resurser inom en organisation. Varje organisation börjar med ett standardteam.

![Team Structure](/img/account-team-structure.svg)

| Roll i teamet | Behörigheter |
|---|---|
| Teamadministratör | Lägga till och ta bort medlemmar i teamet |
| Medlem | Använda teamets resurser |

Organisationens ägare och administratörer når alla team utan att vara medlemmar.

## Relaterat

- [Kontosäkerhet och API](/sv/docs/account-security)
- [Abonnemang och licensiering](/sv/docs/subscription-licensing)
- [Delegeringscertifikat](/sv/docs/license-chain-delegation)
- [Aviseringar i portalen och via e-post](/sv/docs/portal-notifications)
