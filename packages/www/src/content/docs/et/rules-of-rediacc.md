---
title: "Rediacci reeglid"
description: "Konventsioonid, mida rakendus peab järgima Rediacci hoidlas töötamiseks: Rediaccfile, compose, juurutus ja levinud vead."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: et
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediacci reeglid

Iga hoidla töötab eraldatud keskkonnas oma Dockeri deemoni, krüptitud köite ja pühendatud aadressivahemikuga. Rakendus, mis selle lehe reegleid järgib, töötab seal muutmata kujul. Võrgundusel, salvestusel, reaalajas migratsioonil ja turvalisusel on oma lehed.

## Rediaccfile

- Iga hoidla vajab `Rediaccfile`, bash-skripti elutsükli funktsioonidega.
- `up()` käivitab teenused ja `down()` peatab need. `info()` on valikuline ja teatab olekut.
- Fail loetakse allikana, seega saab see kasutada kestamuutujaid ja keskkonnamuutujaid.

| Muutuja | Kirjeldus |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Haagitud hoidla juur |
| `REDIACC_NETWORK_ID` | Hoidla eraldatud keskkonna identifikaator |
| `REDIACC_REPOSITORY` | Hoidla GUID |
| `{SVCNAME}_IP` | Teenuse aadress, teenuse nimi suurtähtedega |

Minimaalne näide:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **Kasuta `renet compose`, mitte kunagi `docker compose`.** See on masinas töötava Rediacci agendi käsk ning rakendab võrgu eraldatuse, hostivõrgu, teenusepõhised aadressid ja teenusesildid.
- **Ära sea `network_mode`.** Hostivõrk sunnitakse igale teenusele.
- **Ära sea silte, mida `renet compose` süstib**, näiteks `rediacc.service_ip`. Käsitsi seatavad sildid on loetletud lehel [Marsruutimissildid](/et/docs/networking-labels).
- **`ports:` vastendusi ignoreeritakse.** Lisa `rediacc.service_port` HTTP-marsruudi jaoks (teenus ilma selleta ei saa ühtki) ja `rediacc.tcp_ports` või `rediacc.udp_ports` muude portide edastamiseks.
- **Ära käivita teenuseid tavalise käsuga `docker run`.** Masina taaskäivitamisel või hoidla peatamisel eemaldatakse selline konteiner koos kõigega, mida see väljapoole Dockeri köidet kirjutas. Compose'i teenused, mille `up()` käivitab, luuakse järgmisel käivitamisel uuesti.
- **Taaskäivituspoliitikad on ohutud.** Neid hallatakse automaatselt ja peatatud konteinerid taastatakse.
- **Ohtlikud seaded lükatakse tagasi.** `privileged: true`, `pid: host`, `ipc: host` ja hosti bind-haakimised süsteemiteedele ebaõnnestuvad nii compose'is kui Docker API-s.

Iga konteineri sees hoiab `SERVICE_IP` selle enda aadressi ja `REDIACC_NETWORK_ID` hoidla keskkonna identifikaatorit.

## Juurutus

| Käsk | Mõju |
|---------|--------|
| `rdc repo up` | Haagib köite vajaduse korral, seejärel käivitab `up()` |
| `rdc repo down` | Käivitab `down()`; `--unmount` peatab ka rakenduse Dockeri ja lukustab köite |
| `rdc repo fork` | Loob eraldatud koopia oma GUID-i ja keskkonnaga, valmis sekunditega igal suurusel, sest see jagab muutmata andmeid originaaliga |
| `rdc repo promote <fork>` | Asendab originaali andmed hargnemise omadega, säilitades selle identiteedi; vanad andmed jäävad varukoopia hargnemisena ja sellel käsk `promote` pöörab tagasi |

Pärast juurutust prindivad `repo up` ja `repo fork --up` URL-i mustri iga teenuse kohta, millel on silt `rediacc.service_port`. Marsruudid aktiveeruvad mõni sekund hiljem. Hoiatus „Proxy is not running“ arenduskeskkondades on informatiivne.

Testitud hargnemise edendamine on ohutu uuenduse tee: hargne, uuenda hargnemist, kontrolli, seejärel edenda.

## Levinud vead

| Viga | Selle asemel |
|---------|---------|
| `docker compose` Rediaccfile'is | `renet compose` |
| `privileged: true` | Pole vaja. Teenus küsib üksikuid võimekusi [sildi või `cap_add` abil](/et/docs/services-privileges#capability-labels) |
| Toored IP-d salvestatud konfiguratsioonis | Teenuste nimed, mis lahenduvad igas hargnemises õigesti |
| `rdc term connect -c` ebaõnnestuva käsu ümbersõiduks | Teata tõrkest käsuga `rdc feedback report` |
| Jäägid pärast pärand-kustutamist | `rdc machine prune <machine>` |

## Seotud

- [Võrgunduse reeglid](/et/docs/rules-of-rediacc-networking) aadresside, marsruutide ja salvestuse jaoks
- [Reaalajas migratsiooni reeglid](/et/docs/rules-of-rediacc-criu) kontrollpunkti ja taastamise jaoks
- [Turvareeglid](/et/docs/rules-of-rediacc-security) krüptimise, liivakasti ja hostipoliitikate jaoks
- [Teenused](/et/docs/services)
- [Migratsioonijuhend](/et/docs/migration)
