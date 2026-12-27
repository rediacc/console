---
title: "Compose-bestanden migreren"
description: "Pas een docker-compose.yml aan voor een Rediacc-repository: hostnetwerk, dienstnamen en automatische binding."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: nl
sourceHash: "c83e1490d45712ec"
---

# Compose-bestanden migreren

Elke repository draait een eigen Docker-daemon, en elk van de diensten krijgt een eigen adres. Uit een compose-bestand dat voor gewone Docker is geschreven, hoeft u alleen een paar regels te verwijderen voordat het onder `renet compose` draait, de opdracht van de Rediacc-agent die de diensten start. Er hoeft niets te worden toegevoegd.

`rdc repo import-check` somt de wijzigingen op die een compose-bestand nodig heeft, gecontroleerd aan de hand van de regels die een repository toepast. Zie [Controleer eerst de app](/nl/docs/migration#check-the-app-first).

## Voor en na

Traditioneel bestand:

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

Bestand in de repository:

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

## Wat er verandert

1. **Verwijder de `ports:`-toewijzingen.** Het hostnetwerk negeert ze. Voeg het label `rediacc.service_port` toe om een dienst via HTTP beschikbaar te maken. Doorsturen van TCP en UDP gebruikt `rediacc.tcp_ports` en `rediacc.udp_ports`.
2. **Verwijder `network_mode`.** `renet compose` stelt voor elke dienst het hostnetwerk in.
3. **Behoud het herstartbeleid.** Dat wordt automatisch afgehandeld, en gestopte containers worden door een watchdog hersteld.
4. **Maak verbinding via de dienstnaam.** Elke dienstnaam verwijst binnen de repository naar het juiste adres, bijvoorbeeld `postgres` of `redis`. Kale IP-adressen in verbindingsreeksen, vooral als ze in databases of configuratiebestanden zijn opgeslagen, doorbreken de isolatie van forks. Namen verwijzen in elke fork naar het juiste adres.
5. **Laat de binding met rust.** Een dienst kan op `0.0.0.0` of `localhost` luisteren en komt toch op zijn eigen adres terecht. Poortconflicten tussen repository's kunnen niet voorkomen.

Het adres van een dienst is ook beschikbaar als `{SERVICE}_IP`: de dienstnaam in hoofdletters, met koppeltekens vervangen door underscores. De dienst `listmonk-app` wordt `LISTMONK_APP_IP`. Er expliciet aan binden is optioneel.

## Geblokkeerde instellingen

`privileged: true`, `pid: host`, `ipc: host` en host-bind-mounts naar systeempaden worden geweigerd. Stel de labels die `renet compose` toevoegt niet zelf in, zoals `rediacc.service_ip`. De labels die u handmatig instelt, staan bij [Routeringslabels](/nl/docs/networking-labels).

## Het resultaat controleren

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Als een dienst zich niet goed gedraagt, controleer dan of hij via `renet compose` is gestart en niet via `docker compose`.

## Gerelateerd

- [Migratiegids](/nl/docs/migration)
- [Netwerk van diensten](/nl/docs/services-networking) voor het toewijzen van adressen
- [Netwerken](/nl/docs/networking) voor routes en domeinen
- [Regels van Rediacc](/nl/docs/rules-of-rediacc)
