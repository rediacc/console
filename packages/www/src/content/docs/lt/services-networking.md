---
title: "Paslaugų tinklas"
description: "Kaip paslaugos gauna savo IP adresus, kaip konteineriai pasiekia vienas kitą pagal pavadinimą ir kaip veikia paleidimo iš naujo politikos."
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: lt
sourceHash: "3cc17f5ccb1ce400"
---

# Paslaugų tinklas

Kiekviena saugykla gauna savo privačių adresų rėžį, o kiekviena paslauga jame gauna savo adresą. Skirtingų saugyklų paslaugos gali be konfliktų naudoti tuos pačius prievadus ir negali pasiekti viena kitos. Apie tai, kaip paslaugos pateikiamos per atvirkštinį tarpinį serverį, skaitykite puslapyje [Tinklas](/lt/docs/networking).

## Paslaugų žemėlapis

`.rediacc.json` saugyklos šakniniame aplanke kiekvienam paslaugos pavadinimui priskiria **lizdą**, o kiekvienas lizdas yra vienas adresas saugyklos rėžyje:

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

Šio failo nereikia rašyti rankomis. `rdc repo up` kiekviename kataloge, turinčiame Rediaccfile, ieško compose failo (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml` arba `compose.yaml`), naujoms paslaugoms priskiria kitą laisvą lizdą ir įrašo rezultatą.

Vienoje saugykloje telpa iki 61 paslaugos (lizdai nuo 0 iki 60). Lizdas išlaiko savo adresą visą saugyklos gyvavimo laiką, todėl po diegimo lizdų priskyrimų nekeiskite.

Kiekvienas adresas eksportuojamas į Rediaccfile kaip `{SERVICE}_IP`, pavadinimą rašant didžiosiomis raidėmis, o brūkšnelius pakeičiant pabraukimo ženklais: `listmonk-app` tampa `LISTMONK_APP_IP`.

## Paslaugų naudojimas compose faile

`renet compose`, komanda, kuria Rediaccfile paleidžia paslaugas, kiekvienai paslaugai nustato pagrindinio kompiuterio tinklą. Nepridėkite `network_mode: host` rankiniu būdu. Paslauga gali klausytis `0.0.0.0` arba `localhost` ir vis tiek veikia savo adresu. Norėdami prisijungti prie kitos paslaugos, naudokite jos **paslaugos pavadinimą**, kuris išsprendžiamas į teisingą adresą, taip pat ir atšakose.

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

Nerašykite `${POSTGRES_IP}` į prisijungimo eilutes, saugomas duomenų bazėse ar konfigūracijos failuose. Taip įrašomas grynas IP, sugadinama atšakų izoliacija, ir tikrinimas baigiasi klaida.

Atšakos gauna maršrutus pirminės saugyklos subdomene, `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`. Nuosavi domenai atšakoms netaikomi.

## Paleidimo iš naujo politikos

`restart: always`, `unless-stopped` ir `on-failure` compose faile palikti saugu. Rediacc veikiančiuose konteineriuose jas pakeičia į `restart: no`, todėl paties Docker paleidimas iš naujo darant kontrolinį tašką ar iš jo atkuriant negali paleisti konteinerio iš pasenusios būsenos. Pradinė reikšmė saugoma `.rediacc.json` lauke `services.<name>.restart_policy`, o įrenginio lygmens sargas (watchdog) pagal ją iš naujo paleidžia sustojusius konteinerius.

- Po sustojimo sargas palaukia 30 sekundžių, kad netrukdytų operatoriui, ką tik paleidusiam `docker stop`.
- `on-failure` paleidžia iš naujo tik po nenulinio išėjimo kodo. Švarus sustabdymas (išėjimo kodas 0) nėra klaida, ir konteineris lieka sustabdytas.
- Konteineriai, tyčia sustabdyti šaltajai atsarginei kopijai, po to paleidžiami iš naujo, kad ir kokia būtų jų politika.
- `docker inspect` visada rodo `no`. Tikrasis ketinimas yra `.rediacc.json` išsaugota politika.
- Pasenusi išsaugota politika ištaisoma dar kartą paleidus `rdc repo up`, kuri konteinerį sukuria iš naujo.

## Tilto (bridge) tinklas išjungtas

Saugyklos Docker demonas neturi tilto tinklo. Paprasta `docker run <image>` saugyklos apvalkale pasileidžia, bet konteineris neturi DNS ir išeinančios prieigos, nes kitaip apeitų saugyklų izoliaciją. Paslaugoms naudokite `renet compose`. Vienkartiniam derinimui pridėkite `--network host`:

```bash
docker run --rm --network host -it ubuntu bash
```

## Susiję puslapiai

- [Paslaugos](/lt/docs/services)
- [Tinklas](/lt/docs/networking)
- [Atsarginės kopijos ir atkūrimas](/lt/docs/backup-restore)
