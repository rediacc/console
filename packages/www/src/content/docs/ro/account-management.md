---
title: Gestionarea contului
description: Organizații, membri, roluri și echipe în Rediacc.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: ro
sourceHash: "150de50f3b9d6cab"
---

# Gestionarea contului

La înregistrarea unui cont se creează automat o organizație. Organizația este containerul de nivel superior pentru sisteme, depozite, abonamente și persoanele invitate să lucreze cu ele. Există exact o organizație pentru fiecare cont, iar fiecare echipă și resursă îi aparține. Planurile, facturarea și licențierea sunt descrise în [Abonament și licențiere](/ro/docs/subscription-licensing).

![Fluxul de înregistrare](/img/account-registration-flow.svg)

## Organizații

Fiecare organizație are un nume unic, care este implicit adresa de e-mail a proprietarului, un abonament și o echipă implicită în care fiecare membru intră automat. Conturile noi încep cu planul Free. Regiunea datelor aleasă la crearea contului este definitivă, iar eticheta regiunii din portal o afișează. Consultați [Regiunile de date](/ro/docs/data-regions).

## Limitele planurilor

Fiecare plan stabilește numărul de licențe pe care îl are un abonament și limitele care decurg din acestea. O licență acoperă până la 5 sisteme. Consultați [Sisteme și clustere](/ro/docs/subscription-licensing-slots) pentru modul în care este numărat un sistem.

| Plan | Licențe | Sisteme | Dimensiunea depozitului (GB) | Configurări pe lună | Utilizatori | Depozite | CPU-uri pe sistem |
|---|---|---|---|---|---|---|---|
| Licență Free | 1 | Oricâte | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | 1 până la {{limit:PROFESSIONAL.floatingMax}} | 5 pe licență | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} pe licență | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | 1 până la {{limit:BUSINESS.floatingMax}} | 5 pe licență | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} pe licență | Fără limită | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | de la {{limit:ENTERPRISE.floatingMin}} în sus | 5 pe licență | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} pe licență | Fără limită | Fără limită | Fără limită |

La Enterprise, dimensiunea depozitului și numărul de configurări pe lună sunt valori implicite, pe care o ofertă de preț Enterprise le poate mări. Prețurile sunt pe [pagina de prețuri](/ro/pricing).

## Membri și roluri

![Ierarhia rolurilor](/img/account-role-hierarchy.svg)

| Rol | Ce poate face |
|---|---|
| Proprietar | Control complet: facturare, transferul proprietății, toți membrii și toate echipele |
| Administrator | Invită și elimină membri, gestionează echipele, revocă tokenurile API |
| Membru | Vede datele organizației, creează tokenuri API, folosește echipele atribuite |

Numai proprietarul gestionează facturarea: începerea unui plan, modificarea profilului de facturare, trecerea la un plan superior sau anularea. Un plan anulat rămâne activ până la sfârșitul perioadei deja plătite, apoi contul trece la planul Free. Consultați [Anulare și retragere](/ro/docs/subscription-licensing#cancelling-and-withdrawing).

### Invitarea unui membru

1. Deschideți **Organizație > Membri** în portal.
2. Introduceți adresa de e-mail de serviciu la **Invitare membru**.
3. Selectați **Trimitere invitație**. Invitația rămâne în așteptare până când este acceptată.

Invitațiile în așteptare se iau în calcul la limita de utilizatori a planului. La eliminarea unui membru, tokenurile sale API și tokenurile de stocare a configurațiilor sunt revocate imediat.

## Echipe

Echipele delimitează resursele în cadrul unei organizații. Fiecare organizație începe cu o echipă implicită.

![Structura echipelor](/img/account-team-structure.svg)

| Rol în echipă | Ce poate face |
|---|---|
| Administrator de echipă | Adaugă și elimină membri ai echipei |
| Membru | Folosește resursele echipei |

Proprietarii și administratorii organizației au acces la orice echipă fără să fie membri.

## Pagini conexe

- [Securitatea contului și API](/ro/docs/account-security)
- [Abonament și licențiere](/ro/docs/subscription-licensing)
- [Certificate de delegare](/ro/docs/license-chain-delegation)
- [Notificări în portal și prin e-mail](/ro/docs/portal-notifications)
