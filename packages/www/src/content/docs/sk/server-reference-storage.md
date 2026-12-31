---
title: "Referencia servera: úložisko"
description: "Typy dátových úložísk na serveri: lokálny disk alebo Ceph, koľko na každom stoja forky a príkaz nasadenia pre uzly klastra."
category: "Concepts"
tags:
  - operations
  - storage
subcategory: architecture
order: 3.2
language: sk
sourceHash: "fbbb0debae14fc8c"
---

# Referencia servera: úložisko

Dátové úložisko obsahuje repozitáre stroja. Je buď lokálne, na disku samotného stroja, čo je predvolené, alebo ho zabezpečuje externý klaster Ceph. Typ sa vyberá pri vytvorení dátového úložiska. Príkazy pre repozitáre sa na oboch správajú rovnako. Prehľad príkazov nájdete v časti [Referencia servera: príkazy](/sk/docs/server-reference-commands).

## Inicializácia dátového úložiska

```bash
# Local backend (default)
rdc datastore create ds-server-1 -m server-1 --size 50G

# Ceph backend: the datastore lives on an image in an external Ceph cluster
rdc datastore create ds-server-1 -m server-1 --backend rbd --pool rbd --image {name} --size 50G
```

Voľby a príkazy na presun a vyradenie sú v časti [Dátové úložiská](/sk/docs/setup-datastore).

## Ako sa líšia forky

- **Lokálne:** každý repozitár sa forkuje samostatne cez `rdc repo fork`.
- **Ceph:** repozitáre sa forkujú rovnako a celé dátové úložisko sa dá forknúť naraz cez `rdc datastore fork {datastore} --tag {tag}`.

V oboch prípadoch fork zdieľa nezmenené údaje so zdrojom, takže je pripravený za pár sekúnd bez ohľadu na veľkosť a ďalšie miesto na disku zaberá iba podľa toho, ako sa mení. Model opisuje [Architektúra](/sk/docs/architecture).

Na oboch typoch je každý repozitár zašifrovaný vlastným kľúčom. Zväzok Ceph pod nimi sa druhýkrát nešifruje. Pamäť uzlov pri type Ceph sa riadi vlastným ladením klastra Ceph. Druhý stroj môže to isté dátové úložisko pripojiť iba na čítanie, čo sa hodí na rozloženie záťaže, pri ktorej prevažuje čítanie.

## Balíky Ceph na openSUSE Leap

Na openSUSE Leap 16.0 inštaluje Rediacc pevne určené zostavenie `ceph-common` a `cephadm` z upstream repozitára OBS. OBS uchováva iba najnovšie zostavenie, takže pevne určené po opätovnom zostavení v OBS zmizne. Ak chcete inštalovať z kópie, zapíšte jednu URL do prvého riadka súboru `/etc/rediacc/ceph-zypper-mirror`:

```bash
echo 'https://mirror.example.com/ceph-squid/16.0/' | sudo tee /etc/rediacc/ceph-zypper-mirror
```

Zrkadlo musí poskytovať repozitár OBS bez úprav, pretože kontrola podpisov zostáva zapnutá. Znova podpísaný repozitár sa odmietne. Premenná prostredia `REDIACC_CEPH_ZYPPER_MIRROR` má prednosť pred súborom a neplatná hodnota sa ignoruje a zapíše sa do záznamu.

## Uzly klastra

Na uzle klastra netreba nič písať. `rdc repo up` použije súbory z priečinka `manifests/` repozitára na jeho menný priestor. Ak chcete pracovať s `kubectl`, spustite ho na pracovnej stanici s kubeconfigom klastra:

```bash
rdc cluster kubeconfig prod          # prints an export line for KUBECONFIG; run that line
kubectl get pods --namespace orders    # the namespace has the name of the repository
```

Postup pre používateľa opisuje [Kubernetes](/sk/docs/kubernetes); používajú sa v ňom `rdc cluster` a príkazy pre repozitáre.

## Súvisiace

- [Referencia servera](/sk/docs/server-reference)
- [Platforma Kubernetes](/sk/docs/kubernetes-platform)
- [Nastavenie stroja](/sk/docs/setup)
