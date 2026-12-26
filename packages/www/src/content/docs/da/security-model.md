---
title: Sikkerhedsmodel
description: Hvem der kan se hvad i konfigurationslageret, hvordan nøgler er afgrænset, hvordan farlige kommandoer godkendes, og hvad der kan gendannes.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: da
sourceHash: "202e6d7d5c694fd0"
---

# Sikkerhedsmodel

Denne side beskriver, hvad konfigurationslageret beskytter, hvilken nøgle der åbner hvad, hvordan farlige kommandoer godkendes, og hvad der kan gendannes. Opsætningen står i [Konfigurationslager](/da/docs/config-storage); sessioner og tokens står i [Kontosikkerhed og API](/da/docs/account-security).

## Reglen

Én organisationsnøgle krypterer alle teams' konfigurationer, eller én nøgle pr. team, når [teamisolering](/da/docs/config-storage#team-isolation) er slået til. Serveren gemmer kun krypteret tekst. Den har aldrig nogen af disse nøgler, et medlems oplåsningshemmelighed eller et medlems private nøgle, så den kan ikke dekryptere en konfiguration. Den hostede kommandotjeneste åbner dele af en konfiguration i sin arbejdshukommelse, mens den arbejder. Til AI-chatten er det hele konfigurationen, men af nøglerne til AI-udbydere kun den, der er i brug. [Hvad den åbner, og hvor længe](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Hvem der kan se hvad

![Nøglehierarki](/img/security-key-hierarchy.svg)

![Hvem der kan se konfigurationens indhold](/img/security-who-can-see.svg)

| Angriberen har | Ser konfigurationens indhold | Hvorfor |
|---|---|---|
| Kun en kopi af databasen | Nej | Konfigurationsdata gemmes ikke i databasen |
| Databasen og objektlageret | Nej | Serverens egne lag er ikke nok uden et medlems oplåsningsnøgle |
| En fuldstændig kompromitteret server | Ikke ud fra de gemte data | Der er ingen organisationsnøgle, oplåsningshemmelighed eller privat nøgle på serveren. En server, der leverer en ændret webapp, kan bruge nøglen, mens en konfiguration er låst op ([Hvad intet design kan stoppe](/da/docs/security-model-console#what-no-design-can-stop)) |
| Et fjernet medlems enhed | Det, der allerede var hentet | Det næste nøgleskift giver dem intet |
| En lækket adgangsoplysning til en agent | Højst én konfiguration, med brugerens rettigheder | Se [Sikkerhedsmodel: agenter og politik](/da/docs/security-model-agents) |

Serveren kan stadig se metadata (konfigurations-id'er, teams, versioner, tidsstempler, størrelser) og kan afvise eller forsinke anmodninger og slette konfigurationer. Hver gemt blob er bundet til sit lager, sin konfiguration, sit team og sin version, så serveren ikke kan bytte om på eller redigere en uden at blive opdaget, og CLI'en afviser en version, der er ældre end en, den har set.

## Nøglernes omfang

![Nøglernes omfang](/img/security-key-scope.svg)

- Som standard ét konfigurationslager og én organisationsnøgle pr. organisation. Teams er så adgangskontrol på serversiden, ikke separate nøgler. Med [teamisolation](/da/docs/config-storage#team-isolation) har hvert team sit eget lager og sin egen nøgle.
- Hvert medlem har en personlig nøgle, der giver adgang til organisationsnøglen, og hver af medlemmets måder at låse op på, en oplåsningsnøgle eller gendannelseskoden, åbner den.
- Hver konfiguration har sin egen indholdsnøgle, så en tilladelse til én konfiguration åbner ingen anden.
- En maskinhemmelighed tilmelder én maskine uden grafisk brugerflade og handler som det medlem, der udstedte den.

## Godkendelser og adgangsnøgler

Hver farlig kommando kræver ét tryk på en godkendelsesnøgle, og organisationen kan tillade tidsbegrænsede undtagelser. Roller og tilstande står i [Sikkerhedsmodel: godkendelser, nøgleskift og gendannelse](/da/docs/security-model-approvals). Hvert medlem gemmer gendannelseskoden og en ekstra oplåsningsnøgle.

## Politik

En organisationspolitik, indsnævret af en teampolitik, er loftet for, hvad en agent må gøre. Den gemmes krypteret, så serveren ikke kan læse den. Kun ejere og administratorer (og teamadministratorer for deres team) kan skrive den, med 2FA, en session med ekstra bekræftelse og en godkendelse. Detaljerne står i [Sikkerhedsmodel: agenter og politik](/da/docs/security-model-agents#policy).

## Agenter og ekstern MCP

En ekstern MCP-URL angiver en tilladelse og indeholder ingen nøgle. Adgangsoplysningen sendes i en header, og en adgangsoplysning i URL'en afvises. En tilladelse udløber som standard efter 7 dage. En lækket adgangsoplysning handler som den pågældende bruger på den ene konfiguration, indtil tilladelsen udløber eller tilbagekaldes. Detaljerne står i [Sikkerhedsmodel: agenter og politik](/da/docs/security-model-agents#agents-and-remote-mcp).

## Nøgleskift

Et skift af organisationsnøglen giver alle konfigurationer ny nøgle, og fjernede medlemmer modtager intet ([detaljer](/da/docs/security-model-approvals#key-change)).

## Hvad der kan gendannes

En mistet enhed eller mistede oplåsningsnøgler kan gendannes med den ekstra oplåsningsnøgle eller gendannelsessættet. Et medlem, der mister alt, tilføjes igen af en ejer eller administrator. Hvis den sidste nøgleholder mister alt, kan intet gendannes. Se [gendannelse](/da/docs/security-model-approvals#what-is-recoverable).

## Relateret

- [Sikkerhedsmodel: agenter og politik](/da/docs/security-model-agents)
- [Sikkerhedsmodel: godkendelser, nøgleskift og gendannelse](/da/docs/security-model-approvals)
- [Sikkerhedsmodel: konsol, maskiner og browser](/da/docs/security-model-console)
- [Konfigurationslager](/da/docs/config-storage)
- [Kontosikkerhed og API](/da/docs/account-security)
