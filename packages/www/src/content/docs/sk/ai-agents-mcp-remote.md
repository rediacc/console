---
title: Vzdialený server MCP
description: "Pripojte claude.ai bez inštalácie čohokoľvek v počítači: vzdialený server MCP, prihlásenie, čo dovoľuje povolenie, životnosť tokenov, regióny a limity."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: sk
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Ak chcete pripojiť claude.ai alebo podobnú AI aplikáciu, vytvorte na portáli povolenie, zadajte aplikácii jeho URL a prihláste sa. V počítači netreba nič inštalovať. Vzdialený server MCP umožňuje agentovi pristupovať k jednej konfigurácii bez toho, aby bolo na stroji agenta nainštalované `rdc`. Každý agent sa pripája na URL povolenia, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Povolenie určuje jednu konfiguráciu, čas vypršania a rozsah: príznak iba na čítanie, zoznam povolených nástrojov a vzory názvov strojov a repozitárov. Volania nástrojov bežia na vykonávači organizácie. Vykonávač, ktorý hosťuje Rediacc, otvorí vo svojej operačnej pamäti stroje a repozitáre povolenia s ich tajomstvami a tiež kľúč SSH a nastavenia konfigurácie. Môže ich nechať otvorené aj medzi volaniami, kým sa povolenie neskončí ([podrobnosti](/sk/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Pripojenie agenta

1. Na portáli účtu vytvorte povolenie pre konfiguráciu a skopírujte jeho URL.
2. Pridajte URL do klienta MCP.
3. Keď o to klient požiada, prihláste sa (OAuth), alebo pošlite bearer token agenta, ktorý patrí k povoleniu.

Obe formy prihlasovacích údajov identifikujú povolenie. ID povolenia v URL iba označuje, o ktoré povolenie ide.

| Forma | Použitie | Odosiela sa ako |
|---|---|---|
| Prístupový token OAuth | Interaktívni klienti, napríklad claude.ai | `Authorization: Bearer <token>` |
| Bearer token agenta `rmcp_<grantId>.<secret>` | Agenti bez používateľského rozhrania | `Authorization: Bearer` alebo `x-api-key` |

Prihlasovacie údaje v reťazci dopytu sa odmietnu s kódom 400. Ak token OAuth chýba, vypršal alebo bol vydaný pre iné povolenie, odpoveďou je 401 s hlavičkou `WWW-Authenticate`, ktorá odkazuje na dokument chráneného zdroja daného povolenia, takže klient token obnoví alebo sa prihlási znova. Neznáme povolenie, nesprávne tajomstvo aj bearer token pre iné povolenie dostanú rovnakú odpoveď 401 bez podrobností.

## OAuth

Server je autorizačný server OAuth 2.1 s PKCE (iba S256). Klienti sa registrujú pomocou Client ID Metadata Document alebo dynamickou registráciou klienta. Zisťovanie nastavení servera sa začína na `/.well-known/oauth-authorization-server` a pre jednotlivé povolenia na `/.well-known/oauth-protected-resource/g/<grantId>`.

Klient posiela `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autorizácia sa dokončí iba pre povolenie, ktoré zdroj určuje, a token funguje iba na URL tohto povolenia.

| Token | Životnosť |
|---|---|
| Prístupový token | Kratší z dvoch údajov: 1 hodina alebo zostávajúci čas povolenia |
| Obnovovací token | Kratší z dvoch údajov: 30 dní alebo zostávajúci čas povolenia |

Token nikdy neprežije svoje povolenie. Obnovovacie tokeny sa rotujú a ak sa niektorý predloží dvakrát, zruší sa relácia OAuth daného povolenia.

## Rozsah

Povolenie slúži iba tej konfigurácii, ktorú určuje. Volanie nástroja, ktoré uvádza inú konfiguráciu, sa odmietne s `REDIACC_GRANT_SCOPE` ešte predtým, než sa čokoľvek spustí. Používateľ s viacerými konfiguráciami autorizuje pre každú z nich jedno povolenie. Nástroj mimo zoznamu povolených alebo zapisovací nástroj v povolení iba na čítanie sa v zozname nástrojov nezobrazí a pri zavolaní sa odmietne.

Agent, ktorý smie pracovať s originálmi, aj tak potrebuje súhlas na každú zmenu. Osobe, ktorá mu udelila povolenie, ukáže odkaz a kód a tá schváli presne tento príkaz svojím prístupovým kľúčom. Zmeny v kópiách súhlas nevyžadujú.

Na odstránenie originálu treba viac. Kto udeľuje povolenie, môže pritom začiarknuť, že ho o to agent smie žiadať. Zakaždým sa mu potom zobrazí samostatná stránka, potvrdí to svojím prístupovým kľúčom a napíše názov aplikácie. Pri odstránení sa aplikácia okamžite zastaví a stroj uchová jej disk aspoň sedem dní. Dovtedy ju `rdc repo undelete` vráti a `rdc repo up` ju spustí; stránka jej stroja v portáli ju uvádza v časti „Odstránené“. Potom ju môže vrátiť už len záloha, ak nejaká existuje. Povolenie bez tohto začiarknutia nikdy neodstráni originál a organizácia to môže zakázať všetkým svojim členom. Na serveri, ktorý prevádzkujete sami, toto začiarkavacie políčko nie je a žiadny pripojený agent originál neodstráni.

## Regióny

ID povolenia začína jeho regiónom, napríklad `eu_`. Požiadavka na povolenie na serveri iného regiónu dostane odpoveď 421 a správnu URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Neplatné povolenia a limity

Povolenie, ktoré vypršalo, bolo zrušené alebo stratilo kľúč pri zmene kľúča konfigurácie, stále odpovedá na `initialize` a na zoznam nástrojov. Každé volanie nástroja potom vráti `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` alebo `REDIACC_KEY_ROTATED` s `reauthUrl`, ktorú používateľ otvorí a autorizuje znova.

Každé povolenie dovoľuje 60 volaní za minútu a 5 súbežne prebiehajúcich volaní. Volanie nad ktorýkoľvek z týchto limitov vráti `REDIACC_RATE_LIMITED` s `retryAfterSeconds`.

## Súvisiace

- [Nastavenie servera MCP](/sk/docs/ai-agents-mcp)
- [Referencia nástrojov](/sk/docs/ai-agents-mcp-tools)
- [Bezpečnosť AI agentov a poistky](/sk/docs/ai-agents-safety)
