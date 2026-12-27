---
title: "Rediacc taisyklės"
description: "Susitarimai, kurių turi laikytis Rediacc saugykloje veikianti programa: Rediaccfile, compose, diegimas ir dažnos klaidos."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: lt
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Rediacc taisyklės

Kiekviena saugykla veikia izoliuotoje aplinkoje su savo Docker demonu, šifruotu tomu ir atskiru adresų diapazonu. Šio puslapio taisyklių besilaikanti programa ten veikia be pakeitimų. Tinklas, duomenų saugykla, perkėlimas veikiant ir saugumas aprašyti atskiruose puslapiuose.

## Rediaccfile

- Kiekvienai saugyklai reikia `Rediaccfile`, t. y. bash scenarijaus su gyvavimo ciklo funkcijomis.
- `up()` paleidžia paslaugas, o `down()` jas sustabdo. `info()` neprivaloma ir praneša būseną.
- Failas įkeliamas į apvalkalą (source), todėl jame galima naudoti ir apvalkalo, ir aplinkos kintamuosius.

| Kintamasis | Aprašymas |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Prijungtos saugyklos šakninis katalogas |
| `REDIACC_NETWORK_ID` | Saugyklos izoliuotos aplinkos identifikatorius |
| `REDIACC_REPOSITORY` | Saugyklos GUID |
| `{SVCNAME}_IP` | Paslaugos adresas, kur paslaugos pavadinimas rašomas didžiosiomis raidėmis |

Minimalus pavyzdys:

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

- **Naudokite `renet compose`, niekada `docker compose`.** Tai įrenginyje veikiančio Rediacc agento komanda; ji pritaiko tinklo izoliaciją, serverio tinklą, atskirus paslaugų adresus ir paslaugų žymas.
- **Nenustatykite `network_mode`.** Visoms paslaugoms priverstinai taikomas serverio tinklas.
- **Nenustatykite žymų, kurias įterpia `renet compose`**, pavyzdžiui, `rediacc.service_ip`. Rankiniu būdu nustatomos žymos išvardytos puslapyje [Maršrutizavimo žymos](/lt/docs/networking-labels).
- **`ports:` susiejimų nepaisoma.** HTTP maršrutui pridėkite `rediacc.service_port` (be jos paslauga maršruto negauna), o kitiems prievadams peradresuoti `rediacc.tcp_ports` arba `rediacc.udp_ports`.
- **Nepaleiskite paslaugų paprasta komanda `docker run`.** Toks konteineris pašalinamas, kai įrenginys paleidžiamas iš naujo arba saugykla sustabdoma, kartu su viskuo, ką jis įrašė ne į tomą. Compose paslaugos, kurias paleidžia `up()`, kito paleidimo metu sukuriamos iš naujo.
- **Paleidimo iš naujo politikos saugios.** Jos valdomos automatiškai, o sustoję konteineriai atkuriami.
- **Pavojingos nuostatos atmetamos.** `privileged: true`, `pid: host`, `ipc: host` ir serverio sistemos kelių prijungimai (bind mount) nepavyksta tiek compose faile, tiek per Docker API.

Kiekviename konteineryje `SERVICE_IP` yra jo paties adresas, o `REDIACC_NETWORK_ID` yra saugyklos aplinkos identifikatorius.

## Diegimas

| Komanda | Poveikis |
|---------|--------|
| `rdc repo up` | Prireikus prijungia tomą, tada vykdo `up()` |
| `rdc repo down` | Vykdo `down()`; `--unmount` dar ir sustabdo programos Docker bei užrakina tomą |
| `rdc repo fork` | Sukuria izoliuotą kopiją su savo GUID ir aplinka; kad ir koks dydis, ji paruošta per kelias sekundes, nes dalijasi nepakeistais duomenimis su originalu |
| `rdc repo promote <fork>` | Pakeičia originalo duomenis atšakos duomenimis, išlaikydama jo tapatybę; seni duomenys lieka kaip atsarginė atšaka, o `promote` jai viską grąžina |

Po diegimo `repo up` ir `repo fork --up` išveda kiekvienos paslaugos su žyma `rediacc.service_port` URL šabloną. Maršrutai suaktyvėja po kelių sekundžių. Kūrimo aplinkose įspėjimas „Proxy is not running“ yra tik informacinis.

Saugus atnaujinimo kelias yra išbandytos atšakos perkėlimas į pagrindinę: sukurkite atšaką, atnaujinkite ją, patikrinkite ir tada vykdykite `promote`.

## Dažnos klaidos

| Klaida | Vietoj to |
|---------|---------|
| `docker compose` faile Rediaccfile | `renet compose` |
| `privileged: true` | Nereikia. Paslauga atskirų galimybių (capabilities) prašo [žyma arba `cap_add`](/lt/docs/services-privileges#capability-labels) |
| IP adresai išsaugotoje konfigūracijoje | Paslaugų pavadinimai, kurie teisingai atpažįstami kiekvienoje atšakoje |
| `rdc term connect -c`, norint apeiti nepavykstančią komandą | Praneškite apie nesėkmę su `rdc feedback report` |
| Likučiai po senojo tipo ištrynimo | `rdc machine prune <machine>` |

## Susiję puslapiai

- [Tinklo taisyklės](/lt/docs/rules-of-rediacc-networking): adresai, maršrutai ir duomenų saugykla
- [Perkėlimo veikiant taisyklės](/lt/docs/rules-of-rediacc-criu): kontroliniai taškai ir atkūrimas
- [Saugumo taisyklės](/lt/docs/rules-of-rediacc-security): šifravimas, smėliadėžė ir serverio politikos
- [Paslaugos](/lt/docs/services)
- [Perkėlimo vadovas](/lt/docs/migration)
