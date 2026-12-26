---
title: "Rediaccista lähteminen"
description: "Ota jokainen sovellus, sen tiedot, avaimet ja konfiguraatio mukaasi ja aja sitä tavallisella Dockerilla."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: fi
sourceHash: "631e4f2935303e6f"
---

# Rediaccista lähteminen

Näillä vaiheilla siirrät sovelluksen Linux-palvelimelle, jolla ei ole Rediaccia. Sovellukset pysyvät sillä välin käynnissä omilla koneillaan. Tee vaiheet 1 ja 2 ennen kuin maksullinen paketti päättyy. Ohjeet koskevat oletusarvoisessa paikallisessa tallennustilassa olevia Docker-säilöjä, eivät Kubernetes-säilöjä eivätkä Cephiä. Asiakkaan omassa bucketissa olevia tilannevedoksia voi lukea vain avoimella Rediacc-tilillä, joten lataa ne ensin.

- Uudella palvelimella on oltava Docker ja Compose sekä `cryptsetup`. Tuo levykuva sinne ulkoisella levyllä tai kopioi se komennolla `rsync --sparse`.
- Levyasemalla on oltava tilaa levykuvalle, joka voi olla jopa säilön koko koon suuruinen. Uudella palvelimella on oltava tilaa myös puretuille tiedostoille.
- Komennoissa käytetään tagia `latest` ja konfiguraatiota `rediacc`. Jos käytät muuta tagia, se korvaa sanan `latest` osoittimissa ja tiedostonimissä. Jos käytät muuta konfiguraatiota, lisää `--config <name>`; sen tiedosto on `<name>.json`.

## 1. Tallenna konfiguraatio ja avaimet

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` hakee uusimman konfiguraation ja jättää sen tälle laitteelle. Ohita komento, jos konfiguraatio ei ole koskaan ollut [konfiguraatiovarastossa](/fi/docs/config-storage).
2. Kopioi `~/.config/rediacc/rediacc.json` turvalliseen paikkaan. Siinä ovat SSH-avaimet, jokaisen säilön levyavain ja tallennetut salaisuudet selväkielisinä.
3. Kaksi muuta komentoa tulostavat yhden säilön levyavaimen, joka on kenttä `credential`, sekä sen salaisuudet. Tallenna molemmat salasananhallintaan. Komennot vaativat vuorovaikutteisen päätteen.
4. Jos käytössä on pääsalasana, tiedoston salaisuudet pysyvät salattuina ja yllä olevat komennot kysyvät salasanaa. `rdc config master-password remove` muuttaa tiedoston selväkieliseksi.

## 2. Kopioi sovellus ja sen tiedot

Sovellus pysäytetään vain siksi aikaa, kun sen levykuva kopioidaan.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Käynnistä sovellus uudelleen komennolla `rdc repo up my-app`, joka on yllä olevista komennoista viimeinen. Kopio on levyasemalla nimellä `server-1/my-app.latest.<time>.img`, eivätkä sen jälkeen tehdyt muutokset ole siinä. Lopullista siirtoa varten aja kaksi ensimmäistä komentoa vielä kerran ja jätä sovellus pysäytetyksi. Jokainen ajo kirjoittaa oman tiedostonsa. Valitsimella `--update` lähetetään vain erot, ja uusi kopio korvaa vanhemman.

Jos tarvitset vanhempia tiloja, lataa myös Rediaccin ylläpitämät varmuuskopiot. `rdc backup manifests -o json` luettelee tunnisteet, kunkin säilönsä ja koneensa kanssa:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Jokainen tilannevedos saa oman tiedostonsa, `my-app.latest.<snapshot>.img`, joten ne kaikki mahtuvat samaan kansioon. API-tunnus ja valitsimet kuvataan sivulla [Varmuuskopion lataaminen](/fi/docs/backup-download).

## 3. Avaa kopio ilman Rediaccia

Levykuva on tavallinen salattu Linux-levy. Avaa uusin tiedosto millä tahansa Linux-palvelimella, jossa on `cryptsetup`, ja syötä vaiheen 1 levyavain:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` säilyttää tiedostojen omistajat, joita tietokannat tarvitsevat. Valitsimella `--store` haettu levykuva on suoraan valitsimella `--to` nimetyssä kansiossa, ilman koneen kansiota.

## 4. Käynnistä se tavallisella Dockerilla

Muuta ensin compose-tiedostoa:

1. Lisää `ports:` jokaiselle palvelulle, johon on päästävä. Tämän hoiti aiemmin Rediaccin välityspalvelin.
2. Korvaa Rediaccin asettamat muuttujat, kuten `SERVICE_IP`, `DB_IP` ja muut `<SERVICE>_IP`-nimet sekä `REDIACC_*`. Käytä yhteyden muodostamiseen palvelun nimeä ja kuunteluun osoitetta `0.0.0.0`.
3. Korvaa jokainen `REDIACC_SECRET_<KEY>`-muuttuja sekä `secrets:`-kohdan jokainen Rediaccin tarjoama tiedostopolku sovelluksen omalla `.env`-tiedostolla tai salaisuustiedostolla.
4. Siirrä nimetyt taltiot. Niiden tiedot ovat hakemistossa `.rediacc/docker/data/volumes/<volume>/_data`.
5. Aja käsin se, mitä Rediaccfile-tiedoston `up()` tekee ennen kuin se käynnistää kontit.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Lue komennon `docker compose config` tuloste ennen käynnistämistä. Se varoittaa jokaisesta muuttujasta, jota ei ole asetettu. Compose käynnistyy silti ja käyttää tyhjää arvoa, myös unohtuneen salaisuuden kohdalla.

Palvelujen nimet toimivat edelleen konttien välillä. Osoita sitten verkkotunnus uudelle palvelimelle ja käytä HTTPS:ää varten mitä tahansa käänteistä välityspalvelinta.

## Mitä tapahtuu paketin päättymisen jälkeen

| Mikä | Päättymisen jälkeen |
|---|---|
| Käynnissä olevat sovellukset | Pysyvät käynnissä, ja ne voi käynnistää uudelleen. Katso [Mitä kukin toiminto vaatii](/fi/docs/subscription-licensing-operations) |
| Lisenssien uusiminen | Jatkuu koneiden määrästä riippumatta |
| Rediaccin ylläpitämät varmuuskopiot | Uusia ei tehdä. Palauttaminen ja lataaminen toimivat 30 päivää, minkä jälkeen varmuuskopiot poistetaan. Muistutukset tulevat sähköpostilla |
| Varmuuskopiot asiakkaan omassa bucketissa | Tiedostot pysyvät bucketissa, mutta vain avoin Rediacc-tili voi lukea niitä. Lataa ne kuten vaiheessa 2, valitsimella `--from <store-id>` |
| Suljettu tili | Omistaja voi palauttaa sen 30 päivän ajan. Sen jälkeen tili ja sen tiedot poistetaan, konfiguraatiovarasto mukaan lukien |
