---
title: "Varnostni model: agenti in pravilnik"
description: "Kaj lahko dosežeta dovoljenje za agenta in oddaljeni naslov URL MCP, kako dolgo veljata ter kako ju omejujeta pravilnika organizacije in ekipe."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: sl
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Varnostni model: agenti in pravilnik

Agent UI se z Rediacc poveže prek oddaljenega naslova URL MCP. Ta stran pove, kaj lahko ta naslov doseže in kateri pravilnik ga omejuje. Širši model je opisan v [Varnostnem modelu](/sl/docs/security-model).

## Agenti in oddaljeni MCP

![Potek oddaljenega MCP](/img/security-remote-mcp-flow.svg)

Dovoljenje za agenta je imetnik ključev za oddaljenim naslovom URL MCP. Odpre eno konfiguracijo ali samo stroje in repozitorije, ki jih navaja dovoljenje. Dovoljenje, ki navaja stroje, repozitorijev pa ne, doseže repozitorije, ki so na teh strojih. Nikoli ne nosi ključa organizacije. Agent prebere največ to, kar prebere njegova oseba. Gostovana ukazna storitev lahko odprte dele drži v svojem delovnem pomnilniku med klici, dokler se dovoljenje ne konča ([podrobnosti](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Veljavnost.** Naslov URL privzeto velja 7 dni in največ 30 dni, nato poteče ali se prekliče. Odjemalec s poteklim dovoljenjem mora znova opraviti avtorizacijo.
- **Obseg.** Dovoljenje doseže eno konfiguracijo v eni regiji (eu, us ali asia). Naslov URL, poslan v drugo regijo, je zavrnjen z navedbo prave regije in se nikoli ne posreduje naprej. Postavitve na lastni infrastrukturi imajo eno samo regijo.
- **Odobritev.** Agent deluje samo tam, kjer to dovolita tako privolitev človeka kot zgornja meja pravilnika. Nekateri koraki počakajo na odobritev človeka, drugi koraki pa se lahko izvedejo brez vprašanja.
- **Omejitve.** Agent ne more urejati pravilnika, brati vrednosti skrivnosti ali razširiti lastnega dovoljenja.
- **Obseg škode.** Sam naslov URL ne odpre ničesar. Razkrita poverilnica deluje v imenu tega uporabnika v svoji eni konfiguraciji, dokler dovoljenje ne poteče ali ni preklicano. Prekličete ga v portalu uporabniškega računa.

Izpis orodij doseže ponudnika modela, ki ga poveže uporabnik; Rediacc ga ne izbira. Glejte [Varnost agentov UI](/sl/docs/ai-agents-safety).

### Na lastni infrastrukturi

Pri postavitvah na lastni infrastrukturi na poti ni gostovane komponente. Mejo gostovane storitve nadomesti dostop do gostitelja, klici orodij pa tečejo na strankini lastni ukazni storitvi.

## Pravilnik

![Zgornja meja pravilnika](/img/security-policy-ceiling.svg)

Agent deluje samo tam, kjer to dovolita tako privolitev človeka kot presek pravilnikov organizacije in ekipe.

Pravilnik je ločen zapečaten zapis. Strežnik ga ne more prebrati, ponovno predvajan ali zamenjan zapis pa ne prestane preverjanja celovitosti.

- **Kdo ga piše.** Pravilnik organizacije piše samo lastnik ali skrbnik organizacije. Pravilnik ekipe piše skrbnik ekipe, lastnik ali skrbnik.
- **Kako.** Zapis zahteva 2FA, sejo s povišanimi pravicami in odobritev.
- **Kdo ga bere.** Vsak član in vsaka ukazna storitev, ki jim streže.
- **Zaklepi.** Nastavitev, ki jo organizacija zaklene, se v pravilniku ekipe prezre.
- **Brez pravilnika.** Konfiguracija brez zapisa pravilnika uporabi privzete vrednosti po vlogi: lastniki in skrbniki smejo ukrepati, člani ne. Prek ukazne storitve celo lastnik ali skrbnik spremeni izvirno aplikacijo le s ključem za dostop za ta en korak. Zahteva ga spletna konzola, tudi na kartici pomočnika, `rdc --proxy` pa izpiše povezavo do strani za odobritev. Povezana UI ne spreminja nobenega izvirnika.

## Povezane strani

- [Varnostni model](/sl/docs/security-model)
- [Varnost agentov UI](/sl/docs/ai-agents-safety)
- [Varnostni model: konzola, stroji in brskalnik](/sl/docs/security-model-console)
