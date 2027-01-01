---
title: Auditlogboek voor acties van AI-agents
description: Lees en controleer het lokale auditlogboek, waarin manipulatie zichtbaar wordt en dat elke configuratiewijziging, weigering en onthulling via rdc vastlegt.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: nl
sourceHash: "e4ad9668090b51c9"
---

Elke wijziging van de configuratie, elke weigering en elke toestemming voor `--reveal` via `rdc` schrijft één regel naar een lokaal auditlogboek. Elke regel bevat de hash van de regel ervoor. Wie een regel bewerkt of verwijdert, verbreekt daarmee de keten voor alle regels erna. Het logboek bevat nooit geheime waarden. U kunt het dus veilig delen met een beveiligingscontroleur of bij een bugrapport voegen. De keten heeft een grens: het logboek is een bestand op de computer waar `rdc` draait, dus iemand die die computer beheert, zou nog steeds het hele bestand kunnen vervangen.

## Wat een regel vastlegt

Elke regel is JSON met de tijd, de actor (`human`, of `agent` met de signalen waaraan die is herkend), de opdracht, de geraakte configuratiepaden, de uitkomst en de hash van de vorige regel. De uitkomst is `ok`, `refused` (met een reden) of `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Het logboek staat in de Rediacc-configuratiemap van de gebruiker, is alleen door die gebruiker leesbaar en wordt bij 10 MB geroteerd. Voor organisaties die de versleutelde configuratieopslag gebruiken, houdt de server een tweede keten bij per organisatie en dag.

## Het logboek lezen

1. Toon recente vermeldingen: `rdc config audit log --since 24h`.
2. Beperk op pad: `rdc config audit log --path '/credentials/*'`.
3. Toon alleen acties van agents: `rdc config audit log --actor agent`.
4. Volg nieuwe vermeldingen live: `rdc config audit tail` (Ctrl+C stopt dit).

## De keten controleren

Voer `rdc config audit verify` uit. De opdracht meldt ofwel dat de keten intact is over N vermeldingen, ofwel de eerste regel waar het bestand is bewerkt of beschadigd.

## Wat het logboek nooit bevat

- Geheime waarden, wachtwoordzinnen, tokens en SSH-sleutels in leesbare tekst.
- De oude en nieuwe waarden van een mislukte `--current`-controle. Alleen het voorvoegsel van 8 tekens van de digest verschijnt.

## Gerelateerd

- [Veiligheid van AI-agents](/nl/docs/ai-agents-safety)
- [Geheimen, maskering en forks](/nl/docs/ai-agents-safety-secrets)
- [Beveiligingsmodel](/nl/docs/security-model)
