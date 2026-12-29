---
title: Bezpečnost a pojistky AI agentů
description: >-
  Jak Rediacc brání AI asistentům pro programování vyzradit tajné údaje,
  přepsat přihlašovací údaje nebo zvýšit svá oprávnění: jedno rozhodnutí pro
  všechna rozhraní, souhlas člověka spolu se stropem daným pravidly a auditní
  log s řetězením hashů.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: cs
sourceHash: "deb45322557afc46"
---

Když `rdc` ovládá Claude Code, Cursor, Gemini CLI, Copilot CLI nebo podobný asistent, CLI to rozpozná a uplatní přísnější pravidla než u člověka za klávesnicí. Pojistky platí, i když se je agent snaží obejít přemlouváním.

## Co agenti smějí a nesmějí

- **Povoleno:** číst konfiguraci se skrytými tajnými údaji (`config show`, `config field get`) a použít `config field set` tam, kde se mění jen veřejná pole nebo kde je zadána správná hodnota `--current`.
- **Odmítnuto, s náhradou pro člověka:** jakékoli `--reveal` (použijte `--digest`) a `term connect <machine>` bez repozitáře (vytvořte fork repozitáře a připojte se k forku).
- **Odmítnuto, bez výjimky:** `config edit` v jakékoli podobě, `config field rotate`, obnovení zálohy konfigurace a `vault disable`. Totéž platí pro změnu pravidel, serveru účtů, propojení s úložištěm konfigurací, adresy poskytovatele AI, zdroje modulu cloudového poskytovatele nebo cesty k programu, který rdc instaluje na stroje. Tyto úkony provádí člověk v terminálu.
- **Bez souhlasu odmítnuto:** změny grand (produkčního) repozitáře, změny toho, kdo se smí přihlásit ke stroji (`config access`, `machine access`), a operace životního cyklu clusteru nebo datového úložiště.

Každé odmítnutí se zapisuje do [auditního logu](/cs/docs/ai-agents-safety-audit). Úpravy konfigurace jako celého dokumentu agent provést nemůže, protože konfigurace obsahuje klíč disku každého repozitáře.

## Jak se agenti rozpoznávají

CLI považuje proces za agenta, když je `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` nebo `COPILOT_CLI` rovno `1`, nebo je nastavena proměnná `CURSOR_TRACE_ID`, a to v jeho vlastním prostředí nebo v Linuxu v prostředí kteréhokoli nadřazeného procesu. Agent, který si vlastní proměnné vymaže, se tedy rozpozná i tak. Rozpoznávání nelze vypnout a vzdálená volání MCP se vždy počítají jako volání agenta.

## Jedno rozhodnutí: souhlas a strop daný pravidly

CLI, oba servery MCP, `rdc --proxy` a webová konzole sdílejí jedno rozhodnutí, takže odmítají i povolují tytéž věci. Agent jedná jen tehdy, když jsou splněny obě podmínky.

1. **Strop daný pravidly.** Pravidla organizace, zúžená pravidly týmu, určují, které příkazy, stroje a repozitáře smí volající používat a zda jsou vůbec povoleny změny grand repozitářů a operace s clustery. Bez záznamu pravidel smějí jednat vlastníci a správci, členové ne. Přes příkazovou službu pak změna originální aplikace vyžaduje přístupový klíč člověka pro tento jeden krok. Takovou změnu neprovede žádná připojená AI ani žádná úloha, která běží bez člověka. Pravidla organizace u uložené konfigurace zapisují jen vlastníci a správci, pravidla týmu může zapsat i správce tohoto týmu a místní konfigurační soubor může mít vlastní pravidla, která `rdc` dovolí měnit jen člověku ([Model zabezpečení](/cs/docs/security-model#policy)).
2. **Souhlas člověka.** V mezích stropu člověk jmenuje grand repozitář nebo cluster, který smí agent měnit.
   - **Místní agenti:** v terminálu exportujte `REDIACC_ALLOW_GRAND_REPO` (názvy repozitářů nebo `*`) nebo `REDIACC_ALLOW_CLUSTER_OPS` (názvy clusterů nebo `*`) a poté agenta spusťte. Proměnná, kterou agent nastaví během relace, se nepočítá.
   - **Vzdálení agenti:** souhlasy jsou součástí oprávnění ([Vzdálený server MCP](/cs/docs/ai-agents-mcp-remote)).

Souhlas strop nikdy nerozšiřuje. Forky žádný souhlas nepotřebují a repozitář, který CLI nedokáže identifikovat, se považuje za grand repozitář.

Kontrola je ve Windows slabší než v Linuxu a macOS. Pokud CLI nemůže souhlas ověřit, odmítne ho a oznámí, že ověření nebylo dostupné. Pomůže přeinstalování `rdc`.

Destruktivní změna grand repozitáře, například `repo delete`, se i tak nejdřív zeptá: klient MCP zobrazí výzvu a v CLI člověk spustí příkaz znovu s `--confirm-grand <repo>`.

Každé odmítnutí nese stálý kód chyby, například `POLICY_DENIED`, `GRAND_REPO_DENIED` nebo `AGENT_OPT_IN_MISSING`, takže se skript může větvit podle kódu ([Výstup JSON](/cs/docs/ai-agents-json-output)).

## Meze behaviorálního modelu

Pojistky jsou založené na chování, ne na kryptografii. Agent běžící pod stejným uživatelem, jakému patří konfigurační soubor, si může soubor přímo přečíst i ho změnit, včetně jeho místních pravidel. Kryptografické vynucení zajistí [šifrované úložiště konfigurací](/cs/docs/config-storage), kde server odmítne zápis, jehož podmínka `--current` nesouhlasí.

## Co Rediacc neizoluje

Pojistky chrání vlastní zdroje Rediacc, ne služby třetích stran, jejichž přihlašovací údaje leží uvnitř repozitáře. Fork kopíruje disk původního repozitáře včetně souborů `.env`. Viz [Tajné údaje, skrývání a forky](/cs/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Související

- [Tajné údaje a jejich skrývání](/cs/docs/ai-agents-safety-secrets)
- [Auditní log](/cs/docs/ai-agents-safety-audit)
- [Nastavení serveru MCP](/cs/docs/ai-agents-mcp)
- [Model zabezpečení](/cs/docs/security-model)
