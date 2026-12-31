---
title: "Palvelinviite: tallennustila"
description: "Palvelimen tietovaraston taustajärjestelmät: paikallinen levy tai Ceph, mitä haarauma vie kummassakin ja klusterisolmujen käyttöönottokomento."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: fi
sourceHash: "fbbb0debae14fc8c"
---

# Palvelinviite: tallennustila

Tietovarasto sisältää koneen säilöt. Se on joko paikallinen, koneen omalla levyllä (oletus), tai sen taustalla on ulkoinen Ceph-klusteri. Taustajärjestelmä valitaan, kun tietovarasto luodaan. Säilökomennot toimivat kummassakin samalla tavalla. Komentojen yleiskuva on sivulla [Palvelinviite: komennot](/fi/docs/server-reference-commands).

## Alusta tietovarasto

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Valitsimet sekä siirto- ja käytöstäpoistokomennot ovat sivulla [Tietovarastot](/fi/docs/setup-datastore).

## Miten haaraumat eroavat

- **Paikallinen:** jokainen säilö haarautetaan erikseen komennolla `rdc repo fork`.
- **Ceph:** säilöt haarautetaan samalla tavalla, ja lisäksi koko tietovaraston voi haarauttaa kerralla komennolla `rdc datastore fork {datastore} --tag {tag}`.

Kummassakin haarauma jakaa muuttumattoman datan lähteensä kanssa, joten se on valmis sekunneissa koosta riippumatta ja vie lisää levytilaa vain sitä mukaa kuin se muuttuu. Malli on kuvattu sivulla [Arkkitehtuuri](/fi/docs/architecture).

Kummassakin taustajärjestelmässä jokainen säilö salataan omalla avaimellaan. Niiden alla olevaa Ceph-taltiota ei salata toiseen kertaan. Ceph-taustajärjestelmässä solmun muistinkäyttö noudattaa Ceph-klusterin omaa viritystä. Toinen kone voi liittää saman tietovaraston vain luku -tilassa, mikä sopii lukupainotteiseen laajentamiseen.

## Ceph-paketit openSUSE Leapissa

openSUSE Leap 16.0:ssa Rediacc asentaa kiinnitetyn `ceph-common`- ja `cephadm`-version ylävirran OBS-pakettivarastosta. OBS säilyttää vain uusimman koontiversionsa, joten kiinnitetty versio katoaa, kun OBS koostaa paketit uudelleen. Kun haluat asentaa kopiosta, kirjoita yksi URL tiedoston `/etc/rediacc/ceph-zypper-mirror` ensimmäiselle riville:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Peilin on tarjottava OBS-pakettivarasto muuttamattomana, koska allekirjoitusten tarkistukset pysyvät käytössä. Uudelleen allekirjoitettu pakettivarasto hylätään. Ympäristömuuttuja `REDIACC_CEPH_ZYPPER_MIRROR` ohittaa tiedoston, ja virheellinen arvo jätetään huomiotta ja siitä kirjataan lokirivi.

## Klusterisolmut

Klusterisolmulla ei tarvitse kirjoittaa mitään. `rdc repo up` soveltaa säilön `manifests/`-kansion tiedostot säilön nimiavaruuteen. Jos haluat käyttää `kubectl`-työkalua, aja se työasemalla klusterin kubeconfig-tiedostolla:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Käyttäjän työnkulku on kuvattu sivulla [Kubernetes](/fi/docs/kubernetes), ja sitä ohjataan komennolla `rdc cluster` ja säilökomennoilla.

## Aiheeseen liittyvää

- [Palvelinviite](/fi/docs/server-reference)
- [Kubernetes-alusta](/fi/docs/kubernetes-platform)
- [Koneen käyttöönotto](/fi/docs/setup)
