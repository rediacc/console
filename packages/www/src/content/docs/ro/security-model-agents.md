---
title: "Modelul de securitate: agenți și politică"
description: "La ce pot ajunge o autorizație de agent și un URL MCP la distanță, cât durează și cum le limitează politica organizației și a echipei."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.1
language: ro
sourceHash: "08876478c03231ae"
sourceCommit: "19a15edef582dde7a257d523b505dd7850e4657f"
---

# Modelul de securitate: agenți și politică

Un agent AI se conectează la Rediacc printr-un URL MCP la distanță. Această pagină arată la ce poate ajunge acel URL și ce politică îl limitează. Modelul general este descris în [Modelul de securitate](/ro/docs/security-model).

## Agenți și MCP la distanță

![Fluxul MCP la distanță](/img/security-remote-mcp-flow.svg)

O autorizație de agent este deținătorul de chei din spatele unui URL MCP la distanță. Deschide o singură configurație sau numai sistemele și depozitele pe care le numește autorizația. O autorizație care numește sisteme și niciun depozit ajunge la depozitele aflate pe acele sisteme. Nu poartă niciodată cheia organizației. Un agent citește cel mult ceea ce citește persoana căreia îi aparține. Serviciul de comenzi găzduit poate păstra părțile deschise în memoria sa de lucru între apeluri până când autorizația se încheie ([detalii](/ro/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

- **Durată de viață.** Un URL este valabil implicit 7 zile și cel mult 30 de zile, apoi expiră sau este revocat. Un client care deține o autorizație expirată este trimis să se autorizeze din nou.
- **Domeniu.** O autorizație ajunge la o singură configurație dintr-o singură regiune (eu, us sau asia). Un URL prezentat altei regiuni este refuzat, cu numele regiunii corecte, și nu este redirecționat niciodată. Instalările on-premise sunt o singură regiune.
- **Aprobare.** Un agent acționează numai acolo unde atât consimțământul explicit al unei persoane, cât și plafonul de politică permit acest lucru. Unii pași așteaptă aprobarea unei persoane, iar alți pași pot rula fără întrebare.
- **Limite.** Un agent nu poate edita politica, nu poate citi valori secrete și nu își poate lărgi propria autorizație.
- **Raza de impact.** URL-ul singur nu deschide nimic. Datele de autentificare divulgate acționează ca acel utilizator asupra singurei lui configurații până când autorizația expiră sau este revocată. Revocați-o din portalul de cont.

Ieșirea instrumentelor ajunge la furnizorul de modele pe care îl conectează utilizatorul și pe care Rediacc nu îl alege. Vedeți [Siguranța agenților AI](/ro/docs/ai-agents-safety).

### On-premise

Instalările on-premise nu au nicio componentă găzduită pe traseu. Accesul la gazdă înlocuiește granița serviciului găzduit, iar apelurile de instrumente rulează pe serviciul de comenzi al clientului.

## Politica

![Plafonul de politică](/img/security-policy-ceiling.svg)

Un agent acționează numai acolo unde atât consimțământul explicit al persoanei, cât și intersecția dintre politica organizației și cea a echipei permit acest lucru.

Politica este o înregistrare sigilată separată. Serverul nu o poate citi, iar o înregistrare reluată sau înlocuită nu trece verificarea de integritate.

- **Cine o scrie.** Numai un proprietar sau un administrator al organizației scrie politica organizației. Un administrator de echipă, un proprietar sau un administrator scrie politica acelei echipe.
- **Cum.** O scriere cere 2FA, o sesiune cu privilegii ridicate și o aprobare.
- **Cine o citește.** Fiecare membru și fiecare serviciu de comenzi care îl deservește.
- **Blocări.** O setare pe care organizația o blochează este ignorată în politica unei echipe.
- **Fără politică.** O configurație fără înregistrare de politică folosește un comportament implicit după rol: proprietarii și administratorii pot acționa, membrii nu. Prin serviciul de comenzi, chiar și un proprietar sau un administrator modifică o aplicație originală numai cu o cheie de acces pentru acel singur pas. Ea este cerută în consola web, inclusiv pe cardul asistentului, iar `rdc --proxy` afișează un link către pagina de aprobare. Un AI conectat nu modifică niciun original.

## Pagini conexe

- [Modelul de securitate](/ro/docs/security-model)
- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
- [Modelul de securitate: consolă, sisteme și browser](/ro/docs/security-model-console)
