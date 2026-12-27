---
title: "Migrácia súborov Compose"
description: "Prispôsobte docker-compose.yml repozitáru Rediacc: sieť hostiteľa, názvy služieb a automatické naviazanie adries."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: sk
sourceHash: "c83e1490d45712ec"
---

# Migrácia súborov Compose

Každý repozitár má vlastného démona Docker a každá jeho služba dostane vlastnú adresu. Súbor compose napísaný pre bežný Docker treba pred spustením cez `renet compose`, príkaz agenta Rediacc, ktorý spúšťa služby, iba na niekoľkých miestach skrátiť. Nič netreba pridávať.

`rdc repo import-check` vypíše zmeny, ktoré súbor compose potrebuje, podľa pravidiel uplatňovaných repozitárom. Pozrite si časť [Najprv skontrolujte aplikáciu](/sk/docs/migration#check-the-app-first).

## Pred a po

Tradičný súbor:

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

Súbor repozitára:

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

## Čo sa mení

1. **Odstráňte mapovania `ports:`.** Sieť hostiteľa ich ignoruje. Ak chcete službu sprístupniť cez HTTP, pridajte štítok `rediacc.service_port`. Presmerovanie TCP a UDP používa `rediacc.tcp_ports` a `rediacc.udp_ports`.
2. **Odstráňte `network_mode`.** `renet compose` nastaví sieť hostiteľa pre každú službu.
3. **Politiky reštartu ponechajte.** Spracujú sa automaticky a zastavené kontajnery obnoví watchdog.
4. **Pripájajte sa podľa názvu služby.** Každý názov služby sa v repozitári preloží na správnu adresu, napríklad `postgres` alebo `redis`. Holé IP adresy v reťazcoch pripojenia, najmä tie uložené v databázach alebo konfiguračných súboroch, porušujú izoláciu forkov. Názvy sa v každom forku prekladajú správne.
5. **Naviazanie adries neriešte.** Služba môže počúvať na `0.0.0.0` alebo `localhost` a aj tak skončí na vlastnej adrese. Konflikty portov medzi repozitármi nemôžu nastať.

Adresa služby je dostupná aj ako `{SERVICE}_IP`: názov služby veľkými písmenami, so spojovníkmi nahradenými podčiarkovníkmi. Zo služby `listmonk-app` sa stane `LISTMONK_APP_IP`. Výslovne sa na ňu naviazať nemusíte.

## Blokované nastavenia

`privileged: true`, `pid: host`, `ipc: host` a pripojenia systémových ciest hostiteľa (bind mount) sa odmietnu. Nenastavujte štítky, ktoré vkladá `renet compose`, napríklad `rediacc.service_ip`. Štítky, ktoré sa nastavujú ručne, sú uvedené na stránke [Smerovacie štítky](/sk/docs/networking-labels).

## Kontrola výsledku

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Ak sa niektorá služba správa nesprávne, overte, že sa spustila cez `renet compose`, nie cez `docker compose`.

## Súvisiace

- [Návod na migráciu](/sk/docs/migration)
- [Sieť služieb](/sk/docs/services-networking), priraďovanie adries
- [Sieť](/sk/docs/networking), trasy a domény
- [Pravidlá Rediacc](/sk/docs/rules-of-rediacc)
