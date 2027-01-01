---
title: Bezpečnostné upozornenia
description: Ako sa bezpečnostné upozornenia dostanú k tímu, ako sa kontroluje ohrozenie, kto schvaľuje opravu a ako riadiť, čo dostávate.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: sk
sourceHash: "07c071a3bfbb96a4"
---

# Bezpečnostné upozornenia

Rediacc sleduje verejné zdroje o zraniteľnostiach, vyberá a spracúva dôležité záznamy a doručuje ich každému tímu ako prípad. Prípad zaznamenáva, či sa problém týka kontajnerov tímu, kto ho rieši a ktorá oprava bola vybraná a schválená.

## Zdroje a spravovaný kanál

- **Zdrojové záznamy** pochádzajú z databázy OSV a zo zoznamu CISA Known Exploited Vulnerabilities. Zdroj, ktorý nie je dostupný, sa zobrazí ako nenačítaný od určitého času, nikdy ako bez problémov.
- **Spravované upozornenia** sú záznamy zverejnené spoločnosťou Rediacc: zasiahnuté komponenty a verzie, sonda na zistenie ohrozenia, prompt na opravu, závažnosť a príznak známeho zneužívania. Prichádzajú ako podpísaný kanál a podpis každého záznamu sa pred použitím overí.

Inštalácie v izolovanej sieti importujú súbor kanála pomocou `rdc advisory import <file>`.

## Predvoľby

Karta **Bezpečnostné upozornenia** v nastaveniach určuje minimálnu závažnosť, komponenty, ktoré sa majú vynechať, a to, či chcete dostávať hromadne rozosielané upozornenia. Hromadne rozoslané upozornenie dostane každý tím, pretože pred kontrolou nie je známe, koho sa problém týka. Predvolene ho dostáva vlastník a správcovia tímu a každý používateľ sa môže odhlásiť. Tímy so štítkami stacku dostávajú aj zodpovedajúce upozornenia ([Agentic Operations](/sk/docs/agentic-operations#stack-labels)).

## Nástenka prípadov

Stránka `/account/advisories` vypisuje prípady tímu so závažnosťou, stavom, zasiahnutými repozitármi a verdiktmi, s tým, kto prípad prevzal, so spoločným chatom a otvorenými otázkami.

| Akcia | Účinok |
|---|---|
| **Skontrolovať** | Spustí kontrolu ohrozenia |
| **Opraviť s AI** | Kliknutím člen udelí súhlas a spustí model u svojho vlastného poskytovateľa |
| **Prevziať** | Označí, že na prípade pracuje tento člen. Ostatní vidia, kto ho má, a môžu sa pripojiť do chatu |
| **Preskočiť**, **Odložiť** | Uzavrie prípad s dôvodom, alebo ho skryje na 1, 7 alebo 30 dní |

## Kontrola ohrozenia

`rdc advisory check <advisory-id> [<repo-ref>...]` spustí sondu upozornenia na kontajneroch, bez volania modelu, a každému kontajneru pridelí verdikt: ohrozený; zraniteľný, ale nedostupný; nezasiahnutý; alebo neznámy (nikdy sa nepovažuje za bezpečný). Pozrite si časť [Bezpečnostné upozornenia: kontroly a opravy](/sk/docs/security-advisories-fixes#exposure-check).

## Stratégie opravy

[Stratégie](/sk/docs/security-advisories-fixes#strategies) sú definované a pri každej je uvedená strata údajov. Karta s otázkou, ktorá ich ponúka, je plánovaná a zatiaľ nie je zapojená.

## Schvaľovanie

Dnes asistent pracuje v chate prípadu ako v každom inom chate: pred niektorými krokmi sa pýta a iné kroky môžu prebehnúť bez otázky ([Chat s asistentom](/sk/docs/ai-console#assistant-chat)). Plánované a zatiaľ nezapojené: správca tímu odpovie na otázku o stratégii, rozsahu schválenia a o každej voľbe spojenej so stratou údajov a prvá odpoveď platí a uloží sa s menom toho, kto odpovedal.

Keď to bude zapojené, jedno schválenie pokryje jeden krok, všetky kroky vybranej stratégie bez straty údajov na jednom repozitári, tú istú stratégiu na všetkých zasiahnutých repozitároch, alebo trvalé povolenie pre bezpečné kroky upozornenia na vymenovaných repozitároch. Schválenie je viazané na plán, takže iný plán potrebuje vlastné schválenie, a po 24 hodinách vyprší. Krok, pri ktorom sa môžu stratiť údaje, sa nikdy neschvaľuje vopred: spýta sa pri spustení a žiadne povolenie ho neodblokuje.

### Schválenie z oznámenia

1. Otvorte oznámenie, ktoré vedie na `/account/approve/` s danou žiadosťou.
2. Prečítajte si plán, ktorý sa zobrazí skôr, než sa vás niečo opýta.
3. Schváľte prístupovým kľúčom viazaným na túto žiadosť. Bez prístupového kľúča sa použije prihlásená relácia a dodatočné overenie.

Na tej istej stránke sa schvaľujú aj príkazy vyvolané z CLI, pomocou kontrolného kódu. Schváľte iba vtedy, keď sa zhoduje s kódom zobrazeným tam, kde príkaz bežal. Žiadosť po vypršaní sa nedá schváliť.

## Správa obsahu (root)

`/account/admin/advisories` je autorská stránka koreňovej inštalácie. Vypisuje zdrojové záznamy, upravuje spravované upozornenia, ukazuje ich náhľad na testovacích dátach sondy a zverejňuje ich alebo sťahuje. **Návrh s AI** spotrebúva kredity Rediacc. Príznak hromadného rozoslania otvorí prípad každému tímu.

## Súvisiace

- [Bezpečnostné upozornenia: kontroly a opravy](/sk/docs/security-advisories-fixes)
- [Agentic Operations](/sk/docs/agentic-operations)
- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
