---
title: Granskningslogg för AI-agenters åtgärder
description: Läs och verifiera den lokala granskningsloggen, där manipulation syns och där varje ändring av konfigurationen, varje nekande och varje visning via rdc registreras.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: sv
sourceHash: "e4ad9668090b51c9"
---

Varje ändring av konfigurationen, varje nekande och varje beviljad `--reveal` via `rdc` ger en rad i en lokal granskningslogg. Varje rad innehåller hashen för raden före. Om en rad redigeras eller tas bort bryts därför kedjan för alla rader efter den. Loggen innehåller aldrig värden på hemligheter, så du kan tryggt dela den med en säkerhetsgranskare eller bifoga den till en buggrapport. Kedjan har en gräns: loggen är en fil på datorn där `rdc` körs, så den som styr den datorn skulle ändå kunna byta ut hela filen.

## Vad en rad registrerar

Varje rad är JSON med tid, aktör (`human`, eller `agent` med de signaler som identifierade den), kommando, berörda sökvägar i konfigurationen, utfall och hashen för föregående rad. Utfallet är `ok`, `refused` (med en orsak) eller `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Loggen ligger i användarens konfigurationskatalog för Rediacc, kan bara läsas av den användaren och roteras vid 10 MB. För organisationer som använder det krypterade konfigurationslagret har servern dessutom en andra kedja per organisation och dag.

## Läs loggen

1. Lista de senaste posterna: `rdc config audit log --since 24h`.
2. Begränsa efter sökväg: `rdc config audit log --path '/credentials/*'`.
3. Visa bara agentåtgärder: `rdc config audit log --actor agent`.
4. Följ nya poster i realtid: `rdc config audit tail` (Ctrl+C avslutar).

## Verifiera kedjan

Kör `rdc config audit verify`. Kommandot anger antingen att kedjan är intakt över N poster eller vilken rad som först har redigerats eller skadats.

## Vad loggen aldrig innehåller

- Hemligheter, lösenfraser, tokens och SSH-nycklar i klartext.
- De gamla och nya värdena vid en misslyckad `--current`-kontroll. Bara prefixet på 8 tecken av kontrollsumman visas.

## Relaterat

- [Säkerhet för AI-agenter](/sv/docs/ai-agents-safety)
- [Hemligheter, maskering och forkar](/sv/docs/ai-agents-safety-secrets)
- [Säkerhetsmodell](/sv/docs/security-model)
