---
title: Arhitectură
description: "Ce oferă Rediacc fiecărui depozit: CLI-ul și agentul de pe server, un daemon Docker izolat și criptare proprie pentru fiecare depozit și unde se află configurația"
category: Concepts
tags:
  - repositories
  - containers
subcategory: architecture
order: 0
language: ro
sourceHash: "0044f3aacab2aaa9"
---

# Arhitectură

Rediacc are două părți care comunică prin SSH: CLI-ul `rdc` de pe stația de lucru a operatorului și agentul Rediacc de pe fiecare server. Această pagină descrie cum își împart munca, ce izolare primește fiecare depozit și unde se află configurația.

## Ansamblul complet

Traficul vine din internet printr-un reverse proxy și ajunge în depozitele de pe un server. Fiecare depozit este o unitate izolată:

- **Propriul daemon Docker.** Containerele, imaginile, rețelele și volumele aparțin unui singur depozit.
- **Propriul interval de rețea privat.** Fiecare serviciu primește o adresă proprie, iar containerele din depozite diferite nu se pot accesa între ele.
- **Propria cheie de criptare.** Depozitul este criptat în repaus, iar cheia este păstrată în configurația clientului.

Reverse proxy-ul (Traefik) descoperă containerele care rulează în toate depozitele și direcționează traficul public către ele, fără configurare manuală a proxy-ului. Consultați [Rețea](/ro/docs/networking).

## Două instrumente

- **rdc** rulează pe macOS, Linux sau Windows. Citește configurația locală, se conectează la servere prin SSH și comandă agentul Rediacc.
- **Agentul Rediacc** rulează pe server cu privilegii root. Gestionează depozitele criptate, daemonii Docker ai acestora, orchestrarea serviciilor și reverse proxy-ul. `rdc` îl instalează și îl ține actualizat.

Fiecare comandă `rdc` își face treaba prin SSH, deci nu este nevoie să vă conectați manual prin SSH. Pentru o regulă simplă despre cele două părți, consultați [CLI și agentul de pe server](/ro/docs/cli-and-server-agent). Pentru un cluster de test local, consultați [Mașini virtuale experimentale](/ro/docs/experimental-vms).

## Utilizatorul rediacc

`rdc machine setup` creează un utilizator de sistem `rediacc`, căruia îi aparțin fișierele depozitelor și care rulează funcțiile Rediaccfile. Nimeni nu se conectează cu el. `rdc` se conectează cu utilizatorul SSH configurat (de exemplu `deploy`), iar lucrul în depozite rulează ca `rediacc`.

1. Utilizatorul SSH are nevoie de privilegii `sudo`.
2. Toate datele depozitelor aparțin utilizatorului `rediacc`, indiferent de utilizatorul SSH care le gestionează.
3. `up()` și `down()` dintr-un Rediaccfile rulează ca `rediacc`.

## Izolarea Docker

Când pornește, un depozit primește un daemon Docker dedicat:

- Containerele din depozite diferite nu se pot vedea între ele.
- Fiecare depozit are propriul cache de imagini, propriile rețele și volume.
- Daemonul Docker al gazdei, dacă există, rămâne separat.

Funcțiile Rediaccfile și shell-urile de depozit ajung automat la daemonul corect, cu `DOCKER_HOST` deja setat. Datele daemonului se află în depozitul criptat, deci sunt izolate de gazdă și de celelalte depozite.

Un agent AI care intră într-un depozit cu `rdc term connect <repo>` primește aceeași izolare: o sesiune `rediacc` fără privilegii, limitată la acel depozit și la daemonul său. Fiecare sarcină începe cu propriul fork, astfel încât agentul nu atinge niciodată un depozit grand (de producție). Consultați [Siguranța agenților AI și măsuri de protecție](/ro/docs/ai-agents-safety).

## Structura configurației

Toată starea CLI-ului se află într-un singur fișier JSON din `~/.config/rediacc/`, de exemplu `rediacc.json`. Configurația implicită este creată la prima utilizare, iar `rdc config init <name>` creează una cu nume. Conexiunea SSH directă nu are nevoie de niciun serviciu extern. [Sincronizarea criptată a configurației](/ro/docs/config-storage), opțională, stochează același fișier pentru fiecare echipă. Secțiunile lui și editarea în siguranță sunt descrise în [Structura configurației](/ro/docs/architecture-config).

## Mai multe detalii

- [Stocare și criptare](/ro/docs/architecture-storage), depozite criptate, backend-uri de stocare și depozite Kubernetes
- [Structura configurației](/ro/docs/architecture-config), fișierul de configurație și cum se editează

## Pagini conexe

- [CLI și agentul de pe server](/ro/docs/cli-and-server-agent)
- [Referința serverului](/ro/docs/server-reference)
- [Modelul de securitate](/ro/docs/security-model)
