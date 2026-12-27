---
title: "Migrace souborů Compose"
description: "Upravte docker-compose.yml pro repozitář Rediacc: hostitelská síť, názvy služeb a automatické přiřazení adres."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: cs
sourceHash: "c83e1490d45712ec"
---

# Migrace souborů Compose

Každý repozitář má vlastního démona Dockeru a každá jeho služba dostane vlastní adresu. Ze souboru compose napsaného pro běžný Docker je potřeba před spuštěním přes `renet compose`, příkaz agenta Rediacc, který služby spouští, několik věcí odstranit. Přidávat není potřeba nic.

`rdc repo import-check` vypíše, jaké změny soubor compose potřebuje, podle pravidel, která repozitář uplatňuje. Viz [Nejdřív zkontrolujte aplikaci](/cs/docs/migration#check-the-app-first).

## Před a po

Tradiční soubor:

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

Soubor v repozitáři:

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

## Co se mění

1. **Odstraňte mapování `ports:`.** Hostitelská síť je ignoruje. Chcete-li službu zpřístupnit přes HTTP, přidejte štítek `rediacc.service_port`. Pro přesměrování TCP a UDP slouží `rediacc.tcp_ports` a `rediacc.udp_ports`.
2. **Odstraňte `network_mode`.** `renet compose` nastaví každé službě hostitelskou síť.
3. **Zásady restartu ponechte.** Zpracovávají se automaticky a zastavené kontejnery znovu spouští hlídací proces (watchdog).
4. **Připojujte se podle názvu služby.** Každý název služby se uvnitř repozitáře přeloží na správnou adresu, například `postgres` nebo `redis`. Holé IP adresy v připojovacích řetězcích, hlavně uložené v databázích nebo konfiguračních souborech, narušují izolaci forků. Názvy se v každém forku přeloží správně.
5. **Adresu, na které služba naslouchá, neměňte.** Služba může naslouchat na `0.0.0.0` nebo `localhost`, a přesto skončí na vlastní adrese. Ke kolizím portů mezi repozitáři nemůže dojít.

Adresa služby je dostupná také jako `{SERVICE}_IP`: název služby velkými písmeny, spojovníky nahrazené podtržítky. Ze služby `listmonk-app` vznikne `LISTMONK_APP_IP`. Výslovně na ní naslouchat nemusíte.

## Zablokovaná nastavení

`privileged: true`, `pid: host`, `ipc: host` a připojení hostitelských adresářů (bind mount) do systémových cest jsou odmítnuta. Nenastavujte štítky, které vkládá `renet compose`, například `rediacc.service_ip`. Štítky, které se nastavují ručně, uvádí stránka [Směrovací štítky](/cs/docs/networking-labels).

## Kontrola výsledku

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Pokud se služba chová špatně, ověřte, že byla spuštěna přes `renet compose`, a ne přes `docker compose`.

## Související

- [Průvodce migrací](/cs/docs/migration)
- [Sítě služeb](/cs/docs/services-networking), přidělování adres
- [Síť](/cs/docs/networking), trasy a domény
- [Pravidla Rediacc](/cs/docs/rules-of-rediacc)
