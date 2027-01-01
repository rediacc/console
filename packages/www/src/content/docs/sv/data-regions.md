---
title: "Dataregioner"
description: "Var kontodata lagras, vad som garanteras per region och hur regional datalagring fungerar."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: sv
sourceHash: "5f34880b7a0065fa"
---

# Dataregioner

Ett konto skapas i en dataregion, och dess data sparas i den regionens lagring. Valet är permanent: ett konto kan inte flyttas till en annan region, och det finns ingen väg att migrera. Regionen bör följa var data enligt lag måste finnas, inte var servrarna står i dag.

## Regioner

| Region | Domän | Plats |
|---|---|---|
| Europa (EU) | `eu.rediacc.cloud` | Europeiska unionen |
| USA (US) | `us.rediacc.cloud` | Östra Nordamerika |
| Asien och Stillahavsområdet | `asia.rediacc.cloud` | Asien och Stillahavsområdet |

Platsen är en Cloudflare-region, inte en stad med datacenter, och Cloudflare, ett amerikanskt företag, lovar ingen stad.

Produkten körs på domänerna under `rediacc.cloud`. Dokumentationen och marknadsföringswebbplatsen finns på `www.rediacc.com`, vars regionväljare föreslår en region vid registreringen utifrån var besökaren befinner sig och vid inloggning skickar vidare till kontots region efter en kort nedräkning som kan avbrytas. Företag med egen driftsättning använder väljarens alternativ ”Enterprise-kund?”. Bara domänen i e-postadressen skickas för att hitta regionen, och adressen fylls bara i förväg på inloggningssidan.

## Vad som stannar i regionen

- **Kontodata:** e-postadress, namn, organisation, teammedlemskap, maskinnamn och granskningsloggen. Dessa kan läsas hos Cloudflare.
- **Fakturerings- och abonnemangsposter:** plan, aktiveringar och utfärdade licenser.
- **Krypterade konfigurationsblobbar:** krypteras på klienten och kan inte läsas av servern.
- **Säkerhetskopior hos Rediacc:** krypteras före uppladdningen med nycklar som kunden har.
- **Transaktionsmejl:** återställning av lösenord, magiska länkar och aviseringar, skickas från en regional slutpunkt. Asien och Stillahavsområdet använder slutpunkten i EU.

## Vad som är globalt

- **Utgivna CLI-filer:** publika binärfiler på ett globalt CDN.
- **Marknadsföringswebbplatsen och dokumentationen:** levereras i hela världen från kantservrar.

## Infrastruktur per region

| Komponent | EU | US | Asien och Stillahavsområdet |
|---|---|---|---|
| Databas | Platstips Östeuropa | Platstips östra Nordamerika | Platstips Asien och Stillahavsområdet |
| Lagring för konfiguration, säkerhetskopior och granskning | EU-jurisdiktion (garanterad) | Ingen jurisdiktion (efter bästa förmåga) | Ingen jurisdiktion (efter bästa förmåga) |
| E-post | Frankfurt | Virginia | Frankfurt |

I EU-regionen hålls lagringen för konfigurationer, säkerhetskopior och granskningsloggen inom en garanterad jurisdiktion, som Cloudflare upprätthåller som en strikt begränsning. Placeringen av databaser och lagringen i US samt Asien och Stillahavsområdet bygger på platstips, som gäller efter bästa förmåga. Cloudflare garanterar inte att de körs i den angivna regionen.

Cloudflare är fortfarande ett amerikanskt företag under amerikansk lag. Alla planer med konto kan också köra kontotjänsten på en egen server: se [Installation i egen drift](/sv/docs/on-premise).

Varje region har en egen databas och lagring, och inga frågor görs över regionsgränser. Tre dataflöden går mellan dem. E-post för Asien och Stillahavsområdet skickas från slutpunkten i EU. Telemetri från alla regioner går till en och samma slutpunkt i EU. Om en organisation har godkänt texten om Rediacc AI går dess chattar genom Cloudflares nätverk över hela världen till Anthropic. Anthropic kan behandla dem i Förenta staterna, Europa, Asien och Australien, och lagrar data i Förenta staterna. [Personuppgiftsbiträdesavtalet](/sv/data-processing-agreement) innehåller detaljerna.

## Kryptering av konfigurationen

Konfigurationsblobbar krypteras på klienten före uppladdningen, så servern har bara chiffertext. En organisationsnyckel krypterar alla konfigurationer, och varje medlem öppnar den med en passkey eller en återställningskod. Servern har aldrig den nyckeln. Se [Konfigurationslagring](/sv/docs/config-storage).

## För granskning av regelefterlevnad

- Ett användarkonto finns i exakt en region.
- Varje region har en egen databas och en egen lagringsbucket.
- Rediacc lagrar organisationsnyckeln bara i förseglad form och kan inte öppna den. Den hostade kommandotjänsten får nycklarna till de konfigurationsdelar som den öppnar ([vilka delar, och hur länge](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Relaterat

- [Efterlevnad av GDPR](/sv/docs/legal-gdpr)
- [Datasuveränitet](/sv/docs/legal-data-sovereignty)
- [Konfigurationslagring](/sv/docs/config-storage)
- [Kontohantering](/sv/docs/account-management)
