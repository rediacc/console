---
title: "Hubin konfigurointi"
description: "Konfiguroi Hub-ympäristöt labeleilla: reitit, konttien mallipohjat, käyttäjäkohtainen Docker, rajat, koukut, tarkistuspisteet ja kertakäyttötila."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: fi
sourceHash: "9f048aa92252b14f"
---

# Hubin konfigurointi

Kaikki Hubin toiminta asetetaan Hub-palvelun labeleilla. Salaisuudet kuuluvat tiedostoon `hub/.env`, eivät koskaan labeleihin. Asennuksesta kerrotaan sivulla [Hub](/fi/docs/hub).

## Reitit

`rediacc.hub.route.<prefix>=<port>` ohjaa osoitteen `<prefix>.<domain>` käyttäjän kontin porttiin.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Jokainen etuliite tarvitsee myös Traefik-reitittimen, joka osoittaa Hubin porttiin.

## Kontin mallipohja

| Label | Merkitys | Oletus |
|---|---|---|
| `rediacc.hub.image` | Kontin levykuva | `--container-image`-valitsin |
| `rediacc.hub.command` | Käynnistyskomento, `bash -c` -yhteensopiva | ei mitään |
| `rediacc.hub.user` | Kontin käyttäjä, suositus muu kuin root | `vscode` |
| `rediacc.hub.workspace` | Työtilan liitoskohta | `/workspace` |
| `rediacc.hub.shm_size` | Jaettu muisti tavuina | 1 Gt |
| `rediacc.hub.docker` | `per-user` antaa jokaiselle käyttäjälle oman Docker-daemonin | ei mitään |

Komennossa voi käyttää merkintää `__SERVICE_IP__` (tai `${SERVICE_IP}`) kontin omalle osoitteelle. `__`-muoto estää sen, että compose laajentaa muuttujan liian aikaisin.

## Käyttäjäkohtainen Docker

Asetuksella `rediacc.hub.docker=per-user` jokainen käyttäjä saa oman `dockerd`-prosessin, joka on käytettävissä tiedostona `/var/run/docker.sock` hänen kontissaan. Käyttäjät ajavat `docker build`- ja `docker run` -komentoja ilman etuoikeutettuja kontteja tai Docker-in-Dockeria eivätkä näe muiden käyttäjien kontteja tai levykuvia. Datahakemisto säilyy istuntojen välillä, joten välimuistissa olevat levykuvat säilyvät, vaikka joutilaasta kontista otetaan tarkistuspiste.

## Rajat

| Label | Esimerkki | Koskee |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 ydintä) | Konttia ja käyttäjän daemonia |
| `rediacc.hub.limits.memory` | `8G` | Konttia ja käyttäjän daemonia |

## Useita mallipohjia

Käyttäjä valitsee mallipohjan kirjautuessaan osoitteella `https://code.example.com/_hub/login?template=python`. Mallipohjan vaihtaminen myöhemmässä kirjautumisessa rakentaa kontin uudelleen. Mallipohjat määritellään labeleilla `rediacc.hub.templates.<name>.<field>`, joissa kentät ovat `image`, `command` ja `user`. `rediacc.hub.template` nimeää oletusmallipohjan.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Yksitasoiset labelit `rediacc.hub.image` ja `rediacc.hub.command` määrittelevät implisiittisen oletusmallipohjan.

## Elinkaarikoukut

Koukut ajetaan kontissa kontin käyttäjänä.

| Label | Ajetaan |
|---|---|
| `rediacc.hub.hook.on_create` | Kun kontti on luotu ensimmäisen kerran |
| `rediacc.hub.hook.checkpoint.pre_dump` | Ennen tarkistuspistettä: pysäyttää prosessit, joista ei voi ottaa tarkistuspistettä (X-palvelin, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Palautuksen jälkeen: käynnistää ne uudelleen |

## Tarkistuspiste ja joutilasaikakatkaisu

Käynnistä Hub valitsimella `--checkpoint` ja nollasta poikkeavalla `--idle-timeout`-arvolla. Joutilaista konteista otetaan silloin tarkistuspiste ja käyttäjän daemon pysäytetään. Seuraava kirjautuminen palauttaa avoimet tiedostot, prosessit ja pääteistunnot sekunneissa. Kun käyttäjän tarkistuspiste epäonnistuu kolme kertaa peräkkäin, Hub vain pysäyttää kyseisen käyttäjän kontin ja luo sen uudelleen. `--idle-timeout=0` pitää kontit käynnissä rajattomasti.

## Kertakäyttötila

`rediacc.hub.mode=ephemeral` antaa puhtaan ympäristön jokaisella kirjautumisella esittelyihin, koulutukseen tai CI:hin. Työtila on RAM-muistissa, ja kontti poistetaan pysäytettäessä. Oletus `persistent` säilyttää työtilan.

## Aiheeseen liittyvää

- [Hub](/fi/docs/hub)
- [Hubin OAuth](/fi/docs/hub-oauth)
- [Hubin ylläpito](/fi/docs/hub-operations)
