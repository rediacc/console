---
title: Kaug-MCP server
description: Rediacci kaug-MCP serveri load, mandaadid, OAuth-sisselogimine, tokenite eluiga, regioonid ja kiiruspiirangud.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: et
sourceHash: "e6cad2b3d7f56ed3"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Kaug-MCP server lubab agendil ühe seadistuseni jõuda ilma, et agendi masinas oleks `rdc` paigaldatud. Iga agent ühendub loa URL-iga `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Luba nimetab ühe seadistuse, aegumise ja ulatuse: kirjutuskaitse lipp, tööriistade lubatud loend ning masina- ja hoidlanimede mustrid. Tööriistakutsed töötavad organisatsiooni täitjal.

## Agendi ühendamine

1. Loo seadistusele luba konto portaalis ja kopeeri selle URL.
2. Lisa URL MCP kliendile.
3. Logi sisse, kui klient seda küsib (OAuth), või saada loa agendi kandjatoken.

Mõlemad mandaadivormid tuvastavad loa. URL-is olev loa ID ainult nimetab seda.

| Vorm | Kasutus | Saadetakse kui |
|---|---|---|
| OAuth-ligipääsutoken | Interaktiivsed kliendid, näiteks claude.ai | `Authorization: Bearer <token>` |
| Agendi kandja `rmcp_<grantId>.<secret>` | Peata agendid | `Authorization: Bearer` või `x-api-key` |

Päringustringis olev mandaat lükatakse tagasi vastusega 400. OAuth-token, mis puudub, on aegunud või väljastatud teisele loale, saab vastuseks 401 koos päisega `WWW-Authenticate`, mis osutab loa kaitstud ressursi dokumendile, nii et klient värskendab või logib uuesti sisse. Tundmatu luba, vale saladus ja teise loa kandja saavad kõik ühe paljaa 401.

## OAuth

Server on OAuth 2.1 autoriseerimisserver koos PKCE-ga (ainult S256). Kliendid registreeruvad kliendi ID metaandmete dokumendi või dünaamilise kliendiregistreerimise kaudu. Avastamine algab aadressil `/.well-known/oauth-authorization-server` ja loa kohta aadressil `/.well-known/oauth-protected-resource/g/<grantId>`.

Klient saadab `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autoriseerimine lõpeb ainult loa jaoks, mille ressurss nimetab, ja token töötab ainult selle loa URL-il.

| Token | Eluiga |
|---|---|
| Ligipääsutoken | Lühem kui 1 tund ja loa järelejäänud aeg |
| Värskendustoken | Lühem kui 30 päeva ja loa järelejäänud aeg |

Token ei ela kunagi kauem kui selle luba. Värskendustokenid roteeruvad ja sama tokeni kaks korda esitamine tühistab loa OAuth-seansi.

## Ulatus

Luba teenindab ühte seadistust, mille see nimetab. Tööriistakutse, mis nimetab teise seadistuse, lükatakse tagasi veaga `REDIACC_GRANT_SCOPE` enne, kui midagi käivitub. Mitme seadistusega kasutaja autoriseerib ühe loa seadistuse kohta. Tööriist väljaspool lubatud loendit või kirjutustööriist kirjutuskaitstud loa all puudub tööriistaloendist ja lükatakse kutsumisel tagasi.

## Regioonid

Loa ID algab selle regiooniga, näiteks `eu_`. Päring loa kohta teise regiooni serverile vastatakse koodiga 421 ja õige URL-iga:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Aegunud load ja piirangud

Luba, mis on aegunud, tühistatud või kaotanud oma võtme seadistuse võtme rotatsiooni tõttu, vastab endiselt päringutele `initialize` ja tööriistaloend. Iga tööriistakutse tagastab siis `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` või `REDIACC_KEY_ROTATED` koos `reauthUrl`-iga, mille kasutaja avab uuesti autoriseerimiseks.

Iga luba lubab 60 kutset minutis ja 5 samaaegset kutset. Kutse üle kummagi piiri tagastab `REDIACC_RATE_LIMITED` koos `retryAfterSeconds`.

## Seotud

- [MCP serveri seadistus](/et/docs/ai-agents-mcp)
- [Tööriistade viide](/et/docs/ai-agents-mcp-tools)
- [Tehisintellekti agendi ohutus](/et/docs/ai-agents-safety)
