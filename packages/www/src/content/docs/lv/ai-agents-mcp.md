---
title: MCP servera iestatīšana
description: Savienojiet MI aģentus ar Rediacc infrastruktūru, izmantojot Model Context Protocol (MCP) serveri.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: lv
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) ļauj MI aģentam izsaukt `rdc` darbības kā rīkus, nevis rakstīt čaulas komandas. Rediacc piedāvā divus MCP serverus, kas izmanto vienu rīku reģistru: lokālo serveri, kas darbojas lietotāja ierīcē, un attālo serveri, kas katram aģentam apkalpo vienu atļauju.

| Serveris | Transports | Palaišana | Rīki |
|---|---|---|---|
| Lokālais | stdio | `rdc mcp serve`, ko palaiž aģents | Visi rīki |
| Attālais | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Visi, izņemot [tikai lokālos rīkus](/lv/docs/ai-agents-mcp-tools#local-only-tools) |

Lokālajam serverim vajag instalētu `rdc`, kas konfigurēts ar vismaz vienu ierīci. Attālajam serverim vajag atļauju piekļūt konfigurācijai.

## Lokālais serveris

`rdc mcp serve` palaiž MCP serveri, izmantojot stdio. Aģents to palaiž kā apakšprocesu, un katrs rīka izsaukums izpilda atbilstošo `rdc` komandu ar esošo konfigurāciju un SSH atslēgām. Starp izsaukumiem nekas netiek saglabāts.

### Claude Code

1. Pievienojiet serveri projekta failā `.mcp.json`:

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

2. Lai izmantotu nosauktu konfigurāciju, pievienojiet `args` vērtības `"--config", "production"`.
3. Restartējiet Claude Code, lai tas ielādētu serveri.

### Cursor

1. Atveriet Settings, tad MCP Servers, tad Add Server.
2. Iestatiet nosaukumu `rdc`, komandu `rdc mcp serve` un transportu stdio.

### Opcijas

| Opcija | Noklusējums | Apraksts |
|--------|---------|-------------|
| `--config <name>` | Noklusējuma konfigurācija | Nosaukta konfigurācija visām komandām |
| `--timeout <ms>` | `120000` | Komandas noildze milisekundēs |

Komanda, kas pārsniedz savu laika logu, atgriež darba identifikatoru. Aģents darbam seko ar `job_wait` un `job_logs`, līdz darbs beidzas.

## Attālais serveris

Katrā reģionā darbojas viens MCP serveris. Katrs aģents izmanto vienas atļaujas URL. Atļaujā norādīta konfigurācija, derīguma termiņš un tvērums: tikai lasīšanas karodziņš, atļauto rīku saraksts un ierīču un repozitoriju nosaukumu šabloni. Interaktīvi klienti, piemēram, claude.ai, pierakstās ar OAuth, bet aģenti bez saskarnes sūta aģenta pilnvaru (bearer token). Piekļuves dati, pilnvaru derīguma ilgums, reģioni un pieprasījumu ierobežojumi ir aprakstīti lapā [Attālais MCP serveris](/lv/docs/ai-agents-mcp-remote).

## Rīki

[Rīku uzziņā](/lv/docs/ai-agents-mcp-tools) uzskaitīti visi rīki ar aprakstu un norādi, vai tie ir destruktīvi, kā arī sarunu piemēri.

Kad aģents izveido savienojumu, serveris nosūta īsu ievadu: kas ir oriģināls un atzarojums, ko drīkst šis savienojums un ko darīt pēc atteikuma. Rīks `help` meklē visās `rdc` komandās un dokumentācijā angļu valodā. Atbildē ir precīza komandrinda, rīks, kas to izpilda, ja tāds ir, un dokumentācijas lapa. Palīdzības rīks ir katrā savienojumā un neko nemaina.

Dažas MI lietotnes ielādē visus servera rīkus uzreiz. Tām, veidojot atļauju, izvēlieties **Ievadīt 20 svarīgākos rīkus**. Lietotnes, kas rīkus meklē tad, kad tie vajadzīgi, vislabāk darbojas ar pilnu sarakstu.

Noraidīts izsaukums pasaka, kā trūkst, un, ja cilvēks var ko darīt, nosauc komandu vai lapu.

## Drošība

Pamatrepozitoriji (oriģināli) aģentam ir slēgti. Tos var atvērt tikai cilvēks pirms aģenta palaišanas un tikai tad, ja to pieļauj organizācijas politika. Atzarojumiem atļauja nav vajadzīga.

1. Pirms palaižat aģentu, kurš uztur serveri, terminālī eksportējiet atļauju:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Palaidiet aģentu no tā paša termināļa.

Mainīgais, ko aģents iestata sesijas vidū, neskaitās. Repozitorija noslēpumus ar MCP var lasīt tikai kā jaucējvērtības, bet nekad nevar ierakstīt: aģents nodod cilvēkam komandu no kļūdas lauka `next.options[].run`. Skatiet lapas [MI aģentu drošība](/lv/docs/ai-agents-safety) un [Repozitorija noslēpumi](/lv/docs/repositories-secrets).

Tekstā, ko aģents lasa, piemēram, failā vai žurnālā, var būt norādījums, ko uzrakstījis kāds cits. Atzarojumā aģents var to izpildīt, cilvēkam neko nejautājot, un atzarojumā ir oriģināla datu kopija. Aģentam, kas lasa failus no neuzticama avota, izmantojiet attālo serveri ar atļauju tikai lasīšanai. Tas noraida katru izmaiņu, un aģents nevar repozitorijā izpildīt pats savu komandu. Aģents var palaist paša repozitorija darbspējas pārbaudi.

## Saistītās lapas

- [MI aģentu drošība](/lv/docs/ai-agents-safety)
- [Claude Code iestatīšana](/lv/docs/ai-agents-claude-code)
- [JSON izvades uzziņa](/lv/docs/ai-agents-json-output)
