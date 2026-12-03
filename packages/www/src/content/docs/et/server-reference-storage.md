---
title: "Serveri viide: salvestus"
description: "Serveri andmehoidla taustaprogrammid: kohalik BTRFS või Ceph RBD, kuidas hargnemised kummalgi töötavad ja renet kube klastri sõlmede jaoks."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: et
sourceHash: "ea0b21e091249d17"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Serveri viide: salvestus

Andmehoidla hoiab masina hoidlaid. See on kas kohalik, masina kettal olev BTRFS-failisüsteem ja vaikimisi valik, või toetatud välise Cephi klastriga RBD-tõmmise kaudu. Taustaprogramm valitakse andmehoidla lähtestamisel. Hoidlakäsud käituvad mõlemal ühtmoodi. Käskude ülevaate kohta vaata [Serveri viide: käsud](/et/docs/server-reference-commands).

## Andmehoidla lähtestamine

```bash
# Local backend (default)
renet datastore init --size 50G

# Ceph backend: BTRFS on an RBD image from an external Ceph cluster
renet datastore init --backend ceph --pool rbd --image {name} --cluster ceph
```

## Kuidas hargnemised erinevad

- **Kohalik:** hargnemine on hoidla tõmmise BTRFS-i reflink.
- **Ceph:** hargnemine on RBD hetktõmmis, kaitstud ja kloonitud. Loo see andmehoidla tasandil käsuga `renet datastore fork --parent {image} --tag {tag}`.

Mõlemad on kirjutamisel kopeerivad ja konstantse ajaga olenemata andmete mahust. Mudeli kohta vaata [Arhitektuur](/et/docs/architecture).

Cephi taustaprogrammil pole tõmmisepõhist krüptimiskihti, seega sõltub sõlme mälu Cephi deemoni häälestusest. Teine klient saab sama tõmmise kaardistada kirjutuskaitstuna kohaliku kirjutamisel kopeeriva kattega, mis sobib peamiselt lugemisele mõeldud horisontaalseks skaleerimiseks.

## Cephi paketid openSUSE Leapil

Süsteemis openSUSE Leap 16.0 paigaldab `renet ceph install` kinnitatud `ceph-common` ja `cephadm` ehituse ülesvoolu OBS-hoidlast. OBS hoiab ainult oma viimast ehitust, seega kinnitatud ehitus kaob, kui OBS uuesti ehitab. Koopiast paigaldamiseks pane üks URL faili `/etc/rediacc/ceph-zypper-mirror` esimesele reale:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Peegel peab serveerima OBS-hoidlat muutmata kujul, sest allkirjakontrollid jäävad sisse. Uuesti allkirjastatud hoidlast keeldutakse. Keskkonnamuutuja `REDIACC_CEPH_ZYPPER_MIRROR` kirjutab faili üle ja kehtetu väärtus ignoreeritakse logirea kirjutamisega.

## Klastri sõlmed

Klastri sõlmes on `renet kube` käsu `renet compose` vaste. See seab `KUBECONFIG` ja rakendab manifeste või Helmi diagramme Rediaccfile'i funktsioonist `up()`:

```bash
sudo renet kube apply -f manifests/      # apply into the repository's namespace
sudo renet kube -- get pods              # kubectl in the pinned namespace
```

Kasutaja töövoog on lehel [Kubernetes](/et/docs/kubernetes), mida juhivad `rdc cluster` ja hoidlakäsud.

## Seotud

- [Serveri viide](/et/docs/server-reference)
- [Kubernetese platvorm](/et/docs/kubernetes-platform)
- [Masina ülesseadmine](/et/docs/setup)
