---
title: "Kubernetes"
description: "Prevádzkujte Kubernetes s rovnakým modelom repozitárov ako Docker: repozitár je menný priestor a bežiaci klaster sa dá forkovať alebo presunúť aj s údajmi."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: sk
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Klastre Kubernetes fungujú podľa rovnakého modelu ako repozitáre Docker. Klaster je pomenovaná skupina strojov, repozitár je menný priestor v ňom a forky kopírujú údaje okamžite. Bežiaci klaster sa dá aj s údajmi forkovať alebo s krátkym prepnutím presunúť na iný stroj na tom istom úložisku Ceph. Záťaže sa na cieli reštartujú, takže ide o prepnutie s merateľným trvaním, nie o presun bez výpadku. Presun do klastra na inom úložisku Ceph je experimentálny: príkaz ho podporuje, ale nebol overený od začiatku do konca.

Na klastri beží [k3s](https://k3s.io/), ktorý inštaluje a spravuje Rediacc.

## Pojmy

| Pojem | Repozitár Docker | Repozitár Kubernetes |
|---|---|---|
| Kde beží | Izolovaný démon Docker | Menný priestor v klastri |
| Premenná prostredia | `DOCKER_HOST` | `KUBECONFIG` |
| Spôsob nasadenia | `renet compose` v Rediaccfile | Súbory v `manifests/`, ktoré použije `rdc repo up` |
| Fork | Kópia repozitára | Kópia menného priestoru a jeho zväzkov |
| Kópia celého prostredia | Neuplatňuje sa | `rdc cluster fork`, `rdc cluster migrate` |

Uzly klastra sú zaregistrované ako bežné stroje s názvom `<cluster>-<pool>-<n>`. Príkazy na stav a terminál na nich fungujú bez zmien. Zálohy do úložiska záloh zahŕňajú iba repozitáre Docker: repozitáre v klastri v nich nie sú zahrnuté.

## Vytvorenie repozitára v klastri

Umiestnenie repozitára určuje, či beží v Dockeri alebo v Kubernetes. Prepínač na typ neexistuje.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Väčšina príkazov pre repozitáre prijíma aj repozitár Kubernetes a jeho umiestnenie si zistí sama: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` a ďalšie. Ak chcete používať priamo `kubectl`:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Nasadenie v klastri

`rdc repo up` použije na menný priestor repozitára všetky súbory z jeho priečinka `manifests/` a potom spustí `up()` z Rediaccfile. Podpriečinky sa nečítajú. Na manifesty nepotrebuje Rediaccfile žiadny príkaz:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` je nastavený v oboch funkciách, `DOCKER_HOST` nie. Rediaccfile, ktorý obsahuje `renet compose`, sa v klastri odmietne, takže jeden Rediaccfile nemôže slúžiť pre stroj aj pre klaster. Rediacc nemení súbor compose na manifesty.

## Fork repozitára

```bash
rdc repo fork orders --tag joseph
```

Tento príkaz vytvorí v tom istom klastri menný priestor `orders-joseph`, skopíruje všetky zväzky a nasadí záťaže. S tokenom Cloudflare funguje URL forku hneď pod zástupným certifikátom rodiča. Forky vždy kopírujú údaje a trvajú sekundy pri akomkoľvek objeme údajov. Informácie o URL nájdete na stránke [Sieť](/sk/docs/networking).

## Fork alebo presun celého klastra

Operácie s celým klastrom sa týkajú celého prostredia so všetkými repozitármi:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kópia je konzistentná ako po páde, teda ako po vypnutí a zapnutí napájania. Fork klastra predvolene ukladá zápisy do dočasnej prekryvnej vrstvy (`--writes local`). Ak chcete trvalý klon, zadajte `--writes ceph`. Cieľom forku musí byť iný klaster, pretože dva klastre nemôžu zdieľať jedného hostiteľa.

## Súvisiace

- [Klastre Kubernetes](/sk/docs/kubernetes-clusters): deklarácia, vytvorenie, škálovanie a snímky
- [Platforma Kubernetes](/sk/docs/kubernetes-platform): úložisko, distribúcia, register a URL
- [Sieť](/sk/docs/networking)
- [Architektúra](/sk/docs/architecture)
