---
title: "Architektura"
description: "Co Rediacc dává každému repozitáři: CLI a serverového agenta, izolovaný démon Dockeru a šifrování pro každý repozitář a kde je uložena konfigurace"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: cs
sourceHash: "0044f3aacab2aaa9"
---

# Architektura

Rediacc má dvě části, které spolu komunikují přes SSH: CLI `rdc` na pracovní stanici obsluhy a agenta Rediacc na každém serveru. Tato stránka popisuje, jak si dělí práci, jakou izolaci dostává každý repozitář a kde je uložena konfigurace.

## Celá sestava

Provoz z internetu prochází přes reverzní proxy do repozitářů na serveru. Každý repozitář je samostatná izolovaná jednotka:

- **Vlastní démon Dockeru.** Kontejnery, obrazy, sítě i svazky patří jednomu repozitáři.
- **Vlastní rozsah privátní sítě.** Každá služba dostane vlastní adresu a kontejnery různých repozitářů na sebe nedosáhnou.
- **Vlastní šifrovací klíč.** Repozitář je v klidu zašifrován a klíč je uložený v konfiguraci zákazníka.

Reverzní proxy (Traefik) sama vyhledává běžící kontejnery ve všech repozitářích a směruje k nim veřejný provoz, bez ruční konfigurace proxy. Viz [Síť](/cs/docs/networking).

## Dva nástroje

- **rdc** běží na macOS, Linuxu nebo Windows. Čte místní konfiguraci, připojuje se k serverům přes SSH a řídí agenta Rediacc.
- **Agent Rediacc** běží na serveru s právy root. Spravuje šifrované repozitáře, jejich démony Dockeru, orchestraci služeb a reverzní proxy. `rdc` ho nainstaluje a udržuje aktuální.

Každý příkaz `rdc` pracuje přes SSH, takže se není potřeba přihlašovat přes SSH ručně. Jak obě části jednoduše rozlišit, popisuje stránka [CLI a serverový agent](/cs/docs/cli-and-server-agent). Místní testovací cluster popisuje stránka [Experimentální virtuální stroje](/cs/docs/experimental-vms).

## Uživatel rediacc

`rdc machine setup` vytvoří systémového uživatele `rediacc`, který vlastní soubory repozitářů a spouští funkce z Rediaccfile. Nikdo se pod ním nepřihlašuje. `rdc` se připojuje jako nakonfigurovaný uživatel SSH (například `deploy`) a práce s repozitáři běží jako `rediacc`.

1. Uživatel SSH potřebuje oprávnění `sudo`.
2. Všechna data repozitářů vlastní `rediacc`, ať je spravuje kterýkoli uživatel SSH.
3. `up()` a `down()` v Rediaccfile běží jako `rediacc`.

## Izolace Dockeru

Při spuštění dostane každý repozitář vlastního démona Dockeru:

- Kontejnery různých repozitářů se navzájem nevidí.
- Každý repozitář má vlastní mezipaměť obrazů, sítě a svazky.
- Vlastní démon Dockeru hostitele, pokud nějaký běží, zůstává oddělený.

Funkce z Rediaccfile i shelly repozitáře se ke správnému démonovi dostanou automaticky, protože `DOCKER_HOST` je už nastavený. Data démona leží uvnitř šifrovaného repozitáře, takže jsou izolovaná od hostitele i od ostatních repozitářů.

AI agent, který do repozitáře vstoupí pomocí `rdc term connect <repo>`, dostane stejnou izolaci: neprivilegovanou relaci `rediacc` omezenou na tento repozitář a jeho jediného démona. Postup „nejdřív fork“ dává každému úkolu vlastní fork, takže agent se nikdy nedotkne grand (produkčního) repozitáře. Viz [Bezpečnost a pojistky AI agentů](/cs/docs/ai-agents-safety).

## Struktura konfigurace

Veškerý stav CLI je jeden soubor JSON v adresáři `~/.config/rediacc/`, například `rediacc.json`. Výchozí konfigurace se vytvoří při prvním použití a `rdc config init <name>` vytvoří pojmenovanou. Přímé SSH nepotřebuje žádnou externí službu. Volitelná [šifrovaná synchronizace konfigurace](/cs/docs/config-storage) ukládá tentýž soubor po týmech. Jeho oddíly a bezpečné úpravy popisuje stránka [Struktura konfigurace](/cs/docs/architecture-config).

## Podrobnosti

- [Úložiště a šifrování](/cs/docs/architecture-storage): šifrované repozitáře, backendy úložiště a repozitáře Kubernetes
- [Struktura konfigurace](/cs/docs/architecture-config): konfigurační soubor a jak ho upravovat

## Související

- [CLI a serverový agent](/cs/docs/cli-and-server-agent)
- [Referenční příručka serveru](/cs/docs/server-reference)
- [Model zabezpečení](/cs/docs/security-model)
