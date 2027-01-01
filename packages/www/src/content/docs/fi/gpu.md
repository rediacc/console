---
title: "Näytönohjaimet (GPU)"
description: "Anna säilölle pääsy näytönohjaimeen CDI-laitevaltuutuksella: listaa koneen näytönohjaimet, myönnä ja mitätöi valtuutuksia, varaa kortti yksinoikeudella ja käytä WSL:ssä."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: fi
sourceHash: "caa11265c095095e"
---

# Näytönohjaimet (GPU)

Säilö pääsee näytönohjaimeen vain **laitevaltuutuksella**. Kone julkaisee näytönohjaimensa nimettyinä laitteina, ja ylläpitäjä myöntää säilölle nimet, joita se saa käyttää. Säilö, jolla ei ole valtuutusta, ei saa näytönohjainta, ja [haarauma](/fi/docs/repositories) aloittaa ilman valtuutusta, vaikka sen emosäilöllä olisi sellainen.

Laitteiden nimet noudattavat Docker 25:n ja uudempien käyttämää Container Device Interface (CDI) -määrittelyä muodossa `<vendor>/<class>=<device>`, esimerkiksi `nvidia.com/gpu=all`.

## Näin valtuutus toimii

Jokainen säilö ajaa omaa Docker-daemoniaan, joka hylkää kaikki tavat liittää laitteistoa konttiin, joten komennon `docker run` valitsimet eivät voi tavoittaa näytönohjainta. Valtuutus on ainoa keino.

- Valtuutus nimeää täsmälleen yhden laitteen: `nvidia.com/gpu=all` sallii tuon nimen eikä nimeä `nvidia.com/gpu=0`.
- Se tulee voimaan seuraavassa Docker-pyynnössä ilman daemonin uudelleenkäynnistystä.
- Väärin kirjoitettu nimi hylätään, kun valtuutus kirjoitetaan.
- Haaraumat ja kopiot tarvitsevat oman valtuutuksensa.

## Koneen valmistelu

`rdc machine setup <machine>` tunnistaa koneen näytönohjaimet. Kun koneessa on NVIDIA-näytönohjain, käyttöönotto asentaa myös NVIDIA Container Toolkitin ja julkaisee sen laitteet, ja se päivittää ne jokaisella käyttöönottokerralla, jotta ne seuraavat ajurimuutoksia.

Laitteiden nimet:

- NVIDIA: `nvidia.com/gpu=all` ja yksi nimi korttia kohti.
- Mikä tahansa renderöintilaite ilman valmistajan ohjelmistoa isäntäkoneella: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` korttia kohti tai `all`. AMD-laskenta vaatii ROCm-kirjastot konttilevykuvan sisällä.

## Listaaminen, myöntäminen ja mitätöiminen

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` näyttää jokaisen näytönohjaimen nimen, ajuriversion, muistin ja alustan (natiivi tai WSL), jokaisen myönnettävissä olevan laitenimen ja kutakin käyttävät säilöt. Lisää `-o json`, niin saat koko luettelon. Sekä `grant` että `revoke` voidaan toistaa eri `--device`-arvoilla.

Valtuutuksen jälkeen `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` toimii kyseisessä säilössä. Ilman valtuutusta se hylätään, ja viesti nimeää puuttuvan valtuutuksen. Laite, jonka valtuutus on mitätöity, jää konteille, joilla se jo on, kunnes ne käynnistetään uudelleen.

## Yksinoikeudelliset valtuutukset

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Yksinoikeudellinen valtuutus varaa laitteen yhdelle säilölle: se hylätään, jos toisella säilöllä on jo kyseinen nimi, ja myöhemmät saman nimen valtuutukset hylätään niin kauan kuin se on voimassa. Se on varaus, ei ajoittaja, joten valtuutetun säilön kontit jakavat kortin edelleen keskenään.

## Isäntäkoneen työkalut Rediaccfilessa

Funktiosta `up()` tai `down()` kutsuttu isäntäkoneen työkalu, kuten `nvidia-smi`, käyttää samaa valtuutusta. Ilman sitä työkalu epäonnistuu, koska laite puuttuu, ja lokissa mainitaan valtuutuskomento. Työkalu, joka tarvitsee muutakin kuin laitteen, vaatii polkuvaltuutuksen, katso [Oikeudet](/fi/docs/services-privileges).

## Kirjoitusasut, jotka hylätään aina

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, raa'at `/dev/dri`- tai `/dev/kfd`-laitteet, liitokset hakemiston `/dev` alle ja laitteiden cgroup-säännöt hylätään kaikki, oli valtuutus tai ei. Käytä sen sijaan CDI-nimeä (`--device nvidia.com/gpu=all`, tai `devices:` compose-tiedostossa, tai `rediacc.io/dri=renderD128`). `group_add` arvolla `video` tai `render` hyväksytään, mutta se ei myönnä mitään.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

WSL2:ssa näytönohjaimen tarjoaa Windows-ajuri. Kone ilmoittaa alustakseen `wsl`, ja käyttöönotto julkaisee NVIDIA-laitteet WSL-muodossa. Windowsin ajuripäivitys huomioidaan, kun `rdc machine setup` suoritetaan seuraavan kerran. Myöntäminen, listaaminen ja mitätöiminen toimivat kuten natiivikoneella.

## Aiheeseen liittyvää

- [Oikeudet ja capabilityt](/fi/docs/services-privileges)
- [Palvelut](/fi/docs/services)
- [Säilöt](/fi/docs/repositories)
