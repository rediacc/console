---
title: "Jälgimine"
description: "Kontrolli masina tervist, hoidla tervist, konteinereid, teenuseid ja salvestust ning käivita diagnostika CLI-st."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: et
sourceHash: "3f198cf606092ff9"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Jälgimine

CLI teatab masina, selle hoidlate, konteinerite ja teenuste ning kohaliku keskkonna tervist. Iga kontroll on ainult lugemiseks ja tagastab väljumiskoodi, seega töötavad samad käsud käsitsi ja CI-s.

## Masina tervis

```bash
rdc machine health server-1
```

Aruanne katab süsteemiressursid, konteinerid, systemd teenused, ketta tervise, hoidla haakimised ja kasutuse, varukoopiad, litsentsid, aegunud Rediacci agendi protsessid, hoidla tervise ja proksi sertifikaadid. Igal leiul on kood, raskusaste (`info`, `warning`, `error` või `critical`), subjekt ja üksikasi. Leidudel, millel on ohutu parandus, on ka `fix`.

| Väljumiskood | Tähendus |
|---|---|
| `0` | Leide pole |
| `1` | Hoiatus |
| `2` | Viga |
| `3` | Kriitiline: ebaõnnestuv ketas või taaskäivitussilmuses olev konteiner või teenus |

Lisa `--output json` täieliku aruande jaoks, sealhulgas `findings` ja üks kirje `repo_health` hoidla kohta.

Sertifikaadid, mille aegumiseni on alla 21 päeva, tõstavad `cert.expiry.near` (hoiatus, viga alla 7 päeva korral). Proksi uuendab 30 päeva ette, seega tähendab hoiatus, et uuendus on päevi ebaõnnestunud. `acme.challenge.cname-shared` märgib DNS-kirjed, mis panevad uuendused kokku põrkama. Mõlemad parandatakse [parandamisega](/et/docs/monitoring-repair).

## Hoidla tervis

Rediaccfile saab määrata funktsiooni `health()`: väljumine `0` on korras, `1` hoiatus ja `2` viga ([Teenused](/et/docs/services)).

```bash
rdc repo health my-app@server-1
```

Hoidla ilma `health()` kontrollita prindib **no check** ja väljub koodiga `0`; seda ei teatata kunagi terviklikuna. Kontroll, mis aegub, tapetakse või ei jõua masinani, on viga. `rdc machine health` käivitab iga haagitud hoidla kontrolli ja koondab halvima taseme oma väljumiskoodi.

## Konteinerid, teenused ja hoidlad

`rdc machine status` võtab ühe lipu vaate kohta. Iga vaade aktsepteerib `--output json`.

| Käsk | Näitab |
|---|---|
| `rdc machine status server-1` | Host, mälu, ketas, andmehoidla ja hoidlapõhine ülevaade |
| `rdc machine status server-1 --containers` | Konteineri olek, tervis, CPU, mälu ja omanikhoidla |
| `rdc machine status server-1 --services` | systemd üksused, olek ja taaskäivituste arv |
| `rdc machine status server-1 --repositories` | Suurus, haakimise olek, Dockeri deemon, konteinerid ja kettakasutus |

`--health-check` lisab aktiivsed konteinerikontrollid. `--stability-check` märgib ebaõnnestunud üksused ja üksused, millel on üle 3 taaskäivituse. `--search <text>` filtreerib hoidlaid nime või haakepunkti järgi.

## Salvestuse tervis

`rdc machine status server-1 --storage-health` teatab hoidla kohta kvoodi, eraldatuse, unikaalsed ja jagatud andmed ning tagasinõutava ruumi, pluss kogumi kokkuvõtte. Vaata [Salvestuse tervis ja scrub](/et/docs/monitoring-storage).

## Parandamine

`rdc machine repair` rakendab tervisleidude ohutud parandused ja kontrollib uuesti. Klassid, hooldusaknad, hoidla parandus ja ACME ankur on lehel [Parandamine](/et/docs/monitoring-repair).

## Diagnostika

```bash
rdc doctor
```

`rdc doctor` kontrollib CLI-d, Node.js-i, Rediacci agenti, Dockerit, aktiivset konfiguratsiooni, SSH-võtit ja kohalikku virtuaalmasinate tuge. Iga kontroll teatab OK, Warning või Error ning väljumiskood on vastavalt `0`, `1` või `2`. Käivita see esimesena, kui midagi ebaõnnestub.

## Teenuse valmisolek juurutuste ajal

Käsu `repo up` ajal usaldatakse teenuseid, mida Docker teatab terviklikena, kohe. Muid HTTP-teenuseid sondeeritakse TCP kaudu kuni 15 sekundit. [Dockeri tervisekontroll](https://docs.docker.com/reference/dockerfile/#healthcheck) aeglaselt käivituvatel teenustel annab juurutustele selge valmisoleku signaali.

## Seotud

- [Jälgimine: parandamine](/et/docs/monitoring-repair)
- [Jälgimine: salvestuse tervis ja scrub](/et/docs/monitoring-storage)
- [Probleemide lahendamine](/et/docs/troubleshooting)
- [Teenused](/et/docs/services)
- [SIEM-i integratsioon](/et/docs/siem-integration)
