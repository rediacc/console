---
title: Webbkonsolen
description: Kör hela CLI:t rdc från webbläsaren med formulär, resursväljare, godkännanden och körhistorik
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: sv
sourceHash: "ce58fbd1a08359b1"
---

# Webbkonsolen

Webbkonsolen är ett gränssnitt i webbläsaren över CLI:t `rdc` på `/account/console`. Den genereras från CLI-kontraktet, så varje kommando har ett formulär med validering och resursväljare, och nya kommandon visas automatiskt. Kommandon som kan [köras via en proxy](/sv/docs/proxy-and-executor#what-can-run-through-a-proxy) har också knappen Kör.

Konsolen är en betald funktion, dold i Free-planen, och den styrs av roller, så en administratör för organisationen bestämmer vem som ser den.

## Lås upp konfigurationen

Konsolen läser maskiner, repositoryn och andra resurser från det krypterade [konfigurationslagret](/sv/docs/config-storage) och dekrypterar dem i webbläsaren.

- **Låst:** du kan bläddra i katalogen med kommandon och alla formulär.
- **Upplåst:** kommandon körs och väljarna fylls från konfigurationen. Lås upp med en upplåsningsnyckel eller återställningskoden.

En upplåsning gäller alla öppna flikar, och konfigurationen förblir upplåst när sidan laddas om. Hemligheter visas maskerade, och ett värde i taget visas i 2 minuter. Konfigurationen låses på begäran, vid utloggning eller efter den inaktiva tid som medlemmen väljer (5 minuter till 4 timmar, 30 minuter som standard). Organisationen kan sätta en övre gräns för tiden. När ett team har flera konfigurationer öppnar konsolen teamets standardkonfiguration. Se [Konfigurationer per team](/sv/docs/config-storage#configs-per-team).

## Kör ett kommando

1. Hitta kommandot i katalogen eller med kommandopaletten (Cmd-K eller Ctrl-K).
2. Fyll i formuläret. Väljarna listar maskiner, repositoryn, datalager, lagringar, kluster, molnleverantörer och strategier för säkerhetskopiering, och ett värde som skrivs för hand godtas också.
3. Klicka på **Kör**. Kommandot och nycklarna till de konfigurationsdelar som tjänsten öppnar för det skickas krypterade till kommandotjänsten, och utdata strömmas tillbaka. Se [vad den hostade kommandotjänsten öppnar, och hur länge](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopiera den motsvarande CLI-raden som visas i formuläret till en terminal eller ett skript.

Väljarna filtrerar beroende av varandra: väljer du en maskin begränsas repositoryväljaren till den, och en byggare för referenser sätter ihop `name:tag@machine`. Vissa väljare hämtar sina värden genom att köra ett kommando direkt, till exempel containrar på en maskin.

Många kommandon som ändrar konfigurationen, till exempel `config set` eller `machine add`, körs också på kommandotjänsten. Tjänsten lämnar tillbaka ändringen, och webbläsaren kontrollerar och sparar den. Kommandon som inte kan köras där, till exempel `config edit`, går till konsolens konfigurationsredigerare, där ändringen krypteras och skickas. Se [Proxy och exekverare](/sv/docs/proxy-and-executor) för vilka kommandon som körs på distans.

## Godkännanden

Ett farligt kommando ändrar eller raderar data på en maskin eller i ett repository och kräver godkännande.

- **Säkert läge (standard).** Konsolen visar hela kommandot och ber om ett tryck med godkännandenyckeln, giltigt för det kommandot en gång.
- **Tillåt farliga åtgärder.** När organisationen har aktiverat det kan en medlem slå på det i 15 minuter till 8 timmar. En banner visar sluttiden, och det upphör tidigare om konfigurationen låses.
- **Omfattas inte.** Grand-repositoryn och borttagningar av hela repositoryn frågar även när Tillåt farliga åtgärder är på, och Tillåt farliga åtgärder omfattar inte kommandon som en AI föreslår. AI:n frågar medlemmen före vissa steg, och andra steg kan köras utan fråga.

Som standard godkänner även passkeyn för upplåsning. Se [Nycklar för upplåsning och godkännande](/sv/docs/config-storage#unlock-keys-and-approval-keys).

## Lägg till en maskin

Kommandotjänsten ansluter bara till maskiner med en registrerad värdidentitet. För en ny maskin visar konsolen fingeravtrycket, och en administratör bekräftar det en gång. En ändrad värdnyckel nekas tills en administratör bekräftar den nya.

## Navigera

- **Resurssidor** listar maskiner, repositoryn och jobb, med kommandon som åtgärder.
- **Körhistoriken** sparar tidigare körningar per session, så att du kan granska utdata och köra igen med samma parametrar.

## Relaterat

- [Konfigurationslagring](/sv/docs/config-storage)
- [Proxy och exekverare](/sv/docs/proxy-and-executor)
- [Säkerhetsmodell](/sv/docs/security-model)
