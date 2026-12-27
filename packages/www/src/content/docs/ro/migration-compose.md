---
title: "Migrarea fișierelor Compose"
description: "Adaptați un docker-compose.yml pentru un depozit Rediacc: rețea de tip host, nume de servicii și legare automată."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: ro
sourceHash: "c83e1490d45712ec"
---

# Migrarea fișierelor Compose

Fiecare depozit rulează propriul daemon Docker, iar fiecare serviciu al său primește propria adresă. Un fișier compose scris pentru Docker obișnuit are nevoie de câteva ștergeri înainte de a rula cu `renet compose`, comanda agentului Rediacc care pornește serviciile. Nu trebuie adăugat nimic.

`rdc repo import-check` listează modificările de care are nevoie un fișier compose, după regulile pe care le aplică un depozit. Consultați [Verificați mai întâi aplicația](/ro/docs/migration#check-the-app-first).

## Înainte și după

Fișierul tradițional:

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

Fișierul din depozit:

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## Ce se schimbă

1. **Eliminați mapările `ports:`.** Rețeaua de tip host le ignoră. Pentru a expune un serviciu prin HTTP, adăugați eticheta `rediacc.service_port`. Redirecționarea TCP și UDP folosește `rediacc.tcp_ports` și `rediacc.udp_ports`.
2. **Eliminați `network_mode`.** `renet compose` setează rețeaua de tip host pentru toate serviciile.
3. **Păstrați politicile de repornire.** Sunt gestionate automat, iar containerele oprite sunt recuperate de un watchdog.
4. **Conectați-vă după numele serviciului.** Fiecare nume de serviciu se rezolvă la adresa corectă din depozit, de exemplu `postgres` sau `redis`. IP-urile brute în șirurile de conexiune, mai ales cele stocate în baze de date sau în fișiere de configurare, strică izolarea forkurilor. Numele se rezolvă corect în fiecare fork.
5. **Nu schimbați legarea.** Un serviciu poate asculta pe `0.0.0.0` sau `localhost` și ajunge totuși pe propria adresă. Conflictele de porturi între depozite nu pot apărea.

Adresa unui serviciu este disponibilă și ca `{SERVICE}_IP`: numele serviciului cu majuscule, iar cratimele înlocuite cu liniuțe de subliniere. Serviciul `listmonk-app` devine `LISTMONK_APP_IP`. Legarea explicită la această adresă este opțională.

## Setări blocate

`privileged: true`, `pid: host`, `ipc: host` și montările bind ale unor căi de sistem de pe gazdă sunt respinse. Nu setați etichetele pe care le injectează `renet compose`, cum ar fi `rediacc.service_ip`. Etichetele care se setează manual sunt enumerate la [Etichete de rutare](/ro/docs/networking-labels).

## Verificarea rezultatului

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Dacă un serviciu nu se comportă corect, verificați că a fost pornit prin `renet compose` și nu prin `docker compose`.

## Pagini conexe

- [Ghid de migrare](/ro/docs/migration)
- [Rețeaua serviciilor](/ro/docs/services-networking), pentru atribuirea adreselor
- [Rețea](/ro/docs/networking), pentru rute și domenii
- [Regulile Rediacc](/ro/docs/rules-of-rediacc)
