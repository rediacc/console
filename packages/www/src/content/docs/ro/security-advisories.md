---
title: Avize de securitate
description: Cum ajung avizele de securitate la o echipă, cum se verifică expunerea, cine aprobă o remediere și cum controlați ce primiți.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 15
language: ro
sourceHash: "07c071a3bfbb96a4"
---

# Avize de securitate

Rediacc urmărește sursele publice de vulnerabilități, selectează intrările care contează și le livrează fiecărei echipe sub forma unui caz. Un caz consemnează dacă containerele echipei sunt afectate, cine se ocupă de el și ce remediere a fost aleasă și aprobată.

## Surse și fluxul de avize

- **Înregistrările din surse** provin din baza de date OSV și din lista CISA Known Exploited Vulnerabilities. O sursă care nu poate fi accesată este afișată ca nepreluată de la un anumit moment, niciodată ca fără probleme.
- **Avizele redactate** sunt intrările publicate de Rediacc: componentele și versiunile afectate, un test de expunere, un prompt de remediere, o gravitate și un indicator de exploatare cunoscută. Ele ajung ca un flux semnat, iar semnătura fiecărei intrări este verificată înainte de utilizare.

Instalările izolate de rețea importă un fișier de flux cu `rdc advisory import <file>`.

## Preferințe

Cardul **Security advisories** din setări stabilește o gravitate minimă, componentele de ignorat și dacă doriți să primiți difuzările. O difuzare ajunge la toate echipele, deoarece nu se știe cine este afectat până la verificare. Implicit ajunge la proprietar și la administratorii de echipă, iar fiecare utilizator se poate retrage. Echipele cu etichete de stivă primesc și avizele care li se potrivesc ([Operațiuni agentice](/ro/docs/agentic-operations#stack-labels)).

## Panoul de cazuri

`/account/advisories` listează cazurile unei echipe cu gravitatea, starea, depozitele afectate și verdictele, cine a preluat cazul, chatul comun și întrebările în așteptare.

| Acțiune | Efect |
|---|---|
| **Verificare acum** | Rulează verificarea expunerii |
| **Remediere cu AI** | Clicul de consimțământ care pornește modelul la furnizorul propriu al membrului |
| **Preluare** | Marchează membrul ca lucrând la caz; ceilalți văd cine l-a preluat și se alătură chatului |
| **Omitere**, **Amânare** | Închide cazul cu un motiv sau îl ascunde pentru 1, 7 sau 30 de zile |

## Verificarea expunerii

`rdc advisory check <advisory-id> [<repo-ref>...]` rulează testul avizului asupra containerelor, fără a apela un model, și dă fiecărui container un verdict: expus, vulnerabil dar inaccesibil, neafectat sau necunoscut (niciodată considerat sigur). Consultați [Avize de securitate: verificări și remedieri](/ro/docs/security-advisories-fixes#exposure-check).

## Strategii de remediere

[Strategiile](/ro/docs/security-advisories-fixes#strategies) sunt definite, fiecare cu pierderea de date precizată. Cardul de întrebări care le oferă este planificat și încă neintegrat.

## Aprobări

În prezent, asistentul lucrează în chatul cazului ca în orice alt chat: întreabă înaintea unor pași, iar alți pași pot rula fără întrebare ([Chatul asistentului](/ro/docs/ai-console#assistant-chat)). Planificat și încă neintegrat: un administrator de echipă răspunde la întrebările despre strategie, domeniul aprobării și fiecare alegere cu pierdere de date, iar primul răspuns are câștig de cauză și este salvat cu numele celui care a răspuns.

După integrare, o aprobare va acoperi un singur pas, fiecare pas fără pierderi de date al strategiei alese pe un depozit, aceeași strategie pe toate depozitele afectate sau o permisiune permanentă pentru pașii siguri ai avizului pe depozite numite. O aprobare este legată de plan, deci un plan diferit are nevoie de propria aprobare, și expiră după 24 de ore. Un pas care poate pierde date nu este niciodată aprobat în avans: cere aprobare când rulează și nicio permisiune nu îl acoperă.

### Aprobarea dintr-o alertă

1. Deschideți alerta, care duce la `/account/approve/` împreună cu cererea.
2. Citiți planul, afișat înainte de a vi se cere ceva.
3. Aprobați cu o cheie de acces (passkey) legată de acea cerere. Fără o cheie de acces, se folosesc sesiunea conectată și o reautentificare.

Aceeași pagină aprobă comenzile trimise din CLI, cu un cod de verificare. Aprobați numai când acesta corespunde codului afișat acolo unde a rulat comanda. O cerere expirată nu poate fi aprobată.

## Redactarea avizelor (root)

`/account/admin/advisories` este pagina de redactare a instalării root. Listează înregistrările din surse, editează avizele redactate, le previzualizează față de date de test și le publică sau le retrage. **Ciornă cu AI** consumă credite Rediacc. Un indicator de difuzare deschide un caz pentru fiecare echipă.

## Pagini conexe

- [Avize de securitate: verificări și remedieri](/ro/docs/security-advisories-fixes)
- [Operațiuni agentice](/ro/docs/agentic-operations)
- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
