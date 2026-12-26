---
title: Postavljanje MCP poslužitelja
description: Povežite AI agente s infrastrukturom Rediacc pomoću poslužitelja Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: hr
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) omogućuje AI agentu da operacije naredbe `rdc` poziva kao alate umjesto da upisuje naredbe u ljusku. Rediacc nudi dva MCP poslužitelja iz istog registra alata: lokalni poslužitelj koji radi na korisnikovu računalu i udaljeni poslužitelj koji poslužuje jedno ovlaštenje po agentu.

| Poslužitelj | Prijenos | Pokreće se s | Alati |
|---|---|---|---|
| Lokalni | stdio | `rdc mcp serve`, pokreće ga agent | Svi alati |
| Udaljeni | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Svi osim [alata koji rade samo lokalno](/hr/docs/ai-agents-mcp-tools#local-only-tools) |

Lokalnom poslužitelju potreban je instaliran `rdc` s barem jednim konfiguriranim strojem. Udaljenom poslužitelju potrebno je ovlaštenje za neku konfiguraciju.

## Lokalni poslužitelj

`rdc mcp serve` pokreće MCP poslužitelj preko stdio. Agent ga pokreće kao podproces, a svaki poziv alata izvodi odgovarajuću naredbu `rdc` s postojećom konfiguracijom i SSH ključevima. Između poziva ništa se ne čuva.

### Claude Code

1. Dodajte poslužitelj u datoteku `.mcp.json` projekta:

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

2. Za imenovanu konfiguraciju dodajte `"--config", "production"` u `args`.
3. Ponovno pokrenite Claude Code da bi učitao poslužitelj.

### Cursor

1. Otvorite Settings, zatim MCP Servers, zatim Add Server.
2. Naziv postavite na `rdc`, naredbu na `rdc mcp serve`, a prijenos na stdio.

### Opcije

| Opcija | Zadano | Opis |
|--------|---------|-------------|
| `--config <name>` | Zadana konfiguracija | Imenovana konfiguracija za svaku naredbu |
| `--timeout <ms>` | `120000` | Vremensko ograničenje naredbe u milisekundama |

Naredba koja traje dulje od svog ograničenja vraća oznaku posla. Agent ga prati s `job_wait` i `job_logs` dok posao ne završi.

## Udaljeni poslužitelj

U svakoj regiji radi jedan MCP poslužitelj. Svaki agent povezuje se na URL jednog ovlaštenja, koje određuje konfiguraciju, istek i opseg: oznaku samo za čitanje, popis dopuštenih alata te obrasce naziva strojeva i repozitorija. Interaktivni klijenti kao što je claude.ai prijavljuju se putem protokola OAuth, a agenti bez sučelja šalju agentski bearer token. Vjerodajnice, trajanje tokena, regije i ograničenja učestalosti opisani su na stranici [Udaljeni MCP poslužitelj](/hr/docs/ai-agents-mcp-remote).

## Alati

[Referenca alata](/hr/docs/ai-agents-mcp-tools) navodi svaki alat s opisom i podatkom je li destruktivan te primjere razgovora.

Kad se agent poveže, poslužitelj šalje kratak uvod: što su izvornik i fork, što ova veza smije i što učiniti nakon odbijanja. Alat `help` pretražuje sve naredbe `rdc` i englesku dokumentaciju. Odgovara točnim naredbenim retkom, alatom koji ga pokreće, ako postoji, i stranicom dokumentacije. Dostupan je u svakoj vezi i ništa ne mijenja.

Neke AI aplikacije učitavaju sve alate poslužitelja odjednom. Za njih pri stvaranju ovlaštenja odaberite **Upiši 20 najvažnijih alata**. Aplikacije koje alate traže kad im zatrebaju najbolje rade s potpunim popisom.

Odbijeni poziv kaže što nedostaje, a kad čovjek može nešto učiniti, navodi naredbu ili stranicu.

## Sigurnost

Grand (izvorni) repozitoriji ostaju zatvoreni agentu osim ako čovjek prije pokretanja agenta da izričiti pristanak, i to samo tamo gdje to dopuštaju pravila organizacije. Za forkove pristanak nije potreban.

1. Prije pokretanja agenta koji pokreće poslužitelj izvezite pristanak u terminalu:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Pokrenite agenta iz istog terminala.

Varijabla koju agent postavi usred sesije ne vrijedi. Tajne pojedinog repozitorija mogu se čitati kao sažeci, ali se nikada ne mogu zapisivati putem MCP-a: agent čovjeku prosljeđuje naredbu iz polja `next.options[].run` u pogrešci. Pogledajte [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety) i [Tajne repozitorija](/hr/docs/repositories-secrets).

Tekst koji agent čita, na primjer datoteka ili dnevnik, može sadržavati uputu koju je napisao netko drugi. U forku je agent može slijediti a da nitko ne pita čovjeka, a fork sadrži kopiju podataka izvornika. Za agenta koji čita datoteke iz nepouzdanog izvora upotrijebite udaljeni poslužitelj s ovlaštenjem samo za čitanje. Poslužitelj odbija svaku promjenu, a agent ne može u repozitoriju pokrenuti vlastitu naredbu. Može pokrenuti provjeru ispravnosti koju ima sam repozitorij.

## Povezano

- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
- [Vodič za postavljanje alata Claude Code](/hr/docs/ai-agents-claude-code)
- [Referenca za JSON izlaz](/hr/docs/ai-agents-json-output)
