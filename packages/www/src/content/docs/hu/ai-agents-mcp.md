---
title: MCP-kiszolgáló beállítása
description: Kapcsolja az AI-ügynököket a Rediacc infrastruktúrájához a Model Context Protocol (MCP) kiszolgálóval.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: hu
sourceHash: "ecf6d46229043e2b"
---

A Model Context Protocol (MCP) segítségével az AI-ügynök eszközként hívhatja meg az `rdc` műveleteket, ahelyett hogy shell-parancsokat gépelne. A Rediacc két MCP-kiszolgálót kínál ugyanabból az eszközjegyzékből: egy helyit, amely a felhasználó gépén fut, és egy távolit, amely ügynökönként egy engedélyt szolgál ki.

| Kiszolgáló | Átvitel | Indítás | Eszközök |
|---|---|---|---|
| Helyi | stdio | `rdc mcp serve`, az ügynök indítja el | Minden eszköz |
| Távoli | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Mindegyik a [csak helyben elérhető eszközök](/hu/docs/ai-agents-mcp-tools#local-only-tools) kivételével |

A helyi kiszolgálóhoz telepített `rdc` és legalább egy beállított gép kell. A távoli kiszolgálóhoz egy konfigurációhoz adott engedély kell.

## Helyi kiszolgáló

Az `rdc mcp serve` stdio-n keresztül indít MCP-kiszolgálót. Az ügynök alfolyamatként indítja el, és minden eszközhívás a megfelelő `rdc` parancsot futtatja a meglévő konfigurációval és SSH-kulcsokkal. A hívások között semmi nem marad meg.

### Claude Code

1. Adja hozzá a kiszolgálót a projekt `.mcp.json` fájljához:

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. Névvel ellátott konfiguráció használatához fűzze hozzá a `"--config", "production"` értékeket az `args` listához.
3. Indítsa újra a Claude Code-ot, hogy betöltse a kiszolgálót.

### Cursor

1. Nyissa meg a Settings, majd az MCP Servers, végül az Add Server menüpontot.
2. A név legyen `rdc`, a parancs `rdc mcp serve`, az átvitel pedig stdio.

### Beállítások

| Kapcsoló | Alapérték | Leírás |
|--------|---------|-------------|
| `--config <name>` | Alapértelmezett konfiguráció | Névvel ellátott konfiguráció minden parancshoz |
| `--timeout <ms>` | `120000` | Parancs időkorlátja ezredmásodpercben |

Ha egy parancs tovább fut az időkorlátjánál, feladatazonosítót ad vissza. Az ügynök a `job_wait` és a `job_logs` eszközzel követi, amíg a feladat be nem fejeződik.

## Távoli kiszolgáló

Régiónként egy MCP-kiszolgáló fut. Minden ügynök egy engedély URL-címéhez kapcsolódik, amely megad egy konfigurációt, egy lejáratot és egy hatókört: a csak olvasható mód jelzőjét, az engedélyezett eszközök listáját, valamint gép- és adattárnév-mintákat. Az interaktív kliensek, például a claude.ai, OAuth-tal jelentkeznek be, a felület nélküli ügynökök pedig ügynöki bearer tokent küldenek. A hitelesítő adatokról, a tokenek élettartamáról, a régiókról és a sebességkorlátokról a [Távoli MCP-kiszolgáló](/hu/docs/ai-agents-mcp-remote) oldalon olvashat.

## Eszközök

Az [eszközreferencia](/hu/docs/ai-agents-mcp-tools) minden eszközt felsorol a leírásával és azzal, hogy romboló hatású-e, példabeszélgetésekkel együtt.

Amikor egy ügynök csatlakozik, a kiszolgáló rövid bevezetőt küld: mi az eredeti és mi a fork, mit tehet ez a kapcsolat, és mi a teendő elutasítás után. A `help` eszköz az összes `rdc` parancsban és az angol dokumentációban keres. A pontos parancssorral, az azt futtató eszközzel, ha van ilyen, és a dokumentáció oldalával válaszol. Minden kapcsolatban megvan, és semmit sem módosít.

Egyes AI-alkalmazások egyszerre töltik be a kiszolgáló összes eszközét. Ezekhez az engedély létrehozásakor válassza a **Legfontosabb eszközök beírása (20)** lehetőséget. Azok az alkalmazások, amelyek szükség szerint keresik ki az eszközöket, a teljes listával működnek a legjobban.

Az elutasított hívás megmondja, mi hiányzik, és ha egy ember tehet valamit, megnevezi a parancsot vagy az oldalt.

## Biztonság

A grand (eredeti) adattárak csak akkor nyílnak meg az ügynök előtt, ha egy ember az ügynök indítása előtt engedélyezi a hozzáférést, és a szervezet irányelve is megengedi ezt. A forkokhoz nem kell engedélyezés.

1. Exportálja az engedélyt a terminálban, mielőtt elindítja a kiszolgálót futtató ügynököt:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Indítsa el az ügynököt ugyanabból a terminálból.

Az ügynök által munkamenet közben beállított változó nem számít. Az adattárankénti titkok MCP-n keresztül kivonatként olvashatók, de soha nem írhatók: az ügynök a hiba `next.options[].run` mezőjében szereplő parancsot továbbítja az embernek. Lásd: [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety) és [Adattár titkai](/hu/docs/repositories-secrets).

Az ügynök által olvasott szöveg, például egy fájl vagy egy napló, tartalmazhat olyan utasítást, amelyet valaki más írt. Egy forkban az ügynök ezt anélkül is követheti, hogy bárki megkérdezne egy embert, a fork pedig az eredeti adatainak másolatát tartalmazza. Olyan ügynökhöz, amely nem megbízható forrásból származó fájlokat olvas, használja a távoli kiszolgálót csak olvasási engedéllyel. Ez a kiszolgáló minden módosítást elutasít, és az ügynök nem futtathat saját parancsot az adattárban. Az adattár saját állapotellenőrzését elindíthatja.

## Kapcsolódó oldalak

- [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety)
- [Claude Code beállítása](/hu/docs/ai-agents-claude-code)
- [JSON-kimenet referencia](/hu/docs/ai-agents-json-output)
