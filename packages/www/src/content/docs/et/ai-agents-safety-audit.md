---
title: AI agendi toimingute auditilogi
description: Loe ja kontrolli muutmiskindlat kohalikku auditilogi, mis jäädvustab iga rdc kaudu tehtud seadistuse muudatuse, keeldumise ja paljastamise.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: et
sourceHash: "e4ad9668090b51c9"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Iga seadistuse muudatus, iga keeldumine ja iga `--reveal` luba, mis tehakse `rdc` kaudu, kirjutab kohalikku auditilogisse ühe rea. Iga rida kannab eelmise rea räsi, nii et mis tahes rea muutmine või kustutamine katkestab ahela kõigi järgnevate ridade jaoks. Logi ei sisalda kunagi saladuste väärtusi, mistõttu on seda ohutu jagada turvaauditoriga või lisada veaaruandele. Ahelal on piir: logi on fail arvutis, kus `rdc` töötab, nii et selle arvuti üle kontrolli omav inimene saaks endiselt kogu faili asendada.

## Mida rida kirjeldab

Iga rida on JSON, milles on aeg, tegija (`human` või `agent` koos signaalidega, mis selle tuvastasid), käsk, puudutatud seadistuse teed, tulemus ja eelmise rea räsi. Tulemus on `ok`, `refused` (koos põhjusega) või `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Logi asub kasutaja Rediacci seadistuskaustas, on loetav ainult sellele kasutajale ja vahetub 10 MB juures. Organisatsioonidele, kes kasutavad krüptitud konfiguratsioonisalvet, peab server teist ahelat organisatsiooni ja päeva kohta.

## Logi lugemine

1. Loetle hiljutised kirjed: `rdc config audit log --since 24h`.
2. Kitsenda tee järgi: `rdc config audit log --path '/credentials/*'`.
3. Näita ainult agendi toiminguid: `rdc config audit log --actor agent`.
4. Jälgi uusi kirjeid reaalajas: `rdc config audit tail` (Ctrl+C peatab).

## Ahela kontrollimine

Käivita `rdc config audit verify`. See teatab kas, et ahel on N kirje ulatuses terve, või esimese rea, kus faili on muudetud või rikutud.

## Mida logi ei sisalda kunagi

- Saladuste, salafraaside, tokenite ja SSH-võtmete avateksti väärtusi.
- Ebaõnnestunud `--current` kontrolli vana ja uut väärtust. Ilmub ainult 8-märgiline räsi eesliide.

## Seotud

- [AI agendi ohutus](/et/docs/ai-agents-safety)
- [Saladused, varjamine ja hargnemised](/et/docs/ai-agents-safety-secrets)
- [Turvamudel](/et/docs/security-model)
