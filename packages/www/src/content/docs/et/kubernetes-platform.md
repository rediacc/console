---
title: "Kubernetese platvorm"
description: "Salvestus, toetatud distributsioonid, tõmmiseregister, teenuse URL-id ja komplekteeritud kolmanda osapoole tarkvara Rediacci klastritele."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: et
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetese platvorm

See leht kirjeldab, mida Rediacci klaster töökoormuste all pakub: salvestus, Kubernetese distributsioon, tõmmiste toomine ja teenuse URL-id. Käskude kohta vaata [Kubernetes](/et/docs/kubernetes) ja [Kubernetese klastrid](/et/docs/kubernetes-clusters).

## Salvestus

Iga hoidla püsiköited hargnevad teistest sõltumatult ja hargnemine jagab muutmata andmeid oma allikaga, nii et see on valmis sekunditega. Taustaprogramme on kaks:

- **Ceph.** Köited on Cephi plokktõmmised. Cephi kogumi loob Rediacc väljaspool Kubernetest ning iga klaster ja iga hargnemine saab eraldatuse jaoks oma nimeruumi. Ceph toetab ka tavalisi Dockeri hoidlaid.
- **Kohalik.** Cephita asub iga köide masina andmehoidlas.

Andmehoidla käskude kohta vaata [Serveri viide](/et/docs/server-reference-storage).

## Distributsioon

| Distributsioon | Olek |
|---|---|
| k3s | Vaikimisi, sisseehitatud ja Rediacci paigaldatud. Selle komplekteeritud Traefik ja koormusjaotur on Rediacci proksi kasuks keelatud. |
| Väline | Too kubeconfig. Tervisekontrollid ja kubeconfigi ligipääs töötavad ning elutsükli käsud teatavad, et need ei kehti. |

Klastri hargnemine ja migreerimine keelduvad töötamast distributsioonil, mis ei saa oma olekut sisse põimida, selge veaga.

## Tõmmiseregister

Valikuline läbikirjutav vahemälu juhtsõlmedel väldib ülesvoolu kiiruspiiranguid ja keelatud tõmbeid. See salvestab vahemällu docker.io, ghcr.io ja quay.io. Võrdõigusvõrgu peegel laseb sõlmedel jagada juba tõmmatud tõmmiseid ning see lülitatakse sisse käsuga `rdc cluster create --embedded-registry`. Register on ainult vahemälu ning hargnemised ja liigutused kannavad tõmmiseid, mis klastril juba on.

## Teenuse URL-id

Kubernetese hoidla URL-id panevad nimeruumi vasakpoolseimasse silti ja klastri teise:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

Cloudflare'i tokeniga katavad klastrit üks metamärgisertifikaat ja üks DNS-kirje. Nimeruumid ja hargnemised pärivad lähte metamärgisertifikaadi ja DNS-kirje, seega on hargnemise URL-id kohe elus. Ilma tokenita saab iga aadress [oma sertifikaadi](/et/docs/networking-tls). Ruuter avastab teenused, millel on märkused `rediacc.*`, mis on Dockeri siltide Kubernetese vaste. Vaata [Võrgundus](/et/docs/networking).

## Kolmanda osapoole tarkvara

Rediacc tarnib mitu kolmanda osapoole binaarfaili, nende hulgas k3s. Prindi nende versioonid, litsentsid ja lähtekoodi URL-id:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Seotud

- [Kubernetes](/et/docs/kubernetes)
- [Kubernetese klastrid](/et/docs/kubernetes-clusters)
- [Arhitektuur](/et/docs/architecture)
