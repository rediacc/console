---
title: "Pravila za Rediacc"
description: "Konvencije koje aplikacija mora poštovati da bi radila u Rediacc repozitoriju: Rediaccfile, compose, postavljanje i česte pogreške."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: hr
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Pravila za Rediacc

Svaki repozitorij radi u izoliranom okruženju s vlastitim Docker daemonom, šifriranim volumenom i namjenskim rasponom adresa. Aplikacija koja poštuje pravila s ove stranice ondje radi bez promjena. Umrežavanje, pohrana, migracija uživo i sigurnost imaju vlastite stranice.

## Rediaccfile

- Svaki repozitorij treba `Rediaccfile`, bash skriptu s funkcijama životnog ciklusa.
- `up()` pokreće usluge, a `down()` ih zaustavlja. `info()` nije obavezna i javlja status.
- Datoteka se učitava u ljusku (source), pa može koristiti i varijable ljuske i varijable okruženja.

| Varijabla | Opis |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Korijen montiranog repozitorija |
| `REDIACC_NETWORK_ID` | Identifikator sandboxa repozitorija |
| `REDIACC_REPOSITORY` | GUID repozitorija |
| `{SVCNAME}_IP` | Adresa usluge, s nazivom usluge velikim slovima |

Najmanji primjer:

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

- **Koristite `renet compose`, nikada `docker compose`.** To je naredba Rediacc agenta na stroju i primjenjuje mrežnu izolaciju, mrežu domaćina (host networking), adrese po usluzi i oznake usluga.
- **Ne postavljajte `network_mode`.** Mreža domaćina nametnuta je svakoj usluzi.
- **Ne postavljajte oznake koje ubacuje `renet compose`**, primjerice `rediacc.service_ip`. Oznake koje se postavljaju ručno navedene su na stranici [Oznake za usmjeravanje](/hr/docs/networking-labels).
- **Mapiranja `ports:` zanemaruju se.** Dodajte `rediacc.service_port` za HTTP rutu (usluga bez te oznake nema rutu), a `rediacc.tcp_ports` ili `rediacc.udp_ports` za prosljeđivanje ostalih portova.
- **Ne pokrećite usluge običnom naredbom `docker run`.** Takav se spremnik uklanja kada se stroj ponovno pokrene ili se repozitorij zaustavi, sa svime što je zapisao izvan volumena. Usluge Composea koje pokreće `up()` ponovno se stvaraju pri sljedećem pokretanju.
- **Politike ponovnog pokretanja sigurne su.** Njima se upravlja automatski, a zaustavljeni se spremnici oporavljaju.
- **Opasne postavke odbijaju se.** `privileged: true`, `pid: host`, `ipc: host` i montiranje sistemskih putanja domaćina (bind mount) ne uspijevaju, ni u compose datoteci ni preko Docker API-ja.

U svakom spremniku `SERVICE_IP` sadrži njegovu adresu, a `REDIACC_NETWORK_ID` identifikator okruženja repozitorija.

## Postavljanje

| Naredba | Učinak |
|---------|--------|
| `rdc repo up` | Po potrebi montira volumen, a zatim pokreće `up()` |
| `rdc repo down` | Pokreće `down()`; `--unmount` uz to zaustavlja Docker aplikacije i zaključava volumen |
| `rdc repo fork` | Stvara izoliranu kopiju s vlastitim GUID-om i okruženjem, spremnu za nekoliko sekundi bez obzira na veličinu jer nepromijenjene podatke dijeli s izvornikom |
| `rdc repo promote <fork>` | Zamjenjuje podatke izvornika podacima forka i zadržava identitet izvornika; stari podaci ostaju kao rezervni fork, a `promote` nad njim vraća prijašnje stanje |

Nakon postavljanja `repo up` i `repo fork --up` ispisuju obrazac URL-a za svaku uslugu s oznakom `rediacc.service_port`. Rute postaju aktivne nekoliko sekundi poslije. Upozorenje „Proxy is not running” u razvojnim okruženjima samo je informativno.

Promicanje testiranog forka siguran je put za nadogradnju: napravite fork, nadogradite fork, provjerite, a zatim ga promaknite.

## Česte pogreške

| Pogreška | Umjesto toga |
|---------|---------|
| `docker compose` u datoteci Rediaccfile | `renet compose` |
| `privileged: true` | Nije potrebno. Usluga traži pojedine capabilities pomoću [oznake ili `cap_add`](/hr/docs/services-privileges#capability-labels) |
| Izravne IP adrese u spremljenoj konfiguraciji | Nazivi usluga, koji se u svakom forku ispravno razrješavaju |
| `rdc term connect -c` kao zaobilaženje naredbe koja ne uspijeva | Prijavite neuspjeh s `rdc feedback report` |
| Ostaci nakon brisanja na stari način | `rdc machine prune <machine>` |

## Povezano

- [Pravila umrežavanja](/hr/docs/rules-of-rediacc-networking) za adrese, rute i pohranu
- [Pravila za migraciju uživo](/hr/docs/rules-of-rediacc-criu) za kontrolnu točku i obnovu
- [Sigurnosna pravila](/hr/docs/rules-of-rediacc-security) za šifriranje, sandbox i pravila domaćina
- [Usluge](/hr/docs/services)
- [Vodič za migraciju](/hr/docs/migration)
