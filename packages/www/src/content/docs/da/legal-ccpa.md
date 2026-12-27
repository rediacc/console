---
title: "Overholdelse af CCPA"
description: "Hvordan Rediaccs selvhostede model forholder sig til kravene i California Consumer Privacy Act om beskyttelse af forbrugeres data."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: da
sourceHash: "813b8c341844a949"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

California Consumer Privacy Act (CCPA) er en delstatslov, der giver forbrugere i Californien rettigheder over deres personoplysninger, herunder retten til at vide, hvilke data der indsamles, retten til at få dem slettet og retten til at fravælge salg af dem.

Reference: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Oversigt over forbrugerrettigheder

CCPA handler om forbrugeres rettigheder i forbindelse med personoplysninger. Rediacc er et selvhostet værktøj, der udrulles på din egen infrastruktur, ikke en tredjepartstjeneste, der indsamler eller sælger forbrugerdata. Tabellen herunder knytter rettighederne i CCPA til, hvordan Rediacc hjælper din organisation med at overholde loven.

| Rettighed efter CCPA | Krav | Mulighed i Rediacc |
|-----------|-------------|-------------------|
| Retten til at vide (1798.100) | Oplyse kategorier og formål for indsamlede data | Revisionslogge registrerer alle handlinger på data. Selvhostet: din organisation bevarer det fulde overblik over, hvilke data der findes i hvert repository. |
| Retten til sletning (1798.105) | Slette forbrugerens personoplysninger på anmodning | `rdc repo delete` stopper en app og fjerner dens krypterede volumen efter mindst 7 dage. For at slette det uden denne ventetid tilføjer et menneske `--now` ved en terminal. En slettet fork fjernes med det samme. [Sletning](/da/docs/legal-gdpr#erasure) nævner de kopier, der bliver liggende, indtil de håndteres. |
| Retten til at fravælge (1798.120) | Personoplysninger må ikke sælges eller deles | Repositoryets data bliver på kundens servere. Rediacc modtager dem kun som krypterede sikkerhedskopier, hvis kunden bruger Rediaccs hostede backuplager, og som det, den hostede kommandotjeneste og AI-chatten læser, hvis kunden bruger dem. Rediacc sælger ikke personoplysninger. Konfigurationslageret krypteres på klienten, så dets server ikke kan læse det. |
| Datasikkerhed (1798.150) | Indføre rimelige sikkerhedsforanstaltninger | AES-256-kryptering i hvile pr. repository, netværksisolation, adgang kun via SSH, isolerede Docker-daemoner og revisionslogning. Konfigurationslageret krypteres på klienten. |

## Status som tjenesteudbyder

Rediacc har ingen adgang til forbrugerdata i kundens repositories, bortset fra det, som [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten læser, når kunden bruger dem. Kundens it-team driver Rediacc på kundens egen infrastruktur. Virksomheden Rediacc modtager dog kontodata, licensdata og telemetri, sådan som [Privatlivspolitik](/da/privacy-policy) beskriver, samt krypterede konfigurationer og sikkerhedskopier, hvis kunden bruger Rediaccs hostede lager. Det betyder:

- Uden den hostede kommandotjeneste og AI-chatten behandler Rediacc ikke repository-dataene på kundens maskiner
- For de hostede tjenester, såsom konfigurationslageret og backuplageret, den hostede kommandotjeneste og AI-chatten, gælder [databehandleraftalen](/da/data-processing-agreement)
- Dine forpligtelser efter CCPA gælder mellem din organisation og dine forbrugere

## Fortegnelse over data

Hvert Rediacc-repository er en afgrænset, krypteret dataenhed med en unik GUID. Du kan opgøre præcis, hvilke data der findes hvor:

- `rdc machine status <machine> --repositories` viser alle repositories på en maskine med størrelse og monteringsstatus
- Hvert repository er isoleret på filsystem-, netværks- og containerniveau
- Relationer mellem forks registreres, så du kan finde alle kopier af et datasæt

CCPA kræver en kortlægning af data. Rediaccs repository-model leverer den: én GUID pr. datasæt, som kan opgøres pr. maskine, og det registreres, hvilket repository hver fork stammer fra.
