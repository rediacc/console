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
sourceHash: "8b5c69a747065ee2"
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

Kokoa voi muuttaa käytön aikana. Käytä tietovaraston nimeä, jonka `rdc datastore list` tulostaa:

```bash
rdc datastore resize ds-server-1 --size 200G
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
| Irrota koneesta | `rdc datastore detach <datastore>` |
| Haarauta tietovarasto | `rdc datastore fork <datastore> --tag <tag>` |
| Poista | `rdc datastore delete <datastore>` |

## Aiheeseen liittyvää

- [Koneen käyttöönotto](/fi/docs/setup), aloitus kolmella komennolla
- [Arkkitehtuuri](/fi/docs/architecture), kahden taustajärjestelmän vertailu
- [Kubernetes](/fi/docs/kubernetes), klusterit ja pysyvät taltiot
- [Säilöt](/fi/docs/repositories), säilöjen luominen ja koon muuttaminen
