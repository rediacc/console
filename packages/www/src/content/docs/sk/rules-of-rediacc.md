---
title: "Pravidlá Rediacc"
description: "Zásady, ktoré musí aplikácia dodržať, aby bežala v repozitári Rediacc: Rediaccfile, compose, nasadenie a časté chyby."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: sk
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Pravidlá Rediacc

Každý repozitár beží v izolovanom prostredí s vlastným démonom Docker, zašifrovaným zväzkom a vyhradeným rozsahom adries. Aplikácia, ktorá dodržiava pravidlá z tejto stránky, v ňom funguje bez úprav. Sieť, úložisko, migrácia za behu a bezpečnosť majú vlastné stránky.

## Rediaccfile

- Každý repozitár potrebuje `Rediaccfile`, bash skript s funkciami životného cyklu.
- `up()` služby spustí a `down()` ich zastaví. `info()` je voliteľná a hlási stav.
- Súbor sa načítava cez source, takže môže používať premenné shellu aj premenné prostredia.

| Premenná | Popis |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Koreň pripojeného repozitára |
| `REDIACC_NETWORK_ID` | Identifikátor izolovaného prostredia repozitára |
| `REDIACC_REPOSITORY` | GUID repozitára |
| `{SVCNAME}_IP` | Adresa služby, názov služby je veľkými písmenami |

Minimálny príklad:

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

- **Používajte `renet compose`, nikdy nie `docker compose`.** Je to príkaz agenta Rediacc na stroji a uplatní izoláciu siete, sieť hostiteľa, adresy pre každú službu a štítky služieb.
- **Nenastavujte `network_mode`.** Sieť hostiteľa sa vynucuje pre každú službu.
- **Nenastavujte štítky, ktoré vkladá `renet compose`**, napríklad `rediacc.service_ip`. Štítky, ktoré sa nastavujú ručne, sú uvedené na stránke [Smerovacie štítky](/sk/docs/networking-labels).
- **Mapovania `ports:` sa ignorujú.** Pridajte `rediacc.service_port` pre HTTP trasu (služba bez neho žiadnu nedostane) a `rediacc.tcp_ports` alebo `rediacc.udp_ports` na presmerovanie ďalších portov.
- **Nespúšťajte služby obyčajným `docker run`.** Takýto kontajner sa pri reštarte stroja alebo zastavení repozitára odstráni so všetkým, čo zapísal mimo zväzku. Služby Compose, ktoré spúšťa `up()`, sa pri ďalšom štarte vytvoria znova.
- **Pravidlá reštartu sú bezpečné.** Spravujú sa automaticky a zastavené kontajnery sa obnovia.
- **Nebezpečné nastavenia sa odmietnu.** `privileged: true`, `pid: host`, `ipc: host` a pripojenia (bind mount) systémových ciest hostiteľa zlyhajú, v compose aj cez Docker API.

V každom kontajneri obsahuje `SERVICE_IP` jeho vlastnú adresu a `REDIACC_NETWORK_ID` identifikátor prostredia repozitára.

## Nasadenie

| Príkaz | Účinok |
|---------|--------|
| `rdc repo up` | V prípade potreby pripojí zväzok a potom spustí `up()` |
| `rdc repo down` | Spustí `down()`; `--unmount` navyše zastaví Docker aplikácie a zväzok uzamkne |
| `rdc repo fork` | Vytvorí izolovanú kópiu s vlastným GUID a prostredím, hotovú za sekundy pri akejkoľvek veľkosti, pretože zdieľa nezmenené údaje s originálom |
| `rdc repo promote <fork>` | Nahradí údaje originálu údajmi forku a zachová jeho identitu; staré údaje zostanú ako záložný fork a `promote` na ňom zmenu vráti |

Po nasadení vypíšu `repo up` a `repo fork --up` vzor URL pre každú službu so štítkom `rediacc.service_port`. Trasy sa aktivujú o niekoľko sekúnd neskôr. Upozornenie „Proxy is not running“ vo vývojových prostrediach je len informatívne.

Povýšenie otestovaného forku je bezpečný spôsob aktualizácie: urobte fork, aktualizujte ho, overte a potom ho povýšte cez `promote`.

## Časté chyby

| Chyba | Namiesto toho |
|---------|---------|
| `docker compose` v Rediaccfile | `renet compose` |
| `privileged: true` | Netreba. O jednotlivé capabilities služba žiada [štítkom alebo cez `cap_add`](/sk/docs/services-privileges#capability-labels) |
| Priame IP adresy v uloženej konfigurácii | Názvy služieb, ktoré sa správne preložia v každom forku |
| `rdc term connect -c` na obídenie zlyhávajúceho príkazu | Nahláste zlyhanie cez `rdc feedback report` |
| Pozostatky po odstránení starším spôsobom | `rdc machine prune <machine>` |

## Súvisiace

- [Pravidlá siete](/sk/docs/rules-of-rediacc-networking) pre adresy, trasy a úložisko
- [Pravidlá migrácie za behu](/sk/docs/rules-of-rediacc-criu) pre kontrolný bod a obnovenie
- [Bezpečnostné pravidlá](/sk/docs/rules-of-rediacc-security) pre šifrovanie, sandbox a pravidlá hostiteľa
- [Služby](/sk/docs/services)
- [Návod na migráciu](/sk/docs/migration)
