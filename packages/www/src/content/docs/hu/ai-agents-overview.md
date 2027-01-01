---
title: Az AI-ügynökök integrációjának áttekintése
description: "Hogyan kezeli a Claude Code, a Cursor és a Cline a Rediacc infrastruktúrát az rdc-n keresztül: JSON-kimenet, ügynökfelismerés és biztonsági védőkorlátok."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: hu
sourceHash: "4c3c7484defc7ea3"
---

Az `rdc` tervezésénél fogva felismeri az ügynököket. Claude Code, Cursor, Cline: bármely AI-asszisztens, amely subshellben hívja az `rdc` parancsot, strukturált JSON-kimenetet, géppel olvasható hibákat és olyan védőkorlátokat kap, amelyekre az önálló Rediacc infrastruktúrakezeléshez szükség van. Így működik az integráció.

## Miért jó a saját üzemeltetés AI-ügynökökkel

A Rediacc felépítése jól illik az ügynökökhöz:

- **Elsősorban CLI**: Minden művelet egy `rdc` parancs, grafikus felület nem szükséges
- **SSH-alapú**: Az a protokoll, amelyet az ügynökök a tanítóadatokból a legjobban ismernek
- **JSON-kimenet**: Minden parancs támogatja az `--output json` kapcsolót egységes borítékkal
- **Docker-elkülönítés**: Minden adattár saját démont és hálózati névteret kap
- **Szkriptelhető**: a `--yes` átugorja a megerősítéseket, a `--dry-run` előre megmutatja a romboló műveleteket

## Integrációs módok

### 1. AGENTS.md / CLAUDE.md sablon

A leggyorsabb kezdés. Másolja [AGENTS.md sablonunkat](/hu/docs/agents-md-template) a projekt gyökerébe:

- `CLAUDE.md` a Claude Code-hoz
- `.cursorrules` a Cursorhoz
- `.windsurfrules` a Windsurfhöz

Helyezze el a fájlt, és az ügynök megkapja a teljes parancsreferenciát, az architektúra hátterét és a találgatás nélküli munkához szükséges konvenciókat.

### 2. JSON-kimeneti folyamat

Ha az ügynök subshellben hívja az `rdc` parancsot, a kimenet automatikusan JSON formátumra vált (nem TTY észlelése). Minden JSON-válasz egységes borítékot használ:

```json
{
  "success": true,
  "command": "machine query",
  "data": { ... },
  "errors": null,
  "warnings": [],
  "metrics": { "duration_ms": 42 }
}
```

A hibaválaszok `retryable` és `guidance` mezőt is tartalmaznak:

```json
{
  "success": false,
  "errors": [{
    "code": "NOT_FOUND",
    "message": "Machine \"prod-2\" not found",
    "retryable": false,
    "guidance": "Verify the resource name with \"rdc machine status\" or \"rdc repo list\""
  }]
}
```

## Fontos kapcsolók ügynököknek

| Kapcsoló | Cél |
|------|---------|
| `--output json` / `-o json` | Géppel olvasható JSON-kimenet |
| `--yes` / `-y` | Az interaktív megerősítések átugrása |
| `--quiet` / `-q` | A tájékoztató stderr-kimenet elnémítása |
| `--fields name,status` | A kimenet meghatározott mezőkre szűkítése |
| `--dry-run` | A romboló műveletek előnézete végrehajtás nélkül |

## Biztonság és védőkorlátok

A CLI nem ugyanúgy kezeli az ügynököket, mint a terminálnál ülő embert. Az érzékeny műveletekhez igazolni kell a jelenlegi állapotot (a `--current` kapcsoló), a teljes konfiguráció szerkesztését a CLI felülbírálási lehetőség nélkül elutasítja, és minden elutasítás bekerül az auditnaplóba. Az [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety) referencia bemutatja a teljes tűzfaltáblát, a tudásellenőrző modellt, a „hozzájárulás ÉS az irányelv felső határa” szabályt, valamint a hashláncolt auditnaplót.

## Következő lépések

- [AI-ügynökök biztonsága és védőkorlátai](/hu/docs/ai-agents-safety): mit tehetnek és mit nem tehetnek az ügynökök, tudásellenőrzés, auditnapló
- [Claude Code beállítási útmutató](/hu/docs/ai-agents-claude-code): a Claude Code beállítása lépésről lépésre
- [Cursor beállítási útmutató](/hu/docs/ai-agents-cursor): Cursor IDE-integráció
- [JSON-kimenet referencia](/hu/docs/ai-agents-json-output): a JSON-kimenet teljes dokumentációja
- [AGENTS.md sablon](/hu/docs/agents-md-template): másolható ügynökkonfigurációs sablon
