---
title: "Kubernetes"
description: "Aja Kubernetesia samalla säilömallilla kuin Dockeria: säilö on nimiavaruus, ja käynnissä olevan klusterin voi haarauttaa tai siirtää tietoineen."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: fi
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes-klusterit noudattavat samaa mallia kuin Docker-säilöt. Klusteri on nimetty joukko koneita, säilö on sen sisäinen nimiavaruus, ja haaraumat kopioivat tiedot välittömästi. Käynnissä olevan klusterin tietoineen voi haarauttaa tai siirtää lyhyellä vaihdolla toiselle koneelle samassa Ceph-tallennustilassa. Työkuormat käynnistyvät kohteessa uudelleen, joten kyse on mitatusta vaihdosta eikä katkottomasta siirrosta. Siirto toisessa Ceph-tallennustilassa olevaan klusteriin on kokeellinen: komento tukee sitä, mutta sitä ei ole testattu päästä päähän.

Klusteri ajaa [k3s](https://k3s.io/)-jakelua, jonka Rediacc asentaa ja hallinnoi.

## Käsitteet

| Käsite | Docker-säilö | Kubernetes-säilö |
|---|---|---|
| Ajoympäristö | Eristetty Docker-daemon | Nimiavaruus klusterissa |
| Ympäristömuuttuja | `DOCKER_HOST` | `KUBECONFIG` |
| Käyttöönoton tekee | `renet compose` Rediaccfilessä | Hakemiston `manifests/` tiedostot, jotka `rdc repo up` soveltaa |
| Haarauma | Säilön kopio | Nimiavaruuden ja sen taltioiden kopio |
| Koko ympäristön kopio | Ei koske | `rdc cluster fork`, `rdc cluster migrate` |

Klusterisolmut rekisteröidään tavallisina koneina, joiden nimi on `<cluster>-<pool>-<n>`. Tila- ja päätekomennot toimivat niillä sellaisinaan. Varmuuskopiot kopiovarastoon kattavat vain Docker-säilöt: klusterin säilöt eivät sisälly niihin.

## Luo säilö klusteriin

Säilön sijoituspaikka ratkaisee sen ajoympäristön. Erillistä tyyppivalitsinta ei ole.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Useimmat säilökomennot hyväksyvät Kubernetes-säilön ja selvittävät sen sijainnin itse: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` ja muut. Kun haluat käyttää suoraan `kubectl`-komentoa:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Käyttöönotto klusterissa

`rdc repo up` soveltaa säilön `manifests/`-kansion jokaisen tiedoston säilön nimiavaruuteen ja ajaa sen jälkeen Rediaccfilen `up()`-funktion. Alikansioita ei lueta. Rediaccfile ei tarvitse komentoa manifesteille:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` on asetettu kummassakin funktiossa, `DOCKER_HOST` ei. Rediaccfile, joka sisältää komennon `renet compose`, hylätään klusterissa, joten yksi Rediaccfile ei voi palvella sekä konetta että klusteria. Rediacc ei muunna compose-tiedostoa manifesteiksi.

## Haarauta säilö

```bash
rdc repo fork orders --tag joseph
```

Tämä luo nimiavaruuden `orders-joseph` samaan klusteriin, kopioi kaikki taltiot ja ottaa työkuormat käyttöön. Cloudflare-tunnuksen kanssa haarauman URL toimii heti emosäilön jokerimerkkivarmenteella. Haaraumat kopioivat aina tiedot ja valmistuvat sekunneissa tietomäärästä riippumatta. URL-osoitteista kerrotaan sivulla [Verkko](/fi/docs/networking).

## Haarauta tai siirrä koko klusteri

Koko klusterin toiminnot koskevat koko ympäristöä kaikkine säilöineen:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopio on kaatumisen suhteen eheä, kuin sähkökatkon jäljiltä. Oletuksena klusterin haarauma pitää kirjoitukset väliaikaisessa päällekerroksessa (`--writes local`). Pysyvän kloonin saat valitsimella `--writes ceph`. Haarauman kohteen on oltava eri klusteri, koska kaksi klusteria ei voi jakaa samaa isäntäkonetta.

## Aiheeseen liittyvää

- [Kubernetes-klusterit](/fi/docs/kubernetes-clusters): määrittele, provisioi, skaalaa ja ota tilannevedos
- [Kubernetes-alusta](/fi/docs/kubernetes-platform): tallennustila, jakelu, rekisteri ja URL-osoitteet
- [Verkko](/fi/docs/networking)
- [Arkkitehtuuri](/fi/docs/architecture)
