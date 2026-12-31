---
title: "Kubernetes"
description: "Poganjajte Kubernetes z istim modelom repozitorijev kot Docker: repozitorij je imenski prostor, delujočo gručo pa lahko skupaj s podatki forkate ali preselite."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 6
language: sl
sourceHash: "93422edf05f86ba9"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# Kubernetes

Gruče Kubernetes sledijo istemu modelu kot repozitoriji Docker. Gruča je poimenovan nabor strojev, repozitorij je imenski prostor v njej, forki pa podatke kopirajo v trenutku. Delujočo gručo lahko skupaj s podatki forkate ali s kratkim preklopom preselite na drug stroj na isti shrambi Ceph. Delovne obremenitve se na cilju znova zaženejo, zato je to preklop z izmerjenim trajanjem in ne selitev brez nedelovanja. Selitev v gručo na drugi shrambi Ceph je poskusna: ukaz jo podpira, vendar še ni preverjena od začetka do konca.

Gruča poganja [k3s](https://k3s.io/), ki ga namesti in upravlja Rediacc.

## Pojmi

| Pojem | Repozitorij Docker | Repozitorij Kubernetes |
|---|---|---|
| Okolje izvajanja | Izoliran demon Docker | Imenski prostor v gruči |
| Spremenljivka okolja | `DOCKER_HOST` | `KUBECONFIG` |
| Način uvedbe | `renet compose` v datoteki Rediaccfile | Datoteke v `manifests/`, ki jih uveljavi `rdc repo up` |
| Fork | Kopija repozitorija | Kopija imenskega prostora in njegovih nosilcev |
| Kopija celotne gruče | Ni na voljo | `rdc cluster fork`, `rdc cluster migrate` |

Vozlišča gruče so registrirana kot običajni stroji z imenom `<cluster>-<pool>-<n>`. Ukazi za stanje in terminal na njih delujejo brez sprememb. Varnostne kopije v shrambo zajemajo samo repozitorije Docker: repozitoriji v gruči niso vključeni.

## Ustvarjanje repozitorija v gruči

Okolje izvajanja je odvisno od tega, kje je repozitorij. Zastavice za vrsto ni.

```bash
rdc repo create orders -m server-1 --size 10G     # Docker repository on a machine
rdc repo create orders --datastore prod --size 10G  # Kubernetes repository: namespace "orders" in cluster "prod"
```

Večina ukazov za repozitorije sprejme repozitorij Kubernetes in sama določi, kje je: `fork`, `push`, `pull`, `up`, `down`, `resize`, `sync` in drugi. Za neposredno uporabo `kubectl`:

```bash
rdc cluster kubeconfig prod    # fetches and caches the kubeconfig, prints the KUBECONFIG export
```

## Uvedba v gručo

`rdc repo up` vsako datoteko v mapi `manifests/` repozitorija uveljavi v njegovem imenskem prostoru in nato zažene `up()` v datoteki Rediaccfile. Podmape se ne preberejo. Rediaccfile za manifeste ne potrebuje nobenega ukaza:

```bash
up() { :; }
down() { :; }
```

`KUBECONFIG` je nastavljen v obeh funkcijah, `DOCKER_HOST` pa ne. Rediaccfile, ki vsebuje `renet compose`, je v gruči zavrnjen, zato en Rediaccfile ne more služiti hkrati stroju in gruči. Rediacc datoteke compose ne pretvori v manifeste.

## Fork repozitorija

```bash
rdc repo fork orders --tag joseph
```

Ukaz ustvari imenski prostor `orders-joseph` v isti gruči, kopira vsak nosilec in uvede delovne obremenitve. Z žetonom Cloudflare naslov URL forka takoj deluje pod nadomestnim potrdilom izvirnika. Forki vedno kopirajo podatke in trajajo nekaj sekund, ne glede na količino podatkov. Za naslove URL glejte [Omrežje](/sl/docs/networking).

## Fork ali selitev celotne gruče

Operacije na celotni gruči zajamejo gručo z vsemi njenimi repozitoriji:

```bash
rdc cluster fork prod --to spare --tag staging   # clone onto another cluster's nodes, parent keeps running
rdc cluster migrate prod --to server-2           # stop, attach the volumes on server-2, start again
rdc cluster rehearse prod --on spare             # fork, bring up, check health, discard
```

Kopija je skladna kot po nenadnem izpadu, enako kot po izklopu in vklopu. Privzeto fork gruče zapise hrani v začasnem prekrivnem sloju (`--writes local`). Za trajen klon podajte `--writes ceph`. Cilj forka mora biti druga gruča, saj si dve gruči ne moreta deliti enega gostitelja.

## Povezane strani

- [Gruče Kubernetes](/sl/docs/kubernetes-clusters): deklariranje, vzpostavitev, skaliranje in posnetki stanja
- [Platforma Kubernetes](/sl/docs/kubernetes-platform): shramba, distribucija, register in naslovi URL
- [Omrežje](/sl/docs/networking)
- [Arhitektura](/sl/docs/architecture)
