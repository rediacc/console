---
title: JSON-kimenet referencia
description: Az rdc JSON-kimeneti borítékának, a hibamezőknek, a következő lépésre utaló tippeknek és a próbafuttatás kimenetének referenciája.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 51
language: hu
sourceHash: "baed6a002b65c46c"
---

Minden `rdc` parancs ki tudja írni az eredményét egyetlen JSON-borítékként, így a szkript vagy az AI-ügynök szöveg helyett rögzített szerkezetet dolgoz fel. A kimenet magától JSON-ra vált, ha az `rdc` terminál nélkül fut (csővezetékben, subshellben vagy ügynök által indítva). Az `--output json` (vagy `-o json`) kapcsolóval kikényszerítheti.

## Boríték

```json
{
  "success": true,
  "command": "machine status",
  "data": { "name": "prod-1" },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 142 }
}
```

| Mező | Típus | Leírás |
|-------|------|-------------|
| `success` | boolean | Lefutott-e sikeresen a parancs |
| `command` | string | A parancs teljes útvonala, például `repo up` |
| `data` | object, array vagy null | Siker esetén a hasznos adat, hiba esetén `null` |
| `errors` | array vagy null | Hiba esetén a hibaobjektumok, siker esetén `null` |
| `warnings` | string[] | Nem végzetes figyelmeztetések |
| `metrics` | object | Végrehajtási metaadatok, például `duration_ms` |

A tokenfelhasználás csökkentéséhez a `--fields` kapcsolóval a hasznos adatot a kiválasztott kulcsokra szűkítheti:

```bash
rdc machine status prod-1 --containers -o json --fields name,status,repository
```

## Hibák

A sikertelen parancs `success: false` és `data: null` értéket, valamint egy vagy több hibaobjektumot ad vissza.

| Mező | Típus | Leírás |
|-------|------|-------------|
| `code` | string | Stabil, géppel olvasható kód, például `NOT_FOUND` |
| `message` | string | Ember által olvasható leírás |
| `retryable` | boolean | Sikerülhet-e ugyanaz a parancs újrapróbálásra |
| `guidance` | string | Szabad szöveges tipp (elavult; inkább a `next` mezőt használja) |
| `next` | object | Strukturált tipp a következő lépésre, csak meghatározott helyreállítással rendelkező hibáknál |

Csak a `NETWORK_ERROR`, a `RATE_LIMITED` és az `API_ERROR` próbálható újra, valamint az üzemeltetett MCP-kiszolgáló `REDIACC_RATE_LIMITED` hibája az üzenetében megadott másodpercek elteltével. A hitelesítési hibáknál, a „nem található” hibáknál és az érvénytelen argumentumoknál előbb az okot kell kijavítani.

### Az MCP-eszközhívások kódjai

Az MCP-eszköz eredménye ugyanazt a hibakódot tartalmazza a `structuredContent.code` mezőben. A CLI-szerződés kódjain felül az MCP-réteg öt saját kódot használ, az üzemeltetett kiszolgáló pedig még ezt: `REDIACC_RATE_LIMITED`.

| Kód | Jelentés |
|------|---------|
| `REDIACC_GRANT_EXPIRED` | Az engedély lejárt. Az eredmény `reauthUrl` mezőjével kérhető új. |
| `REDIACC_GRANT_REVOKED` | Az engedélyt a fiókban visszavonták. |
| `REDIACC_KEY_ROTATED` | A konfigurációs kulcsot az engedély megadása óta lecserélték, ezért az engedélyt újra jóvá kell hagyni. |
| `POLICY_DENIED` | A külön engedélyezés vagy a szervezet irányelvében szabott felső határ nem engedi az eszközt. |
| `NEEDS_CONFIRMATION` | A hívás futtatásához előbb a felhasználó megerősítése kell. |
| `REDIACC_RATE_LIMITED` | Egy engedélynél több mint 60 hívás egy perc alatt, vagy több mint 5 egyidejű hívás. Az üzenet megadja, hány másodpercet kell várni. |

A konfigurációt módosító parancsot futtató végrehajtó `CONFIG_WRITE_UNAVAILABLE`, `CONFIG_WRITE_FAILED` vagy `AUDIT_UNAVAILABLE` választ is adhat, a végrehajtó által elveszített munkamenetre pedig `EXECUTOR_SESSION_UNKNOWN` a válasz. Lásd: [Proxy és végrehajtó](/hu/docs/proxy-and-executor).

### Strukturált tippek a következő lépésre

Az olyan hibáknál, mint a `PRECONDITION_MISMATCH`, a `next` mező felsorolja a felhasználónak felajánlandó pontos parancsokat. Az ügynök a `next.options[].run` értékét szó szerint továbbítja, és soha nem talál ki saját parancsot.

```json
{
  "errors": [{
    "code": "PRECONDITION_MISMATCH",
    "message": "--current digest mismatch",
    "next": {
      "summary": "Provide the current value or acknowledge rotation.",
      "options": [
        { "description": "Look at the digest of the current value again, then retry with --current -, which reads the value from stdin",
          "run": "rdc repo secret get mail --key STRIPE_KEY" }
      ]
    }
  }]
}
```

A `next.summary` egysoros döntés, a `next.options[]` a lehetőségeket tartalmazza, és minden lehetőségnek van `description` leírása és `run` parancsa.

### Hibatipp és visszajelzés

Sikertelen parancs után (bármely nem nulla kilépési kód, a használati hiba kivételével) az `rdc` ezt írja a stderr-re: `Unexpected? rdc feedback report --last`. JSON-kimenetben ugyanez az utalás a `next.options[]` elemei közé kerül. A tipp nem jelenik meg használati hibáknál és sikertelen `rdc feedback` parancsoknál. A `REDIACC_FEEDBACK_HINT=0` beállítás kikapcsolja.

Az `rdc feedback report` pontosan azt írja ki, amit elküldene. Semmit nem küld el, amíg meg nem adja a `--yes` kapcsolót, vagy egy személy meg nem erősíti a küldést.

## Próbafuttatás

A következő parancsok elfogadják a `--dry-run` kapcsolót, és a `data` mezőben `"dryRun": true` értékkel jelentik, mi történne: `repo up`, `repo down`, `repo delete`, `repo sync upload` és `repo sync download`. A kapcsolót elfogadó további parancsok az `rdc <command> --help` súgójában szerepelnek.

```bash
rdc repo delete mail@prod-1 --dry-run -o json
```

## A boríték feldolgozása

```bash
status=$(rdc machine status prod-1 -o json | jq -r '.data.name')
```

```python
import subprocess, json

out = subprocess.run(["rdc", "machine", "status", "prod-1", "-o", "json"],
                     capture_output=True, text=True).stdout
envelope = json.loads(out)
if not envelope["success"]:
    error = envelope["errors"][0]
    print(error["message"], error["retryable"])
```

## Kapcsolódó oldalak

- [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety)
- [AGENTS.md sablon](/hu/docs/agents-md-template)
- [MCP-kiszolgáló beállítása](/hu/docs/ai-agents-mcp)
- [Távoli MCP](/hu/docs/ai-agents-mcp-remote)
