---
title: Vzdálený server MCP
description: "Připojte claude.ai bez instalace čehokoli v počítači: vzdálený server MCP, přihlášení, co povoluje oprávnění, platnost tokenů, regiony a limity."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: cs
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Chcete-li připojit claude.ai nebo podobnou AI aplikaci, vytvořte v portálu oprávnění, zadejte aplikaci jeho URL a přihlaste se. V počítači není potřeba nic instalovat. Vzdálený server MCP umožňuje agentovi pracovat s jednou konfigurací, aniž by na stroji agenta bylo nainstalované `rdc`. Každý agent se připojuje k URL oprávnění, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Oprávnění určuje jednu konfiguraci, dobu platnosti a rozsah: příznak jen pro čtení, seznam povolených nástrojů a vzory názvů strojů a repozitářů. Volání nástrojů běží na vykonavateli organizace. Vykonavatel, který hostuje Rediacc, otevírá ve své operační paměti stroje a repozitáře z oprávnění s jejich tajnými údaji a klíč SSH a nastavení konfigurace. Může je mít otevřené mezi voláními, dokud oprávnění neskončí ([podrobnosti](/cs/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Připojení agenta

1. V portálu účtu vytvořte oprávnění pro danou konfiguraci a zkopírujte jeho URL.
2. Přidejte URL do klienta MCP.
3. Přihlaste se, když vás klient vyzve (OAuth), nebo odešlete bearer token agenta patřící k oprávnění.

Oprávnění prokazují obě formy přihlašovacích údajů. ID oprávnění v URL ho jen označuje.

| Forma | Použití | Odesílá se jako |
|---|---|---|
| Přístupový token OAuth | Interaktivní klienti, například claude.ai | `Authorization: Bearer <token>` |
| Bearer token agenta `rmcp_<grantId>.<secret>` | Agenti bez uživatelského rozhraní | `Authorization: Bearer` nebo `x-api-key` |

Přihlašovací údaj v řetězci dotazu je odmítnut s kódem 400. Token OAuth, který chybí, vypršel nebo byl vydán pro jiné oprávnění, dostane kód 401 s hlavičkou `WWW-Authenticate`, která odkazuje na dokument chráněného zdroje daného oprávnění, takže klient token obnoví nebo se přihlásí znovu. Neznámé oprávnění, špatný tajný údaj i bearer token pro jiné oprávnění dostanou stejnou holou odpověď 401.

## OAuth

Server je autorizační server OAuth 2.1 s PKCE (pouze S256). Klienti se registrují pomocí dokumentu Client ID Metadata Document nebo dynamickou registrací klienta. Zjišťování začíná na `/.well-known/oauth-authorization-server` a pro jednotlivá oprávnění na `/.well-known/oauth-protected-resource/g/<grantId>`.

Klient odesílá `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autorizace se dokončí jen pro oprávnění, které zdroj pojmenovává, a token funguje jen na URL tohoto oprávnění.

| Token | Platnost |
|---|---|
| Přístupový token | Kratší z hodnot 1 hodina a zbývající doba platnosti oprávnění |
| Obnovovací token | Kratší z hodnot 30 dní a zbývající doba platnosti oprávnění |

Token nikdy neplatí déle než jeho oprávnění. Obnovovací tokeny se rotují a předložení jednoho z nich dvakrát odvolá relaci OAuth daného oprávnění.

## Rozsah

Oprávnění platí jen pro jednu konfiguraci, kterou uvádí. Volání nástroje, které uvádí jinou konfiguraci, je odmítnuto s `REDIACC_GRANT_SCOPE` dřív, než se cokoli spustí. Uživatel s více konfiguracemi autorizuje jedno oprávnění pro každou z nich. Nástroj mimo seznam povolených nástrojů nebo zapisující nástroj u oprávnění jen pro čtení v seznamu nástrojů chybí a při volání je odmítnut.

Agent, který smí pracovat s originály, přesto potřebuje ke každé změně souhlas. Osobě, která mu oprávnění udělila, ukáže odkaz a kód a ta schválí přesně tento příkaz svým přístupovým klíčem. Změny v kopiích souhlas nevyžadují.

Na odstranění originálu je potřeba víc. Kdo uděluje oprávnění, může přitom zaškrtnout, že ho o to agent smí žádat. Pokaždé se mu pak zobrazí samostatná stránka, potvrdí to svým přístupovým klíčem a napíše název aplikace. Při odstranění se aplikace okamžitě zastaví a stroj uchová její disk alespoň sedm dní. Do té doby ji `rdc repo undelete` vrátí a `rdc repo up` ji spustí; stránka jejího stroje v portálu ji uvádí v části „Odstraněné“. Potom ji může vrátit už jen záloha, pokud nějaká existuje. Oprávnění bez tohoto zaškrtnutí nikdy neodstraní originál a organizace to může zakázat všem svým členům. Na serveru, který provozujete sami, toto políčko není a žádný připojený agent originál neodstraní.

## Regiony

ID oprávnění začíná jeho regionem, například `eu_`. Na požadavek na oprávnění zaslaný serveru v jiném regionu přijde odpověď 421 se správnou URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Vypršelá oprávnění a limity

Oprávnění, které vypršelo, bylo odvoláno nebo přišlo o svůj klíč při rotaci klíče konfigurace, stále odpovídá na `initialize` a na seznam nástrojů. Každé volání nástroje pak vrátí `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` nebo `REDIACC_KEY_ROTATED` s adresou `reauthUrl`, kterou uživatel otevře a autorizaci provede znovu.

Každé oprávnění dovoluje 60 volání za minutu a 5 souběžně probíhajících volání. Volání nad kterýkoli z limitů vrátí `REDIACC_RATE_LIMITED` s hodnotou `retryAfterSeconds`.

## Související

- [Nastavení serveru MCP](/cs/docs/ai-agents-mcp)
- [Referenční popis nástrojů](/cs/docs/ai-agents-mcp-tools)
- [Bezpečnost AI agentů](/cs/docs/ai-agents-safety)
