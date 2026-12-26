---
title: DI agentų veiksmų audito žurnalas
description: Skaitykite ir tikrinkite vietinį audito žurnalą, kurio klastojimą galima aptikti ir kuriame fiksuojamas kiekvienas per rdc atliktas konfigūracijos pakeitimas, atmetimas ir atskleidimas.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 37
language: lt
sourceHash: "e4ad9668090b51c9"
---

Kiekvienas per `rdc` atliktas konfigūracijos pakeitimas, kiekvienas atmetimas ir kiekvienas `--reveal` leidimas įrašo vieną eilutę į vietinį audito žurnalą. Kiekvienoje eilutėje yra ankstesnės eilutės maiša, todėl redagavus ar ištrynus bet kurią eilutę grandinė nutrūksta visoms po jos einančioms eilutėms. Žurnale niekada nėra slaptų reikšmių, todėl jį saugu parodyti saugumo tikrintojui ar pridėti prie pranešimo apie klaidą. Grandinė turi ribą: žurnalas yra failas kompiuteryje, kuriame veikia `rdc`, todėl tą kompiuterį valdantis asmuo vis tiek galėtų pakeisti visą failą.

## Kas įrašoma eilutėje

Kiekviena eilutė yra JSON su laiku, vykdytoju (`human` arba `agent` su požymiais, pagal kuriuos jis atpažintas), komanda, paliestais konfigūracijos keliais, rezultatu ir ankstesnės eilutės maiša. Rezultatas yra `ok`, `refused` (su priežastimi) arba `reveal_granted`.

```jsonl
{"ts":"2026-04-21T10:02:51.114Z","actor":{"kind":"agent","agentSignals":["CLAUDECODE"]},"command":"config edit","paths":[],"outcome":"refused","reason":"agent environment","prevHash":"sha256:abc1..."}
```

Žurnalas yra naudotojo Rediacc konfigūracijos kataloge, jį gali skaityti tik tas naudotojas, o pasiekus 10 MB jis rotuojamas. Organizacijoms, naudojančioms šifruotą konfigūracijų duomenų saugyklą, serveris veda antrą grandinę, atskirą kiekvienai organizacijai ir dienai.

## Žurnalo skaitymas

1. Išveskite naujausius įrašus: `rdc config audit log --since 24h`.
2. Susiaurinkite pagal kelią: `rdc config audit log --path '/credentials/*'`.
3. Rodykite tik agentų veiksmus: `rdc config audit log --actor agent`.
4. Stebėkite naujus įrašus tiesiogiai: `rdc config audit tail` (stabdoma Ctrl+C).

## Grandinės patikrinimas

Įvykdykite `rdc config audit verify`. Komanda praneša, kad N įrašų grandinė nepažeista, arba nurodo pirmą eilutę, kurioje failas redaguotas ar sugadintas.

## Ko žurnale niekada nėra

- Atvirų slaptų reikšmių, slaptafrazių, žetonų ir SSH raktų.
- Senos ir naujos reikšmės, kai `--current` patikra nepavyksta. Rodomi tik pirmi 8 maišos simboliai.

## Susiję puslapiai

- [DI agentų saugumas](/lt/docs/ai-agents-safety)
- [DI agentų paslaptys, maskavimas ir atšakos](/lt/docs/ai-agents-safety-secrets)
- [Saugumo modelis](/lt/docs/security-model)
