---
title: MCP serverio sąranka
description: Prijunkite DI agentus prie Rediacc infrastruktūros naudodami Model Context Protocol (MCP) serverį.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: lt
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) leidžia DI agentui kviesti `rdc` operacijas kaip įrankius, užuot rašius apvalkalo komandas. Rediacc siūlo du MCP serverius, sudarytus iš vieno įrankių registro: vietinį serverį, veikiantį naudotojo įrenginyje, ir nuotolinį serverį, kuris kiekvienam agentui aptarnauja vieną leidimą (grant).

| Serveris | Perdavimo būdas | Paleidžiama | Įrankiai |
|---|---|---|---|
| Vietinis | stdio | `rdc mcp serve`, paleidžia agentas | Visi įrankiai |
| Nuotolinis | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Visi, išskyrus [tik vietinius įrankius](/lt/docs/ai-agents-mcp-tools#local-only-tools) |

Vietiniam serveriui reikia įdiegto `rdc`, sukonfigūruoto bent su vienu įrenginiu. Nuotoliniam serveriui reikia leidimo (grant) konfigūracijoje.

## Vietinis serveris

`rdc mcp serve` paleidžia MCP serverį per stdio. Agentas paleidžia jį kaip antrinį procesą, o kiekvienas įrankio iškvietimas įvykdo atitinkamą `rdc` komandą su esama konfigūracija ir SSH raktais. Tarp iškvietimų niekas neišsaugoma.

### Claude Code

1. Įtraukite serverį į projekto `.mcp.json`:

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

2. Norėdami naudoti konkrečią konfigūraciją, prie `args` pridėkite `"--config", "production"`.
3. Iš naujo paleiskite Claude Code, kad jis įkeltų serverį.

### Cursor

1. Atverkite Settings, tada MCP Servers, tada Add Server.
2. Nustatykite pavadinimą `rdc`, komandą `rdc mcp serve` ir perdavimo būdą stdio.

### Parinktys

| Parinktis | Numatytoji reikšmė | Aprašymas |
|--------|---------|-------------|
| `--config <name>` | Numatytoji konfigūracija | Konkreti konfigūracija visoms komandoms |
| `--timeout <ms>` | `120000` | Komandos laiko riba milisekundėmis |

Komanda, trunkanti ilgiau nei jai skirtas laikas, grąžina užduoties identifikatorių. Agentas seka ją su `job_wait` ir `job_logs`, kol užduotis baigiama.

## Nuotolinis serveris

Kiekviename regione veikia vienas MCP serveris. Kiekvienas agentas jungiasi prie vieno leidimo URL, o leidimas nurodo konfigūraciją, galiojimo pabaigą ir aprėptį: tik skaitymo požymį, leidžiamų įrankių sąrašą bei įrenginių ir saugyklų pavadinimų šablonus. Interaktyvūs klientai, pavyzdžiui, claude.ai, prisijungia per OAuth, o agentai be grafinės aplinkos siunčia agento bearer žetoną. Prisijungimo duomenys, žetonų galiojimo trukmė, regionai ir užklausų ribos aprašyti puslapyje [Nuotolinis MCP serveris](/lt/docs/ai-agents-mcp-remote).

## Įrankiai

[Įrankių žinyne](/lt/docs/ai-agents-mcp-tools) išvardyti visi įrankiai su aprašymu ir nurodyta, ar jie keičia duomenis negrįžtamai, taip pat pateikti pokalbių pavyzdžiai.

Kai agentas prisijungia, serveris išsiunčia trumpą įvadą: kas yra originalas ir atšaka, ką leidžiama daryti šiam ryšiui ir ką daryti po atsisakymo. Įrankis `help` ieško visose `rdc` komandose ir angliškoje dokumentacijoje. Atsakyme pateikiama tiksli komandų eilutė, ją vykdantis įrankis, jei toks yra, ir dokumentacijos puslapis. Pagalbos įrankį turi kiekvienas ryšys, ir jis nieko nekeičia.

Kai kurios DI programos įkelia visus serverio įrankius iš karto. Joms kurdami leidimą pasirinkite **Įvesti 20 svarbiausių įrankių**. Programos, kurios įrankių ieško tada, kai jų reikia, geriausiai veikia su visu sąrašu.

Atmetus iškvietimą nurodoma, ko trūksta, o kai žmogus gali ką nors padaryti, ir komanda arba puslapis.

## Saugumas

Pagrindinės (originalios) saugyklos agentui lieka uždarytos, nebent žmogus duoda sutikimą prieš paleidžiant agentą, ir tik ten, kur tai leidžia organizacijos politika. Atšakoms sutikimo nereikia.

1. Prieš paleisdami agentą, kuriame veikia serveris, terminale nustatykite sutikimo kintamąjį:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Paleiskite agentą iš to paties terminalo.

Kintamasis, kurį agentas nustato seanso viduryje, neįskaitomas. Atskirų saugyklų paslaptis galima perskaityti tik kaip santraukas (maišas), o įrašyti per MCP negalima niekada: agentas perduoda žmogui komandą iš klaidos lauko `next.options[].run`. Žr. [DI agentų saugumas](/lt/docs/ai-agents-safety) ir [Saugyklos paslaptys](/lt/docs/repositories-secrets).

Tekste, kurį agentas skaito, pavyzdžiui, faile ar žurnale, gali būti nurodymas, kurį parašė kažkas kitas. Atšakoje agentas gali jį įvykdyti nepaklausęs žmogaus, o atšakoje yra originalo duomenų kopija. Agentui, kuris skaito failus iš nepatikimo šaltinio, naudokite nuotolinį serverį su tik skaitymo leidimu. Jis atmeta kiekvieną pakeitimą, ir agentas saugykloje negali vykdyti savo komandos. Agentas gali paleisti pačios saugyklos būklės patikrą.

## Susiję puslapiai

- [DI agentų saugumas](/lt/docs/ai-agents-safety)
- [Claude Code sąrankos vadovas](/lt/docs/ai-agents-claude-code)
- [JSON išvesties žinynas](/lt/docs/ai-agents-json-output)
