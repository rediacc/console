---
title: "Serveri viide: salvestus"
description: "Serveri andmehoidla taustaprogrammid: kohalik ketas või Ceph, mida hargnemised kummalgi maksavad ja juurutuskäsk klastri sõlmede jaoks."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: et
sourceHash: "fbbb0debae14fc8c"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Serveri viide: salvestus

Andmehoidla hoiab masina hoidlaid. See on kas kohalik, masina enda kettal ja vaikimisi valik, või toetatud välise Cephi klastriga. Taustaprogramm valitakse andmehoidla loomisel. Hoidlakäsud käituvad mõlemal ühtmoodi. Käskude ülevaate kohta vaata [Serveri viide: käsud](/et/docs/server-reference-commands).

## Andmehoidla lähtestamine

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Valikud ning teisaldamise ja kasutuselt eemaldamise käsud on lehel [Masina ülesseadmine: andmehoidla](/et/docs/setup-datastore).

## Kuidas hargnemised erinevad

- **Kohalik:** iga hoidla hargneb eraldi käsuga `rdc repo fork`.
- **Ceph:** hoidlad hargnevad samamoodi ja terve andmehoidla saab ka korraga hargneda käsuga `rdc datastore fork {datastore} --tag {tag}`.

Mõlemal jagab hargnemine muutmata andmeid oma allikaga, nii et see on valmis sekunditega olenemata suurusest ja võtab lisaketta ruumi ainult siis, kui see muutub. Mudeli kohta vaata [Arhitektuur](/et/docs/architecture).

Mõlemal taustaprogrammil on iga hoidla krüptitud oma võtmega. Nende all olevat Cephi köidet teist korda ei krüptita. Cephi taustaprogrammil sõltub sõlme mälu Cephi klastri enda häälestusest. Teine masin saab sama andmehoidla ühendada kirjutuskaitstuna, mis sobib peamiselt lugemisele mõeldud horisontaalseks skaleerimiseks.

## Cephi paketid openSUSE Leapil

Süsteemis openSUSE Leap 16.0 paigaldab Rediacc kinnitatud `ceph-common` ja `cephadm` ehituse ülesvoolu OBS-hoidlast. OBS hoiab ainult oma viimast ehitust, seega kinnitatud ehitus kaob, kui OBS uuesti ehitab. Koopiast paigaldamiseks pane üks URL faili `/etc/rediacc/ceph-zypper-mirror` esimesele reale:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Peegel peab serveerima OBS-hoidlat muutmata kujul, sest allkirjakontrollid jäävad sisse. Uuesti allkirjastatud hoidlast keeldutakse. Keskkonnamuutuja `REDIACC_CEPH_ZYPPER_MIRROR` kirjutab faili üle ja kehtetu väärtus ignoreeritakse logirea kirjutamisega.

## Klastri sõlmed

Klastri sõlmes pole vaja midagi sisestada. `rdc repo up` rakendab hoidla kaustas `manifests/` olevad failid hoidla nimeruumi. `kubectl` kasutamiseks käivita see töökohas klastri kubeconfig-failiga:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Kasutaja töövoog on lehel [Kubernetes](/et/docs/kubernetes), mida juhivad `rdc cluster` ja hoidlakäsud.

## Seotud

- [Serveri viide](/et/docs/server-reference)
- [Kubernetese platvorm](/et/docs/kubernetes-platform)
- [Masina ülesseadmine](/et/docs/setup)
