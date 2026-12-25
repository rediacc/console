---
title: "Overholdelse af PCI DSS"
description: "Sådan svarer Rediaccs kryptering, isolation pr. repository og revisionslog til kravene i PCI DSS."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: da
sourceHash: "9b62d022863d0938"
---

PCI DSS v4.0.1 gælder for alle organisationer, der opbevarer, behandler eller overfører kortholderdata. Reference: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc er et infrastrukturværktøj og ikke en PCI-certificeret tjeneste. Isolationen af repositories og krypteringen kan indsnævre, hvilke systemer der har kortholderdata. Afgrænsning, dokumentation og vurdering er fortsat organisationens arbejde sammen med dens assessor.

## Sammenhæng med kravene

| Krav | Det kan Rediacc |
|-------------|--------------------|
| Req 1, sikkerhedskontroller på netværket | Hvert repository kører i sin egen Docker-daemon og sit eget netværk, og containere i forskellige repositories kommunikerer ikke med hinanden. |
| Req 2, sikre konfigurationer | Rediaccfile-livscyklus-hooks gør konfigurationen reproducerbar. Adgangsoplysningerne til krypteringen er tilfældige. |
| Req 3, beskyt opbevarede kontodata | Hvert repository er krypteret i hvile med sin egen nøgle. |
| Req 4, beskyt data under overførsel | Fjernhandlinger kører over SSH, og sikkerhedskopiering overfører krypterede volumener. |
| Req 6, sikker udvikling | En fork giver et testmiljø uden forbindelse til produktionen. En fork indeholder stadig produktionsdata, så rens dem, eller behandl forken som omfattet. |
| Req 7, begræns adgang | Adgang til ét repository giver ikke adgang til et andet. Godkendelse med SSH-nøgle. |
| Req 8, identificer og godkend | SSH-nøgler, API-tokens med begrænsede rettigheder og IP-binding, valgfri tofaktorgodkendelse. |
| Req 9, fysisk adgang | Kunden kontrollerer maskinerne. Krypterede volumener kan ikke læses uden adgangsoplysningerne. |
| Req 10, logning og overvågning | Revisionsloggen registrerer godkendelse, API-tokens, konfigurationslager, licenser og maskinhandlinger. Den kan filtreres på bruger, team, type og dato og eksporteres som JSON. |
| Req 12.8, tredjepartsleverandører | Rediacc behandler ikke data i repositories, bortset fra hostede sikkerhedskopier, som Rediacc opbevarer krypteret, og det, som [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten læser, når organisationen bruger dem. |

## Netværkssegmentering

Isolation er standard for alle repositories, ikke et sæt firewallregler, der skal vedligeholdes. Et repository til betalingsbehandling har sin egen Docker-daemon og sit eget netværk, adskilt fra andre applikationer på den samme maskine.

Om denne segmentering opfylder Req 1 for et bestemt miljø med kortholderdata, afgør assessoren. Kontroller på værtsniveau, maskinens egen firewall og adgangen til maskinen ligger uden for repositoryets grænse.

## Omfang

Selvhosting kan mindske omfanget på disse måder:

- Ingen cloududbyder indgår i strømmen af kortholderdata gennem Rediacc.
- Adgangsoplysningerne til krypteringen opbevares i kundens konfiguration.
- Kunden har selv ansvaret for den fysiske sikkerhed.

Rediaccs kontotjeneste behandler konto- og licensdata, ikke indholdet af repositories. Hold kortholderdata ude af poster i konfigurationslageret, navne på repositories og tags.

## Relateret

- [Hvad compliance reelt kræver](/da/docs/legal-overview)
- [Arkitektur](/da/docs/architecture)
- [Kontosikkerhed og API](/da/docs/account-security)
