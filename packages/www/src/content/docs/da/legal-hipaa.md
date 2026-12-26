---
title: "Overholdelse af HIPAA"
description: "Hvordan Rediaccs arkitektur med kryptering og isolation forholder sig til HIPAA's krav om foranstaltninger til beskyttelse af helbredsoplysninger."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: da
sourceHash: "25d5c42c279aecac"
---

Health Insurance Portability and Accountability Act (HIPAA) fastsætter amerikanske standarder for beskyttelse af beskyttede helbredsoplysninger (PHI), som de omfattede enheder og deres forretningspartnere er i besiddelse af. Fuld tekst: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc leverer tekniske foranstaltninger. Overholdelse af HIPAA kræver også politikker, risikoanalyse, uddannelse og aftaler, som ingen software leverer.

## Tekniske foranstaltninger

| Krav | Henvisning | Mulighed i Rediacc |
|-------------|-----------|--------------------|
| Adgangskontrol | 45 CFR 164.312(a) | Godkendelse med SSH-nøgle, API-tokens med begrænsede rettigheder og IP-binding, isolation mellem repositories. |
| Revisionskontroller | 45 CFR 164.312(b) | Revisionsloggen dækker godkendelse, API-tokens, konfigurationslager, licensering og maskinhandlinger, med gennemgang pr. bruger og pr. team og JSON-eksport. |
| Integritet | 45 CFR 164.312(c) | Forks bevarer en kopi af de oprindelige data før en ændring. `rdc repo admin validate` kontrollerer det krypterede repository, dets filsystem og dets konfiguration. |
| Kryptering | 45 CFR 164.312(a)(2)(iv) | Hvert repository er krypteret i hvile med sin egen nøgle. Konfigurationslageret krypteres på klienten. |
| Sikkerhed ved transmission | 45 CFR 164.312(e) | Fjernhandlinger kører over SSH, og sikkerhedskopiering overfører krypterede volumener. |

## Administrative og fysiske foranstaltninger

| Krav | Mulighed i Rediacc |
|-------------|--------------------|
| Personalets adgang | API-tokens med begrænsede rettigheder og teambaseret adgang, hvor tokens tilbagekaldes, når man fjernes fra teamet. |
| Sikkerhedshændelser | Revisionsloggen registrerer, hvem der gjorde hvad, for de handlinger, den dækker. Flowdata til betalte planer, som viser mængde og destination og ikke indhold, er planlagt og ikke tilgængelige endnu på de konti, som Rediacc hoster. Der genereres ingen HIPAA-specifik rapport. |
| Beredskabsplanlægning | Krypteret sikkerhedskopiering til flere destinationer med `rdc repo push` og `rdc repo pull` samt forks til gendannelse. |
| Sikkerhed for lokaler og udstyr | Kunden har kontrol over maskinerne. Et repository, der ikke er monteret, er et krypteret volumen, som ikke kan læses uden adgangsoplysningerne. |

## Aftaler med forretningspartnere (BAA)

Rediaccs software kører på kundens infrastruktur. Repositoryernes data passerer ikke gennem Rediaccs systemer, bortset fra hostede sikkerhedskopier, som er krypteret med nøgler, som kunden har, og det, som [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten læser, når kunden bruger dem. Rediacc tilbyder ikke selv en BAA. Rediacc AI må ikke bruges med helbredsoplysninger. En BAA er typisk nødvendig med udbyderen af infrastrukturen, for eksempel en cloud- eller colocationudbyder.

Det valgfrie konfigurationslager synkroniserer konfigurationer, der er krypteret på klienten, gennem Rediaccs kontoserver, som ikke kan dekryptere dem. Om Rediaccs kontotjeneste kræver en BAA, afhænger af, hvad organisationen gemmer i den. Hold PHI ude af konfigurationsposter samt navne og tags på repositories, og få vurderingen bekræftet af en juridisk rådgiver.

## Udviklingskopier

En fork af et repository med PHI indeholder PHI. `up()`-hooks i Rediaccfile kan køre organisationens egne scripts efter en fork for at fjerne PHI og tokens. Rediacc afidentificerer ikke selv data, så kontrollér resultatet, før udviklere bruger kopien.

## Relateret

- [Hvad compliance reelt kræver](/da/docs/legal-overview)
- [Konfigurationslager](/da/docs/config-storage)
- [Sikkerhedsmodel](/da/docs/security-model)
