---
title: Udaljeni MCP poslužitelj
description: "Povežite claude.ai bez instalacije na računalu: udaljeni MCP poslužitelj, prijava, što dopušta ovlaštenje, trajanje tokena, regije i ograničenja."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: hr
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Za povezivanje usluge claude.ai ili slične AI aplikacije stvorite ovlaštenje na portalu, aplikaciji dajte njegov URL i prijavite se. Na računalo ne treba ništa instalirati. Udaljeni MCP poslužitelj omogućuje agentu pristup jednoj konfiguraciji bez instaliranog `rdc` na stroju agenta. Svaki se agent povezuje na URL ovlaštenja, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Ovlaštenje određuje jednu konfiguraciju, rok isteka i opseg: oznaku samo za čitanje, popis dopuštenih alata i uzorke naziva strojeva i repozitorija. Pozivi alata izvode se na izvršitelju organizacije. Izvršitelj koji hostira Rediacc u svojoj radnoj memoriji otvara strojeve i repozitorije iz ovlaštenja s njihovim tajnama te SSH ključ i postavke konfiguracije. Može ih držati otvorenima između poziva dok ovlaštenje ne završi ([pojedinosti](/hr/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Povežite agenta

1. Na portalu korisničkog računa stvorite ovlaštenje za konfiguraciju i kopirajte njegov URL.
2. Dodajte URL u MCP klijent.
3. Prijavite se kad klijent to zatraži (OAuth) ili pošaljite bearer token agenta za to ovlaštenje.

Oba oblika vjerodajnica identificiraju ovlaštenje. ID ovlaštenja u URL-u samo ga imenuje.

| Oblik | Namjena | Šalje se kao |
|---|---|---|
| OAuth pristupni token | Interaktivni klijenti kao što je claude.ai | `Authorization: Bearer <token>` |
| Bearer agenta `rmcp_<grantId>.<secret>` | Agenti bez korisničkog sučelja | `Authorization: Bearer` ili `x-api-key` |

Vjerodajnica u nizu upita odbija se s 400. Ako OAuth token nedostaje, istekao je ili je izdan za drugo ovlaštenje, odgovor je 401 sa zaglavljem `WWW-Authenticate` koje upućuje na dokument zaštićenog resursa tog ovlaštenja, pa klijent osvježava token ili se ponovno prijavljuje. Nepoznato ovlaštenje, pogrešna tajna i bearer za drugo ovlaštenje dobivaju isti odgovor 401 bez pojedinosti.

## OAuth

Poslužitelj je OAuth 2.1 autorizacijski poslužitelj s PKCE-om (samo S256). Klijenti se registriraju putem dokumenta Client ID Metadata ili dinamičke registracije klijenata. Otkrivanje počinje na `/.well-known/oauth-authorization-server`, a za pojedino ovlaštenje na `/.well-known/oauth-protected-resource/g/<grantId>`.

Klijent šalje `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autorizacija se dovršava samo za ovlaštenje koje resurs navodi, a token vrijedi samo na URL-u tog ovlaštenja.

| Token | Trajanje |
|---|---|
| Pristupni token | 1 sat ili preostalo vrijeme ovlaštenja, što je kraće |
| Token za osvježavanje | 30 dana ili preostalo vrijeme ovlaštenja, što je kraće |

Token nikada ne traje dulje od svojeg ovlaštenja. Tokeni za osvježavanje se rotiraju, a ako se isti predoči dvaput, opoziva se OAuth sesija ovlaštenja.

## Opseg

Ovlaštenje vrijedi samo za jednu konfiguraciju koju navodi. Poziv alata koji navodi drugu konfiguraciju odbija se s `REDIACC_GRANT_SCOPE` prije nego što se išta izvede. Korisnik s više konfiguracija autorizira po jedno ovlaštenje za svaku konfiguraciju. Alat izvan popisa dopuštenih, ili alat za pisanje uz ovlaštenje samo za čitanje, ne nalazi se na popisu alata i odbija se ako se pozove.

Agentu koji smije raditi na izvornicima i dalje treba „da” za svaku promjenu. On osobi koja je dala ovlaštenje prikazuje poveznicu i kod, a ona svojim pristupnim ključem odobrava točno tu naredbu. Za promjene na kopijama ne treba „da”.

Za brisanje izvornika potrebno je više. Kad daje ovlaštenje, osoba može staviti kvačicu da agent od nje smije tražiti takvo brisanje. Tada svaki put vidi zasebnu stranicu, potvrdi svojim pristupnim ključem i upiše naziv aplikacije. Kad se izbriše, aplikacija se odmah zaustavlja, a stroj čuva njezin disk najmanje sedam dana. Do tada je `rdc repo undelete` vraća, a `rdc repo up` je pokreće; stranica njezina stroja na portalu navodi je pod „Izbrisane”. Nakon toga može je vratiti samo sigurnosna kopija, ako postoji. Ovlaštenje bez te kvačice nikada ne briše izvornik, a organizacija to može zabraniti svim svojim članovima. Na vlastitom poslužitelju te kvačice nema i nijedan povezani agent ne briše izvornik.

## Regije

ID ovlaštenja počinje regijom, primjerice `eu_`. Zahtjev za ovlaštenje na poslužitelju druge regije dobiva odgovor 421 i ispravan URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Istekla ovlaštenja i ograničenja

Ovlaštenje koje je isteklo, koje je opozvano ili je zbog rotacije ključa konfiguracije izgubilo svoj ključ i dalje odgovara na `initialize` i na popis alata. Svaki poziv alata tada vraća `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` ili `REDIACC_KEY_ROTATED` s `reauthUrl`, koji korisnik otvara kako bi ponovno autorizirao.

Svako ovlaštenje dopušta 60 poziva u minuti i 5 poziva u tijeku. Poziv preko bilo kojeg od tih ograničenja vraća `REDIACC_RATE_LIMITED` s `retryAfterSeconds`.

## Povezano

- [Postavljanje MCP poslužitelja](/hr/docs/ai-agents-mcp)
- [Referenca alata](/hr/docs/ai-agents-mcp-tools)
- [Sigurnost i zaštitne mjere za AI agente](/hr/docs/ai-agents-safety)
