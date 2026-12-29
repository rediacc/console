---
title: Körningsdetaljer i portalen
description: Sidan för en körning, med tillstånd, vem som körde den, tidsåtgång, steg och utdata, och knapparna Kör igen och Kör nu.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: sv
sourceHash: "774576272a299b44"
---

# Körningsdetaljer i portalen

Varje sparad körning har en sida på **/account/console/runs/:runId**, som du når via länken **Körningsdetaljer** på en rad i [Körningar](/sv/docs/portal-runs). Sidans rubrik lyder ”kommando på maskin”, med körningens ID i liten stil under.

## Låst konfiguration

Utdata från en körning är krypterade med organisationens konfigurationsnyckel. Medan konfigurationen är låst visar sidan bara ett lås och **Lås upp för att visa körningen**, med en uppmaning att låsa upp. Ingenting om körningen läses eller visas förrän konfigurationen är upplåst, eftersom redan kommandot och tillståndet skulle avslöja vad som kördes.

## Fakta

När du har låst upp listar sidan:

- **Tillstånd**, som text och som märke.
- **Körd av**, den inloggade användaren eller en teamkamrat.
- **Startad**, i webbläsarens lokala tid.
- **Tidsåtgång**, eller **Pågår** medan körningen fortfarande pågår.
- **Felkod**, för en körning som misslyckades.

Under fakta finns körningens kort. Chatten och sidan för ett kommando visar en körning med samma kort.

## Resultat och utdata

Kortet har två flikar:

- **Körning** visar stegen, med tidsåtgången för de steg som rapporterade den, och resultatet. En misslyckad körning talar om varför och vad den lämnade efter sig.
- **Utdata** visar texten så som den skrevs ut, högst de sista 8 KB. **Kopiera** lägger den i urklipp, och när utdata var längre står det **Kopiera (delvis)** på knappen.

Den sparade utdatan från ett kommando som assistenten körde öppnas med ett tryck på **Visa utdata**, eftersom den kan innehålla värden som doldes för assistenten. För en körning som inte skrev ut något visas **Ingen utdata registrerades.** För utdata som den aktuella nyckeln inte öppnar visas **Utdata kunde inte öppnas.**

## Ett jobb som fortsätter

En frikopplad körning som fortfarande pågår följer sitt jobb på maskinen, och stegen visas i kortet allteftersom de kommer. En avslutad körning frågar aldrig exekveraren, så en maskin som inte längre känner till jobbet kan inte förvandla ett sparat svar till ett fel.

## Kör igen och Kör nu

**Kör igen** skriver in den sparade kommandoraden i assistentens textruta och kör ingenting, så att alla vanliga kontroller fortfarande gäller när du trycker på Enter. Alternativ som maskeringen av hemligheter tog bort lämnas tomma och namnges under **Ange på nytt**, och alternativ som den här versionen inte längre har utelämnas och namnges. Knappen väntar tills körningen har svarat, och den är inaktiverad med en förklaring när kommandot inte längre finns.

**Kör nu** visas bara för den som startade körningen, och bara för ett kommando som inte är destruktivt och inte hade något maskerat argument. Ett klick skickar in de sparade argumenten och öppnar sidan för den nya körningen. En körning som assistenten startade erbjuder **Öppna konversationen** i stället.

## Körningar som inte är tillgängliga

Om en körning har rensats efter 30 dagar, aldrig har funnits eller tillhör ett team som du inte kan se visas en och samma neutrala sida: **Körningen är inte tillgänglig. Körningar sparas i 30 dagar.** med länken **Tillbaka till Körningar**. Svaret är detsamma i alla fallen, så det avslöjar ingenting om andra teams körningar. Om läsningen misslyckas av en annan orsak visas en mening och **Ladda om**, som bara läser igen.
