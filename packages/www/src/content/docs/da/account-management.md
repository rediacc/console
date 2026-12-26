---
title: "Kontostyring"
description: "Organisationer, medlemmer, roller og teams i Rediacc."
category: Guides
tags:
  - account
subcategory: account
order: 12
language: da
sourceHash: "150de50f3b9d6cab"
---

# Kontostyring

Når du registrerer en konto, oprettes der automatisk en organisation. Organisationen er den øverste beholder for maskiner, repositories, abonnementer og de personer, der er inviteret til at arbejde med dem. Der er præcis én organisation pr. konto, og hvert team og hver ressource hører til den. Planer, fakturering og licenser er beskrevet i [Abonnement og licenser](/da/docs/subscription-licensing).

![Registreringsforløb](/img/account-registration-flow.svg)

## Organisationer

Hver organisation har et entydigt navn (som standard ejerens e-mailadresse), et abonnement og et standardteam, som alle medlemmer automatisk bliver en del af. Nye konti starter på Free-planen. Den dataregion, der vælges ved tilmeldingen, er permanent, og regionsmærket i portalen viser den. Se [Dataregioner](/da/docs/data-regions).

## Grænser i planerne

Hver plan fastlægger, hvor mange licenser et abonnement indeholder, og de grænser, der følger af dem. Én licens dækker op til 5 maskiner. Se [Maskiner og klynger](/da/docs/subscription-licensing-slots) for, hvordan en maskine tælles.

| Plan | Licenser | Maskiner | Repository-størrelse (GB) | Setups pr. måned | Brugere | Repositories | CPU'er pr. maskine |
|---|---|---|---|---|---|---|---|
| Gratis licens | 1 | Et vilkårligt antal | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 til {{limit:PROFESSIONAL.floatingMax}} | 5 pr. licens | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} pr. licens | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 til {{limit:BUSINESS.floatingMax}} | 5 pr. licens | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} pr. licens | Ingen grænse | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | {{limit:ENTERPRISE.floatingMin}} og opefter | 5 pr. licens | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} pr. licens | Ingen grænse | Ingen grænse | Ingen grænse |

Repository-størrelsen og antallet af setups pr. måned i Enterprise er standardværdier, som et Enterprise-tilbud kan hæve. Priserne står på [prissiden](/da/pricing).

## Medlemmer og roller

![Rollehierarki](/img/account-role-hierarchy.svg)

| Rolle | Rettigheder |
|---|---|
| Ejer | Fuld kontrol: fakturering, overdragelse af ejerskab, alle medlemmer og teams |
| Administrator | Inviterer og fjerner medlemmer, administrerer teams, tilbagekalder API-tokens |
| Medlem | Ser organisationens data, opretter API-tokens, bruger de teams, man er tildelt |

Kun ejeren administrerer faktureringen: at starte en plan, ændre faktureringsprofilen, opgradere eller opsige. En opsagt plan løber til udgangen af den periode, der allerede er betalt, og derefter går kontoen over til Free-planen. Se [Opsigelse og fortrydelse](/da/docs/subscription-licensing#cancelling-and-withdrawing).

### Inviter et medlem

1. Åbn **Organisation > Medlemmer** i portalen.
2. Indtast arbejdsmailadressen under **Inviter medlem**.
3. Vælg **Send invitation**. Invitationen står som afventende, indtil den er accepteret.

Afventende invitationer tæller med i planens brugergrænse. Når et medlem fjernes, tilbagekaldes medlemmets API-tokens og tokens til konfigurationslageret med det samme.

## Teams

Teams afgrænser ressourcer inden for en organisation. Hver organisation starter med et standardteam.

![Teamstruktur](/img/account-team-structure.svg)

| Teamrolle | Rettigheder |
|---|---|
| Teamadministrator | Tilføjer og fjerner medlemmer af teamet |
| Medlem | Bruger teamets ressourcer |

Organisationens ejere og administratorer har adgang til alle teams uden at være medlemmer.

## Relateret

- [Kontosikkerhed og API](/da/docs/account-security)
- [Abonnement og licenser](/da/docs/subscription-licensing)
- [Delegeringscertifikater](/da/docs/license-chain-delegation)
- [Meddelelser i portalen og notifikationer på e-mail](/da/docs/portal-notifications)
