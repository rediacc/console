---
title: Revisionslog for AI-agenters handlinger
description: Læs og verificer den lokale revisionslog, der afslører manipulation og registrerer alle konfigurationsændringer, afvisninger og visninger af hemmeligheder gennem rdc.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: da
sourceHash: "e4ad9668090b51c9"
---

Hver ændring af konfigurationen, hver afvisning og hver `--reveal`-tilladelse, der gives gennem `rdc`, skriver én linje i en lokal revisionslog. Hver linje indeholder hashværdien af linjen før den, så hvis en linje redigeres eller slettes, brydes kæden for alle efterfølgende linjer. Loggen indeholder aldrig hemmelige værdier, så du kan trygt dele den med en sikkerhedsrevisor eller vedhæfte den til en fejlrapport. Kæden har en grænse: loggen er en fil på den computer, hvor `rdc` kører, så en person, der styrer den computer, kunne stadig udskifte hele filen.

## Hvad en linje registrerer

Hver linje er JSON med tidspunktet, aktøren (`human`, eller `agent` med de signaler, der identificerede den), kommandoen, de berørte konfigurationsstier, udfaldet og hashværdien af den forrige linje. Udfaldet er `ok`, `refused` (med en begrundelse) eller `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Loggen ligger i brugerens Rediacc-konfigurationsmappe, kan kun læses af den bruger og roteres ved 10 MB. For organisationer, der bruger det krypterede konfigurationslager, fører serveren en ekstra kæde pr. organisation og dag.

## Læs loggen

1. Vis de seneste poster: `rdc config audit log --since 24h`.
2. Filtrer efter sti: `rdc config audit log --path '/credentials/*'`.
3. Vis kun agenthandlinger: `rdc config audit log --actor agent`.
4. Følg nye poster løbende: `rdc config audit tail` (Ctrl+C stopper den).

## Verificer kæden

Kør `rdc config audit verify`. Den melder enten, at kæden er intakt over N poster, eller viser den første linje, hvor filen er blevet redigeret eller beskadiget.

## Hvad loggen aldrig indeholder

- Hemmelige værdier, adgangssætninger, tokens og SSH-nøgler i klartekst.
- Den gamle og den nye værdi fra et mislykket `--current`-tjek. Kun hashpræfikset på 8 tegn vises.

## Relateret

- [Sikkerhed og værn for AI-agenter](/da/docs/ai-agents-safety)
- [Hemmeligheder, maskering og forks](/da/docs/ai-agents-safety-secrets)
- [Sikkerhedsmodel](/da/docs/security-model)
