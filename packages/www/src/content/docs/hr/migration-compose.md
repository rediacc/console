---
title: "Prilagodba Compose datoteka"
description: "Prilagodite docker-compose.yml za Rediacc repozitorij: umrežavanje hosta, nazivi usluga i automatsko vezivanje."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: hr
sourceHash: "c83e1490d45712ec"
---

# Prilagodba Compose datoteka

Svaki repozitorij pokreće vlastiti Docker daemon, a svaka njegova usluga dobiva vlastitu adresu. Iz Compose datoteke napisane za obični Docker treba izbrisati nekoliko stavki da bi radila uz `renet compose`, naredbu Rediacc agenta koja pokreće usluge. Ništa ne treba dodavati.

`rdc repo import-check` navodi promjene potrebne u Compose datoteci prema pravilima koja repozitorij primjenjuje. Pogledajte [Najprije provjerite aplikaciju](/hr/docs/migration#check-the-app-first).

## Prije i poslije

Uobičajena datoteka:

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

Datoteka za repozitorij:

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

## Što se mijenja

1. **Uklonite mapiranja `ports:`.** Umrežavanje hosta ih zanemaruje. Kako biste uslugu izložili preko HTTP-a, dodajte oznaku `rediacc.service_port`. Za prosljeđivanje TCP-a i UDP-a koriste se `rediacc.tcp_ports` i `rediacc.udp_ports`.
2. **Uklonite `network_mode`.** `renet compose` postavlja umrežavanje hosta na svakoj usluzi.
3. **Zadržite pravila ponovnog pokretanja.** Njima se upravlja automatski, a zaustavljene spremnike ponovno pokreće nadzorni proces.
4. **Povezujte se po nazivu usluge.** Svaki naziv usluge unutar repozitorija razrješava se u ispravnu adresu, primjerice `postgres` ili `redis`. Izravne IP adrese u nizovima za povezivanje, osobito one pohranjene u bazama podataka ili konfiguracijskim datotekama, narušavaju izolaciju forkova. Nazivi se ispravno razrješavaju u svakom forku.
5. **Vezivanje ne dirajte.** Usluga može slušati na `0.0.0.0` ili `localhost` i svejedno dobiva vlastitu adresu. Sukobi portova između repozitorija ne mogu nastati.

Adresa usluge dostupna je i kao `{SERVICE}_IP`: naziv usluge velikim slovima, s crticama zamijenjenima podvlakama. Usluga `listmonk-app` postaje `LISTMONK_APP_IP`. Izričito vezivanje na tu adresu nije obavezno.

## Zabranjene postavke

`privileged: true`, `pid: host`, `ipc: host` i povezivanje direktorija domaćina na sistemske putanje odbijaju se. Ne postavljajte oznake koje ubacuje `renet compose`, primjerice `rediacc.service_ip`. Oznake koje se postavljaju ručno navedene su na stranici [Oznake za usmjeravanje](/hr/docs/networking-labels).

## Provjerite rezultat

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Ako se usluga ne ponaša kako treba, provjerite je li pokrenuta pomoću `renet compose`, a ne `docker compose`.

## Povezano

- [Vodič za migraciju](/hr/docs/migration)
- [Umrežavanje usluga](/hr/docs/services-networking) za dodjelu adresa
- [Umrežavanje](/hr/docs/networking) za rute i domene
- [Pravila za Rediacc](/hr/docs/rules-of-rediacc)
