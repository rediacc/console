---
title: "Masina ülesseadmine"
description: "Loo konfiguratsioon, registreeri server ja seadista see krüptitud hoidlate jaoks."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: et
sourceHash: "cf6f7b06bc6e5393"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Masina ülesseadmine

Masin on server, mis majutab hoidlaid. Selle ülesseadmine võtab kolm käsku: loo konfiguratsioon, registreeri server ja seadista see. Avalik liiklus, salvestuse taustaprogrammid ja pilveteenuse loomine on valikulised ja kaetud omaette lehtedel.

## Konfiguratsiooni loomine

Konfiguratsioon on nimega fail, mis hoiab SSH-seadeid, masinaid ja hoidlate vastendusi. See salvestatakse kausta `~/.config/rediacc/<name>.json`; vaikekonfiguratsioon on `rediacc.json` ja see luuakse esmakasutusel automaatselt.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>` kirjutab üle, kus Rediacci agent kaugmasinates asub. Võtme hilisemaks vahetamiseks käivita `rdc config ssh set --key <path>`.

## Masina lisamine

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Valik | Kirjeldus |
|--------|-------------|
| `--ip <address>` | Serveri IP-aadress või hostinimi |
| `--user <username>` | SSH-kasutaja, kes vajab `sudo` õigusi |
| `--port <port>` | SSH-port, vaikimisi `22` |

Käsk toob serveri SSH hostivõtmed. Pärast serveri uuesti paigaldamist värskenda neid käsuga `rdc machine scan-keys server-1`. Loetle registreeritud masinad käsuga `rdc machine list`.

## Masina seadistamine

```bash
rdc machine setup server-1
```

Käsk paigaldab sobiva Rediacci agendi, Dockeri, containerd'i ja ketta krüpteerimise tööriistad, loob süsteemikasutaja `rediacc` ning valmistab ette andmehoidla, mis hoiab krüptitud hoidlaid. Seda on ohutu uuesti käivitada.

| Valik | Kirjeldus |
|--------|-------------|
| `--datastore-path <path>` | Andmehoidla kataloog serveris, vaikimisi `/mnt/rediacc` |
| `--datastore-size <size>` | Eraldatav kettaosa, vaikimisi `95%`; aktsepteerib `50G` või `1T` |
| `--offline` | Õhkvaakumiga seadistus: paketihalduri kutseid pole, seega peavad Docker ja selle tööriistad juba paigaldatud olema |
| `--no-converge` | Jäta vahele vanemal käitusaja paigutusel töötavate hoidla deemonite taaskäivitus |
| `--debug` | Sõnaohtlik väljund |

Andmehoidla taustaprogrammid ja suuruse muutmine on lehel [Andmehoidlad](/et/docs/setup-datastore).

## Ühenduse kontrollimine

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Esimene käsk käivitab SSH kaudu ühe käsu. `rdc doctor` kontrollib kohalikku tööriistaketti, SSH-võtit ja konfiguratsiooni. Tõrkeid selgitab [Probleemide lahendamine](/et/docs/troubleshooting).

## Infrastruktuuri seadistus

Masin, mis teenindab avalikku liiklust, vajab baasdomeeni, avalikke aadresse ja TLS-i kontakti. Need seatakse käsuga `rdc machine infra set` ja saadetakse käsuga `rdc machine infra push`. Valikud ja DNS-i käitumine on lehel [Avaliku liikluse seadistus](/et/docs/setup-infrastructure).

## Mitu konfiguratsiooni

Hoia keskkonna kohta üks konfiguratsioon ja vali see mis tahes käsul lipuga `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` prindib aktiivse konfiguratsiooni. Keskkonnamuutuja `REDIACC_CONFIG` valib ühe kogu kestale.

## Seotud

- [Andmehoidlad](/et/docs/setup-datastore) kohaliku ja Cephi salvestuse jaoks
- [Avaliku liikluse seadistus](/et/docs/setup-infrastructure) domeenide, TLS-i ja DNS-i jaoks
- [Pilveteenuse loomine](/et/docs/setup-cloud-provisioning) serverite loomiseks pakkujast
- [Nõuded](/et/docs/requirements) toetatud serveri operatsioonisüsteemide jaoks
- [Repositooriumid](/et/docs/repositories) järgmise sammu jaoks
