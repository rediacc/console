---
title: "Compose-failide migreerimine"
description: "Kohanda docker-compose.yml Rediacci hoidlale: hostivõrk, teenuste nimed ja automaatne sidumine."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: et
sourceHash: "b0b74e40330a4376"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Compose-failide migreerimine

Iga hoidla käitab oma Dockeri deemonit ja iga selle teenus saab oma aadressi. Tavalise Dockeri jaoks kirjutatud compose-fail vajab mõnda kustutust, enne kui see töötab käsuga `renet compose`, Rediacci agendi käsuga, mis käivitab teenused. Midagi lisada pole vaja.

`rdc repo import-check` loetleb muudatused, mida compose-fail vajab, kontrollituna hoidla rakendatavate reeglite järgi. Vaata [Kontrolli kõigepealt rakendust](/et/docs/migration#check-the-app-first).

## Enne ja pärast

Traditsiooniline fail:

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

Hoidla fail:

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

## Mis muutub

1. **Eemalda `ports:` vastendused.** Hostivõrk ignoreerib neid. Teenuse HTTP kaudu avamiseks lisa silt `rediacc.service_port`. TCP ja UDP edastus kasutavad silte `rediacc.tcp_ports` ja `rediacc.udp_ports`.
2. **Eemalda `network_mode`.** `renet compose` seab igale teenusele hostivõrgu.
3. **Hoia taaskäivituspoliitikad.** Neid käsitletakse automaatselt ja peatatud konteinerid taastab valvur.
4. **Ühendu teenuse nime järgi.** Iga teenuse nimi lahendub hoidla sees õigele aadressile, näiteks `postgres` või `redis`. Toored IP-d ühendusstringides, eriti andmebaasidesse või konfiguratsioonifailidesse salvestatud, rikuvad hargnemise eraldatuse. Nimed lahenduvad igas hargnemises õigesti.
5. **Jäta sidumine rahule.** Teenus võib kuulata aadressil `0.0.0.0` või `localhost` ja jõuab ikkagi oma aadressile. Hoidlatevahelisi pordikonflikte ei saa tekkida.

Teenuse aadress on saadaval ka kujul `{SERVICE}_IP`: teenuse nimi suurtähtedega, sidekriipsud alakriipsudeks asendatud. Teenusest `listmonk-app` saab `LISTMONK_APP_IP`. Selgesõnaline sidumine sellega on valikuline.

## Blokeeritud seaded

`privileged: true`, `pid: host`, `ipc: host` ja hosti bind-haakimised süsteemiteedele lükatakse tagasi. Ära sea muid `rediacc.*` silte peale ülaltoodud portsiltide, sest ülejäänud süstitakse automaatselt.

## Tulemuse kontrollimine

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Kui teenus käitub valesti, kinnita, et see käivitati käsuga `renet compose`, mitte `docker compose`.

## Seotud

- [Migratsioonijuhend](/et/docs/migration)
- [Teenused](/et/docs/services-networking) aadresside määramise kohta
- [Võrgundus](/et/docs/networking) marsruutide ja domeenide kohta
- [Rediacci reeglid](/et/docs/rules-of-rediacc)
