---
title: "Kubernetes"
description: "Darbiniet Kubernetes ar to pašu repozitoriju modeli kā Docker: repozitorijs ir nosaukumvieta, un strādājošu klasteri var atzarot vai pārcelt kopā ar datiem."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: lv
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Kubernetes klasteri darbojas pēc tā paša modeļa kā Docker repozitoriji. Klasteris ir ierīču kopa ar nosaukumu, repozitorijs ir nosaukumvieta tajā, un atzarojumi datus nokopē acumirklī. Strādājošu klasteri kopā ar datiem var atzarot vai pārcelt uz citu ierīci tajā pašā Ceph krātuvē ar īsu pārslēgšanu. Darba slodzes galamērķī tiek restartētas, tāpēc tā ir īsa, izmērīta pārslēgšana, nevis pārcelšana pilnīgi bez dīkstāves. Pārcelšana uz klasteri citā Ceph krātuvē ir eksperimentāla: komanda to atbalsta, bet tas nav pārbaudīts no sākuma līdz galam.

Klasterī darbojas [k3s](https://k3s.io/), ko instalē un pārvalda Rediacc.

## Jēdzieni

| Jēdziens | Docker repozitorijs | Kubernetes repozitorijs |
|---|---|---|
| Izpildes vide | Izolēts Docker dēmons | Nosaukumvieta klasterī |
| Vides mainīgais | `DOCKER_HOST` | `KUBECONFIG` |
| Izvietošanas veids | `renet compose` failā Rediaccfile | Faili mapē `manifests/`, ko piemēro `rdc repo up` |
| Atzarojums | Repozitorija kopija | Nosaukumvietas un tās sējumu kopija |
| Visas vides kopija | Nav attiecināms | `rdc cluster fork`, `rdc cluster migrate` |

Klastera mezgli ir reģistrēti kā parastas ierīces ar nosaukumiem formātā `<cluster>-<pool>-<n>`. Statusa un termināļa komandas ar tiem darbojas tāpat. Rezerves kopēšana uz krātuvi aptver tikai Docker repozitorijus: klastera repozitoriji netiek iekļauti.

## Repozitorija izveide klasterī

Izpildes vidi nosaka vieta, kur repozitorijs atrodas. Tipa karodziņa nav.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Vairums repozitoriju komandu pieņem Kubernetes repozitoriju un pašas nosaka tā atrašanās vietu: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` un citas. Lai lietotu `kubectl` tieši:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Izvietošana klasterī

`rdc repo up` piemēro katru failu repozitorija mapē `manifests/` tā nosaukumvietai un pēc tam izpilda Rediaccfile `up()`. Apakšmapes netiek lasītas. Manifestiem Rediaccfile nevajag nevienu komandu:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` ir iestatīts abās funkcijās, bet `DOCKER_HOST` nav. Rediaccfile, kurā ir `renet compose`, klasterī tiek noraidīts, tāpēc viens Rediaccfile nevar kalpot gan ierīcei, gan klasterim. Rediacc nepārvērš compose failu manifestos.

## Repozitorija atzarošana

```bash
rdc repo fork orders --tag joseph
```

Tiek izveidota nosaukumvieta `orders-joseph` tajā pašā klasterī, nokopēts katrs sējums un izvietotas darba slodzes. Ar Cloudflare pilnvaru atzarojuma URL darbojas uzreiz ar sākotnējā repozitorija aizstājējzīmes sertifikātu. Atzarojumi vienmēr kopē datus, un tas aizņem sekundes neatkarīgi no datu apjoma. Par URL skatiet [Tīkls](/lv/docs/networking).

## Visa klastera atzarošana vai pārcelšana

Visa klastera darbības attiecas uz visu vidi ar visiem tās repozitorijiem:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopija ir konsekventa kā pēc strāvas pārtraukuma (crash-consistent). Pēc noklusējuma klastera atzarojums rakstīšanas operācijas glabā pagaidu pārklājumā (`--writes local`). Lai iegūtu noturīgu klonu, norādiet `--writes ceph`. Atzarojuma galamērķim jābūt citam klasterim, jo divi klasteri nevar atrasties vienā resursdatorā.

## Saistītās lapas

- [Kubernetes klasteri](/lv/docs/kubernetes-clusters): deklarēšana, izveide, mērogošana un momentuzņēmumi
- [Kubernetes platforma](/lv/docs/kubernetes-platform): krātuve, distribūcija, reģistrs un URL
- [Tīkls](/lv/docs/networking)
- [Arhitektūra](/lv/docs/architecture)
