---
title: "Referenca za poslužitelj: pohrana"
description: "Pozadinski sustavi spremišta podataka na poslužitelju: lokalni disk ili Ceph, koliko prostora forkovi zauzimaju na svakome i naredba za postavljanje na čvorovima klastera."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: hr
sourceHash: "fbbb0debae14fc8c"
---

# Referenca za poslužitelj: pohrana

Spremište podataka sadrži repozitorije stroja. Ono je ili lokalno, na vlastitom disku stroja, što je zadano, ili se oslanja na vanjski Ceph klaster. Pozadinski sustav bira se pri stvaranju spremišta podataka. Naredbe za repozitorije ponašaju se jednako na oba. Pregled naredbi nalazi se na stranici [Referenca za poslužitelj: naredbe](/hr/docs/server-reference-commands).

## Inicijalizacija spremišta podataka

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Opcije te naredbe za premještanje i povlačenje opisane su na stranici [Spremišta podataka](/hr/docs/setup-datastore).

## Po čemu se forkovi razlikuju

- **Lokalno:** svaki se repozitorij forka zasebno naredbom `rdc repo fork`.
- **Ceph:** repozitoriji se forkaju na isti način, a naredbom `rdc datastore fork {datastore} --tag {tag}` može se odjednom forkati i cijelo spremište podataka.

Na oba sustava fork dijeli nepromijenjene podatke sa svojim izvorom, pa je spreman za nekoliko sekundi bez obzira na veličinu, a dodatni disk zauzima tek kako se mijenja. Model opisuje stranica [Arhitektura](/hr/docs/architecture).

Na oba pozadinska sustava svaki je repozitorij šifriran vlastitim ključem. Ceph volumen ispod njih ne šifrira se drugi put. Memorija čvora na pozadinskom sustavu Ceph ovisi o postavkama samog Ceph klastera. Drugi stroj može isto spremište podataka priključiti samo za čitanje, što je pogodno za skaliranje radnih opterećenja koja uglavnom čitaju.

## Ceph paketi na sustavu openSUSE Leap

Na sustavu openSUSE Leap 16.0 Rediacc instalira fiksiranu verziju paketa `ceph-common` i `cephadm` iz izvornog OBS repozitorija. OBS čuva samo najnoviju verziju, pa fiksirana nestaje kad OBS ponovno izgradi pakete. Za instalaciju iz kopije upišite jedan URL u prvi redak datoteke `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Zrcalni poslužitelj mora posluživati OBS repozitorij u neizmijenjenom obliku, jer provjere potpisa ostaju uključene. Ponovno potpisan repozitorij odbija se. Varijabla okruženja `REDIACC_CEPH_ZYPPER_MIRROR` ima prednost pred datotekom, a neispravna vrijednost zanemaruje se uz zapis u dnevniku.

## Čvorovi klastera

Na čvoru klastera ne treba ništa upisivati. `rdc repo up` primjenjuje datoteke iz mape `manifests/` repozitorija na njegov imenski prostor. Za rad s `kubectl` pokrenite ga na radnoj stanici s kubeconfigom klastera:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Tijek rada za korisnika opisan je na stranici [Kubernetes](/hr/docs/kubernetes), a provodi se naredbama `rdc cluster` i naredbama za repozitorije.

## Povezano

- [Referenca za poslužitelj](/hr/docs/server-reference)
- [Kubernetes platforma](/hr/docs/kubernetes-platform)
- [Postavljanje stroja](/hr/docs/setup)
