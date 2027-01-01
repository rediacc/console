---
title: "Kubernetes"
description: "Naudokite Kubernetes su tuo pačiu saugyklų modeliu kaip Docker: saugykla yra vardų sritis, o veikiančio klasterio atšaką galima sukurti arba jį perkelti kartu su duomenimis."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: lt
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes klasteriai veikia pagal tą patį modelį kaip Docker saugyklos. Klasteris yra pavadintas įrenginių rinkinys, saugykla yra vardų sritis jame, o atšakos duomenis nukopijuoja akimirksniu. Galima sukurti veikiančio klasterio atšaką kartu su duomenimis arba per trumpą perjungimą perkelti jį į kitą įrenginį toje pačioje Ceph duomenų saugykloje. Darbo krūviai paskirties vietoje paleidžiami iš naujo, todėl perjungimas turi išmatuotą trukmę ir nėra visiškai be prastovos. Perkėlimas į klasterį kitoje Ceph duomenų saugykloje yra eksperimentinis: komanda jį palaiko, bet jis nebuvo patikrintas nuo pradžios iki galo.

Klasteryje veikia [k3s](https://k3s.io/), kurį įdiegia ir valdo Rediacc.

## Sąvokos

| Sąvoka | Docker saugykla | Kubernetes saugykla |
|---|---|---|
| Vykdymo aplinka | Izoliuotas Docker demonas | Vardų sritis klasteryje |
| Aplinkos kintamasis | `DOCKER_HOST` | `KUBECONFIG` |
| Diegimo būdas | `renet compose` faile Rediaccfile | `manifests/` aplanko failai, kuriuos pritaiko `rdc repo up` |
| Atšaka | Saugyklos kopija | Vardų srities ir jos tomų kopija |
| Viso klasterio kopija | Netaikoma | `rdc cluster fork`, `rdc cluster migrate` |

Klasterio mazgai registruojami kaip įprasti įrenginiai, pavadinti `<cluster>-<pool>-<n>`. Būsenos ir terminalo komandos su jais veikia taip pat. Atsarginės kopijos į kopijų saugyklą apima tik Docker saugyklas: klasterio saugyklos neįtraukiamos.

## Saugyklos sukūrimas klasteryje

Vykdymo aplinką lemia saugyklos vieta. Tipo parinkties nėra.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Dauguma saugyklų komandų priima Kubernetes saugyklą ir pačios nustato jos vietą: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` ir kitos. Norėdami tiesiogiai naudoti `kubectl`:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Diegimas klasteryje

`rdc repo up` pritaiko kiekvieną saugyklos aplanko `manifests/` failą jos vardų sričiai, o tada įvykdo Rediaccfile funkciją `up()`. Poaplankiai neskaitomi. Manifestams Rediaccfile faile komandos nereikia:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` nustatytas abiejose funkcijose, o `DOCKER_HOST` ne. Rediaccfile, kuriame yra `renet compose`, klasteryje atmetamas, todėl vienas Rediaccfile negali tikti ir įrenginiui, ir klasteriui. Rediacc compose failo manifestais nepaverčia.

## Saugyklos atšaka

```bash
rdc repo fork orders --tag joseph
```

Ši komanda tame pačiame klasteryje sukuria vardų sritį `orders-joseph`, nukopijuoja visus tomus ir įdiegia darbo krūvius. Su Cloudflare žetonu atšakos URL iškart veikia su pirminės saugyklos pakaitos (wildcard) sertifikatu. Atšakos visada nukopijuoja duomenis ir sukuriamos per kelias sekundes, kad ir kiek būtų duomenų. Apie URL žr. [Tinklas](/lt/docs/networking).

## Viso klasterio atšaka ar perkėlimas

Viso klasterio operacijos apima visą klasterį su visomis jo saugyklomis:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopija atitinka būseną po gedimo, kaip išjungus ir įjungus maitinimą. Pagal numatytuosius nustatymus klasterio atšaka rašo į laikiną perdangą (`--writes local`). Norėdami ilgalaikio klono, perduokite `--writes ceph`. Atšakos paskirties vieta turi būti kitas klasteris, nes du klasteriai negali veikti tame pačiame serveryje.

## Susiję puslapiai

- [Kubernetes klasteriai](/lt/docs/kubernetes-clusters): aprašymas, parengimas, mastelio keitimas ir momentinės kopijos
- [Kubernetes platforma](/lt/docs/kubernetes-platform): duomenų saugykla, distribucija, registras ir URL
- [Tinklas](/lt/docs/networking)
- [Architektūra](/lt/docs/architecture)
