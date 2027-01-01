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
sourceHash: "e6ce3d4fb23bbd02"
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
3. Klicka på **Kör**. Om kommandot frågar först står frågan på sidan under formuläret ([Godkännanden](#approvals)). Kommandot och nycklarna till de konfigurationsdelar som tjänsten öppnar för det skickas krypterade till kommandotjänsten, och utdata strömmas tillbaka. Se [vad den hostade kommandotjänsten öppnar, och hur länge](/sv/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. Kopiera den motsvarande CLI-raden som visas i formuläret till en terminal eller ett skript.

En körning visas som ett kort, med stegen och resultatet under **Körning** och den utskrivna texten under **Utdata**. Ett långt kommando fortsätter i bakgrunden, och du kan lämna sidan. Om konfigurationen låses under tiden ber kortet om upplåsning och fortsätter sedan.

Väljarna filtrerar beroende av varandra: väljer du en maskin begränsas repositoryväljaren till den, och en byggare för referenser sätter ihop `name:tag@machine`. Vissa väljare hämtar sina värden genom att köra ett kommando direkt, till exempel containrar på en maskin.

Många kommandon som ändrar konfigurationen, till exempel `config set` eller `machine add`, körs också på kommandotjänsten. Tjänsten lämnar tillbaka ändringen, och webbläsaren kontrollerar och sparar den. Kommandon som inte kan köras där, till exempel `config edit`, går till konsolens konfigurationsredigerare, där ändringen krypteras och skickas. Se [Proxy och exekverare](/sv/docs/proxy-and-executor) för vilka kommandon som körs på distans.

## Skriv ett kommando

Assistentens textruta tar också emot kommandon, både på den egna sidan och i panelen bredvid alla andra sidor. En rad som börjar med `rdc` körs direkt, och ingen modell tillfrågas. Att skriva `/` öppnar en meny med kommandona och recepten. Se [Kommandon i textrutan](/sv/docs/ai-console#commands-in-the-text-box).

## Recept

Ett recept leder genom en uppgift, en fråga i taget, till exempel en första server, en kopia av en app eller en säkerhetskopia med ett test. Recepten finns ovanför listan över alla kommandon, under **Kom igång**, i en tom chatt och i menyn bakom `/`.

1. Välj ett recept. Ett kort talar om vad det gör, vilka kommandon det kör här och vad som finns kvar efteråt.
2. Svara på varje fråga med **Ja** eller **Inte nu**. Bara det som saknas i det här systemet efterfrågas, och varje kommando ber om de godkännanden som det alltid behöver.
3. I slutet erbjuder receptet att ta bort det som det skapade, eller att behålla det.

Ett recept fortsätter när en annan sida öppnas. **Inte nu** avslutar det och namnger vad som har skapats hittills.

## Godkännanden

Ett farligt kommando ändrar eller raderar data på en maskin eller i ett repository och kräver godkännande.

- **Säkert läge (standard).** Konsolen visar hela kommandot och ber om ett tryck med godkännandenyckeln, giltigt för det kommandot en gång. Ett kommando som förstör något ber också om namnet på målet, skrivet för hand.
- **Tillåt farliga åtgärder.** När organisationen har aktiverat det kan en medlem slå på det i 15 minuter till 8 timmar. En banner visar sluttiden, och det upphör tidigare om konfigurationen låses.
- **Omfattas inte.** Grand-repositoryn och borttagningar av hela repositoryn frågar även när Tillåt farliga åtgärder är på, och Tillåt farliga åtgärder omfattar inte kommandon som en AI föreslår. AI:n frågar medlemmen före vissa steg, och andra steg kan köras utan fråga.

Som standard godkänner även passkeyn för upplåsning. Se [Nycklar för upplåsning och godkännande](/sv/docs/config-storage#unlock-keys-and-approval-keys).

## Lägg till en maskin

Kommandotjänsten ansluter bara till maskiner med en registrerad värdidentitet. För en ny maskin visar konsolen fingeravtrycket, och en administratör bekräftar det en gång. En ändrad värdnyckel nekas tills en administratör bekräftar den nya.

## Navigera

- **Kommandon** i menyn rymmer recepten, en ruta för varje slags resurs och alla kommandon.
- **Resurssidor** listar maskiner, repositoryn och jobb, med kommandon som åtgärder.
- **[Körningar](/sv/docs/portal-runs)** sparar kommandona från de senaste 30 dagarna, så att du kan granska ett resultat och köra ett kommando igen.

## Relaterat

- [Konfigurationslagring](/sv/docs/config-storage)
- [Proxy och exekverare](/sv/docs/proxy-and-executor)
- [Säkerhetsmodell](/sv/docs/security-model)
