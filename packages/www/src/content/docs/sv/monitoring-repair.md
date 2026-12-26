---
title: "Övervakning: reparation"
description: "Tillämpa de säkra rättningarna för hälsofynd på maskiner och repositoryn, ange ett underhållsfönster och rätta krockar för ACME-utmaningar."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: sv
sourceHash: "c839e2225723c3cc"
---

# Övervakning: reparation

`rdc machine health` rapporterar bara. `rdc machine repair` åtgärdar fynd som har en säker rättning och kontrollerar sedan maskinen på nytt. Varje rättning bekräftar först att fyndet fortfarande finns, så en andra körning rapporterar att det inte finns något att göra.

## Kör en reparation

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. Kör med `--dry-run` för att lista vad som skulle köras.
2. Kör utan flaggan för att tillämpa de rättningar som är tillåtna som standard.
3. Läs den nya kontrollen i slutet. Slutkoden är `0` när inget återstår, `1` när varningar eller poster som bara operatören får åtgärda återstår, och `2` när ett fel eller ett kritiskt fynd återstår eller en rättning misslyckades. Reparationen avslutas aldrig med `3`.

Varje åtgärd skrivs i maskinens journal under taggen `rediacc-repair` och listas i arrayen `actions` i `--output json`.

## Klasser av rättningar

| Klass | Beteende |
|---|---|
| `auto-safe` | Körs som standard |
| `auto-with-backup` | Körs bara med `--with-backup`, efter en lyckad ögonblicksbild. Om ögonblicksbilden misslyckas avbryts rättningen |
| `operator-only` | Körs aldrig. Kommandot skriver ut vad du ska köra för hand |

Allt som raderar namngivna data eller kostar pengar är `operator-only`.

| Fynd | Rättning |
|---|---|
| `datastore.usage.high`, `repo.disk.high` | Trimma och rensa sedan stoppade containrar, lösa volymer och oanvända avbildningar |
| `container.unhealthy`, `container.restart-loop` | Starta om containern |
| En Rediacc-tjänst kör fortfarande en ersatt version (koden slutar på `.binary.replaced`) | Starta om de berörda tjänsterna i repositoryt (bara i underhållsfönstret) |
| `cert.expiry.near` | Starta om proxyn så att den försöker förnya igen |
| `acme.challenge.cname-shared` | Lägg till en ankarpost för ACME (nedan) |
| `repo.health.warning`, `repo.health.error` | Kör repositoryts `repair()` |
| `repo.unmounted`, `service.failed`, `service.restart-loop`, `backup.*`, `license.*` | Skrivs ut som ett kommando att köra |

Fynd utan rättning, till exempel SMART-fel, temperatur, minne och en misslyckad verifiering av en säkerhetskopia, rapporteras bara. Rensningen rör aldrig hemkatalogerna för hubbens användare.

## Underhållsfönster

Vissa rättningar körs bara inom maskinens underhållsfönster, som skrivs `HH:MM-HH:MM` i UTC (det får gå över midnatt). En maskin utan fönster kör dem aldrig på egen hand.

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

Med `--window-override` kör du för hand rättningar som annars bara körs i fönstret.

## Reparera ett repository

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

Kommandot kör de `repair()`-funktioner som en Rediaccfile deklarerar ([Tjänster](/sv/docs/services)), med samma klasser. En `repair()` utan deklaration är `operator-only` och körs bara efter en fråga eller med `--yes`. Hälsan kontrolleras igen efteråt, och slutkoden följer den slutliga nivån: `0` ok eller ingen kontroll, `1` varning, `2` fel eller misslyckad reparation.

## Krockar för ACME-utmaningar

En DNS-post med jokertecken som är en CNAME får alla namn `_acme-challenge.<host>` att följa den, så förnyelser av certifikat krockar. Rättningen lägger till en TXT-post med värdet `rediacc-acme-anchor` på varje namn som krockar, med proxyns Cloudflare-token, och startar sedan om proxyn. Befintliga poster ändras aldrig. Den körs också under `rdc machine infra push`.

För en avsiktlig delegering, till exempel att `_acme-challenge.mail.example.com` pekar på en annan zon, anger du certifikatnamnet i `ACME_DELEGATED_NAMES` i proxyns `config.env`. Listade namn får aldrig någon ankarpost och rapporteras inte. Utan en användbar Cloudflare-token lämnar en delegering fyndet som `operator-only`. När kontrollen inte kan slå upp ett namn rapporterar den `acme.challenge.unknown` som en varning.

## Relaterat

- [Övervakning](/sv/docs/monitoring)
- [Tjänster](/sv/docs/services)
- [Repositoryn](/sv/docs/repositories)
