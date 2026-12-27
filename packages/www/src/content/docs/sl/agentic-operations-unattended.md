---
title: Okno brez nadzora in ključ stroja
description: "Naj agent dela čez noč, ko ni nikogar: časovno okno 8, 12 ali 24 ur ali ključ stroja ter tveganja obeh možnosti."
category: Guides
tags:
  - account
  - ai-agents
subcategory: account
order: 15
language: sl
sourceHash: "3a7271ce6564f1ca"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Privzeto se na strojih ekipe ne zgodi nič, kadar ni nikogar. Skrbnik ekipe lahko agentu dovoli, da v določenem časovnem oknu dela naprej brez nadzora, lastnik organizacije pa se lahko namesto tega odloči za ključ stroja, ki deluje največ 30 dni. Oboje velja samo za varne samodejne popravke ([Agentske operacije](/sl/docs/agentic-operations#findings)).

## Odprtje okna

1. Ob odklepanju skrbnik ekipe označi **Naj agent dela, ko ni nikogar**.
2. Izberite 8, 12 ali 24 ur.
3. Preberite opozorilo spodaj in označite njegovo potrditveno polje. Na začetku ni označeno, okno pa se odpre šele, ko ga označite. Sprejem se zabeleži z različico besedila, časom, uporabnikom in organizacijo. Nova različica besedila pred naslednjo uporabo znova zahteva potrditev.

Dokler je okno odprto:

- Izvajalnik v svojem delovnem pomnilniku odpre odobrene stroje in repozitorije, ključ SSH in nastavitve konfiguracije ([podrobnosti](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)). Odobritev leži zapečatena na strežniku uporabniških računov, dokler ne poteče.
- Preverjanja izvaja v intervalu, ki velja za ekipo, in uporabi samo varne samodejne popravke.
- Vsak drug popravek in vsaka izbira, pri kateri bi se lahko izgubili podatki, čaka kot kartica z vprašanjem v avtomatiziranem klepetu, skrbniki ekipe pa prejmejo obvestilo in opozorilo.
- Izvajalnik se javi vsaki 2 minuti. Okno, ki 10 minut ne odgovarja, je označeno kot ustavljeno, odpre se ugotovitev agent-stopped, skrbnik, ki je okno odprl, in skrbniki ekipe pa prejmejo opozorilo.

## Konec okna

Izvajalnik ne začne novega dela in skrbnika, ki je odprl okno, prosi, da izbere enega od dveh odgovorov. **Nadaljuj do konca trenutne naloge (največ 2 uri)** pusti, da tekoča naloga teče, dokler ni opravljena, najdlje do poteka odobritve, nato odstrani vsebnik. **Zdaj odstrani vsebnik** ga odstrani takoj. Ko se delo konča, izvajalnik zavrže odprte dele konfiguracije. Zgodovina klepeta agenta se ohrani.

## Tveganja

Ko nihče ne gleda, lahko agent ustavi storitev, izbriše podatke, ki jih popravek zadene, ali uvede napačno spremembo. Rediacc uporablja UI, UI pa se lahko zmoti. Pogoji Rediacc veljajo za vse, kar agent naredi v oknu.

Za korake z izgubo podatkov nikoli ne zadošča okno, dovoljenje ali odobritev. Vsak tak korak ob izvedbi postavi svoje vprašanje. Način ostane izklopljen za vsako namestitev, dokler Rediacc veljavnega besedila privolitve ne označi kot pregledanega, do takrat pa je možnost onemogočena in ta razlog je naveden.

## Ključ stroja

Lastnik organizacije se lahko odloči za ključ, ki ga hrani stroj, za preverjanja brez nadzora in brez okna. Ta ključ odpre odobrene stroje in repozitorije, ključ SSH in nastavitve konfiguracije ter nima ključa organizacije. Ima enako omejitev na varne samodejne popravke in isti pogoj pregleda.

Besedilo o nevarnosti je strožje: dokler ni preklican ali ne poteče (najpozneje po 30 dneh), lahko ključ na stroju odpre odobrene stroje in repozitorije z njihovimi skrivnostmi. Sprejem se zabeleži posebej, ključ pa je na seznamu z gumbom **Prekliči**. Ukraden ključ pomeni kršitev varnosti podatkov, lastnik pa o njej prejme obvestilo o kršitvi. Omogočite ga samo na stroju, ki je zaupanja vreden fizično in glede skrbniškega dostopa.

## Povezane strani

- [Agentske operacije](/sl/docs/agentic-operations)
- [Varnostna obvestila](/sl/docs/security-advisories)
- [Varnostni model](/sl/docs/security-model)
