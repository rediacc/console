---
title: Nastavitev strežnika MCP
description: Povežite agente UI z infrastrukturo Rediacc prek strežnika Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: sl
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) omogoča, da agent UI kliče operacije `rdc` kot orodja, namesto da tipka ukaze v lupini. Rediacc ponuja dva strežnika MCP iz istega registra orodij: lokalni strežnik, ki teče na uporabnikovem računalniku, in oddaljeni strežnik, pri katerem ima vsak agent eno dovoljenje.

| Strežnik | Prenos | Zažene se z | Orodja |
|---|---|---|---|
| Lokalni | stdio | `rdc mcp serve`, zažene ga agent | Vsa orodja |
| Oddaljeni | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Vsa razen [samo lokalnih orodij](/sl/docs/ai-agents-mcp-tools#local-only-tools) |

Za lokalni strežnik mora biti nameščen `rdc`, v njem pa nastavljen vsaj en stroj. Za oddaljeni strežnik potrebujete dovoljenje za konfiguracijo.

## Lokalni strežnik

`rdc mcp serve` zažene strežnik MCP prek stdio. Agent ga zažene kot podproces, vsak klic orodja pa izvede ustrezni ukaz `rdc` z obstoječo konfiguracijo in ključi SSH. Med klici se nič ne hrani.

### Claude Code

1. Strežnik dodajte v datoteko `.mcp.json` projekta:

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

2. Če želite uporabiti poimenovano konfiguracijo, v `args` dodajte `"--config", "production"`.
3. Znova zaženite Claude Code, da naloži strežnik.

### Cursor

1. Odprite Settings, nato MCP Servers, nato Add Server.
2. Nastavite ime `rdc`, ukaz `rdc mcp serve` in prenos stdio.

### Možnosti

| Možnost | Privzeto | Opis |
|--------|---------|-------------|
| `--config <name>` | Privzeta konfiguracija | Poimenovana konfiguracija za vsak ukaz |
| `--timeout <ms>` | `120000` | Časovna omejitev ukaza v milisekundah |

Ukaz, ki traja dlje od svoje časovne omejitve, vrne oznako opravila. Agent mu sledi z `job_wait` in `job_logs`, dokler se opravilo ne konča.

## Oddaljeni strežnik

V vsaki regiji teče en strežnik MCP. Vsak agent se poveže na URL enega dovoljenja, ki določa konfiguracijo, rok veljavnosti in obseg: oznako »samo za branje«, seznam dovoljenih orodij ter vzorce imen strojev in repozitorijev. Interaktivni odjemalci, kot je claude.ai, se prijavijo z OAuth, agenti brez uporabniškega vmesnika pa pošljejo svoj žeton bearer. Poverilnice, življenjske dobe žetonov, regije in omejitve pogostosti klicev so opisane v [Oddaljeni strežnik MCP](/sl/docs/ai-agents-mcp-remote).

## Orodja

[Referenca orodij](/sl/docs/ai-agents-mcp-tools) našteje vsako orodje z opisom in podatkom, ali je uničevalno, ter primere pogovorov.

Ko se agent poveže, mu strežnik pošlje kratek uvod: kaj sta izvirnik in fork, kaj sme ta povezava in kaj storiti po zavrnitvi. Orodje `help` išče po vseh ukazih `rdc` in angleški dokumentaciji. Odgovori z natančno ukazno vrstico, orodjem, ki jo izvede, če obstaja, in stranjo dokumentacije. Ima ga vsaka povezava in ničesar ne spremeni.

Nekatere aplikacije UI naložijo vsa orodja strežnika hkrati. Zanje pri ustvarjanju dovoljenja izberite **Vpiši 20 najpomembnejših orodij**. Aplikacije, ki orodja poiščejo, ko jih potrebujejo, najbolje delujejo s celotnim seznamom.

Zavrnjen klic pove, kaj manjka, in kadar lahko človek kaj stori, navede ukaz ali stran.

## Varnost

Glavni (izvirni) repozitoriji ostanejo agentu zaprti, razen če človek to dovoli, preden se agent zažene, in samo tam, kjer to dovoljuje pravilnik organizacije. Za forke dovoljenje ni potrebno.

1. Dovoljenje izvozite v terminalu, preden zaženete agenta, ki gosti strežnik:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Agenta zaženite iz istega terminala.

Spremenljivka, ki jo agent nastavi med sejo, ne šteje. Skrivnosti posameznega repozitorija je prek MCP mogoče prebrati kot izvlečke (digest), ne pa zapisati: agent ukaz iz polja `next.options[].run` v napaki posreduje človeku. Glejte [Varnost agentov UI](/sl/docs/ai-agents-safety) in [Skrivnosti repozitorija](/sl/docs/repositories-secrets).

Besedilo, ki ga agent prebere, na primer datoteka ali dnevnik, lahko vsebuje navodilo, ki ga je napisal nekdo drug. V forku ga agent lahko upošteva, ne da bi kdo vprašal človeka, fork pa vsebuje kopijo podatkov izvirnika. Za agenta, ki bere datoteke iz vira, ki ni vreden zaupanja, uporabite oddaljeni strežnik z dovoljenjem samo za branje. Ta zavrne vsako spremembo, agent pa v repozitoriju ne more zagnati lastnega ukaza. Zažene lahko preverjanje stanja, ki ga ima repozitorij sam.

## Povezane strani

- [Varnost agentov UI](/sl/docs/ai-agents-safety)
- [Nastavitev Claude Code](/sl/docs/ai-agents-claude-code)
- [Referenca izhoda JSON](/sl/docs/ai-agents-json-output)
