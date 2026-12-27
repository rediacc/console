---
title: Távoli MCP-kiszolgáló
description: "A claude.ai csatlakoztatása telepítés nélkül: a távoli MCP-kiszolgáló, a bejelentkezés, mit enged meg egy engedély, tokenélettartamok, régiók és korlátok."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: hu
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

A claude.ai vagy egy hasonló MI-alkalmazás csatlakoztatásához hozzon létre engedélyt a portálon, adja meg az alkalmazásnak az engedély URL-jét, és jelentkezzen be. A számítógépre semmit sem kell telepíteni. A távoli MCP-kiszolgálóval az ügynök úgy ér el egy konfigurációt, hogy az ügynök gépén nincs telepítve az `rdc`. Minden ügynök egy engedély URL-jéhez kapcsolódik: `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Az engedély egy konfigurációt, egy lejáratot és egy hatókört nevez meg: csak olvasást előíró jelzőt, eszköz-engedélyezőlistát, valamint gép- és adattárnév-mintákat. Az eszközhívások a szervezet végrehajtóján futnak. A Rediacc által üzemeltetett végrehajtó a munkamemóriájában nyitja meg az engedélyben szereplő gépeket és adattárakat a titkaikkal, valamint a konfiguráció SSH-kulcsát és beállításait. Ezeket a hívások között is nyitva tarthatja, amíg az engedély véget nem ér ([részletek](/hu/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Ügynök csatlakoztatása

1. A fiókportálon hozzon létre engedélyt a konfigurációhoz, és másolja ki az URL-jét.
2. Adja hozzá az URL-t az MCP-klienshez.
3. Jelentkezzen be, amikor a kliens kéri (OAuth), vagy küldje el az engedély ügynöki bearer tokenjét.

Mindkét hitelesítőadat-forma azonosítja az engedélyt. Az URL-ben lévő engedélyazonosító csak megnevezi.

| Forma | Felhasználás | Küldés módja |
|---|---|---|
| OAuth hozzáférési token | Interaktív kliensek, például a claude.ai | `Authorization: Bearer <token>` |
| Ügynöki bearer `rmcp_<grantId>.<secret>` | Felület nélküli ügynökök | `Authorization: Bearer` vagy `x-api-key` |

A lekérdezési karakterláncban küldött hitelesítő adatot a kiszolgáló 400-as kóddal elutasítja. A hiányzó, lejárt vagy másik engedélyhez kiadott OAuth token 401-es választ kap `WWW-Authenticate` fejléccel, amely az engedély védett erőforrást leíró dokumentumára mutat, így a kliens frissíti a tokent, vagy újra bejelentkezik. Az ismeretlen engedély, a hibás titok és a másik engedélyhez tartozó bearer egyaránt egy egyszerű 401-es választ kap.

## OAuth

A kiszolgáló OAuth 2.1 engedélyezési kiszolgáló PKCE-vel (csak S256). A kliensek Client ID Metadata Document vagy dinamikus kliensregisztráció útján regisztrálnak. A felderítés a `/.well-known/oauth-authorization-server` címen indul, engedélyenként pedig a `/.well-known/oauth-protected-resource/g/<grantId>` címen.

A kliens a `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>` értéket küldi. Az OAuth-engedélyezés csak annál az engedélynél fejeződik be, amelyet az erőforrás megnevez, és a token csak annak az engedélynek az URL-jén működik.

| Token | Élettartam |
|---|---|
| Hozzáférési token | 1 óra és az engedélyből hátralévő idő közül a rövidebb |
| Frissítési token | 30 nap és az engedélyből hátralévő idő közül a rövidebb |

A token soha nem él tovább az engedélyénél. A frissítési tokenek cserélődnek, és ha egyet kétszer mutatnak be, az visszavonja az engedély OAuth-munkamenetét.

## Hatókör

Az engedély az általa megnevezett egyetlen konfigurációt szolgálja ki. A másik konfigurációt megnevező eszközhívást a kiszolgáló `REDIACC_GRANT_SCOPE` kóddal elutasítja, még mielőtt bármi lefutna. A több konfigurációval rendelkező felhasználó konfigurációnként egy engedélyt hagy jóvá. Az engedélyezőlistán kívüli eszköz, illetve a csak olvasási engedélynél az író eszköz nem szerepel az eszközlistában, és a kiszolgáló a hívását elutasítja.

Annak az ügynöknek is minden módosításhoz igen kell, amely eredetiken dolgozhat. Megmutat egy linket és egy kódot annak a személynek, aki az engedélyt létrehozta, ő pedig a passkey-jével jóváhagyja a pontos parancsot. A másolatok módosításához nem kell igen.

Egy eredeti törléséhez több kell. Az engedély létrehozásakor a személy bejelölheti, hogy az ügynök kérhet tőle ilyet. Ezután minden alkalommal egy külön oldalt lát, a passkey-jével megerősíti, és beírja az alkalmazás nevét. Törléskor az alkalmazás azonnal leáll, a gép pedig legalább hét napig megőrzi a lemezét. Addig az `rdc repo undelete` visszahozza, az `rdc repo up` pedig elindítja; a gépének oldala a portálon a „Töröltek” lapon sorolja fel. Utána már csak biztonsági mentésből lehet visszahozni, ha van ilyen. Az az engedély, amelynél ez nincs bejelölve, soha nem töröl eredetit, és a szervezet ezt minden tagjának megtilthatja. Saját üzemeltetésű (self-hosted) kiszolgálón ez a jelölőnégyzet nincs meg, és egyetlen csatlakoztatott ügynök sem töröl eredetit.

## Régiók

Az engedélyazonosító a régiójával kezdődik, például `eu_`. Ha az engedélyre másik régió kiszolgálóján érkezik kérés, a válasz 421 és a helyes URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Lejárt engedélyek és korlátok

A lejárt, visszavont, vagy a konfigurációs kulcs cseréje miatt a kulcsát elvesztett engedély továbbra is válaszol az `initialize` kérésre és az eszközlistára. Ezután minden eszközhívás `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` vagy `REDIACC_KEY_ROTATED` kódot ad vissza egy `reauthUrl` címmel, amelyet a felhasználó az újbóli engedélyezéshez megnyit.

Engedélyenként percenként 60 hívás és egyszerre 5 folyamatban lévő hívás engedélyezett. A bármelyik korlátot túllépő hívás `REDIACC_RATE_LIMITED` kódot ad vissza `retryAfterSeconds` értékkel.

## Kapcsolódó oldalak

- [MCP-kiszolgáló beállítása](/hu/docs/ai-agents-mcp)
- [Eszközreferencia](/hu/docs/ai-agents-mcp-tools)
- [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety)
