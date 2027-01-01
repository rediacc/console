---
title: "Model zabezpečení: agenti a pravidla"
description: "Kam dosáhne oprávnění agenta a URL vzdáleného MCP, jak dlouho platí a jak je omezují pravidla organizace a týmu."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: cs
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Model zabezpečení: agenti a pravidla

AI agent se k Rediacc připojuje přes URL vzdáleného MCP. Tato stránka uvádí, kam tato URL dosáhne a která pravidla ji omezují. Širší model popisuje [Model zabezpečení](/cs/docs/security-model).

## Agenti a vzdálené MCP

![Tok vzdáleného MCP](/img/security-remote-mcp-flow.svg)

Oprávnění agenta je držitelem klíčů za URL vzdáleného MCP. Otevírá jednu konfiguraci, nebo jen stroje a repozitáře, které oprávnění jmenuje. Oprávnění, které jmenuje stroje, ale žádné repozitáře, dosáhne na repozitáře umístěné na těchto strojích. Klíč organizace nikdy nenese. Agent čte nanejvýš to, co uživatel, za kterého jedná. Hostovaná příkazová služba může mít otevřené části ve své operační paměti mezi voláními, dokud oprávnění neskončí ([podrobnosti](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Platnost.** URL platí ve výchozím nastavení 7 dní a nejvýše 30 dní, potom vyprší nebo je odvolána. Klient s vypršeným oprávněním je vyzván k nové autorizaci.
- **Rozsah.** Oprávnění dosáhne na jednu konfiguraci v jednom regionu (eu, us nebo asia). URL předložená jinému regionu se odmítne s uvedením správného regionu a nikdy se nepřeposílá. On-premise instalace tvoří jeden region.
- **Schvalování.** Agent jedná jen tam, kde to dovoluje souhlas člověka i strop pravidel. Některé kroky čekají na schválení člověkem a jiné kroky mohou proběhnout bez dotazu.
- **Limity.** Agent nemůže upravovat pravidla, číst hodnoty tajných údajů ani rozšířit vlastní oprávnění.
- **Dosah škod.** Samotná URL nic neotevírá. Uniklý přihlašovací údaj jedná jako daný uživatel nad jeho jednou konfigurací, dokud oprávnění nevyprší nebo není odvoláno. Oprávnění odvoláte v portálu účtu.

Výstup nástrojů se dostává k poskytovateli modelu, kterého si uživatel připojí a kterého Rediacc nevybírá. Viz [Bezpečnost AI agentů](/cs/docs/ai-agents-safety).

### On-premise

On-premise instalace nemají v cestě žádnou hostovanou součást. Hranici hostované služby nahrazuje přístup k hostiteli a volání nástrojů běží na vlastní příkazové službě zákazníka.

## Pravidla

![Strop pravidel](/img/security-policy-ceiling.svg)

Agent jedná jen tam, kde to dovoluje souhlas člověka a zároveň průnik pravidel organizace a týmu.

Pravidla jsou samostatný zapečetěný záznam. Server je nemůže číst a znovu přehraný nebo zaměněný záznam neprojde kontrolou integrity.

- **Kdo je zapisuje.** Pravidla organizace zapisuje jen vlastník nebo správce organizace. Pravidla týmu zapisuje správce týmu, vlastník nebo správce.
- **Jak.** Zápis vyžaduje 2FA, relaci se zvýšeným oprávněním a schválení.
- **Kdo je čte.** Každý člen a každá příkazová služba, která ho obsluhuje.
- **Zámky.** Nastavení, které organizace zamkne, se v pravidlech týmu ignoruje.
- **Bez pravidel.** Konfigurace bez záznamu pravidel používá výchozí nastavení podle role: vlastníci a správci jednat smějí, členové ne. Přes příkazovou službu i vlastník nebo správce mění originální aplikaci jen s přístupovým klíčem pro tento jeden krok. Vyžaduje se ve webové konzoli, i na kartě asistenta, a `rdc --proxy` vypíše odkaz na schvalovací stránku. Připojená AI žádný originál nemění.

## Související

- [Model zabezpečení](/cs/docs/security-model)
- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
- [Model zabezpečení: konzole, stroje a prohlížeč](/cs/docs/security-model-console)
