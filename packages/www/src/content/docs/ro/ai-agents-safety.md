---
title: Siguranța agenților AI și măsuri de protecție
description: >-
  Cum împiedică Rediacc asistenții de programare AI să divulge secrete, să
  suprascrie date de autentificare sau să își extindă privilegiile: o singură
  decizie pentru toate interfețele, consimțământ explicit plus plafon de
  politică și un jurnal de audit înlănțuit prin hash.
category: Concepts
tags:
  - ai-agents
  - security
subcategory: ai-agents
order: 35
language: ro
sourceHash: "deb45322557afc46"
---

Când Claude Code, Cursor, Gemini CLI, Copilot CLI sau un asistent similar controlează `rdc`, CLI-ul detectează acest lucru și aplică un set de reguli mai strict decât pentru un om la tastatură. Măsurile de protecție rămân valabile chiar și când agentul încearcă să le ocolească prin argumente.

## Ce pot și ce nu pot face agenții

- **Permis:** citirea configurației cu secretele mascate (`config show`, `config field get`) și `config field set` atunci când se schimbă numai câmpuri publice sau când comanda este însoțită de valoarea `--current` corectă.
- **Refuzat, cu o alternativă pentru om:** orice `--reveal` (folosiți `--digest`) și `term connect <machine>` fără un depozit (faceți un fork al unui depozit și conectați-vă la fork).
- **Refuzat, fără posibilitate de ocolire:** `config edit` în orice formă, `config field rotate`, restaurarea backupului unei configurații și `vault disable`. La fel și modificarea politicii, a serverului de conturi, a legăturii cu spațiul de configurații, a adresei unui furnizor AI, a sursei unui modul de furnizor cloud sau a căii programului pe care rdc îl instalează pe sisteme. Un om face aceste operațiuni într-un terminal.
- **Refuzat fără consimțământ explicit:** modificarea unui depozit grand (de producție), modificarea celor care se pot conecta la un sistem (`config access`, `machine access`) și operațiunile de ciclu de viață pe clustere sau datastore-uri.

Fiecare refuz este scris în [jurnalul de audit](/ro/docs/ai-agents-safety-audit). Editarea întregului document de configurație nu are nicio cale pentru agenți, deoarece configurația conține cheia de disc a fiecărui depozit.

## Cum sunt detectați agenții

CLI-ul tratează un proces ca agent când `REDIACC_AGENT`, `CLAUDECODE`, `GEMINI_CLI` sau `COPILOT_CLI` are valoarea `1` ori `CURSOR_TRACE_ID` este setat, în propriul mediu sau, pe Linux, în mediul oricărui proces părinte, astfel încât un agent care își șterge propriile variabile este tot detectat. Detectarea nu poate fi dezactivată, iar apelurile MCP la distanță sunt considerate întotdeauna apeluri de agent.

## O singură decizie: consimțământ explicit și plafon de politică

CLI-ul, ambele servere MCP, `rdc --proxy` și consola web folosesc aceeași decizie, așa că refuză și permit aceleași lucruri. Un agent acționează numai acolo unde sunt îndeplinite ambele condiții.

1. **Plafonul de politică.** Politica organizației, restrânsă de politica echipei, stabilește ce comenzi, sisteme și depozite poate folosi un apelant și dacă modificările depozitelor grand și operațiunile pe clustere sunt permise. Fără o politică înregistrată, proprietarii și administratorii pot acționa, iar membrii nu. Prin serviciul de comenzi, o modificare a unei aplicații originale necesită apoi cheia de acces a unei persoane pentru acel singur pas. Niciun AI conectat nu face o astfel de modificare și nicio sarcină care rulează fără o persoană. Numai proprietarii și administratorii pot scrie politica organizației pentru o configurație stocată, un administrator de echipă poate scrie și politica echipei lui, iar un fișier de configurație local poate avea propria politică, pe care `rdc` lasă doar un om să o modifice ([Modelul de securitate](/ro/docs/security-model#policy)).
2. **Consimțământul explicit al omului.** În limitele plafonului, un om indică depozitul grand sau clusterul pe care agentul îl poate modifica.
   - **Agenți locali:** exportați `REDIACC_ALLOW_GRAND_REPO` (nume de depozite sau `*`) ori `REDIACC_ALLOW_CLUSTER_OPS` (nume de clustere sau `*`) în terminal, apoi porniți agentul. O variabilă setată de agent în timpul sesiunii nu contează.
   - **Agenți la distanță:** consimțământul face parte din autorizație ([Server MCP la distanță](/ro/docs/ai-agents-mcp-remote)).

Consimțământul nu lărgește niciodată plafonul. Forkurile nu au nevoie de consimțământ, iar un depozit pe care CLI-ul nu îl poate identifica este considerat grand.

Verificarea este mai slabă pe Windows decât pe Linux și macOS. Dacă CLI-ul nu poate verifica un consimțământ, îl respinge și spune că verificarea nu a fost disponibilă; reinstalarea `rdc` rezolvă problema.

O modificare distructivă a unui depozit grand, cum ar fi `repo delete`, cere în continuare confirmare: un client MCP afișează o întrebare, iar în CLI omul rulează din nou comanda cu `--confirm-grand <repo>`.

Fiecare refuz are un cod de eroare stabil, cum ar fi `POLICY_DENIED`, `GRAND_REPO_DENIED` sau `AGENT_OPT_IN_MISSING`, astfel încât un script poate decide în funcție de cod ([Ieșire JSON](/ro/docs/ai-agents-json-output)).

## Limitele modelului comportamental

Măsurile de protecție sunt comportamentale, nu criptografice. Un agent care rulează cu același utilizator ca fișierul de configurație poate citi și modifica direct fișierul, inclusiv politica lui locală. Pentru o protecție impusă criptografic, folosiți [spațiul de configurații criptat](/ro/docs/config-storage), unde serverul refuză o scriere a cărei condiție `--current` nu este îndeplinită.

## Ce nu izolează Rediacc

Măsurile de protecție apără resursele proprii ale Rediacc, nu serviciile terțe ale căror date de autentificare se află într-un depozit. Un fork copiază discul depozitului părinte, inclusiv fișierele `.env`. Consultați [Secrete, mascare și forkuri](/ro/docs/ai-agents-safety-secrets#what-rediacc-does-not-isolate).

## Pagini conexe

- [Secrete și mascare](/ro/docs/ai-agents-safety-secrets)
- [Jurnal de audit](/ro/docs/ai-agents-safety-audit)
- [Configurarea serverului MCP](/ro/docs/ai-agents-mcp)
- [Modelul de securitate](/ro/docs/security-model)
