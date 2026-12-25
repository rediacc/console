---
title: "MI aģentu integrācijas pārskats"
description: "Kā Claude Code, Cursor un Cline pārvalda Rediacc infrastruktūru ar rdc: JSON izvade, aģentu pašizpēte un drošības ierobežojumi."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 30
language: lv
sourceHash: "4c3c7484defc7ea3"
---

Godīgi sakot, `rdc` jau pēc uzbūves atpazīst aģentus. Claude Code, Cursor, Cline: jebkurš MI asistents, kas izsauc `rdc` apakščaulā, saņem strukturētu JSON izvadi, mašīnlasāmas kļūdas un tos drošības ierobežojumus, kas vajadzīgi autonomai Rediacc infrastruktūras pārvaldībai. Lūk, kā integrācija darbojas.

## Kāpēc pašu uzturēta infrastruktūra un MI aģenti

Rediacc arhitektūra aģentiem der labi:

- **CLI pirmajā vietā**: katra darbība ir `rdc` komanda, grafiskā saskarne nav vajadzīga
- **Balstīts uz SSH**: protokols, ko aģenti vislabāk pazīst no apmācības datiem
- **JSON izvade**: visas komandas atbalsta `--output json` ar vienotu apvalku
- **Docker izolācija**: katram repozitorijam ir savs dēmons un tīkla nosaukumvieta
- **Skriptējams**: `--yes` izlaiž apstiprinājumus, `--dry-run` parāda destruktīvo darbību priekšskatījumu

## Integrācijas pieejas

### 1. AGENTS.md / CLAUDE.md veidne

Ātrākais veids, kā sākt. Iekopējiet mūsu [AGENTS.md veidni](/lv/docs/agents-md-template) projekta saknē:

- `CLAUDE.md` rīkam Claude Code
- `.cursorrules` rīkam Cursor
- `.windsurfrules` rīkam Windsurf

Ielieciet to projektā, un aģentam būs pilna komandu uzziņa, arhitektūras konteksts un pieņemtie noteikumi, kas vajadzīgi, lai strādātu bez minēšanas.

### 2. JSON izvades plūsma

Kad aģenti izsauc `rdc` apakščaulā, izvade automātiski pārslēdzas uz JSON (tiek noteikts, ka nav TTY). Katra JSON atbilde izmanto vienotu apvalku:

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

Kļūdu atbildēs ir lauki `retryable` un `guidance`:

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

## Galvenie karodziņi aģentiem

| Karodziņš | Nolūks |
|------|---------|
| `--output json` / `-o json` | Mašīnlasāma JSON izvade |
| `--yes` / `-y` | Izlaist interaktīvos apstiprinājumus |
| `--quiet` / `-q` | Slēpt informatīvo stderr izvadi |
| `--fields name,status` | Ierobežot izvadi ar noteiktiem laukiem |
| `--dry-run` | Parādīt destruktīvo darbību priekšskatījumu, tās neizpildot |

## Drošība un ierobežojumi

CLI neizturas pret aģentiem tāpat kā pret cilvēku terminālī. Sensitīvām darbībām vajag pašreizējā stāvokļa pierādījumu (karodziņš `--current`), visas konfigurācijas rediģēšana tiek noraidīta bez iespējas to apiet, un katrs atteikums tiek ierakstīts audita žurnālā. Uzziņā [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety) ir pilna ugunsmūra tabula, zināšanu vārtu modelis, noteikums, ka vajadzīga gan cilvēka piekrišana, gan politikas augšējā robeža, un ar jaucējvērtībām saķēdētais audita žurnāls.

## Nākamie soļi

- [MI aģentu drošība un ierobežojumi](/lv/docs/ai-agents-safety): ko aģenti drīkst un nedrīkst, zināšanu vārti, audita žurnāls
- [Claude Code iestatīšanas ceļvedis](/lv/docs/ai-agents-claude-code): Claude Code konfigurēšana soli pa solim
- [Cursor iestatīšanas ceļvedis](/lv/docs/ai-agents-cursor): Cursor IDE integrācija
- [JSON izvades uzziņa](/lv/docs/ai-agents-json-output): pilna JSON izvades dokumentācija
- [AGENTS.md veidne](/lv/docs/agents-md-template): aģenta konfigurācijas veidne, ko var iekopēt
