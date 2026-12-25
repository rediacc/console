---
title: MCP serveri seadistus
description: Ühenda AI agendid Rediacci infrastruktuuriga Model Context Protocoli (MCP) serveri abil.
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: et
sourceHash: "9d36d2259deb5662"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Model Context Protocol (MCP) laseb AI agendil kutsuda `rdc` toiminguid tööriistadena, selle asemel et kirjutada kestakäske. Rediacc pakub kahte MCP serverit ühest tööriistaregistrist: kohalik server, mis töötab kasutaja masinas, ja kaugserver, mis teenindab ühte luba agendi kohta.

| Server | Transport | Käivitub | Tööriistad |
|---|---|---|---|
| Kohalik | stdio | `rdc mcp serve`, mille agent käivitab | Kõik tööriistad |
| Kaug | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Kõik peale [ainult kohalike tööriistade](/et/docs/ai-agents-mcp-tools#local-only-tools) |

Kohalik server vajab paigaldatud `rdc`, mis on seadistatud vähemalt ühe masinaga. Kaugserver vajab luba seadistusel.

## Kohalik server

`rdc mcp serve` käivitab MCP serveri stdio kaudu. Agent käivitab selle alamprotsessina ja iga tööriistakutse käivitab vastava `rdc` käsu olemasoleva konfiguratsiooni ja SSH-võtmetega. Kutsete vahel ei säilitata midagi.

### Claude Code

1. Lisa server projekti faili `.mcp.json`:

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

2. Nimega konfiguratsiooni kasutamiseks lisa `args` lõppu `"--config", "production"`.
3. Taaskäivita Claude Code, et see serveri laadiks.

### Cursor

1. Ava Settings, seejärel MCP Servers, seejärel Add Server.
2. Sea nimeks `rdc`, käsuks `rdc mcp serve` ja transpordiks stdio.

### Valikud

| Valik | Vaikimisi | Kirjeldus |
|--------|---------|-------------|
| `--config <name>` | Vaikekonfiguratsioon | Nimega konfiguratsioon iga käsu jaoks |
| `--timeout <ms>` | `120000` | Käsu ajalõpp millisekundites |

Käsk, mis ületab oma akna, tagastab töökäepideme. Agent jälgib seda käskudega `job_wait` ja `job_logs`, kuni töö lõpeb.

## Kaugserver

Igas regioonis töötab üks MCP server. Iga agent ühendub ühe loa URL-iga, mis nimetab konfiguratsiooni, aegumise ja ulatuse: kirjutuskaitse lipp, tööriistade lubatud loend ning masina- ja hoidlanimede mustrid. Interaktiivsed kliendid, näiteks claude.ai, logivad sisse OAuthiga ja peata agendid saadavad agendi kandjatokeni. Mandaadid, tokenite eluiga, regioonid ja kiiruspiirangud on lehel [Kaug-MCP server](/et/docs/ai-agents-mcp-remote).

## Tööriistad

[Tööriistade viide](/et/docs/ai-agents-mcp-tools) loetleb iga tööriista koos kirjeldusega ja märkega, kas see on hävitav, ning näidisvestlused.

Kui agent ühendub, saadab server lühikese sissejuhatuse: mis on originaal ja fork, mida see ühendus tohib teha ja mida teha pärast keeldumist. Tööriist `help` otsib kõigist `rdc` käskudest ja ingliskeelsest dokumentatsioonist. See vastab täpse käsurea, seda käivitava tööriista (kui see on olemas) ja dokumentatsiooni lehega. See on igas ühenduses ega muuda midagi.

Mõni tehisintellekti rakendus laadib kõik serveri tööriistad korraga. Nende jaoks vali granti loomisel **Täida 20 põhitööriista**. Rakendused, mis otsivad tööriistu vajaduse korral, töötavad kõige paremini täieliku loendiga.

Keeldutud kutse ütleb, mis puudub, ja nimetab käsu või lehe, kui inimene saab midagi teha.

## Ohutus

Grand (originaal) hoidlad jäävad agendile suletuks, kui inimene pole enne agendi käivitamist nõusolekut andnud, ja ainult seal, kus organisatsiooni poliitika seda lubab. Hargnemised ei vaja nõusolekut.

1. Ekspordi nõusolek terminalis enne serverit majutava agendi käivitamist:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Käivita agent samast terminalist.

Muutuja, mille agent seansi keskel seab, ei lähe arvesse. Hoidlapõhiseid saladusi saab lugeda sõrmejälgedena, kuid MCP kaudu neid kunagi ei kirjutata: agent edastab käsu vea väljalt `next.options[].run` inimesele. Vaata [AI agendi ohutus](/et/docs/ai-agents-safety) ja [Repositooriumid](/et/docs/repositories-secrets).

Tekst, mida agent loeb, näiteks fail või logi, võib sisaldada kellegi teise kirjutatud korraldust. Forkis võib agent seda järgida ilma inimeselt küsimata ning fork sisaldab originaali andmete koopiat. Kui agent loeb faile ebausaldusväärsest allikast, kasuta kaugserverit kirjutuskaitstud grantiga. Server keeldub igast muudatusest ja agent ei saa repositooriumis oma käske käivitada. Ta saab käivitada repositooriumi enda tervisekontrolli.

## Seotud

- [AI agendi ohutus](/et/docs/ai-agents-safety)
- [Claude Code'i seadistus](/et/docs/ai-agents-claude-code)
- [JSON-väljundi viide](/et/docs/ai-agents-json-output)
