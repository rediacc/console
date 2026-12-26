---
title: Configurarea serverului MCP
description: Conectați agenții AI la infrastructura Rediacc prin serverul Model Context Protocol (MCP).
category: Guides
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: ro
sourceHash: "ecf6d46229043e2b"
---

Model Context Protocol (MCP) îi permite unui agent AI să apeleze operațiunile `rdc` ca instrumente, în loc să tasteze comenzi în shell. Rediacc oferă două servere MCP construite din același registru de instrumente: un server local, care rulează pe sistemul utilizatorului, și un server la distanță, care deservește câte o autorizație pentru fiecare agent.

| Server | Transport | Pornește prin | Instrumente |
|---|---|---|---|
| Local | stdio | `rdc mcp serve`, pornit de agent | Toate instrumentele |
| La distanță | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | Toate, în afară de [instrumentele disponibile numai local](/ro/docs/ai-agents-mcp-tools#local-only-tools) |

Serverul local are nevoie de `rdc` instalat și configurat cu cel puțin un sistem. Serverul la distanță are nevoie de o autorizație pentru o configurație.

## Serverul local

`rdc mcp serve` pornește un server MCP prin stdio. Agentul îl lansează ca subproces, iar fiecare apel de instrument rulează comanda `rdc` corespunzătoare, cu configurația și cheile SSH existente. Între apeluri nu se păstrează nimic.

### Claude Code

1. Adăugați serverul în fișierul `.mcp.json` al proiectului:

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

2. Pentru a folosi o configurație cu nume, adăugați `"--config", "production"` la `args`.
3. Reporniți Claude Code ca să încarce serverul.

### Cursor

1. Deschideți Settings, apoi MCP Servers, apoi Add Server.
2. Setați numele la `rdc`, comanda la `rdc mcp serve` și transportul la stdio.

### Opțiuni

| Opțiune | Implicit | Descriere |
|--------|---------|-------------|
| `--config <name>` | Configurația implicită | Configurația cu nume folosită pentru toate comenzile |
| `--timeout <ms>` | `120000` | Timpul maxim de așteptare al unei comenzi, în milisecunde |

O comandă care depășește acest timp returnează un identificator de job. Agentul o urmărește cu `job_wait` și `job_logs` până când jobul se încheie.

## Serverul la distanță

În fiecare regiune rulează câte un server MCP. Fiecare agent se conectează la URL-ul unei autorizații, care indică o configurație, o dată de expirare și un domeniu de acces: o opțiune numai pentru citire, o listă de instrumente permise și modele pentru numele sistemelor și ale depozitelor. Clienții interactivi, cum este claude.ai, se conectează cu OAuth, iar agenții fără interfață trimit un token de tip bearer pentru agent. Datele de autentificare, durata de viață a tokenurilor, regiunile și limitele de frecvență sunt descrise în [Server MCP la distanță](/ro/docs/ai-agents-mcp-remote).

## Instrumente

[Referința instrumentelor](/ro/docs/ai-agents-mcp-tools) enumeră toate instrumentele, cu descrierea fiecăruia și cu mențiunea dacă este distructiv, plus exemple de conversații.

Când un agent se conectează, serverul trimite o scurtă introducere: ce sunt un original și un fork, ce are voie să facă această conexiune și ce este de făcut după un refuz. Instrumentul `help` caută în toate comenzile `rdc` și în documentația în limba engleză. Răspunde cu linia de comandă exactă, cu instrumentul care o rulează, dacă există, și cu pagina din documentație. Fiecare conexiune are acest instrument, iar instrumentul nu modifică nimic.

Unele aplicații AI încarcă toate instrumentele unui server deodată. Pentru ele, alegeți **Completarea celor 20 de instrumente esențiale** la crearea autorizației. Aplicațiile care caută instrumentele atunci când au nevoie de ele funcționează cel mai bine cu lista completă.

Un apel refuzat spune ce lipsește și, acolo unde o persoană poate face ceva, indică comanda sau pagina.

## Siguranță

Depozitele grand (originale) rămân închise pentru un agent, cu excepția cazului în care o persoană activează accesul înainte de pornirea agentului, iar politica organizației îl permite. Forkurile nu au nevoie de această activare.

1. Exportați în terminal variabila care activează accesul, înainte de a lansa agentul care găzduiește serverul:

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. Porniți agentul din același terminal.

O variabilă setată de agent în timpul sesiunii nu se ia în calcul. Secretele fiecărui depozit pot fi citite ca valori rezumat (digest), dar nu pot fi scrise niciodată prin MCP: agentul îi transmite persoanei comanda din câmpul `next.options[].run` al erorii. Consultați [Siguranța agenților AI](/ro/docs/ai-agents-safety) și [Secretele depozitului](/ro/docs/repositories-secrets).

Textul pe care îl citește un agent, de exemplu un fișier sau un jurnal, poate conține o instrucțiune scrisă de altcineva. Într-un fork, agentul o poate urma fără ca o persoană să fie întrebată, iar un fork conține o copie a datelor originalului. Pentru un agent care citește fișiere dintr-o sursă nesigură, folosiți serverul la distanță cu o autorizație numai pentru citire. Acesta refuză orice modificare, iar agentul nu poate rula o comandă proprie într-un depozit. Poate porni verificarea de stare a depozitului însuși.

## Pagini conexe

- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
- [Configurarea Claude Code](/ro/docs/ai-agents-claude-code)
- [Referința ieșirii JSON](/ro/docs/ai-agents-json-output)
