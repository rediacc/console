---
title: "Regulile Rediacc"
description: "Convențiile pe care o aplicație trebuie să le respecte pentru a rula într-un depozit Rediacc: Rediaccfile, compose, implementare și greșeli frecvente."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: ro
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Regulile Rediacc

Fiecare depozit rulează într-un mediu izolat, cu propriul daemon Docker, un volum criptat și un interval de adrese dedicat. O aplicație care respectă regulile de pe această pagină funcționează acolo fără modificări. Rețeaua, stocarea, migrarea live și securitatea au paginile lor.

## Rediaccfile

- Fiecare depozit are nevoie de un `Rediaccfile`, un script bash cu funcții pentru ciclul de viață.
- `up()` pornește serviciile, iar `down()` le oprește. `info()` este opțională și raportează starea.
- Fișierul este încărcat cu source, deci poate folosi atât variabile de shell, cât și variabile de mediu.

| Variabilă | Descriere |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Rădăcina depozitului montat |
| `REDIACC_NETWORK_ID` | Identificatorul mediului izolat al depozitului |
| `REDIACC_REPOSITORY` | GUID-ul depozitului |
| `{SVCNAME}_IP` | Adresa unui serviciu, cu numele serviciului scris cu majuscule |

Exemplu minimal:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Folosiți `renet compose`, niciodată `docker compose`.** Este comanda agentului Rediacc de pe sistem și aplică izolarea rețelei, rețeaua gazdei, adrese pentru fiecare serviciu și etichetele serviciilor.
- **Nu setați `network_mode`.** Rețeaua gazdei este impusă fiecărui serviciu.
- **Nu setați etichetele pe care le injectează `renet compose`**, cum ar fi `rediacc.service_ip`. Etichetele care se setează manual sunt enumerate la [Etichete de rutare](/ro/docs/networking-labels).
- **Maparile `ports:` sunt ignorate.** Adăugați `rediacc.service_port` pentru o rută HTTP (un serviciu fără ea nu primește niciuna) și `rediacc.tcp_ports` sau `rediacc.udp_ports` pentru a redirecționa alte porturi.
- **Nu porniți servicii cu un simplu `docker run`.** Un astfel de container este șters când sistemul repornește sau când depozitul este oprit, împreună cu tot ce a scris în afara unui volum Docker. Serviciile Compose pe care le pornește `up()` sunt create din nou la următoarea pornire.
- **Politicile de repornire sunt sigure.** Sunt gestionate automat, iar containerele oprite sunt recuperate.
- **Setările periculoase sunt respinse.** `privileged: true`, `pid: host`, `ipc: host` și montările bind din gazdă către căi de sistem eșuează, atât în compose, cât și prin API-ul Docker.

În fiecare container, `SERVICE_IP` conține adresa lui, iar `REDIACC_NETWORK_ID` identificatorul mediului depozitului.

## Implementare

| Comandă | Efect |
|---------|--------|
| `rdc repo up` | Montează volumul când este nevoie, apoi rulează `up()` |
| `rdc repo down` | Rulează `down()`; `--unmount` oprește și Docker-ul aplicației și blochează volumul |
| `rdc repo fork` | Creează o copie izolată, cu propriul GUID și mediu, gata în câteva secunde la orice dimensiune, deoarece împarte datele neschimbate cu originalul |
| `rdc repo promote <fork>` | Înlocuiește datele originalului cu cele ale forkului, păstrându-i identitatea; datele vechi rămân ca fork de backup, iar `promote` pe acesta revine la ele |

După o implementare, `repo up` și `repo fork --up` afișează tiparul URL-ului pentru fiecare serviciu etichetat cu `rediacc.service_port`. Rutele devin active după câteva secunde. Un avertisment „Proxy is not running” în mediile de dezvoltare este informativ.

Promovarea unui fork testat este calea sigură de actualizare: creați un fork, actualizați forkul, verificați, apoi promovați.

## Greșeli frecvente

| Greșeală | Ce folosiți în schimb |
|---------|---------|
| `docker compose` în Rediaccfile | `renet compose` |
| `privileged: true` | Nu este necesar. Un serviciu cere capabilități individuale printr-o [etichetă sau prin `cap_add`](/ro/docs/services-privileges#capability-labels) |
| IP-uri directe în configurația salvată | Numele serviciilor, care se rezolvă corect în orice fork |
| `rdc term connect -c` pentru a ocoli o comandă care eșuează | Raportați eșecul cu `rdc feedback report` |
| Resturi după o ștergere în modul vechi | `rdc machine prune <machine>` |

## Pagini conexe

- [Reguli de rețea](/ro/docs/rules-of-rediacc-networking) pentru adrese, rute și stocare
- [Reguli pentru migrarea live](/ro/docs/rules-of-rediacc-criu) pentru puncte de control și restaurare
- [Reguli de securitate](/ro/docs/rules-of-rediacc-security) pentru criptare, sandbox și politicile gazdei
- [Servicii](/ro/docs/services)
- [Ghid de migrare](/ro/docs/migration)
