---
title: Körningar i portalen
description: "Historiken för de senaste 30 dagarna: varje kommando som körts på maskinerna, med filter, resultat, steg och en länk till detaljerna."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: sv
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Körningar i portalen

Körningar är historiken över kommandon på **/account/console/runs**. Varje kommando som organisationens exekverare kör lämnar en rad, så du behöver inte ange någon maskin på sidan. En misslyckad körning och en körning som blev klar direkt listas som alla andra.

## Filterknappar

Fyra filterknappar begränsar listan. Exakt en är aktiv åt gången, och när du byter börjar listan om från den senaste körningen:

- **Mina** visar körningar som den inloggade användaren har startat. Den är vald när du öppnar sidan.
- **Teamets** visar körningar från användarens team.
- **Pågående** visar körningar som fortfarande pågår.
- **Misslyckade** visar körningar som slutade i ett fel.

Textrutan ovanför tabellen filtrerar de inlästa raderna efter kommando, maskin eller repository.

## Listan över körningar

Raderna visas med de senaste först, 25, 50 eller 100 per sida, och du bläddrar med **Föregående** och **Nästa**. Sidan visar inget totalantal, eftersom det skulle kosta mer att räkna alla körningar i organisationen än vad listan är värd. Den aktuella sidan läses in på nytt med några sekunders mellanrum, så en pågående rad följer exekveraren utan att du laddar om.

Varje rad visar:

- **Kommando**, kommandots sökväg, till exempel en körning av `repo up`.
- **Maskin**, maskinen den kördes på, tom för en körning som inte angav någon.
- **Status**, som en etikett: Körs, Frikopplad, Lyckades, Varningar, Misslyckades, Avbruten eller Förlorad. Förlorad betyder att exekveraren har slutat rapportera körningen, så utfallet är okänt.
- **Startad**, som en relativ tid.
- **Steg**, en uppdelad stapel för en körning som har rapporterat tidsmätta steg. När du öppnar den listas stegen med de långsammaste först.
- **Körningsdetaljer**, en länk till [körningens egen sida](/sv/docs/portal-run-detail).

Om ingen körning matchar knappen och texten säger tabellen det i stället för att visa rader. Körningar sparas i 30 dagar och rensas sedan, så äldre historik listas inte.
