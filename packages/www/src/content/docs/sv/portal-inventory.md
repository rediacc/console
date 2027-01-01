---
title: Portalens inventarium
description: "Se med en blick om varje server är frisk: ett statuskort per maskin, och hur mycket lagring för säkerhetskopior, maskiner och AI-krediter som används."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: sv
sourceHash: "def06f011dac6164"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Portalens inventarium

Inventarium är portalens startsida på **/account/dashboard**. Den svarar på två frågor med en blick: hur mycket av planen som används, och om varje maskin är frisk.

## Användningsraden

Raden ovanför korten har tre rutor, i den här ordningen:

- **Lagring för säkerhetskopior** visar hur mycket av planens kvot för säkerhetskopior hos Rediacc som används. När maskiner rapporterar misslyckade säkerhetskopior under de senaste 24 timmarna lägger rutan till antalet och hur många maskiner som svarade.
- **Maskiner** visar antalet maskiner som räknas av det antal planen täcker, och hur många som är nya. En ny maskin börjar räknas efter 7 dagar.
- **AI-krediter** visar kvarvarande krediter, eller `Using your own provider` när organisationen använder en egen modelleverantör.

Varje ruta fylls i när dess eget svar kommer, så ett långsamt svar blockerar aldrig de andra.

## Maskinkort

Under raden får varje maskin i den upplåsta konfigurationen ett kort. Ett kort för en maskin som är uppkopplad visar:

- Mätare för **Datalager**, **Minne** och **Containrar**.
- Operativsystem, antal vCPU:er och drifttid.
- Repositoryna grupperade efter tillstånd: igång, monterade eller stoppade.
- **Säkerhetskopior**, som antalet repositoryn som har säkerhetskopierats och verifierats, åldern på den senaste körningen och en varning när ett körande repository saknar säkerhetskopia.
- Märken för certifikat och deras nästa utgångsdatum, den senaste genomsökningen av lagringen och giltiga licenser.

En maskin som inte svarar visar ett kort med Offline och ett tips om att kontrollera att den är påslagen och kan nås. Uppdateringsknappen på ett kort läser om bara den maskinen. **Visa maskin** öppnar maskinens egen sida.

Korten kräver att konfigurationen är upplåst. Medan den är låst visar sidan i stället meddelandet om låsning. När planen inte innehåller webbkonsolen visar sidan en länk till planen, och när den upplåsta konfigurationen inte har någon maskin säger sidan det.

## Sidan för en maskin eller ett repository

Båda sidorna börjar med hur läget är. Siffrorna kommer från maskinen själv, några sekunder efter att sidan har öppnats.

Nedanför finns det man gör oftast, till exempel en kopia, en säkerhetskopia med test eller en titt i loggen. Den här maskinen eller det här repositoryt är redan ifyllt. Därefter listar maskinens sida dess repositoryn, och repositoryts sida visar de senaste körningarna. Hela kommandolistan öppnas från en rad längre ner.

**Namn utan app** visar repositoryn som inställningarna anger för en maskin men som maskinen inte har. **Ta bort namnet** kontrollerar maskinen en gång till och frågar innan något ändras.

## Begär mer

Varje användningsruta har knappen **Begär mer** för organisationens administratörer. Den öppnar en dialog där du anger önskad mängd och en valfri anteckning. När du skickar registreras begäran, och rutan visar sedan den väntande mängden i stället för knappen. Det kan bara finnas en öppen begäran per typ åt gången.
