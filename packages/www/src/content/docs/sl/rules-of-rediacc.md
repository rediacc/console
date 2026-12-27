---
title: "Pravila Rediacc"
description: "Dogovori, ki jih mora aplikacija upoštevati, da teče v repozitoriju Rediacc: Rediaccfile, compose, uvedba in pogoste napake."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: sl
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# Pravila Rediacc

Vsak repozitorij teče v izoliranem okolju z lastnim demonom Docker, šifriranim nosilcem in namenskim obsegom naslovov. Aplikacija, ki upošteva pravila s te strani, tam deluje brez sprememb. Omrežje, shramba, selitev v živo in varnost imajo svoje strani.

## Rediaccfile

- Vsak repozitorij potrebuje `Rediaccfile`, skript bash s funkcijami življenjskega cikla.
- `up()` zažene storitve, `down()` pa jih ustavi. `info()` je neobvezna in poroča o stanju.
- Datoteka se vključi v lupino (source), zato lahko uporablja spremenljivke lupine in spremenljivke okolja.

| Spremenljivka | Opis |
|----------|-------------|
| `REDIACC_WORKING_DIR` | Koren priklopljenega repozitorija |
| `REDIACC_NETWORK_ID` | Identifikator izoliranega okolja repozitorija |
| `REDIACC_REPOSITORY` | GUID repozitorija |
| `{SVCNAME}_IP` | Naslov storitve, ime storitve je zapisano z velikimi črkami |

Najmanjši primer:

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

- **Uporabljajte `renet compose`, nikoli `docker compose`.** To je ukaz agenta Rediacc na stroju in poskrbi za omrežno izolacijo, omrežje gostitelja, naslove za posamezne storitve in oznake storitev.
- **Ne nastavljajte `network_mode`.** Omrežje gostitelja je vsiljeno vsaki storitvi.
- **Ne nastavljajte oznak, ki jih vstavi `renet compose`**, na primer `rediacc.service_ip`. Oznake, ki jih nastavite ročno, so naštete na strani [Oznake za usmerjanje](/sl/docs/networking-labels).
- **Preslikave `ports:` se prezrejo.** Za pot HTTP dodajte `rediacc.service_port` (storitev brez njega je ne dobi), za posredovanje drugih vrat pa `rediacc.tcp_ports` ali `rediacc.udp_ports`.
- **Storitev ne zaganjajte z navadnim `docker run`.** Tak vsebnik se ob ponovnem zagonu stroja ali zaustavitvi repozitorija odstrani skupaj z vsem, kar je zapisal zunaj nosilca. Storitve Compose, ki jih zažene `up()`, se ob naslednjem zagonu ustvarijo znova.
- **Pravila ponovnega zagona so varna.** Upravljajo se samodejno, ustavljeni vsebniki pa se obnovijo.
- **Nevarne nastavitve so zavrnjene.** `privileged: true`, `pid: host`, `ipc: host` in priklopi map gostitelja na sistemske poti ne uspejo, v compose in prek API-ja Docker.

V vsakem vsebniku `SERVICE_IP` vsebuje njegov naslov, `REDIACC_NETWORK_ID` pa identifikator okolja repozitorija.

## Uvedba

| Ukaz | Učinek |
|---------|--------|
| `rdc repo up` | Po potrebi priklopi nosilec, nato zažene `up()` |
| `rdc repo down` | Zažene `down()`; `--unmount` ustavi tudi Docker aplikacije in zaklene nosilec |
| `rdc repo fork` | Ustvari izolirano kopijo z lastnim GUID in okoljem, pripravljeno v nekaj sekundah ne glede na velikost, ker si nespremenjene podatke deli z izvirnikom |
| `rdc repo promote <fork>` | Podatke izvirnika zamenja s podatki forka in ohrani njegovo identiteto; stari podatki ostanejo kot fork za varnostno kopijo, `promote` na njem pa spremembo razveljavi |

Po uvedbi `repo up` in `repo fork --up` izpišeta vzorec URL za vsako storitev z oznako `rediacc.service_port`. Poti začnejo delovati nekaj sekund pozneje. Opozorilo »Proxy is not running« v razvojnih okoljih je le informativno.

Povišanje preizkušenega forka s `promote` je varna pot nadgradnje: naredite fork, nadgradite ga, preverite in nato povišajte.

## Pogoste napake

| Napaka | Namesto tega |
|---------|---------|
| `docker compose` v datoteki Rediaccfile | `renet compose` |
| `privileged: true` | Ni potrebno. Storitev posamezne zmožnosti zahteva z [oznako ali `cap_add`](/sl/docs/services-privileges#capability-labels) |
| Neposredni naslovi IP v shranjeni konfiguraciji | Imena storitev, ki se v vsakem forku pravilno razrešijo |
| `rdc term connect -c` za obhod ukaza, ki ne uspe | Napako prijavite z `rdc feedback report` |
| Ostanki po brisanju na stari način | `rdc machine prune <machine>` |

## Povezane strani

- [Omrežna pravila](/sl/docs/rules-of-rediacc-networking) za naslove, poti in shrambo
- [Pravila za selitev v živo](/sl/docs/rules-of-rediacc-criu) za kontrolne točke in obnovitev
- [Varnostna pravila](/sl/docs/rules-of-rediacc-security) za šifriranje, peskovnik in pravilnike gostitelja
- [Storitve](/sl/docs/services)
- [Vodnik za selitev](/sl/docs/migration)
