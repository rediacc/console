---
title: "Dataregioner"
description: "Hvor kontodata opbevares, hvad der er garanteret for hver region, og hvordan regional dataplacering virker."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: da
sourceHash: "5f34880b7a0065fa"
---

# Dataregioner

En konto oprettes i én dataregion, og dens data opbevares på lageret i den region. Valget er permanent: En konto kan ikke flytte til en anden region, og der findes ingen mulighed for at migrere den. Vælg region efter, hvor data ifølge loven skal ligge, ikke efter hvor serverne står i dag.

## Regioner

| Region | Domæne | Placering |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Den Europæiske Union |
| USA (US) | `us.rediacc.cloud` | Det østlige Nordamerika |
| Asien og Stillehavsområdet | `asia.rediacc.cloud` | Asien og Stillehavsområdet |

Placeringen er en Cloudflare-region, ikke en by med et datacenter, og Cloudflare, et amerikansk selskab, lover ikke en bestemt by.

Produktet kører på `rediacc.cloud`-domænerne. Dokumentationen og marketingwebstedet ligger på `www.rediacc.com`, hvor regionsvælgeren foreslår en region ud fra den besøgendes placering ved tilmelding og ved login sender videre til kontoens region efter en kort nedtælling, der kan annulleres. Virksomheder med deres egen installation bruger valget ”Enterprise-kunde?” i regionsvælgeren. Kun e-mailadressens domæne sendes for at finde regionen, og adressen bruges kun til at udfylde loginsiden på forhånd.

## Det bliver i regionen

- **Kontodata:** e-mail, navn, organisation, teammedlemskaber, maskinnavne og revisionsloggen. De kan læses hos Cloudflare.
- **Oplysninger om fakturering og abonnement:** plan, aktiveringer og udstedte licenser.
- **Krypterede konfigurationsblobs:** krypteret på klienten og ulæselige for serveren.
- **Hostede sikkerhedskopier:** krypteret før upload med nøgler, som kunden har.
- **Systemmails:** nulstilling af adgangskode, loginlinks og meddelelser, sendt fra et regionalt endpoint. Asien og Stillehavsområdet bruger EU-endpointet.

## Det er globalt

- **Udgivelsesfiler til CLI'en:** offentlige binære filer på et globalt CDN.
- **Marketingwebsted og dokumentation:** leveres over hele verden fra edge-lokationer.

## Infrastruktur pr. region

| Komponent | EU | US | Asien og Stillehavsområdet |
|---|---|---|---|
| Database | Østeuropa (ønske om placering) | Østlige Nordamerika (ønske om placering) | Asien og Stillehavsområdet (ønske om placering) |
| Lager til konfiguration, sikkerhedskopier og revision | EU-jurisdiktion (garanteret) | Ingen jurisdiktion (efter bedste evne) | Ingen jurisdiktion (efter bedste evne) |
| E-mail | Frankfurt | Virginia | Frankfurt |

I EU-regionen er lageret til konfigurationer, sikkerhedskopier og revisionsloggen bundet til en garanteret jurisdiktion, som Cloudflare håndhæver som en fast begrænsning. Placeringen af databasen og lageret i US og i Asien og Stillehavsområdet angives kun som ønsker, der opfyldes efter bedste evne. Cloudflare garanterer ikke, at de kører i den ønskede region.

Cloudflare er fortsat et amerikansk selskab under amerikansk lov. Alle planer med en konto kan også køre kontotjenesten på egen server: se [On-premise-installation](/da/docs/on-premise).

Hver region har sin egen database og sit eget lager, og der er ingen forespørgsler på tværs af regioner. Tre datastrømme går på tværs af dem. E-mail for Asien og Stillehavsområdet sendes fra EU-endpointet. Telemetri fra alle regioner går til ét endpoint i EU. Hvis en organisation har accepteret teksten om Rediacc AI, går dens chats gennem Cloudflares verdensomspændende netværk til Anthropic. Anthropic kan behandle dem i USA, Europa, Asien og Australien og lagrer data i USA. [Databehandleraftalen](/da/data-processing-agreement) har detaljerne.

## Kryptering af konfigurationen

Konfigurationsblobs krypteres på klienten før upload, så serveren kun har ciffertekst. Én organisationsnøgle krypterer alle konfigurationer, og hvert medlem åbner den med en adgangsnøgle eller en gendannelseskode. Serveren har aldrig den nøgle. Se [Konfigurationslager](/da/docs/config-storage).

## Til compliancegennemgang

- En brugerkonto findes i netop én region.
- Hver region har sin egen database og sin egen bucket til lagring.
- Rediacc opbevarer kun organisationsnøglen i forseglet form og kan ikke åbne den. Den hostede kommandotjeneste modtager nøglerne til de dele af konfigurationen, som den åbner ([hvilke dele, og hvor længe](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Relateret

- [Overholdelse af GDPR](/da/docs/legal-gdpr)
- [Datasuverænitet](/da/docs/legal-data-sovereignty)
- [Konfigurationslager](/da/docs/config-storage)
- [Kontostyring](/da/docs/account-management)
