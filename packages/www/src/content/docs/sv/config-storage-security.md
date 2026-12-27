---
title: Säkerhet för konfigurationslagringen
description: "Kan Rediacc läsa sparade lösenord och nycklar? Vad konfigurationslagringen skyddar, vad den inte kan skydda och hur du rättar vanliga fel."
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8.3
language: sv
sourceHash: "3127700778839ff4"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Säkerhet för konfigurationslagringen

Rediacc kan inte läsa lösenord, nycklar eller andra värden i en lagrad konfiguration, eftersom Rediaccs server inte har någon nyckel som öppnar den. Ett kommando eller en chatt som körs på den hostade kommandotjänsten är något annat: den tjänsten öppnar de delar den behöver i sitt arbetsminne under en begränsad tid ([vad den öppnar, och hur länge](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

Konfigurationslagringen är byggd så att ett intrång i serverns lagrade data inte avslöjar en konfiguration. En server som levererar en ändrad webbapp är ett annat fall. Den här sidan anger vad som skyddas, vad ingen lösning kan stoppa och hur du löser vanliga fel.

## Vad som skyddas

Lagrade konfigurationer förblir konfidentiella även om servern komprometteras: den har ingen organisationsnyckel, ingen hemlighet för upplåsning och ingen privat nyckel. Varje konfiguration är bunden till sitt lager, team och sin version, så servern kan inte byta ut eller ändra en utan att det upptäcks.

Som standard hålls team åtskilda av **åtkomstkontroll på serversidan, inte kryptografisk isolering**: en organisationsnyckel krypterar konfigurationerna för alla team, och servern bestämmer vilka team en medlem får läsa. Med [isolering mellan team](/sv/docs/config-storage#team-isolation) har varje team en egen nyckel; det går inte att låta en organisation gå över till den i den här versionen.

## Vad ingen lösning kan stoppa

Utvecklarverktyg i en persons egen upplåsta webbläsare, ett skript som körs på sidan medan den är upplåst, en skadlig webbapp som levereras av en opålitlig server och webbläsartillägg med åtkomst till sidan.

## Vad servern kan och inte kan göra

| Servern kan | Servern kan inte |
|---|---|
| Se konfigurations-id, team, versionsnummer, tidsstämplar, blobstorlekar, antal och typer av fält samt klienternas IP-adresser | Se namn på maskiner, repositoryn eller lagringar (de är dolda) eller något värde i konfigurationen |
| Se antalet förseglade delar i en konfiguration (varje maskin, repository och AI-leverantör är en egen del, och det gäller även inställningar och nycklar), och därmed se att en del har lagts till eller tagits bort | Se namnet på en del |
| Vägra, fördröja eller ta bort konfigurationer och deras historik | Leverera innehållet i en konfiguration som en annan, eller redigera den, utan att enheten upptäcker det |
| Leverera en gammal version till en enhet som aldrig har sett en nyare | Leverera en version till CLI:t som är äldre än en det redan har sett |
| Dölja en version för dig eller behålla en kopia av en som du har raderat | Utge en version för att vara en annan |

## I webbläsaren

- Organisationsnyckeln stannar i en bakgrundsworker i webbläsaren och kan inte exporteras. En upplåsning gäller alla öppna flikar.
- Hemligheter visas maskerade, och ett värde i taget visas i 2 minuter.
- Konfigurationen låses på begäran, vid utloggning eller efter den inaktiva tid som medlemmen väljer (5 minuter till 4 timmar, 30 minuter som standard). Organisationen kan sätta en övre gräns för tiden. Ett lås avslutar också kommandosessioner och Tillåt farliga åtgärder.

## Andra skydd

- **Borttagning kräver kunskap.** För att ta bort ett sparat värde måste man visa att värdet var känt, så en agent med delvis åtkomst kan inte ta bort fält utan att det märks.
- **Roterande tokens.** Konfigurationens tokens byts vid varje förfrågan, är bundna till IP-adressen vid första användningen och upphör att gälla efter 7 dagar utan användning.
- **Förseglat i vila.** Den lokala cachen och tokenfilerna innehåller hemligheter bara som chiffertext under en nyckel i operativsystemets nyckelring. En kopierad konfigurationsfil eller säkerhetskopia avslöjar dem alltså inte så länge förseglingen är på (`rdc config seal off` och `REDIACC_SECRET_STORE=file` stänger av den, se [Synkronisering av konfigurationen](/sv/docs/config-storage-sync)).
- **Återkallelse.** När en medlem tas bort raderas medlemmens nycklar och tokens direkt. Det som medlemmen redan har hämtat finns kvar på enheten, och nästa nyckelbyte gör att den gamla nyckeln inte kan öppna senare versioner.

## Felsökning

| Fel | Orsak | Åtgärd |
|---|---|---|
| PRF not supported | Passkeyn kan inte skapa en PRF-hemlighet | Använd den som godkännandenyckel och lås upp med en PRF-leverantör eller en telefon via QR |
| X25519 not supported | Webbläsaren är för gammal | Uppdatera till Chrome 133+, Edge 133+, Firefox 130+ eller Safari 17+ |
| Already configured | Det finns redan ett lager för organisationen | Hantera det på `/account/config-storage` |
| Token expired | Ingen aktivitet på 7 dagar, eller ett nätverksbyte | Kör `rdc auth login` eller `rdc vault enable` |
| Config came back at an older version | Servern returnerade en äldre kopia än den enheten redan hade sett | Försök igen och rapportera det om det fortsätter |
| Cannot remove last member | Det skulle låsa lagret för alltid | Lägg först till en annan medlem |
| Approval refused | Kommandot ändrades efter godkännandet, eller så har godkännandet redan använts | Kör kommandot igen och godkänn det |

## Relaterat

- [Konfigurationslagring](/sv/docs/config-storage)
- [Säkerhetsmodell](/sv/docs/security-model)
- [Proxy och exekverare](/sv/docs/proxy-and-executor)
