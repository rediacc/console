---
title: "Claude Code beállítási útmutató"
description: "Lépésről lépésre: a Claude Code beállítása a Rediacc infrastruktúra önálló kezeléséhez."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: hu
sourceHash: "3202010b720b586d"
---

A Claude Code az `rdc` CLI-n keresztül dolgozik a Rediacc rendszerrel. Egy projektfájl egyszer megadja neki a parancsokat és a szabályokat, a CLI pedig ügynökként ismeri fel a Claude Code-ot, és alkalmazza az [ügynökökre vonatkozó védőkorlátokat](/hu/docs/ai-agents-safety): az érzékeny módosításokhoz `--current` kell, az `rdc config edit` parancsot a CLI elutasítja, a grand (éles) adattárak pedig zárva maradnak, amíg egy ember nem engedélyezi.

## Beállítás

1. Telepítse a CLI-t: `curl -fsSL https://www.rediacc.com/install.sh | bash`.
2. Másolja az [AGENTS.md sablont](/hu/docs/agents-md-template) a projekt gyökérkönyvtárába `CLAUDE.md` néven.
3. Indítsa el a Claude Code-ot a projekt könyvtárában. Induláskor beolvassa a `CLAUDE.md` fájlt, és kontextusként megtartja.

Egy minimális `CLAUDE.md` fájlba a gyakori műveletek és három szabály kell:

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## Csak olvasó parancsok előzetes engedélyezése

A Claude Code engedélyt kér az `rdc` futtatása előtt. Ha a csak olvasó ellenőrzéseknél nem szeretne kérdést kapni, engedélyezze ezeket a mintákat a Claude Code beállításaiban:

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

Az `rdc repo up` és az `rdc repo delete` parancsot ne vegye fel a listára, így a Claude Code minden alkalommal rákérdez.

## Példafeladatok

Gép ellenőrzése: kérdezze meg a `prod-1` állapotát. A Claude Code lefuttatja az `rdc machine status prod-1 -o json` parancsot, és beolvassa a gépet, az adattárakat, a konténereket és a szolgáltatásokat.

Adattár telepítése:

1. Kérje a `mail` telepítését a `prod-1` gépre.
2. A Claude Code előnézetet készít: `rdc repo up mail@prod-1 --dry-run -o json`.
3. Jóváhagyás után lefuttatja: `rdc repo up mail@prod-1 --yes`.

Nem rendben működő konténer vizsgálata:

1. A Claude Code kilistázza a konténerek állapotát: `rdc machine status prod-1 --containers -o json --fields name,status,repository`.
2. Beolvassa a legutóbbi naplókat: `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`.

Fájlok szinkronizálása: az `rdc repo sync upload mail@prod-1 --local ./config --dry-run` előnézetet ad, ugyanez a parancs `--dry-run` nélkül pedig átviszi a fájlokat.

## Tippek

- A Claude Code terminál nélkül fut, ezért a kimenet már eleve JSON, az `-o json` elhagyható.
- Az `rdc --help-all` segítségével a Claude Code minden parancsot megismerhet.
- A `--fields` alacsonyan tartja a kontextus használatát, ha csak néhány kulcs számít.
- Ha egy előfeltétel nem teljesül, a Claude Code továbbadja a felhasználónak a hiba `next.options[].run` mezőjében található parancsot.

## Kapcsolódó oldalak

- [AI-ügynökök biztonsága](/hu/docs/ai-agents-safety)
- [MCP-kiszolgáló beállítása](/hu/docs/ai-agents-mcp)
- [JSON-kimenet referencia](/hu/docs/ai-agents-json-output)
