---
title: "Tietovarastot"
description: "Mitoita ja kasvata tallennusvarantoa, joka sisältää salatut säilöt, ja valitse sille taustajärjestelmä."
category: "Guides"
tags:
  - getting-started
  - storage
subcategory: setup
order: 3.1
language: fi
sourceHash: "b56c2d2afe204f83"
sourceCommit: "2f862d4996e8bf886c48d1cca4fb1194f1e7fbf7"
---

# Tietovarastot

Tietovarasto on koneen tallennusvaranto, joka sisältää sen salatut säilöt. `rdc machine setup` luo oletuksena paikallisen tietovaraston palvelimen omalle levylle. Tämä taustajärjestelmä sopii lähes kaikkiin yhden koneen käyttöönottoihin eikä tarvitse muuta kuin palvelimen.

## Mitoita tietovarasto

Komennon `rdc machine setup` valitsin `--datastore-size` ottaa vastaan prosenttiosuuden käytettävissä olevasta levytilasta (`95%`, oletus) tai absoluuttisen koon, kuten `50G` tai `1T`. Säilöt mitoitetaan erikseen komennon `repo create` yhteydessä, ja niitä voi kasvattaa käytön aikana, joten ylimitoitus ei ole tarpeen.

Tarkista koneen vapaa tila:

```bash
rdc machine status server-1 --system
```

## Kasvata tietovarastoa

Paikallisen lisätietovaraston, siis sellaisen, jonka `rdc datastore list` tulostaa, kokoa muutetaan sen ollessa poissa käytöstä. Pysäytä sen säilöt, irrota se, muuta sen kokoa ja liitä se uudelleen:

```bash
rdc datastore detach ds-server-1
rdc datastore resize ds-server-1 --size 200G
rdc datastore attach ds-server-1 --to server-1
```

Jos koon muuttaminen keskeytyy, aja sama komento uudelleen. Se tekee loppuun sen, mikä jäi kesken.

Cephissä oleva tietovarasto voi vain kasvaa, ja se kasvaa liitettynä ollessaan. Aja tämä koneella, jolla se on:

```bash
sudo renet datastore expand --name ds-server-1 --size 200G
```

Tietovarasto, jonka `rdc machine setup` luo, ei ole tuossa luettelossa. Kasvata sitä käytön aikana itse koneella:

```bash
sudo renet datastore expand --path /mnt/rediacc --size 200G
```

Tietovaraston sisällä olevia säilöjen taltioita kasvatetaan erikseen komennolla `rdc repo expand` (käynnissä) tai `rdc repo resize` (pysäytetty).

## Käytä Cephiä jaettuun tallennustilaan

Jos tarvitset jaettua tai vaakasuunnassa skaalautuvaa tallennustilaa, luo tietovarasto sen sijaan ulkoiseen Ceph-klusteriin. Tietovarasto sijaitsee Cephin lohkolevykuvassa (RBD), sen voi siirtää koneiden välillä, ja haarauttaminen siinä on yhtä nopeaa kuin paikallisessa tietovarastossa.

```bash
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image datastore-server1 --size 100G
```

| Valitsin | Kuvaus |
|--------|-------------|
| `--backend <type>` | `local` (koneen omalla levyllä, pysyy koneella) tai `rbd` (Ceph, siirrettävissä koneiden välillä) |
| `--pool <name>` | Ceph-varanto, oletuksena `rbd` |
| `--image <name>` | RBD-levykuvan nimi, oletuksena tietovaraston nimi |
| `--cluster <name>` | Sitoo tietovaraston Kubernetes-klusteriin; silloin se sisältää vain Kubernetes-säilöjä |

Konfiguraatioon tallennetaan vain varannon ja levykuvan nimet. Cephin avaintiedostot (keyring) pysyvät koneilla.

## Luo säilö nimettyyn tietovarastoon

```bash
rdc repo create my-app --datastore ds-server-1 --size 10G
```

## Siirrä tietovarasto tai poista se käytöstä

| Tehtävä | Komento |
|------|---------|
| Näytä tila | `rdc datastore status <datastore>` |
| Liitä toiseen koneeseen | `rdc datastore attach <datastore> --to <machine>` |
| Ota haltuun koneelta, jota ei enää ole | `rdc datastore attach <datastore> --to <machine> --force` |
| Irrota koneesta | `rdc datastore detach <datastore>` |
| Haarauta tietovarasto | `rdc datastore fork <datastore> --tag <tag>` |
| Poista | `rdc datastore delete <datastore>` |

Cephissä oleva tietovarasto kuuluu yhdelle koneelle kerrallaan. `--force` sulkee vanhan koneen ulos, ja kun se palaa, se jättää tietovaraston rauhaan. Tämä edellyttää ajantasaista versiota jokaisella tietovarastoa käyttävällä koneella: päivitä jokainen komennolla `rdc machine setup <machine>` ja käynnistä se kerran uudelleen. Vanhempi versio ei tiedä, kenelle tietovarasto kuuluu, ja voi liittää sen toiseen kertaan, mikä tuhoaa datan. Lisäksi se käyttää yhtä Ceph-yhteyttä kaikille tietovarastoilleen, joten kun se suljetaan ulos yhdestä, myös muut pysähtyvät.

Kun omistajaksi ei ole kirjattu mitään konetta, vanhempi versio on voinut käyttää tietovarastoa viimeksi, ja pelkkä `--force` hylätään. Lisää `--old-machine-is-gone` vain, kun kyseinen kone pysyy sammutettuna tai ei enää koskaan käynnistä vanhaa versiotaan. Haaraumaa ei voi ottaa haltuun koneelta, jota ei enää ole: tee sen emosta uusi haarauma.

Jokaisen koneen Ceph-avain tarvitsee oikeudet (caps) `mon 'profile rbd'` ja `osd 'profile rbd pool=<pool>'`. Suppeammalla avaimella tietovarasto jää uudelleenkäynnistyksen jälkeen irrotetuksi, ja `--force` hylätään.

## Aiheeseen liittyvää

- [Koneen käyttöönotto](/fi/docs/setup), aloitus kolmella komennolla
- [Arkkitehtuuri](/fi/docs/architecture), kahden taustajärjestelmän vertailu
- [Kubernetes](/fi/docs/kubernetes), klusterit ja pysyvät taltiot
- [Säilöt](/fi/docs/repositories), säilöjen luominen ja koon muuttaminen
