---
title: "Vianmääritys"
description: "Korjaukset yleisiin SSH-, käyttöönotto-, säilö-, palvelu-, Docker- ja pääteongelmiin sekä ohje tuen tavoittamiseen."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10
language: fi
sourceHash: "872f870150eec9b2"
---

# Vianmääritys

Useimmat ongelmat löytyvät jostakin näistä: SSH-yhteys, koneen käyttöönotto, säilön palvelut tai sen Docker-daemon. Aloita komennolla `rdc doctor`, joka tarkistaa CLI:n, Rediacc-agentin, Dockerin ja aktiivisen konfiguraation ja jonka paluukoodi on `0`, `1` (varoituksia) tai `2` (virheitä).

## SSH-yhteys epäonnistuu

1. Testaa yhteys komennolla `rdc term connect server-1 -c "hostname"`. Se tarkistaa yhdellä kertaa DNS:n, SSH-portin ja avaintodennuksen.
2. Varmista osoite, käyttäjä ja portti komennolla `rdc machine list`.
3. Yhdistä käsin komennolla `ssh -i ~/.ssh/id_ed25519 deploy@203.0.113.50`, niin näet, onko ongelma CLI:ssä vai verkossa.
4. Päivitä isäntäavaimet komennolla `rdc machine scan-keys server-1`.

## Isäntäavain ei täsmää

Uudelleen asennettu palvelin tai vaihtuneet SSH-avaimet aiheuttavat virheen ”host key verification failed”. Hae uudet avaimet. Samalla konfiguraatio päivittyy:

```bash
rdc machine scan-keys server-1
```

## Koneen käyttöönotto epäonnistuu

- SSH-käyttäjällä on oltava `sudo`-oikeus ilman salasanaa.
- Palvelimella on oltava vapaata levytilaa.
- Aja uudelleen valitsimella `--debug`, niin saat yksityiskohtaisen tulosteen: `rdc machine setup server-1 --debug`.

Jakelukohtaiset syyt (SELinux, AppArmor, paketinhallinnat, puuttuva ydinmoduuli) ovat sivulla [Vianmääritys: jakelut](/fi/docs/troubleshooting-distributions).

## Säilön luominen epäonnistuu

- Varmista, että koneen käyttöönotto on valmistunut, jotta tietovarasto on olemassa.
- Tarkista vapaa levytila.
- Aja käyttöönotto uudelleen, niin puuttuva Rediacc-agentti asennetaan.

## Palvelut eivät käynnisty

1. Tarkista, että Rediaccfile on kelvollista Bashia.
2. Tarkista, että se kutsuu `renet compose --` -komentoa eikä `docker compose` -komentoa ([Palvelut](/fi/docs/services)).
3. Tarkista, että levykuvat voidaan noutaa, esimerkiksi komennolla `renet compose -- pull` funktiossa `up()`.
4. Lue konttien lokit:

```bash
rdc repo logs my-app@server-1 -c <container-name>
rdc machine status server-1 --containers
```

## Käyttö estetty (Permission denied)

- Säilötoiminnot ajetaan palvelimella `sudo`-oikeuksin, joten SSH-käyttäjän on saatava käyttää sitä.
- Tarkista tietovaraston hakemiston käyttöoikeudet.

## Docker-ongelmat

Kontit isäntäkoneen Dockerissa säilön Dockerin sijaan, puuttuva verkko komennossa `docker run` ja daemon, joka ei toimi Rediacc-agentin päivityksen jälkeen, käsitellään sivulla [Vianmääritys: Docker](/fi/docs/troubleshooting-docker).

## VS Coden käyttöoikeusvirheet

Jos `rdc vscode connect` antaa esimerkiksi virheen `scp: ... Permission denied`, syynä ovat tiedostot, jotka ovat jääneet Rediacc-agentin vanhempaa versiota käyttäneestä istunnosta. Nykyiset versiot korjaavat tiedostojen omistajuuden yhdistettäessä. Jos virhe toistuu, [käynnistä säilön daemon uudelleen](/fi/docs/troubleshooting-docker) ja yhdistä uudelleen.

## Pääte ei avaudu

- Aja komennot suoraan: `rdc term connect server-1 -c "ls -la"`.
- Lisää `--external`, niin komento avaa erillisen pääteikkunan.
- Asenna Linuxiin `gnome-terminal`, `xterm` tai muu pääte-emulaattori.

## Ota yhteyttä tukeen

Jos nämä korjaukset eivät auta, lähetä viesti Rediaccin tiimille portaalin Tuki-sivulta (`/account/support`). Vastaus on odotettavissa 48 tunnin kuluessa.

1. Aja `rdc doctor` ja ota sen tuloste talteen.
2. Valitse aihe: Yleinen tiedustelu, Tekninen tuki, Kumppanuus, Katastrofipalautus tai Muu.
3. Kuvaile ongelma: komento, virheteksti ja kone, jota asia koskee.
4. Valitse **Lähetä viesti**.

## Aiheeseen liittyvää

- [Valvonta](/fi/docs/monitoring)
- [Vianmääritys: Docker](/fi/docs/troubleshooting-docker)
- [Palvelut](/fi/docs/services)
- [Vaatimukset](/fi/docs/requirements)
