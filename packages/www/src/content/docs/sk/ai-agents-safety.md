---
title: Bezpečnosť AI agentov a poistky
description: >-
  Ako Rediacc bráni programovacím AI asistentom vynášať tajomstvá,
  prepisovať prihlasovacie údaje alebo si rozširovať oprávnenia: jedno
  rozhodnutie pre všetky rozhrania, výslovné povolenie a strop politiky a
  auditný záznam zreťazený hašmi.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: sk
sourceHash: "deb45322557afc46"
---

Keď `rdc` ovláda Claude Code, Cursor, Gemini CLI, Copilot CLI alebo podobný asistent, CLI to rozpozná a uplatní prísnejšie pravidlá než pre človeka pri klávesnici. Poistky platia, aj keď sa ich agent pokúša obísť.

## Čo agenti môžu a nemôžu

- **Povolené:** čítanie konfigurácie s maskovanými tajomstvami (`config show`, `config field get`) a `config field set`, keď sa menia iba verejné polia alebo keď je priložené správne `--current`.
- **Odmietnuté, s alternatívou pre človeka:** akékoľvek `--reveal` (použite `--digest`) a `term connect <machine>` bez repozitára (vytvorte fork repozitára a pripojte sa k forku).
- **Odmietnuté bez výnimky:** `config edit` v akejkoľvek podobe, `config field rotate`, obnovenie zálohy konfigurácie a `vault disable`. Takisto zmena politiky, servera účtov, prepojenia na úložisko konfigurácií, adresy poskytovateľa AI, zdroja modulu cloudového poskytovateľa alebo cesty k programu, ktorý rdc inštaluje na stroje. Tieto veci robí človek v termináli.
- **Odmietnuté bez výslovného povolenia:** zmena hlavného (grand), teda produkčného repozitára, zmena toho, kto sa môže prihlásiť na stroj (`config access`, `machine access`), a operácie životného cyklu klastra alebo dátového úložiska.

Každé odmietnutie sa zapisuje do [auditného záznamu](/sk/docs/ai-agents-safety-audit). Na úpravu celého konfiguračného dokumentu agenti nemajú žiadnu cestu, pretože konfigurácia obsahuje kľúče diskov všetkých repozitárov.

## Ako sa agenti rozpoznávajú

CLI považuje proces za agenta, ak má `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` alebo `COPILOT_CLI` hodnotu `1`, alebo ak je nastavené `CURSOR_TRACE_ID`, a to vo vlastnom prostredí alebo, na systéme Linux, v prostredí ktoréhokoľvek rodičovského procesu. Agent, ktorý si vymaže vlastné premenné, sa teda rozpozná aj tak. Rozpoznávanie sa nedá vypnúť a vzdialené volania MCP sa vždy počítajú ako volania agenta.

## Jedno rozhodnutie: výslovné povolenie a strop politiky

CLI, oba servery MCP, `rdc --proxy` aj webová konzola zdieľajú jedno rozhodovanie, takže odmietajú a povoľujú to isté. Agent koná iba tam, kde platia obe podmienky.

1. **Strop politiky.** Politika organizácie, zúžená politikou tímu, určuje, ktoré príkazy, stroje a repozitáre môže volajúci používať a či sú vôbec povolené zmeny hlavných (grand) repozitárov a operácie s klastrami. Bez záznamu politiky môžu konať vlastníci a správcovia, členovia nie. Cez príkazovú službu potom zmena originálnej aplikácie potrebuje prístupový kľúč človeka pre tento jeden krok. Takú zmenu neurobí žiadna pripojená AI ani žiadna úloha, ktorá beží bez človeka. V uloženej konfigurácii môžu politiku organizácie zapisovať iba vlastníci a správcovia, politiku tímu môže zapisovať aj správca tohto tímu a lokálny konfiguračný súbor môže niesť vlastnú politiku, ktorú `rdc` dovolí zmeniť iba človeku ([Bezpečnostný model](/sk/docs/security-model#policy)).
2. **Výslovné povolenie od človeka.** V rámci stropu človek pomenuje hlavný (grand) repozitár alebo klaster, ktorý môže agent meniť.
   - **Lokálni agenti:** v termináli exportujte `REDIACC_ALLOW_GRAND_REPO` (názvy repozitárov alebo `*`) alebo `REDIACC_ALLOW_CLUSTER_OPS` (názvy klastrov alebo `*`) a až potom spustite agenta. Premenná, ktorú agent nastaví počas relácie, sa nepočíta.
   - **Vzdialení agenti:** výslovné povolenia sú súčasťou povolenia agenta ([Vzdialený server MCP](/sk/docs/ai-agents-mcp-remote)).

Výslovné povolenie nikdy nerozširuje strop. Forky ho nepotrebujú a repozitár, ktorý CLI nedokáže identifikovať, sa považuje za hlavný (grand).

Kontrola je na systéme Windows slabšia než na systémoch Linux a macOS. Ak CLI nedokáže výslovné povolenie overiť, odmietne ho a oznámi, že overenie nebolo dostupné. Pomôže preinštalovanie `rdc`.

Pred deštruktívnou zmenou hlavného (grand) repozitára, napríklad `repo delete`, sa aj tak vyžaduje potvrdenie: klient MCP zobrazí výzvu a v CLI musí človek spustiť príkaz znova s `--confirm-grand <repo>`.

Každé odmietnutie nesie stabilný kód chyby, napríklad `POLICY_DENIED`, `GRAND_REPO_DENIED` alebo `AGENT_OPT_IN_MISSING`, takže skript sa môže vetviť podľa kódu ([Výstup JSON](/sk/docs/ai-agents-json-output)).

## Hranice behaviorálneho modelu

Poistky sú behaviorálne, nie kryptografické. Agent, ktorý beží pod rovnakým používateľom ako konfiguračný súbor, môže súbor priamo čítať aj meniť, vrátane jeho lokálnej politiky. Ak potrebujete kryptografické vynútenie, použite [šifrované úložisko konfigurácií](/sk/docs/config-storage), kde server odmietne zápis, ktorý nespĺňa podmienku `--current`.

## Čo Rediacc neizoluje

Poistky chránia vlastné zdroje Rediacc, nie služby tretích strán, ktorých prihlasovacie údaje sú uložené v repozitári. Fork skopíruje disk rodiča vrátane súborov `.env`. Pozrite si časť [Tajomstvá, maskovanie a forky](/sk/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Súvisiace

- [Tajomstvá, maskovanie a forky pre AI agentov](/sk/docs/ai-agents-safety-secrets)
- [Auditný záznam akcií AI agentov](/sk/docs/ai-agents-safety-audit)
- [Nastavenie servera MCP](/sk/docs/ai-agents-mcp)
- [Bezpečnostný model](/sk/docs/security-model)
