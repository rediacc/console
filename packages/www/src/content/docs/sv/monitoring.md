---
title: "Övervakning"
description: "Kontrollera maskinens och repositoryts hälsa, containrar, tjänster och lagring, och kör diagnostik från CLI:t."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: sv
sourceHash: "3f198cf606092ff9"
---

# Övervakning

CLI:t rapporterar hälsan hos en maskin, dess repositoryn, containrar och tjänster samt den lokala miljön. Varje kontroll läser bara och ger en slutkod, så samma kommandon fungerar både för hand och i CI.

## Maskinens hälsa

```bash
rdc machine health server-1
```

Rapporten omfattar systemresurser, containrar, systemd-tjänster, diskarnas hälsa, repositoryns monteringar och användning, säkerhetskopior, licenser, föråldrade Rediacc-agentprocesser, repositoryns hälsa och proxyns certifikat. Varje fynd har en kod, en allvarlighetsgrad (`info`, `warning`, `error` eller `critical`), ett objekt och en detaljbeskrivning. Fynd med en säker lösning har också en `fix`.

| Slutkod | Betydelse |
|---|---|
| `0` | Inget fynd |
| `1` | Varning |
| `2` | Fel |
| `3` | Kritiskt: en disk på väg att gå sönder, eller en container eller tjänst i en omstartsslinga |

Lägg till `--output json` för hela rapporten, med `findings` och en post `repo_health` per repository.

Certifikat med mindre än 21 dagar kvar ger `cert.expiry.near` (en varning, ett fel under 7 dagar). Proxyn förnyar 30 dagar i förväg, så ett larm betyder att förnyelsen har misslyckats i flera dagar. `acme.challenge.cname-shared` flaggar DNS-poster som gör att förnyelser krockar. Båda åtgärdas med [reparation](/sv/docs/monitoring-repair).

## Repositoryts hälsa

En Rediaccfile kan definiera funktionen `health()`: slutkod `0` är ok, `1` en varning och `2` ett fel ([Tjänster](/sv/docs/services)).

```bash
rdc repo health my-app@server-1
```

Ett repository utan kontrollen `health()` skriver ut **no check** och avslutas med `0`. Det rapporteras aldrig som friskt. En kontroll som överskrider tidsgränsen, avbryts eller inte når maskinen är ett fel. `rdc machine health` kör kontrollen för varje monterat repository och väger in den allvarligaste nivån i sin egen slutkod.

## Containrar, tjänster och repositoryn

`rdc machine status` tar en flagga per vy. Varje vy godtar `--output json`.

| Kommando | Visar |
|---|---|
| `rdc machine status server-1` | Värd, minne, disk, datalager och översikt per repository |
| `rdc machine status server-1 --containers` | Containrarnas tillstånd, hälsa, CPU, minne och vilket repository de hör till |
| `rdc machine status server-1 --services` | systemd-enheter, tillstånd och antal omstarter |
| `rdc machine status server-1 --repositories` | Storlek, monteringsläge, Docker-daemon, containrar och diskanvändning |

`--health-check` lägger till aktiva kontroller av containrar. `--stability-check` flaggar misslyckade enheter och enheter med fler än 3 omstarter. `--search <text>` filtrerar repositoryn på namn eller monteringssökväg.

## Lagringens hälsa

`rdc machine status server-1 --storage-health` rapporterar kvot, allokering, unik och delad data och frigörbart utrymme per repository, plus en sammanfattning för poolen. Se [Lagringens hälsa och scrub](/sv/docs/monitoring-storage).

## Reparation

`rdc machine repair` utför de säkra åtgärderna för hälsofynden och kontrollerar igen. Klasser, underhållsfönster, reparation av repositoryn och ACME-ankaret beskrivs i [Reparation](/sv/docs/monitoring-repair).

## Diagnostik

```bash
rdc doctor
```

`rdc doctor` kontrollerar CLI:t, Node.js, Rediacc-agenten, Docker, den aktiva konfigurationen, SSH-nyckeln och stödet för lokala virtuella maskiner. Varje kontroll rapporterar OK, varning eller fel, och slutkoden är `0`, `1` eller `2` därefter. Kör den först när något går fel.

## Om tjänsterna är redo vid driftsättning

Under `repo up` godtas direkt de tjänster som Docker rapporterar som friska. Andra HTTP-tjänster provas över TCP i upp till 15 sekunder. En [hälsokontroll i Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) på tjänster som startar långsamt ger driftsättningen en tydlig signal om att de är redo.

## Relaterat

- [Övervakning: reparation](/sv/docs/monitoring-repair)
- [Övervakning: lagringens hälsa och scrub](/sv/docs/monitoring-storage)
- [Felsökning](/sv/docs/troubleshooting)
- [Tjänster](/sv/docs/services)
- [SIEM-integration](/sv/docs/siem-integration)
