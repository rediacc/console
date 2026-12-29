---
title: "Incidenthantering: utred, deklarera och säkra bevis"
description: "Öppna en utredning om ett repository eller en maskin, verifiera bevisen, deklarera en incident för att frysa dem och starta fristerna på 24 timmar och 72 timmar, och exportera med rdc."
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: sv
sourceHash: "6d60d39c552007d6"
---

# Incidenthantering

Det här arbetsflödet gäller en incident i kundens egna repositoryn. Det läser posterna som beskrivs i [Forensik](/sv/docs/forensics). På konton som Rediacc driver är dessa poster planerade och ännu inte tillgängliga. Incidenter i Rediaccs egna system följer [Hantering av säkerhetsincidenter](/sv/docs/security-incident-response).

## Åtkomst

Utredning kräver en betald plan och rollen ägare eller administratör. För att öppna en utredning måste du nyligen ha loggat in på nytt. Utredningen är sedan öppen i 60 minuter. Varje visning loggas. Rediaccs support ser uppgifterna bara med en behörighet som kunden utfärdar, som gäller i högst 7 dagar och kan återkallas när som helst.

För att läsa med CLI:t krävs behörigheten `forensics:read`, och att deklarera och avsluta en incident kräver `incident:manage`. Ägare och administratörer får båda efter ett förstärkt godkännande i webbläsaren i portalen.

## Läs tidslinjen

**Utred** i portalen frågar först efter en app eller en server och en tid. Listan markerar var och en som inte har skickat några poster. Sidan för en app och sidan för en server har en knapp, **Utred**, som leder direkt till dess tidslinje.

Sidan **Utred** slår ihop ett repository eller en maskin till en tidslinje med granskningshändelser, körningar, nätverksflöden, filöppningar och avvikelser, för ett fönster på upp till 31 dagar. En period utan bevis visas som en lucka med maskinens namn och orsaken. Samma uppgifter finns i CLI:

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` och `--until` tar en tidpunkt enligt ISO 8601 eller ett tidsspann bakåt från nu, till exempel `90m`, `24h` eller `7d`. Standardfönstret är de senaste 24 timmarna.

## Verifiera bevisen

**Verifiera bevis** räknar om hashkedjorna för fönstret i webbläsaren och listar varje lucka och ändring. Bevis på mer än 2 GiB är för stora för webbläsaren, så verifiera dem från en katalog:

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

Kommandot avslutas med `1` när det hittar en lucka eller en ändring. `--machine-key` anger en maskinnyckel på 64 tecken från en plats utanför katalogen och kan upprepas.

## Deklarera en incident

När du deklarerar en incident fryses bevisen: incidenten registreras med sitt fönster, vem som deklarerade den och när ni fick kännedom om den, fönstret skyddas mot borttagning, repositoryt forkas som en ögonblicksbild med taggen `incident-<id>`, och insamlingen går över till `full`.

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

Tre frister börjar löpa när ni får kännedom om incidenten. Den tidpunkten kan sättas tidigare än deklarationen men aldrig senare:

| Frist | Förfaller |
|---|---|
| Tidig varning | 24 timmar efter kännedom |
| Anmälan | 72 timmar efter kännedom |
| Slutrapport | En kalendermånad efter anmälan |

`rdc incident status [id]` visar varje frist som väntande, förfaller inom 6 timmar, förfallen eller klar.

Om ett steg på en maskin misslyckas behålls posten. Kommandot avslutas då med `1` och visar kommandot som upprepar bara de misslyckade stegen:

```bash
rdc incident declare mail --resume <id>
```

`--resume` behåller det ursprungliga fönstret och tidpunkten för kännedom, så det kan inte kombineras med `--since`, `--until` eller `--aware-at`.

## Exportera bevisen

```bash
rdc incident export <id> --out ./incident-evidence
```

Exporten innehåller incidentposten, tidslinjen och de råa bevisfilerna. Kedjorna verifieras under tiden, och resultatet finns i `verification.json`. Kommandot avslutas med `1` när bevisen visar en lucka eller en ändring. Med `--stage` skrivs i stället en signerad rapport ([Incidentrapporter](/sv/docs/incident-reports)).

## Avsluta en incident

```bash
rdc incident close <id>
```

Skyddet av bevisen upphör 30 dagar efter att incidenten har avslutats.

## Relaterat

- [Forensik](/sv/docs/forensics)
- [Incidentrapporter](/sv/docs/incident-reports)
- [Hantering av säkerhetsincidenter](/sv/docs/security-incident-response)
