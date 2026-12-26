---
title: Varnostni model
description: Kdo lahko v shrambi konfiguracij kaj vidi, kako so omejeni ključi, kako se odobrijo nevarni ukazi in kaj je mogoče obnoviti.
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14
language: sl
sourceHash: "202e6d7d5c694fd0"
---

# Varnostni model

Ta stran navaja, kaj ščiti shramba konfiguracij, kaj odpre posamezen ključ, kako se odobrijo nevarni ukazi in kaj je mogoče obnoviti. Za nastavitev glejte [Shramba konfiguracij](/sl/docs/config-storage); za seje in žetone glejte [Varnost uporabniškega računa in API](/sl/docs/account-security).

## Pravilo

En ključ organizacije šifrira konfiguracije vseh ekip, ali en ključ na ekipo, ko je vklopljena [izolacija ekip](/sl/docs/config-storage#team-isolation). Strežnik hrani samo šifrirano vsebino. Nikoli nima nobenega od teh ključev, skrivnosti, s katero član odklepa, ali zasebnega ključa člana, zato konfiguracije ne more dešifrirati. Gostovana ukazna storitev med delom v svojem delovnem pomnilniku odpre dele konfiguracije. Za klepet z UI je to celotna konfiguracija, vendar od ključev ponudnikov UI samo tisti, ki je v uporabi. [Kaj odpre in za koliko časa](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Kdo lahko kaj vidi

![Hierarhija ključev](/img/security-key-hierarchy.svg)

![Kdo lahko vidi vsebino konfiguracije](/img/security-who-can-see.svg)

| Napadalec ima | Vidi vsebino konfiguracije | Zakaj |
|---|---|---|
| Samo kopijo podatkovne zbirke | Ne | Podatki konfiguracije niso shranjeni v podatkovni zbirki |
| Podatkovno zbirko in objektno shrambo | Ne | Lastni sloji strežnika brez članovega ključa za odklepanje ne zadostujejo |
| Popoln vdor v strežnik | Iz shranjenih podatkov ne | Na strežniku ni ključa organizacije, skrivnosti za odklepanje ali zasebnega ključa. Strežnik, ki postreže spremenjeno spletno aplikacijo, lahko uporabi ključ, medtem ko je konfiguracija odklenjena ([Česa ne more preprečiti nobena zasnova](/sl/docs/security-model-console#what-no-design-can-stop)) |
| Napravo odstranjenega člana | Kar je bilo že preneseno | Naslednja menjava ključa mu ne da ničesar |
| Razkrita poverilnica agenta | Največ eno konfiguracijo, kot ta uporabnik | Glejte [Varnostni model: agenti in pravilnik](/sl/docs/security-model-agents) |

Strežnik še vedno vidi metapodatke (ID-je konfiguracij, ekipe, različice, časovne žige, velikosti) in lahko zahteve zavrne ali zakasni ter izbriše konfiguracije. Vsak shranjeni zapis je vezan na svojo shrambo, konfiguracijo, ekipo in različico, zato ga strežnik ne more neopazno zamenjati ali urediti, CLI pa zavrne različico, ki je starejša od že videne.

## Obseg ključev

![Obseg ključev](/img/security-key-scope.svg)

- Privzeto ima vsaka organizacija eno shrambo konfiguracij in en ključ organizacije. Ekipe so takrat nadzor dostopa na strani strežnika in ne ločeni ključi. Z [izolacijo ekip](/sl/docs/config-storage#team-isolation) ima vsaka ekipa svojo shrambo in ključ.
- Vsak član ima osebni ključ, ki daje dostop do ključa organizacije, ta osebni ključ pa odpre vsak od članovih načinov odklepanja: ključ za odklepanje ali obnovitvena koda.
- Vsaka konfiguracija ima lasten vsebinski ključ, zato dovoljenje za eno konfiguracijo ne odpre nobene druge.
- Skrivnost stroja vpiše en stroj brez grafičnega vmesnika in deluje kot član, ki jo je ustvaril.

## Odobritve in ključi za dostop

Vsak nevaren ukaz potrebuje en dotik ključa za odobritve, organizacija pa lahko dovoli časovno omejene izjeme. Vloge in načine opisuje [Varnostni model: odobritve, menjava ključa in obnovitev](/sl/docs/security-model-approvals). Vsak član hrani obnovitveno kodo in drugi ključ za odklepanje.

## Pravilnik

Pravilnik organizacije, ki ga zoži pravilnik ekipe, je zgornja meja tega, kar sme agent narediti. Shranjen je šifriran, zato ga strežnik ne more prebrati. Zapišejo ga lahko samo lastniki in skrbniki (ter skrbniki ekipe za svojo ekipo), z 2FA, sejo s povišanimi pravicami in odobritvijo. Podrobnosti so na strani [Varnostni model: agenti in pravilnik](/sl/docs/security-model-agents#policy).

## Agenti in oddaljeni MCP

Oddaljeni URL MCP navaja dovoljenje in ne vsebuje nobenega ključa. Poverilnica potuje v glavi, poverilnica v naslovu URL pa je zavrnjena. Dovoljenje privzeto poteče po 7 dneh. Razkrita poverilnica deluje kot ta uporabnik na tej eni konfiguraciji, dokler dovoljenje ne poteče ali ni preklicano. Podrobnosti so na strani [Varnostni model: agenti in pravilnik](/sl/docs/security-model-agents#agents-and-remote-mcp).

## Menjava ključa

Menjava ključa organizacije vsako konfiguracijo šifrira z novim ključem, odstranjeni člani pa ne prejmejo ničesar ([podrobnosti](/sl/docs/security-model-approvals#key-change)).

## Kaj je mogoče obnoviti

Izgubljeno napravo ali izgubljene ključe za odklepanje je mogoče nadomestiti z drugim ključem za odklepanje ali s kompletom za obnovitev. Člana, ki izgubi vse, znova doda lastnik ali skrbnik. Če zadnji imetnik ključa izgubi vse, ni mogoče obnoviti ničesar. Glejte [obnovitev](/sl/docs/security-model-approvals#what-is-recoverable).

## Povezane strani

- [Varnostni model: agenti in pravilnik](/sl/docs/security-model-agents)
- [Varnostni model: odobritve, menjava ključa in obnovitev](/sl/docs/security-model-approvals)
- [Varnostni model: konzola, stroji in brskalnik](/sl/docs/security-model-console)
- [Shramba konfiguracij](/sl/docs/config-storage)
- [Varnost uporabniškega računa in API](/sl/docs/account-security)
