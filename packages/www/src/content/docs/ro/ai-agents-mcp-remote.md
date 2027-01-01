---
title: Server MCP la distanță
description: "Conectați claude.ai fără să instalați nimic pe calculator: serverul MCP la distanță, conectarea, ce permite o autorizație, durata tokenurilor, regiuni și limite."
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: ro
sourceHash: "a0e812b1aae9361e"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

Pentru a conecta claude.ai sau o aplicație AI similară, creați o autorizație în portal, dați aplicației URL-ul acesteia și conectați-vă. Pe calculator nu trebuie instalat nimic. Serverul MCP la distanță permite unui agent să ajungă la o singură configurație fără ca `rdc` să fie instalat pe sistemul agentului. Fiecare agent se conectează la URL-ul unei autorizații, `https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autorizația indică o singură configurație, o dată de expirare și un domeniu de aplicare: un indicator de acces numai pentru citire, o listă de instrumente permise și modele de nume pentru sisteme și depozite. Apelurile de instrumente rulează pe executantul organizației. Executantul găzduit de Rediacc deschide în memoria sa de lucru sistemele și depozitele din autorizație, cu secretele lor, precum și cheia SSH și setările configurației. Le poate păstra deschise între apeluri până când autorizația se încheie ([detalii](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Conectarea unui agent

1. Creați în portalul contului o autorizație pentru configurație și copiați URL-ul ei.
2. Adăugați URL-ul în clientul MCP.
3. Conectați-vă când clientul vă cere (OAuth) sau trimiteți tokenul bearer de agent al autorizației.

Ambele forme de autentificare identifică autorizația. Identificatorul autorizației din URL doar o numește.

| Formă | Utilizare | Trimisă ca |
|---|---|---|
| Token de acces OAuth | Clienți interactivi, cum ar fi claude.ai | `Authorization: Bearer <token>` |
| Token bearer de agent `rmcp_<grantId>.<secret>` | Agenți fără interfață | `Authorization: Bearer` sau `x-api-key` |

Datele de autentificare trimise în șirul de interogare sunt refuzate cu 400. Un token OAuth care lipsește, a expirat sau a fost emis pentru altă autorizație primește 401 cu un antet `WWW-Authenticate` care trimite la documentul de resursă protejată al autorizației, astfel încât clientul își reîmprospătează tokenul sau se conectează din nou. O autorizație necunoscută, un secret greșit și un token bearer pentru altă autorizație primesc toate același 401 fără alte detalii.

## OAuth

Serverul este un server de autorizare OAuth 2.1 cu PKCE (numai S256). Clienții se înregistrează printr-un Client ID Metadata Document sau prin înregistrare dinamică a clientului. Descoperirea începe la `/.well-known/oauth-authorization-server` și, pentru fiecare autorizație, la `/.well-known/oauth-protected-resource/g/<grantId>`.

Clientul trimite `resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`. Autorizarea se încheie numai pentru autorizația indicată de resursă, iar un token funcționează numai la URL-ul acelei autorizații.

| Token | Durată de viață |
|---|---|
| Token de acces | 1 oră sau timpul rămas din autorizație, dacă este mai scurt |
| Token de reîmprospătare | 30 de zile sau timpul rămas din autorizație, dacă este mai scurt |

Un token nu supraviețuiește niciodată autorizației sale. Tokenurile de reîmprospătare se rotesc, iar prezentarea aceluiași token de două ori revocă sesiunea OAuth a autorizației.

## Domeniul de aplicare

O autorizație deservește singura configurație pe care o indică. Un apel de instrument care numește altă configurație este refuzat cu `REDIACC_GRANT_SCOPE` înainte să ruleze ceva. Un utilizator cu mai multe configurații acordă câte o autorizație pentru fiecare. Un instrument din afara listei permise, sau un instrument de scriere într-o autorizație numai pentru citire, lipsește din lista de instrumente și este refuzat la apelare.

Un agent care are voie să lucreze pe originale are totuși nevoie de un „da” pentru fiecare modificare. El îi arată persoanei care a creat autorizația un link și un cod, iar aceasta aprobă comanda exactă cu cheia sa de acces. Modificările pe copii nu au nevoie de un „da”.

Ștergerea unui original cere mai mult. Când creează autorizația, o persoană poate bifa că agentul are voie să îi ceară o astfel de ștergere. De fiecare dată vede apoi o pagină separată, confirmă cu cheia sa de acces și scrie numele aplicației. La ștergere, aplicația se oprește imediat, iar sistemul păstrează discul ei cel puțin șapte zile. Până atunci, `rdc repo undelete` o readuce, iar `rdc repo up` o pornește; pagina sistemului ei din portal o afișează la „Șterse”. După aceea, o mai poate readuce numai un backup, dacă există vreunul. O autorizație fără această bifă nu șterge niciodată un original, iar o organizație poate interzice acest lucru tuturor membrilor săi. Pe un server self-hosted această bifă nu există și niciun agent conectat nu șterge un original.

## Regiuni

Identificatorul unei autorizații începe cu regiunea ei, de exemplu `eu_`. O cerere pentru autorizație trimisă serverului altei regiuni primește răspunsul 421 și URL-ul corect:

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## Autorizații expirate și limite

O autorizație care a expirat, a fost revocată sau și-a pierdut cheia din cauza rotirii cheii de configurație răspunde în continuare la `initialize` și la lista de instrumente. Fiecare apel de instrument returnează atunci `REDIACC_GRANT_EXPIRED`, `REDIACC_GRANT_REVOKED` sau `REDIACC_KEY_ROTATED`, cu un `reauthUrl` pe care utilizatorul îl deschide pentru a autoriza din nou.

Fiecare autorizație permite 60 de apeluri pe minut și 5 apeluri în curs. Un apel peste oricare dintre limite returnează `REDIACC_RATE_LIMITED` cu `retryAfterSeconds`.

## Pagini conexe

- [Configurarea serverului MCP](/ro/docs/ai-agents-mcp)
- [Referința instrumentelor](/ro/docs/ai-agents-mcp-tools)
- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
