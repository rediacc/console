---
title: "Selitev datotek Compose"
description: "Prilagodite docker-compose.yml za repozitorij Rediacc: gostiteljsko omrežje, imena storitev in samodejno vezavo."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: sl
sourceHash: "c83e1490d45712ec"
---

# Selitev datotek Compose

Vsak repozitorij ima svoj demon Docker, vsaka njegova storitev pa dobi svoj naslov. Iz datoteke compose, napisane za običajni Docker, je treba nekaj stvari izbrisati, preden teče pod `renet compose`, ukazom agenta Rediacc, ki zažene storitve. Dodati ni treba ničesar.

`rdc repo import-check` izpiše spremembe, ki jih datoteka compose potrebuje, preverjene po pravilih, ki jih uporablja repozitorij. Glejte [Najprej preverite aplikacijo](/sl/docs/migration#check-the-app-first).

## Prej in potem

Običajna datoteka:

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

Datoteka v repozitoriju:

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

## Kaj se spremeni

1. **Odstranite preslikave `ports:`.** Gostiteljsko omrežje jih prezre. Če želite storitev izpostaviti prek HTTP, dodajte oznako `rediacc.service_port`. Posredovanje TCP in UDP uporablja `rediacc.tcp_ports` in `rediacc.udp_ports`.
2. **Odstranite `network_mode`.** `renet compose` vsaki storitvi nastavi gostiteljsko omrežje.
3. **Ohranite pravila ponovnega zagona.** Obravnavajo se samodejno, ustavljene vsebnike pa obnovi nadzorni proces.
4. **Povezujte se z imenom storitve.** Vsako ime storitve se znotraj repozitorija razreši v pravi naslov, na primer `postgres` ali `redis`. Surovi naslovi IP v povezovalnih nizih, zlasti tisti, shranjeni v podatkovnih zbirkah ali konfiguracijskih datotekah, pokvarijo izolacijo forkov. Imena se pravilno razrešijo v vsakem forku.
5. **Vezave ne spreminjajte.** Storitev lahko posluša na `0.0.0.0` ali `localhost` in še vedno konča na svojem naslovu. Do sporov glede vrat med repozitoriji ne more priti.

Naslov storitve je na voljo tudi kot `{SERVICE}_IP`: ime storitve z velikimi črkami, vezaji pa zamenjani s podčrtaji. Storitev `listmonk-app` postane `LISTMONK_APP_IP`. Izrecna vezava nanj ni obvezna.

## Blokirane nastavitve

`privileged: true`, `pid: host`, `ipc: host` in priklopi sistemskih poti gostitelja so zavrnjeni. Ne nastavljajte oznak, ki jih vstavi `renet compose`, na primer `rediacc.service_ip`. Oznake, ki jih nastavite ročno, so naštete na strani [Oznake za usmerjanje](/sl/docs/networking-labels).

## Preverite rezultat

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Če se storitev obnaša napačno, se prepričajte, da se je zagnala prek `renet compose` in ne prek `docker compose`.

## Povezane strani

- [Vodnik za selitev](/sl/docs/migration)
- [Omrežje storitev](/sl/docs/services-networking) za dodeljevanje naslovov
- [Omrežje](/sl/docs/networking) za poti in domene
- [Pravila Rediacc](/sl/docs/rules-of-rediacc)
