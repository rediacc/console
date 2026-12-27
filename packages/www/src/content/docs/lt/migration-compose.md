---
title: "Compose failų perkėlimas"
description: "Pritaikykite docker-compose.yml Rediacc saugyklai: pagrindinio kompiuterio tinklas, paslaugų pavadinimai ir automatinis susiejimas."
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: lt
sourceHash: "c83e1490d45712ec"
---

# Compose failų perkėlimas

Kiekviena saugykla turi savo Docker demoną, o kiekviena jos paslauga gauna savo adresą. Įprastam Docker parašytame compose faile reikia kai ką ištrinti, kad jis veiktų su `renet compose`, paslaugas paleidžiančia Rediacc agento komanda. Nieko pridėti nereikia.

`rdc repo import-check` išvardija, kokių pakeitimų reikia compose failui, tikrindama jį pagal saugyklai taikomas taisykles. Žr. [Pirmiausia patikrinkite programą](/lt/docs/migration#check-the-app-first).

## Prieš ir po

Įprastas failas:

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

Saugyklos failas:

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

## Kas keičiasi

1. **Pašalinkite `ports:` susiejimus.** Pagrindinio kompiuterio tinklas jų nepaiso. Norėdami paslaugą pasiekti per HTTP, pridėkite žymą `rediacc.service_port`. TCP ir UDP persiuntimui naudojamos `rediacc.tcp_ports` ir `rediacc.udp_ports`.
2. **Pašalinkite `network_mode`.** `renet compose` kiekvienai paslaugai nustato pagrindinio kompiuterio tinklą.
3. **Palikite paleidimo iš naujo politikas.** Jos tvarkomos automatiškai, o sustojusius konteinerius atkuria stebėjimo procesas.
4. **Junkitės pagal paslaugos pavadinimą.** Kiekvienas paslaugos pavadinimas saugykloje nurodo teisingą adresą, pavyzdžiui, `postgres` ar `redis`. Tiesioginiai IP adresai prisijungimo eilutėse, ypač įrašyti duomenų bazėse ar konfigūracijos failuose, pažeidžia atšakų izoliaciją. Pavadinimai teisingai veikia kiekvienoje atšakoje.
5. **Susiejimo nekeiskite.** Paslauga gali klausytis `0.0.0.0` ar `localhost` ir vis tiek gaus savo adresą. Prievadų konfliktų tarp saugyklų kilti negali.

Paslaugos adresas taip pat pasiekiamas kaip `{SERVICE}_IP`: paslaugos pavadinimas didžiosiomis raidėmis, o brūkšneliai pakeisti pabraukimo ženklais. Paslauga `listmonk-app` tampa `LISTMONK_APP_IP`. Aiškiai susieti su juo neprivaloma.

## Draudžiami nustatymai

`privileged: true`, `pid: host`, `ipc: host` ir pagrindinio kompiuterio sistemos kelių prijungimas (bind mount) atmetami. Nenustatykite žymų, kurias įterpia `renet compose`, pavyzdžiui, `rediacc.service_ip`. Rankiniu būdu nustatomos žymos išvardytos puslapyje [Maršrutizavimo žymos](/lt/docs/networking-labels).

## Rezultato patikra

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

Jei paslauga veikia netinkamai, patikrinkite, ar ji paleista per `renet compose`, o ne `docker compose`.

## Susiję puslapiai

- [Perkėlimo vadovas](/lt/docs/migration)
- [Paslaugų tinklas](/lt/docs/services-networking): adresų priskyrimas
- [Tinklas](/lt/docs/networking): maršrutai ir domenai
- [Rediacc taisyklės](/lt/docs/rules-of-rediacc)
