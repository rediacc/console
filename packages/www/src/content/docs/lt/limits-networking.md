---
title: Prievadai, maršrutai ir sertifikatai
description: Kokius prievadus atveria Rediacc, kaip atverti daugiau ir kokios yra HTTPS maršrutų bei sertifikatų ribos.
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: lt
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Prievadai, maršrutai ir sertifikatai

Įrenginys neatveria jokių prievadų, kol komanda `rdc machine infra set <machine> --public-ipv4 <ip>` nenustatomas viešas IP. Po to atviras nedidelis fiksuotas rinkinys, o visa kita lieka uždaryta, kol neprašoma atverti.

## Pagal numatytuosius nustatymus atviri prievadai

| Prievadas | Protokolas | Paskirtis |
|---|---|---|
| 80 | TCP | HTTP, aptarnauja Traefik |
| 443 | TCP | HTTPS, aptarnauja Traefik |
| 10000-10010 | TCP | Rediacc valdomo TCP persiuntimo intervalas |

80 ir 443 prievadai skiriasi nuo grynų TCP prievadų. Atvirkštinis tarpinis serveris kiekvieną užklausą tikrina pagal aiškią maršrutų lentelę. Užklausa domenui, kuriam nesukonfigūruota paslauga, gauna 404 ir niekada nepasiekia programos kodo.

## Kito prievado atvėrimas

Duomenų bazių, podėlių, pranešimų brokerių, DNS ir pašto prievadai pagal numatytuosius nustatymus uždaryti. Norėdami atverti vienos paslaugos prievadą, jos compose faile pridėkite žymas:

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

Norėdami atverti prievadą kiekvienai įrenginio paslaugai:

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

Stenkitės neatverti duomenų bazių ar podėlių prievadų į išorę. Žiniatinklio paslaugos naudoja automatinius HTTPS maršrutus, o duomenų saugojimo paslaugos lieka vidinės.

## HTTPS maršrutai ir sertifikatai

Kiekviena paslauga su žyma `rediacc.service_port` automatiškai gauna vieną HTTPS maršrutą. Maršrutų skaičių riboja tik saugyklos 61 paslaugos riba.

Sertifikatus išduoda Let's Encrypt, kuri leidžia 50 naujų sertifikatų registruotam domenui per savaitę. Kaip greitai ši riba pasiekiama, priklauso nuo [Cloudflare žetono](/lt/docs/networking-tls#configure-issuance):

- **Su žetonu** kiekviena saugykla per pirmą diegimą gauna vieną pakaitos sertifikatą, ir jį naudoja jos atšakos. Riba pasiekiama, kai per savaitę viename domene sukuriama 50 naujų saugyklų.
- **Be žetono** kiekvienas adresas gauna atskirą sertifikatą, todėl nauja atšaka prašo po vieną kiekvienai žiniatinklio paslaugai. Riba pasiekiama, kai per savaitę atsiranda 50 naujų adresų.

## Susiję puslapiai

- [Tinklas](/lt/docs/networking)
- [Ribos ir kvotos](/lt/docs/limits)
