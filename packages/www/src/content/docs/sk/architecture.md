---
title: "Architektúra"
description: "Čo Rediacc dáva každému repozitáru: CLI a serverového agenta, izolovaného démona Docker a šifrovanie pre každý repozitár, a kde je konfigurácia"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: sk
sourceHash: "0044f3aacab2aaa9"
---

# Architektúra

Rediacc má dve časti, ktoré komunikujú cez SSH: CLI `rdc` na pracovnej stanici prevádzkovateľa a agenta Rediacc na každom serveri. Táto stránka opisuje, ako si delia prácu, akú izoláciu dostane každý repozitár a kde je konfigurácia.

## Celý zásobník

Prevádzka prúdi z internetu cez reverzný proxy do repozitárov na serveri. Každý repozitár je samostatná izolovaná jednotka:

- **Vlastný démon Docker.** Kontajnery, obrazy, siete a zväzky patria jednému repozitáru.
- **Vlastný súkromný sieťový rozsah.** Každá služba dostane vlastnú adresu a kontajnery rôznych repozitárov sa k sebe navzájom nedostanú.
- **Vlastný šifrovací kľúč.** Repozitár je uložený zašifrovaný a kľúč sa uchováva v konfigurácii zákazníka.

Reverzný proxy (Traefik) vyhľadáva bežiace kontajnery vo všetkých repozitároch a smeruje k nim verejnú prevádzku bez ručnej konfigurácie proxy. Pozrite si [Sieť](/sk/docs/networking).

## Dva nástroje

- **rdc** beží na macOS, Linux alebo Windows. Číta lokálnu konfiguráciu, pripája sa k serverom cez SSH a riadi agenta Rediacc.
- **Agent Rediacc** beží na serveri s právami root. Spravuje šifrované repozitáre, ich démonov Docker, orchestráciu služieb a reverzný proxy. `rdc` ho inštaluje a aktualizuje.

Každý príkaz `rdc` vykoná svoju prácu cez SSH, takže sa netreba prihlasovať cez SSH ručne. Jednoduché pravidlo pre obe časti nájdete v článku [CLI a serverový agent](/sk/docs/cli-and-server-agent). Lokálny testovací klaster opisujú [Experimentálne VM](/sk/docs/experimental-vms).

## Používateľ rediacc

`rdc machine setup` vytvorí systémového používateľa `rediacc`, ktorý vlastní súbory repozitárov a spúšťa funkcie z Rediaccfile. Nikto sa zaň neprihlasuje. `rdc` sa pripája ako nakonfigurovaný používateľ SSH (napríklad `deploy`) a práca v repozitári beží ako `rediacc`.

1. Používateľ SSH potrebuje oprávnenia `sudo`.
2. Všetky údaje repozitárov vlastní `rediacc`, nech ich spravuje ktorýkoľvek používateľ SSH.
3. `up()` a `down()` v Rediaccfile bežia ako `rediacc`.

## Izolácia Docker

Keď sa repozitár spustí, dostane vyhradeného démona Docker:

- Kontajnery rôznych repozitárov sa navzájom nevidia.
- Každý repozitár má vlastnú cache obrazov, siete a zväzky.
- Vlastný démon Docker hostiteľa, ak nejaký je, zostáva oddelený.

Funkcie z Rediaccfile aj shelly repozitára sa k správnemu démonu dostanú automaticky, `DOCKER_HOST` je už nastavený. Údaje démona sú vnútri šifrovaného repozitára, takže sú izolované od hostiteľa aj od ostatných repozitárov.

AI agent, ktorý vstúpi do repozitára cez `rdc term connect <repo>`, dostane rovnakú izoláciu: neprivilegovanú reláciu `rediacc` obmedzenú na tento repozitár a jeho jediného démona. Postup „najprv fork“ dáva každej úlohe vlastný fork, takže agent sa nikdy nedotkne hlavného (grand), teda produkčného repozitára. Pozrite si [Bezpečnosť a poistky pre AI agentov](/sk/docs/ai-agents-safety).

## Štruktúra konfigurácie

Celý stav CLI je jeden súbor JSON v `~/.config/rediacc/`, napríklad `rediacc.json`. Predvolená konfigurácia sa vytvorí pri prvom použití a `rdc config init <name>` vytvorí pomenovanú. Priame SSH nepotrebuje žiadnu externú službu. Voliteľná [šifrovaná synchronizácia konfigurácie](/sk/docs/config-storage) ukladá ten istý súbor pre každý tím. Jej časti a bezpečné úpravy opisuje [Štruktúra konfigurácie](/sk/docs/architecture-config).

## Ďalšie podrobnosti

- [Úložisko a šifrovanie](/sk/docs/architecture-storage): šifrované repozitáre, backendy úložiska a repozitáre Kubernetes
- [Štruktúra konfigurácie](/sk/docs/architecture-config): konfiguračný súbor a ako ho upravovať

## Súvisiace

- [CLI a serverový agent](/sk/docs/cli-and-server-agent)
- [Referencia servera](/sk/docs/server-reference)
- [Bezpečnostný model](/sk/docs/security-model)
