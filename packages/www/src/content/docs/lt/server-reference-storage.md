---
title: "Serverio žinynas: duomenų saugykla"
description: "Duomenų talpyklos tipai serveryje: vietinis diskas arba Ceph, kiek vietos kiekviename užima atšakos ir klasterio mazgų diegimo komanda."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: lt
sourceHash: "fbbb0debae14fc8c"
---

# Serverio žinynas: duomenų saugykla

Duomenų talpykloje laikomos įrenginio saugyklos. Ji yra arba vietinė, paties įrenginio diske (numatytasis variantas), arba išoriniame Ceph klasteryje. Tipas pasirenkamas kuriant duomenų talpyklą. Saugyklų komandos abiem atvejais veikia vienodai. Komandų apžvalgą žr. [Serverio žinynas: komandos](/lt/docs/server-reference-commands).

## Duomenų talpyklos sukūrimas

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Parinktys ir perkėlimo bei eksploatacijos nutraukimo komandos aprašytos puslapyje [Duomenų talpyklos](/lt/docs/setup-datastore).

## Kuo skiriasi atšakos

- **Vietinė:** kiekviena saugykla atšakojama atskirai su `rdc repo fork`.
- **Ceph:** saugyklos atšakojamos taip pat, o visą duomenų talpyklą galima atšakoti iš karto su `rdc datastore fork {datastore} --tag {tag}`.

Abiem atvejais atšaka nepasikeitusiais duomenimis dalijasi su šaltiniu, todėl bet kokio dydžio atšaka paruošiama per kelias sekundes ir papildomos vietos diske užima tik tiek, kiek keičiasi. Apie modelį žr. [Architektūra](/lt/docs/architecture).

Abiejuose tipuose kiekviena saugykla šifruojama savo raktu. Po jomis esantis Ceph tomas antrą kartą nešifruojamas. Mazgo atminties naudojimas Ceph atveju priklauso nuo paties Ceph klasterio derinimo. Antras įrenginys gali prijungti tą pačią duomenų talpyklą tik skaitymui, o tai tinka plėtimui, kai daugiausia skaitoma.

## Ceph paketai sistemoje openSUSE Leap

Sistemoje openSUSE Leap 16.0 Rediacc įdiegia fiksuotos versijos `ceph-common` ir `cephadm` iš pirminės OBS paketų saugyklos. OBS laiko tik naujausią savo versiją, todėl fiksuotoji dingsta, kai OBS ją perkompiliuoja. Norėdami diegti iš kopijos, į pirmą failo `/etc/rediacc/ceph-zypper-mirror` eilutę įrašykite vieną URL:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Veidrodis turi teikti nepakeistą OBS paketų saugyklą, nes parašų patikra lieka įjungta. Iš naujo pasirašyta paketų saugykla atmetama. Aplinkos kintamasis `REDIACC_CEPH_ZYPPER_MIRROR` turi pirmenybę prieš failą, o netinkama reikšmė nepaisoma ir apie tai įrašoma į žurnalą.

## Klasterio mazgai

Klasterio mazge nieko rinkti nereikia. `rdc repo up` pritaiko saugyklos aplanko `manifests/` failus jos vardų sričiai. Norėdami naudoti `kubectl`, vykdykite jį darbo kompiuteryje su klasterio kubeconfig:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Naudotojo darbo eiga aprašyta puslapyje [Kubernetes](/lt/docs/kubernetes); ji valdoma per `rdc cluster` ir saugyklų komandas.

## Susiję puslapiai

- [Serverio žinynas](/lt/docs/server-reference)
- [Kubernetes platforma](/lt/docs/kubernetes-platform)
- [Įrenginio sąranka](/lt/docs/setup)
