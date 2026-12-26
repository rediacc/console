---
title: Mobilappen
description: Aviseringar i webbläsaren och i butiksappen, serverinställningen, upplåsning med telefonen och de osignerade testversionerna av Rediaccs app.
category: Guides
tags:
  - account
  - operations
subcategory: account
order: 16
language: sv
sourceHash: "3f0caea4971b12db"
---

# Mobilappen

Rediaccs app är ett tunt nativt skal runt webbportalen. Den öppnar portalen på den server där kontot finns, så att varje skärm motsvarar den servern.

## Aviseringar

Aviseringar innehåller bara ID:n, aldrig data från repositoryn, och öppnar det godkännande, det ärende eller den automatiserade chatt som de gäller.

- **Aviseringar i webbläsaren** fungerar på alla installationer. Portalen kan installeras som en app från webbläsaren, och webbläsaren visar en systemavisering även när fliken är stängd. Slå på dem på kortet i inställningarna.
- **Aviseringar i butiksappen** är nativa aviseringar som skickas från Rediacc cloud. Installationer som ett företag driver själv vidarebefordrar dem först efter att administratören har slagit på vidarebefordran. Den skickar ett installations-ID och ett ogenomskinligt ID, aldrig innehåll.

## Välja server

Den första skärmen frågar på vilken Rediacc-server kontot finns. Rediacc cloud erbjuder eu, us och asia. Ett företag som driver Rediacc självt anger sin egen adress, till exempel `https://portal.example.com`. Adressen kontrolleras mot serverns offentliga information och dess API-version innan den sparas. Flera servrar kan sparas, och appen öppnar den valda.

## Upplåsning med telefonen

För att låsa upp konfigurationen används en passkey på telefonen. Nyckeln låses upp på telefonen, och servern ser den aldrig. På en egen server loggar iOS in via systemets webbautentiseringsfönster på serverns egna sidor.

## Osignerade versioner

Testversionerna är osignerade tills det finns konton i appbutikerna: en APK för felsökning för Android, ett Android-paket och en version för iOS-simulatorn. [Nedladdningssidan](/sv/downloads) listar dem med deras SHA-256-kontrollsummor, och en version bör kontrolleras mot sin kontrollsumma innan den installeras. Android-versionerna körs i en emulator med en testleverantör för inloggningsuppgifter, så att upplåsningen testas utan en fysisk telefon.
