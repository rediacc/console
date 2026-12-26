---
title: Tallennus ja salaus
description: Miten säilöt salataan levossa avaimella, jota säilytetään asiakkaan konfiguraatiossa, kaksi tietovaraston taustajärjestelmää ja Kubernetes-säilöt
category: Concepts
tags:
  - repositories
  - storage
subcategory: architecture
order: 0.1
language: fi
sourceHash: "f5d9b49f65289ae0"
---

# Tallennus ja salaus

Kummassakin tallennuksen taustajärjestelmässä jokainen säilö on salattu levossa omalla avaimellaan, ja avainta säilytetään asiakkaan konfiguraatiossa. Säilöt ovat konekohtaisessa tietovarastossa. Tällä sivulla kerrotaan, mitä salaus suojaa, sekä esitellään kaksi tietovaraston taustajärjestelmää ja Kubernetes-säilöt. Kokonaisrakenne on kuvattu sivulla [Arkkitehtuuri](/fi/docs/architecture).

Säilöt tallennetaan palvelimen tietovarastoon (oletuksena `/mnt/rediacc`). Jokainen säilö:

1. Saa satunnaisesti luodun salalauseen, jota kutsutaan levyavaimeksi.
2. Salataan kokonaisuutena: niin sovellustiedot, Docker-levykuvat kuin taltiotkin.
3. Avataan vain siksi aikaa, kun se on liitettynä, ja vain omalla levyavaimellaan.

Levyavain tallennetaan CLI:n konfiguraatioon eikä **koskaan** palvelimelle. Siksi kukaan ei voi lukea tietoja ilman sitä, kun sovellus on pysäytetty ja lukittu, ei edes sellainen, jolla on palvelimen root-oikeudet tai kopio sen levyistä. Kun sovellus on käynnissä, palvelimen root-oikeudet omaava henkilö voi lukea ne. Kun automaattikäynnistys on käytössä, palvelimelle jää toissijainen avain, jotta säilö liitetään käynnistyksen yhteydessä. Katso [Automaattikäynnistys](/fi/docs/services-autostart).

## Tallennuksen taustajärjestelmät

Taustajärjestelmä valitaan kerran, kun tietovarasto luodaan.

| Taustajärjestelmä | Missä tiedot ovat | Haaraumat |
|---|---|---|
| **Local** (oletus) | Tietovarasto koneen omalla levyllä | Valmis sekunneissa koosta riippumatta, levytilaa kuluu lisää vain haarauman muuttuessa |
| **Ceph RBD** | Levykuva ulkoisessa Ceph-klusterissa | Sama, ja lisäksi koko tietovaraston voi haarauttaa kerralla komennolla `rdc datastore fork` |

Kummassakin taustajärjestelmässä säilön malli on sama, joten `repo`-komennot, varmuuskopiot ja haaraumat toimivat samalla tavalla. Cephissä asiakkaat on eristetty toisistaan Ceph-klusterin sisällä. Jokainen säilö on salattu omalla avaimellaan kummassakin taustajärjestelmässä. Niiden alla olevaa Ceph-taltiota ei salata toiseen kertaan. Kummankin taustajärjestelmän alustaminen neuvotaan sivulla [Koneen käyttöönotto](/fi/docs/setup), ja tietovaraston komennot löytyvät sivulta [Palvelinviite](/fi/docs/server-reference).

## Kubernetes-säilöt

Koneella voi olla myös **klustereita**. Klusteri on ulompi yksikkö, ja Kubernetes-säilö on sen sisällä oleva nimiavaruus.

- Klusteri tiloineen ja tietoineen haarautetaan ja siirretään yhtenä kokonaisuutena.
- Kubernetes-säilö on nimiavaruus `<repo>` ja sen taltiot. Kunkin säilön pysyvät taltiot haarautetaan muista säilöistä riippumatta.
- `KUBECONFIG` asetetaan samaan tapaan kuin `DOCKER_HOST` Docker-säilöille.

`rdc cluster fork` kloonaa kokonaisen klusterin tietoineen, ja `rdc cluster migrate` siirtää sen lyhyellä vaihtokatkolla toiselle koneelle, joka käyttää samaa Ceph-tallennustilaa. Malli, komennot ja mitatut vaihtoajat ovat sivulla [Kubernetes](/fi/docs/kubernetes).

## Aiheeseen liittyvää

- [Arkkitehtuuri](/fi/docs/architecture)
- [Koneen käyttöönotto](/fi/docs/setup)
- [Kubernetes](/fi/docs/kubernetes)
