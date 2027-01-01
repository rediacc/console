---
title: Oddaljeni strežnik MCP
description: "Povežite claude.ai, ne da bi v računalnik kaj namestili: oddaljeni strežnik MCP, prijava, kaj dovoljuje dovoljenje, veljavnost žetonov, regije in omejitve."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: sl
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Če želite povezati claude.ai ali podobno aplikacijo z umetno inteligenco, v portalu ustvarite dovoljenje, aplikaciji podajte njegov naslov URL in se prijavite. V računalnik ni treba ničesar namestiti. Oddaljeni strežnik MCP agentu omogoča dostop do ene konfiguracije, ne da bi bil `rdc` nameščen na agentovem stroju. Vsak agent se poveže z naslovom URL dovoljenja, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Dovoljenje določa eno konfiguracijo, datum poteka in obseg: zastavico samo za branje, seznam dovoljenih orodij ter vzorce imen strojev in repozitorijev. Klici orodij tečejo na izvajalniku organizacije. Izvajalnik, ki ga gosti Rediacc, v svojem delovnem pomnilniku odpre stroje in repozitorije dovoljenja z njihovimi skrivnostmi ter ključ SSH in nastavitve konfiguracije. Lahko jih drži odprte med klici, dokler se dovoljenje ne konča ([podrobnosti](/sl/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Povežite agenta

1. V portalu uporabniškega računa ustvarite dovoljenje za konfiguracijo in kopirajte njegov naslov URL.
2. Dodajte naslov URL v odjemalca MCP.
3. Prijavite se, ko vas odjemalec pozove (OAuth), ali pošljite agentski žeton bearer tega dovoljenja.

Obe obliki poverilnic identificirata dovoljenje. ID dovoljenja v naslovu URL ga samo poimenuje.

| Oblika | Uporaba | Poslano kot |
|---|---|---|
| Žeton za dostop OAuth | Interaktivni odjemalci, kot je claude.ai | `Authorization: Bearer <token>` |
| Agentski žeton bearer `rmcp_<grantId>.<secret>` | Agenti brez vmesnika | `Authorization: Bearer` ali `x-api-key` |

Poverilnica v nizu poizvedbe je zavrnjena s 400. Žeton OAuth, ki manjka, je potekel ali je izdan za drugo dovoljenje, dobi 401 z glavo `WWW-Authenticate`, ki kaže na dokument zaščitenega vira tega dovoljenja, zato odjemalec žeton osveži ali se znova prijavi. Neznano dovoljenje, napačna skrivnost in žeton bearer za drugo dovoljenje vsi dobijo enak goli 401.

## OAuth

Strežnik je avtorizacijski strežnik OAuth 2.1 s PKCE (samo S256). Odjemalci se registrirajo prek dokumenta Client ID Metadata Document ali z dinamično registracijo odjemalcev. Odkrivanje se začne na `/.well-known/oauth-authorization-server` in, za posamezno dovoljenje, na `/.well-known/oauth-protected-resource/g/<grantId>`.

Odjemalec pošlje `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Avtorizacija se dokonča samo za dovoljenje, ki ga navaja vir, žeton pa deluje samo na naslovu URL tega dovoljenja.

| Žeton | Veljavnost |
|---|---|
| Žeton za dostop | 1 ura ali preostali čas dovoljenja, kar je krajše |
| Žeton za osvežitev | 30 dni ali preostali čas dovoljenja, kar je krajše |

Žeton nikoli ne velja dlje od svojega dovoljenja. Žetoni za osvežitev se menjavajo, in če kdo enega predloži dvakrat, se seja OAuth tega dovoljenja prekliče.

## Obseg

Dovoljenje velja samo za konfiguracijo, ki jo navaja. Klic orodja, ki navaja drugo konfiguracijo, je zavrnjen z `REDIACC_GRANT_SCOPE`, preden se karkoli zažene. Uporabnik z več konfiguracijami odobri po eno dovoljenje za vsako. Orodje zunaj seznama dovoljenih ali orodje za pisanje pri dovoljenju samo za branje ni na seznamu orodij in je ob klicu zavrnjeno.

Agent, ki sme delati na izvirnikih, še vedno potrebuje »da« za vsako spremembo. Osebi, ki je dala dovoljenje, pokaže povezavo in kodo, ta pa natančno ta ukaz odobri s svojim ključem za dostop. Spremembe na kopijah ne potrebujejo »da«.

Za izbris izvirnika je potrebnega več. Ko oseba daje dovoljenje, lahko s kljukico označi, da jo sme agent prositi za tak izbris. Vsakič nato vidi posebno stran, potrdi s svojim ključem za dostop in vpiše ime aplikacije. Ob izbrisu se aplikacija takoj ustavi, stroj pa hrani njen disk vsaj sedem dni. Do takrat jo `rdc repo undelete` vrne, `rdc repo up` pa jo zažene; stran njenega stroja v portalu jo navaja pod »Izbrisane«. Po tem jo lahko vrne samo varnostna kopija, če obstaja. Dovoljenje brez te kljukice nikoli ne izbriše izvirnika, organizacija pa lahko to prepove vsem svojim članom. Na strežniku z lastnim gostovanjem te kljukice ni in noben povezan agent ne izbriše izvirnika.

## Regije

ID dovoljenja se začne z njegovo regijo, na primer `eu_`. Na zahtevo za dovoljenje na strežniku druge regije strežnik odgovori s 421 in pravim naslovom URL:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Potekla dovoljenja in omejitve

Dovoljenje, ki je poteklo, je bilo preklicano ali je zaradi menjave ključa konfiguracije izgubilo svoj ključ, še vedno odgovori na `initialize` in na seznam orodij. Vsak klic orodja nato vrne `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` ali `REDIACC_KEY_ROTATED` z `reauthUrl`, ki ga uporabnik odpre za ponovno avtorizacijo.

Vsako dovoljenje dopušča 60 klicev na minuto in 5 klicev hkrati v teku. Klic, ki presega eno od omejitev, vrne `REDIACC_RATE_LIMITED` z `retryAfterSeconds`.

## Povezane strani

- [Nastavitev strežnika MCP](/sl/docs/ai-agents-mcp)
- [Referenca orodij](/sl/docs/ai-agents-mcp-tools)
- [Varnost in omejitve za agente UI](/sl/docs/ai-agents-safety)
