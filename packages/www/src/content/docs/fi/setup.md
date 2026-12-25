---
title: "Koneen käyttöönotto"
description: "Luo konfiguraatio, rekisteröi palvelin ja ota se käyttöön salattuja säilöjä varten."
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: fi
sourceHash: "af09c2e52c2868a8"
---

# Koneen käyttöönotto

Kone on palvelin, joka isännöi säilöjä. Sen käyttöönotto vaatii kolme komentoa: luo konfiguraatio, rekisteröi palvelin ja ota se käyttöön. Julkinen liikenne, tallennuksen taustajärjestelmät ja pilvipalvelinten luonti ovat valinnaisia, ja niistä kerrotaan omilla sivuillaan.

## Luo konfiguraatio

Konfiguraatio on nimetty tiedosto, joka sisältää SSH-asetukset, koneet ja säilöjen sijoitukset. Se tallennetaan tiedostoon `~/.config/rediacc/<name>.json`; oletuskonfiguraatio on `rediacc.json`, ja se luodaan automaattisesti ensimmäisellä käyttökerralla.

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

Jos haluat vaihtaa avaimen myöhemmin, aja `rdc config ssh set --key <path>`.

## Lisää kone

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| Valitsin | Kuvaus |
|--------|-------------|
| `--ip <address>` | Palvelimen IP-osoite tai isäntänimi |
| `--user <username>` | SSH-käyttäjä, joka tarvitsee `sudo`-oikeudet |
| `--port <port>` | SSH-portti, oletuksena `22` |

Komento hakee palvelimen SSH-isäntäavaimet. Kun palvelin on asennettu uudelleen, päivitä avaimet komennolla `rdc machine scan-keys server-1`. Rekisteröidyt koneet saat näkyviin komennolla `rdc machine list`.

## Ota kone käyttöön

```bash
rdc machine setup server-1
```

Komento asentaa CLI:n versiota vastaavan Rediacc-agentin, Dockerin, containerd-ajoympäristön ja levysalaustyökalut, luo järjestelmäkäyttäjän `rediacc` ja valmistelee tietovaraston, joka sisältää salatut säilöt. Komennon voi turvallisesti ajaa uudelleen.

| Valitsin | Kuvaus |
|--------|-------------|
| `--datastore-path <path>` | Tietovaraston hakemisto palvelimella, oletuksena `/mnt/rediacc` |
| `--datastore-size <size>` | Varattava osuus levystä, oletuksena `95%`; hyväksyy arvot kuten `50G` tai `1T` |
| `--offline` | Käyttöönotto verkosta eristettynä: paketinhallintaa ei kutsuta, joten Dockerin ja sen työkalujen on oltava jo asennettuina |
| `--no-converge` | Ohittaa vanhempaa ajonaikaista rakennetta käyttävien säilöjen daemonien uudelleenkäynnistyksen |
| `--debug` | Yksityiskohtainen tuloste |

Tietovaraston taustajärjestelmistä ja koon muuttamisesta kerrotaan sivulla [Tietovarastot](/fi/docs/setup-datastore).

## Tarkista yhteys

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

Ensimmäinen komento ajaa yhden komennon SSH:n yli. `rdc doctor` tarkistaa paikalliset työkalut, SSH-avaimen ja konfiguraation. Virheet selitetään sivulla [Vianmääritys](/fi/docs/troubleshooting).

## Infrastruktuurin määritys

Julkista liikennettä palveleva kone tarvitsee perusverkkotunnuksen, julkiset osoitteet ja TLS-yhteyshenkilön. Ne asetetaan komennolla `rdc machine infra set` ja viedään koneelle komennolla `rdc machine infra push`. Valitsimet ja DNS:n toiminta kuvataan sivulla [Julkisen liikenteen määritys](/fi/docs/setup-infrastructure).

## Useita konfiguraatioita

Pidä yksi konfiguraatio ympäristöä kohti ja valitse se missä tahansa komennossa valitsimella `--config`:

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` tulostaa käytössä olevan konfiguraation. Ympäristömuuttuja `REDIACC_CONFIG` valitsee konfiguraation koko komentotulkille.

## Aiheeseen liittyvää

- [Tietovarastot](/fi/docs/setup-datastore), paikallinen ja Ceph-tallennustila
- [Julkisen liikenteen määritys](/fi/docs/setup-infrastructure), verkkotunnukset, TLS ja DNS
- [Pilvipalvelinten luonti](/fi/docs/setup-cloud-provisioning), palvelinten luominen palveluntarjoajalta
- [Vaatimukset](/fi/docs/requirements), tuetut palvelinkäyttöjärjestelmät
- [Säilöt](/fi/docs/repositories), seuraava vaihe
