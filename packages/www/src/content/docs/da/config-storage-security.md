---
title: "Sikkerheden i konfigurationslageret"
description: "Kan Rediacc læse gemte adgangskoder og nøgler? Hvad konfigurationslageret beskytter, hvad det ikke kan, og hvordan du retter almindelige fejl."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: da
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Sikkerheden i konfigurationslageret

Rediacc kan ikke læse adgangskoder, nøgler eller andre værdier i en gemt konfiguration, fordi Rediaccs server ikke har nogen nøgle, der kan åbne den. En kommando eller en chat, der kører på den hostede kommandotjeneste, er noget andet: Tjenesten åbner de dele, den har brug for, i sin arbejdshukommelse i et begrænset tidsrum ([hvad den åbner, og hvor længe](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Konfigurationslageret er bygget sådan, at et brud på de data, der er gemt på serveren, ikke afslører en konfiguration. En server, der leverer en ændret webapp, er en anden sag. Denne side beskriver, hvad der er beskyttet, hvad intet design kan forhindre, og hvordan du løser almindelige fejl.

## Hvad der er beskyttet

Gemte konfigurationer forbliver fortrolige, selv hvis serveren kompromitteres: den har ingen organisationsnøgle, ingen oplåsningshemmelighed og ingen privat nøgle. Hver konfiguration er bundet til sit lager, sit team og sin version, så serveren kan ikke bytte om på eller ændre en konfiguration, uden at det opdages.

Som standard holdes teams adskilt af **adgangskontrol på serveren, ikke kryptografisk isolation**: én organisationsnøgle krypterer alle teams' konfigurationer, og serveren håndhæver, hvilke teams et medlem må læse. Med [teamisolering](/da/docs/config-storage#team-isolation) har hvert team sin egen nøgle; det er ikke muligt i denne version at lade en organisation gå over til den.

## Hvad intet design kan forhindre

Udviklerværktøjer i en persons egen oplåste browser, et script, der kører på siden, mens den er låst op, en ondsindet webapp leveret af en server, man ikke kan stole på, og browserudvidelser med adgang til siden.

## Hvad serveren kan og ikke kan

| Serveren kan | Serveren kan ikke |
|---|---|
| Se konfigurations-id'er, teams, versionsnumre, tidsstempler, blobstørrelser, antal og typer af felter samt klienternes IP-adresser | Se navne på maskiner, repositories eller lagre (de er maskeret) eller nogen værdi i konfigurationen |
| Se antallet af forseglede dele i en konfiguration (hver maskine, hvert repository og hver AI-udbyder er en del for sig, og det samme gælder indstillinger og nøgler) og dermed se, at en del er tilføjet eller fjernet | Se navnet på en del |
| Afvise, forsinke eller slette konfigurationer og deres historik | Levere én konfigurations indhold som en andens eller redigere det, uden at enheden opdager det |
| Levere en gammel version til en enhed, der aldrig har set en nyere | Levere CLI'en en ældre version end en, den allerede har set |
| Skjule en version for dig eller beholde en kopi af en, du har slettet | Udgive én version for en anden |

## I browseren

- Organisationsnøglen bliver inde i én baggrundsworker i browseren og kan ikke eksporteres. Én oplåsning gælder alle åbne faner.
- Hemmeligheder vises maskeret, og én værdi ad gangen afsløres i 2 minutter.
- Konfigurationen låses, når medlemmet beder om det, når medlemmet logger ud, eller efter den inaktivitetstid, medlemmet vælger (5 minutter til 4 timer, som standard 30 minutter), med en øvre grænse sat af organisationen. En låsning afslutter også kommandosessioner og Tillad med risiko.

## Andre sikkerhedsforanstaltninger

- **Sletning kræver viden.** For at fjerne en gemt værdi skal man bevise, at værdien var kendt, så en agent med delvis adgang ikke kan fjerne felter i stilhed.
- **Roterende tokens.** Konfigurationstokens roteres ved hver anmodning, er bundet til IP-adressen ved første brug og udløber efter 7 dage uden brug.
- **Forseglet i hvile.** Den lokale cache og tokenfilerne har kun hemmeligheder som krypteret tekst under en nøgle i operativsystemets nøglering, så en kopieret konfigurationsfil eller sikkerhedskopi ikke afslører dem, mens forseglingen er slået til (`rdc config seal off` og `REDIACC_SECRET_STORE=file` slår den fra; se [Tilmelding og synkronisering](/da/docs/config-storage-sync)).
- **Tilbagekaldelse.** Når et medlem fjernes, slettes medlemmets nøgler og tokens med det samme. Det, medlemmet allerede har hentet, bliver på enheden, og det næste nøgleskift forhindrer, at den gamle nøgle kan åbne senere versioner.

## Fejlfinding

| Fejl | Årsag | Løsning |
|---|---|---|
| PRF not supported | Adgangsnøglen kan ikke levere en PRF-hemmelighed | Brug den som godkendelsesnøgle, og lås op med en PRF-udbyder eller en telefon via QR |
| X25519 not supported | Browseren er for gammel | Opdater til Chrome 133+, Edge 133+, Firefox 130+ eller Safari 17+ |
| Already configured | Der findes et lager for organisationen | Administrer det på `/account/config-storage` |
| Token expired | Ingen aktivitet i 7 dage eller et netværksskift | Kør `rdc auth login` eller `rdc vault enable` |
| Config came back at an older version | Serveren returnerede en ældre kopi end den, enheden allerede havde set | Prøv igen, og rapportér det, hvis det fortsætter |
| Cannot remove last member | Det ville låse lageret permanent | Tilføj først et andet medlem |
| Approval refused | Kommandoen blev ændret efter godkendelsen, eller godkendelsen er brugt | Kør kommandoen igen, og godkend den |

## Relateret

- [Konfigurationslager](/da/docs/config-storage)
- [Sikkerhedsmodel](/da/docs/security-model)
- [Proxy og executor](/da/docs/proxy-and-executor)
