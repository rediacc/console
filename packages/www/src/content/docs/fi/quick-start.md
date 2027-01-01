---
title: Pika-aloitus
description: Asenna rdc, lisää palvelin ja käynnistä konteissa toimiva palvelu salatussa säilössä.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: fi
sourceHash: "221846a8e7bff970"
---

# Pika-aloitus

Rediacc ajaa salattuja, eristettyjä konttiympäristöjä asiakkaan omilla palvelimilla. Säilö on yksi salattu tiedosto levyllä; liitettynä se on kansio, jolla on oma Docker-daemon ja sovelluksen tiedot. Tällä sivulla pääset tyhjältä työasemalta käynnissä olevaan palveluun ja sen haaraumaan.

Mukana on kaksi työkalua. `rdc` on työaseman CLI. Rediacc-agentti toimii palvelimella. Sen asentaa `rdc machine setup`, joten palvelimelle ei tarvitse asentaa mitään käsin.

## CLI:n asentaminen

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` tarkistaa työkalut ja SSH-avaimen. Asennus Windowsiin, paketinhallinnalla ja Dockerilla kuvataan sivulla [Asennus](/fi/docs/installation). Palvelimen vaatimukset ovat sivulla [Vaatimukset](/fi/docs/requirements).

## Anna rdc:lle SSH-avain

Palvelimen täytyy luottaa työaseman julkiseen avaimeen.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## Palvelimen lisääminen ja käyttöönotto

Jos sinulla on tili, aja `rdc auth login` ja sitten [`rdc vault enable`](/fi/docs/config-storage-sync), ennen kuin lisäät palvelimen. Sen jälkeen tiliportaali näyttää tämän tietokoneen palvelimet ja sovellukset.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

Käyttöönotto lukee palvelimen isäntäavaimet, asentaa Rediacc-agentin ja luo salatun tietovaraston. Valitsimet ovat sivulla [Koneen käyttöönotto](/fi/docs/setup).

## Säilön luominen ja käynnistäminen

1. Luo 2 Gt:n säilö. Se liitetään ja sen Docker-daemon käynnistyy:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Listaa mallipohjat ja ota yksi käyttöön. Säilössä on oltava tiedostot `docker-compose.yml` ja `Rediaccfile`, ennen kuin mitään voi käynnistää:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Käynnistä palvelut ja tarkista tila:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` liittää säilön tarvittaessa.

## Työskentely säilön sisällä

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code ja pääte avautuvat säilön hiekkalaatikon sisälle, jossa `docker ps` näyttää vain tämän säilön kontit. Tunneli ohjaa kontin portin osoitteeseen `localhost`. Tiedostojen siirto ja muut mahdollisuudet kuvataan sivulla [Työkalut](/fi/docs/tools).

## Säilön haarauttaminen

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

Haarauma on eristetty kopio, joka jakaa muuttumattomat tiedot alkuperäisen kanssa, joten se valmistuu sekunneissa, olipa säilö kuinka suuri tahansa. Siinä voi turvallisesti kokeilla tietokantamigraatiota tai päivitystä. Haarauman poistaminen ei vaikuta alkuperäiseen.

## Varmuuskopiointi ja siirtäminen

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

Tilannevedokset tallennetaan lohkovarastoon. Ne vaativat tilipalvelimen ja lisensoidun säilön. `repo push` kopioi säilön toiselle koneelle. Ajastukset, säilytysajat ja palautukset kuvataan sivulla [Varmuuskopiointi ja palautus](/fi/docs/backup-restore).

## Aiheeseen liittyvää

- [Säilöt](/fi/docs/repositories): koon muuttaminen, haarauttaminen ja ylentäminen
- [Palvelut](/fi/docs/services): Rediaccfile
- [Verkko](/fi/docs/networking): verkkotunnukset ja TLS
- [Arkkitehtuuri](/fi/docs/architecture): eristysmalli
- [Siirto-opas](/fi/docs/migration): olemassa olevan projektin tuominen
- [Rediaccin säännöt](/fi/docs/rules-of-rediacc): luettava ennen ensimmäistä tuotantoon vientiä
- [Vianmääritys](/fi/docs/troubleshooting)
