---
title: "Platforma Kubernetes"
description: "Úložisko, podporované distribúcie, register obrazov, URL služieb a pribalený softvér tretích strán pre klastre Rediacc."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 6.5
language: sk
sourceHash: "32691f792ec7f091"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Platforma Kubernetes

Táto stránka opisuje, čo poskytuje klaster Rediacc ako základ pre záťaže: úložisko, distribúciu Kubernetes, sťahovanie obrazov a URL služieb. Príkazy nájdete na stránkach [Kubernetes](/sk/docs/kubernetes) a [Klastre Kubernetes](/sk/docs/kubernetes-clusters).

## Úložisko

Trvalé zväzky každého repozitára sa forkujú nezávisle od ostatných a fork zdieľa nezmenené údaje so zdrojom, takže je pripravený za niekoľko sekúnd. Existujú dva backendy:

- **Ceph.** Zväzky sú blokové obrazy Ceph. Rediacc vytvára pool Ceph mimo Kubernetes a každý klaster a každý fork dostane kvôli izolácii vlastný menný priestor. Ceph slúži aj ako základ obyčajných repozitárov Docker.
- **Lokálny.** Bez Ceph sa každý zväzok nachádza v dátovom úložisku stroja.

Príkazy pre dátové úložisko nájdete v časti [Referencia servera: úložisko](/sk/docs/server-reference-storage).

## Distribúcia

| Distribúcia | Stav |
|---|---|
| k3s | Predvolená, vstavaná a inštalovaná cez Rediacc. Pribalený Traefik a vyrovnávač záťaže sú vypnuté v prospech proxy Rediacc. |
| Externá | Zadáte vlastný kubeconfig. Kontroly stavu a prístup cez kubeconfig fungujú a príkazy životného cyklu oznámia, že sa na ňu nevzťahujú. |

Ak distribúcia nevie uchovávať svoj stav v sebe, fork a migrácia klastra sa odmietnu s jasnou chybou.

## Register obrazov

Voliteľná cache typu pull-through na riadiacich uzloch predchádza limitom požiadaviek a odmietnutému sťahovaniu zo zdrojových registrov. Ukladá obrazy z docker.io, ghcr.io a quay.io. Zrkadlo peer-to-peer umožňuje uzlom zdieľať už stiahnuté obrazy, zapína sa pomocou `rdc cluster create --embedded-registry`. Register je iba cache a pri forkoch a presunoch sa prenášajú obrazy, ktoré klaster už má.

## URL služieb

URL repozitárov Kubernetes majú menný priestor v prvej časti zľava a klaster v druhej:

```
{service}--{repo}.{cluster}.{machine}.{base}          repository
{service}--{repo}-{tag}.{cluster}.{machine}.{base}    fork
```

S tokenom Cloudflare pokrýva celý klaster jeden zástupný certifikát a jeden záznam DNS. Menné priestory a forky preberajú zástupný certifikát a záznam DNS rodiča, takže URL forkov fungujú okamžite. Bez tokenu dostane každá adresa [vlastný certifikát](/sk/docs/networking-tls). Smerovač nájde služby s anotáciami `rediacc.*`, ktoré sú v Kubernetes náprotivkom štítkov Docker. Pozrite si stránku [Sieť](/sk/docs/networking).

## Softvér tretích strán

Rediacc dodáva niekoľko binárnych súborov tretích strán, medzi nimi k3s. Ich verzie, licencie a zdrojové URL vypíšete takto:

```bash
rdc legal credits
rdc legal credits --licenses    # full license texts
```

## Súvisiace

- [Kubernetes](/sk/docs/kubernetes)
- [Klastre Kubernetes](/sk/docs/kubernetes-clusters)
- [Architektúra](/sk/docs/architecture)
