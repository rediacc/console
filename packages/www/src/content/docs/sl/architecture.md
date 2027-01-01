---
title: Arhitektura
description: Kaj Rediacc zagotovi vsakemu repozitoriju - CLI in strežniški agent, izoliran demon Docker in šifriranje za vsak repozitorij ter kje je konfiguracija
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: sl
sourceHash: "0044f3aacab2aaa9"
---

# Arhitektura

Rediacc ima dva dela, ki komunicirata prek SSH: CLI `rdc` na operaterjevi delovni postaji in agenta Rediacc na vsakem strežniku. Ta stran opisuje, kako si delita delo, kakšno izolacijo dobi vsak repozitorij in kje je konfiguracija.

## Celoten sklad

Promet teče iz interneta prek povratnega posredniškega strežnika v repozitorije na strežniku. Vsak repozitorij je samostojna izolirana enota:

- **Lastni demon Docker.** Vsebniki, slike, omrežja in nosilci pripadajo enemu repozitoriju.
- **Lastno zasebno omrežno območje.** Vsaka storitev dobi svoj naslov, vsebniki različnih repozitorijev pa se med seboj ne morejo doseči.
- **Lastni šifrirni ključ.** Repozitorij je šifriran v mirovanju, ključ pa je shranjen v strankini konfiguraciji.

Povratni posredniški strežnik (Traefik) odkriva delujoče vsebnike v vseh repozitorijih in vanje usmerja javni promet brez ročne konfiguracije posredniškega strežnika. Glejte [Omrežje](/sl/docs/networking).

## Dve orodji

- **rdc** deluje v sistemih macOS, Linux ali Windows. Prebere lokalno konfiguracijo, se prek SSH poveže s strežniki in upravlja agenta Rediacc.
- **Agent Rediacc** teče na strežniku s pravicami root. Upravlja šifrirane repozitorije, njihove demone Docker, orkestracijo storitev in povratni posredniški strežnik. `rdc` ga namesti in posodablja.

Vsak ukaz `rdc` opravi delo prek SSH, zato se vam ni treba ročno prijavljati prek SSH. Osnovno pravilo o obeh delih opisuje stran [CLI in agent na strežniku](/sl/docs/cli-and-server-agent). Za lokalno preizkusno gručo glejte [Poskusni virtualni stroji](/sl/docs/experimental-vms).

## Uporabnik rediacc

`rdc machine setup` ustvari sistemskega uporabnika `rediacc`, ki je lastnik datotek repozitorijev in izvaja funkcije iz datoteke Rediaccfile. Nihče se ne prijavlja kot ta uporabnik. `rdc` se poveže kot nastavljeni uporabnik SSH (na primer `deploy`), delo v repozitoriju pa teče kot `rediacc`.

1. Uporabnik SSH potrebuje pravice `sudo`.
2. Lastnik vseh podatkov repozitorijev je `rediacc`, ne glede na to, kateri uporabnik SSH jih upravlja.
3. `up()` in `down()` v datoteki Rediaccfile tečeta kot `rediacc`.

## Izolacija Docker

Ko se repozitorij zažene, dobi namenski demon Docker:

- Vsebniki različnih repozitorijev se med seboj ne vidijo.
- Vsak repozitorij ima svoj predpomnilnik slik, svoja omrežja in nosilce.
- Gostiteljev lastni demon Docker, če obstaja, ostane ločen.

Funkcije Rediaccfile in lupine repozitorija samodejno dosežejo pravi demon, ker je `DOCKER_HOST` že nastavljen. Podatki demona so znotraj šifriranega repozitorija, zato so izolirani od gostitelja in drugih repozitorijev.

Agent UI, ki vstopi v repozitorij z `rdc term connect <repo>`, dobi enako izolacijo: nepriviligirano sejo `rediacc`, omejeno na ta repozitorij in njegov demon. Pri poteku dela, ki najprej naredi fork, dobi vsaka naloga svoj fork, zato se agent nikoli ne dotakne glavnega (produkcijskega) repozitorija. Glejte [Varnost in omejitve za agente UI](/sl/docs/ai-agents-safety).

## Zgradba konfiguracije

Vse stanje CLI je v eni datoteki JSON v mapi `~/.config/rediacc/`, na primer `rediacc.json`. Privzeta konfiguracija se ustvari ob prvi uporabi, z `rdc config init <name>` pa ustvarite poimenovano. Neposredni SSH ne potrebuje nobene zunanje storitve. Neobvezna [šifrirana sinhronizacija konfiguracije](/sl/docs/config-storage) hrani isto datoteko za vsako ekipo. Njene razdelke in varno urejanje opisuje stran [Zgradba konfiguracije](/sl/docs/architecture-config).

## Več podrobnosti

- [Shramba in šifriranje](/sl/docs/architecture-storage), šifrirani repozitoriji, zaledja shrambe in repozitoriji Kubernetes
- [Zgradba konfiguracije](/sl/docs/architecture-config), konfiguracijska datoteka in kako jo urejati

## Povezane strani

- [CLI in agent na strežniku](/sl/docs/cli-and-server-agent)
- [Strežniška referenca](/sl/docs/server-reference)
- [Varnostni model](/sl/docs/security-model)
