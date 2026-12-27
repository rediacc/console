---
title: "Kubernetes-alusta"
description: "Rediacc-klustereiden tallennustila, tuetut jakelut, levykuvien rekisteri, palvelujen URL-osoitteet ja mukana toimitettavat kolmansien osapuolten ohjelmistot."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: fi
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes-alusta

Tällä sivulla kerrotaan, mitä Rediacc-klusteri tarjoaa työkuormien alla: tallennustilan, Kubernetes-jakelun, levykuvien noudot ja palvelujen URL-osoitteet. Komennot löydät sivuilta [Kubernetes](/fi/docs/kubernetes) ja [Kubernetes-klusterit](/fi/docs/kubernetes-clusters).

## Tallennustila

Jokaisen säilön pysyvät taltiot haarautuvat muista riippumatta, ja haarauma jakaa muuttumattomat tiedot lähteensä kanssa, joten se on valmis sekunneissa. Taustajärjestelmiä on kaksi:

- **Ceph.** Taltiot ovat Cephin lohkolevykuvia. Rediacc pystyttää Ceph-varannon Kubernetesin ulkopuolelle, ja jokainen klusteri ja haarauma saa eristyksen vuoksi oman nimiavaruuden. Ceph toimii myös tavallisten Docker-säilöjen taustana.
- **Paikallinen.** Ilman Cephiä jokainen taltio sijaitsee koneen tietovarastossa.

Tietovaraston komennot löydät sivulta [Palvelinviite: tallennustila](/fi/docs/server-reference-storage).

## Jakelu

| Jakelu | Tila |
|---|---|
| k3s | Oletus, sisäänrakennettu ja Rediaccin asentama. Sen mukana tulevat Traefik ja kuormantasain on poistettu käytöstä, koska niiden tehtävän hoitaa Rediaccin välityspalvelin. |
| Ulkoinen | Tuo kubeconfig. Kuntotarkistukset ja kubeconfig-käyttö toimivat, ja elinkaarikomennot ilmoittavat, etteivät ne koske sitä. |

Klusterin haarauttaminen ja siirtäminen eivät toimi jakelulla, joka ei voi sisällyttää tilaansa, ja ne antavat selkeän virheen.

## Levykuvien rekisteri

Ohjaussolmuihin voi ottaa käyttöön välimuistin (pull-through cache), jolla vältetään lähderekisterien pyyntörajat ja hylätyt noudot. Se pitää välimuistissa rekisterit docker.io, ghcr.io ja quay.io. Vertaispeili antaa solmujen jakaa jo noudettuja levykuvia, ja se otetaan käyttöön komennolla `rdc cluster create --embedded-registry`. Rekisteri on vain välimuisti, ja haaraumat ja siirrot kuljettavat mukanaan klusterissa jo olevat levykuvat.

## Palvelujen URL-osoitteet

Kubernetes-säilöjen URL-osoitteissa nimiavaruus on vasemmanpuoleisimmassa osassa ja klusteri toisessa:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Cloudflare-tunnuksen kanssa yksi jokerimerkkivarmenne ja yksi DNS-tietue kattavat klusterin. Nimiavaruudet ja haaraumat perivät emon jokerimerkkivarmenteen ja DNS-tietueen, joten haaraumien URL-osoitteet toimivat heti. Ilman tunnusta jokainen osoite saa [oman varmenteen](/fi/docs/networking-tls). Reititin löytää palvelut, joilla on `rediacc.*`-annotaatiot. Ne vastaavat Kubernetesissa Dockerin labeleita. Katso [Verkko](/fi/docs/networking).

## Kolmansien osapuolten ohjelmistot

Rediacc toimittaa mukana useita kolmansien osapuolten binäärejä, muun muassa k3s:n. Tulosta niiden versiot, lisenssit ja lähdekoodin URL-osoitteet:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Aiheeseen liittyvää

- [Kubernetes](/fi/docs/kubernetes)
- [Kubernetes-klusterit](/fi/docs/kubernetes-clusters)
- [Arkkitehtuuri](/fi/docs/architecture)
