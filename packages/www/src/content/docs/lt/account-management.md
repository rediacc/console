---
title: Paskyros tvarkymas
description: Rediacc organizacijos, nariai, vaidmenys ir komandos.
category: Guides
tags:
  - account
subcategory: account
order: 12
language: lt
sourceHash: "150de50f3b9d6cab"
---

# Paskyros tvarkymas

Užregistravus paskyrą, organizacija sukuriama automatiškai. Organizacija yra aukščiausio lygio visuma, apimanti įrenginius, saugyklas, prenumeratas ir su jais dirbti pakviestus žmones. Kiekvienai paskyrai tenka lygiai viena organizacija, ir kiekviena komanda bei kiekvienas išteklius priklauso jai. Apie planus, atsiskaitymą ir licencijavimą žr. [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing).

![Registration Flow](/img/account-registration-flow.svg)

## Organizacijos

Kiekviena organizacija turi unikalų pavadinimą (pagal numatytuosius nustatymus tai savininko el. pašto adresas), prenumeratą ir numatytąją komandą, prie kurios kiekvienas narys prisijungia automatiškai. Naujos paskyros pradeda nuo Free plano. Registruojantis pasirinktas duomenų regionas yra nekeičiamas, ir jį rodo regiono ženkliukas portale. Žr. [Duomenų regionai](/lt/docs/data-regions).

## Plano ribos

Kiekvienas planas nustato, kiek licencijų turi prenumerata ir kokios ribos iš to išplaukia. Viena licencija apima iki 5 įrenginių. Kaip skaičiuojami įrenginiai, žr. [Įrenginiai ir klasteriai](/lt/docs/subscription-licensing-slots).

| Planas | Licencijos | Įrenginiai | Saugyklos dydis (GB) | Sąrankos per mėnesį | Naudotojai | Saugyklos | CPU viename įrenginyje |
|---|---|---|---|---|---|---|---|
| Nemokama licencija | 1 | Bet koks skaičius | 3 | 0 | 1 | 1 | 16 |
| Free | 1 | 2 | 10 | {{limit:COMMUNITY.issuancesPerMonth}} | 1 | 5 | 16 |
| Professional | nuo 1 iki {{limit:PROFESSIONAL.floatingMax}} | 5 vienai licencijai | {{limit:PROFESSIONAL.repoSizeGb}} | {{limit:PROFESSIONAL.issuancesPerMonth}} vienai licencijai | {{limit:PROFESSIONAL.maxUsers}} | {{limit:PROFESSIONAL.maxRepositories}} | {{limit:PROFESSIONAL.maxCpusPerMachine}} |
| Business | nuo 1 iki {{limit:BUSINESS.floatingMax}} | 5 vienai licencijai | {{limit:BUSINESS.repoSizeGb}} | {{limit:BUSINESS.issuancesPerMonth}} vienai licencijai | Be ribos | {{limit:BUSINESS.maxRepositories}} | {{limit:BUSINESS.maxCpusPerMachine}} |
| Enterprise | nuo {{limit:ENTERPRISE.floatingMin}} | 5 vienai licencijai | {{limit:ENTERPRISE.repoSizeGb}} | {{limit:ENTERPRISE.issuancesPerMonth}} vienai licencijai | Be ribos | Be ribos | Be ribos |

Enterprise saugyklos dydis ir sąrankų skaičius per mėnesį yra numatytosios reikšmės, kurias Enterprise komercinis pasiūlymas gali padidinti. Kainos pateiktos [kainų puslapyje](/lt/pricing).

## Nariai ir vaidmenys

![Role Hierarchy](/img/account-role-hierarchy.svg)

| Vaidmuo | Galimybės |
|---|---|
| Savininkas | Visiška kontrolė: atsiskaitymas, nuosavybės perdavimas, visi nariai ir komandos |
| Administratorius | Kviesti ir šalinti narius, tvarkyti komandas, atšaukti API žetonus |
| Narys | Peržiūrėti organizacijos duomenis, kurti API žetonus, dirbti priskirtose komandose |

Atsiskaitymą tvarko tik savininkas: pradeda planą, keičia atsiskaitymo profilį, pereina į aukštesnį planą ar nutraukia planą. Nutrauktas planas galioja iki jau apmokėto laikotarpio pabaigos, tada paskyra pereina į Free planą. Žr. [Nutraukimas ir sutarties atsisakymas](/lt/docs/subscription-licensing#cancelling-and-withdrawing).

### Nario pakvietimas

1. Portale atverkite **Organizacija > Nariai**.
2. Skiltyje **Pakviesti narį** įveskite darbo el. pašto adresą.
3. Pasirinkite **Siųsti pakvietimą**. Kol pakvietimas nepriimtas, jis laukia patvirtinimo.

Laukiantys pakvietimai įskaitomi į plano naudotojų ribą. Pašalinus narį, iš karto atšaukiami jo API žetonai ir konfigūracijų duomenų saugyklos žetonai.

## Komandos

Komandos atriboja išteklius organizacijos viduje. Kiekviena organizacija pradeda su numatytąja komanda.

![Team Structure](/img/account-team-structure.svg)

| Komandos vaidmuo | Galimybės |
|---|---|
| Komandos administratorius | Pridėti ir šalinti komandos narius |
| Narys | Naudotis komandos ištekliais |

Organizacijos savininkai ir administratoriai pasiekia kiekvieną komandą ir nebūdami jos nariais.

## Susiję puslapiai

- [Paskyros saugumas ir API](/lt/docs/account-security)
- [Prenumerata ir licencijavimas](/lt/docs/subscription-licensing)
- [Delegavimo sertifikatai](/lt/docs/license-chain-delegation)
- [Portalo pranešimai ir el. pašto pranešimai](/lt/docs/portal-notifications)
