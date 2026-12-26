---
title: "Kubernetes-fürtök"
description: "Fürtök deklarálása, létrehozása, skálázása és eltávolítása, valamint pillanatképek készítése az rdc cluster paranccsal."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 6.4
language: hu
sourceHash: "cb5828c9e951fc17"
---

# Kubernetes-fürtök

A fürt csomópontkészletek névvel ellátott halmaza egy magánhálózaton. Először a konfigurációban deklarálja, utána hozza létre. Ez az oldal az életciklus parancsait írja le. A modellről és a forkokról lásd: [Kubernetes](/hu/docs/kubernetes).

## Fürt létrehozása

1. Deklarálja a fürtöt és a készleteit. Ekkor még semmi nem jön létre:

   ```bash
   rdc cluster create prod --declare-only \
     --provider my-linode \
     --pool ceph:ceph:3 \
     --pool k8s:k8s-server:1 \
     --pool workers:k8s-agent:2
   ```

   A készlet leírása: `name:role:count[:size]`. A szerepek: `ceph`, `k8s-server`, `k8s-agent` és `hyperconverged`. Egy fürtnek egy vezérlőkiszolgálója van: ha többet adnak meg, csak az első települ. A hyperconverged csomópontok a tárolást és a Kubernetest együtt futtatják; ezt külön kell választani, mert a kettő verseng a memóriáért.

2. Hozza létre a gépeket, állítsa be mindegyiken a Rediacc-ügynököt, és telepítse az összetevőket, elsőként a Cephet:

   ```bash
   rdc cluster create prod
   ```

A felhőszolgáltatóknál a létrehozás OpenTofuval történik, ugyanúgy, mint az `rdc machine provision` esetén. A `--provider kvm` helyi tesztfürtöt hoz létre (lásd [Kísérleti virtuális gépek](/hu/docs/experimental-vms)).

## Fürt megtekintése és módosítása

```bash
rdc cluster status                          # all clusters
rdc cluster status prod                     # one cluster's configuration
rdc cluster scale prod --pool workers --count 5 # add or remove machines
rdc cluster join <machine> --cluster prod   # adopt an existing machine as an agent node
rdc cluster evict <machine>                 # drain and remove a node
rdc cluster destroy prod                    # tear down members and remove from the config
```

A `k8s-agent` készletek helyben skálázhatók. Egy készlet ilyen módon történő bővítése egyelőre csak a `--provider kvm` beállítással működik. Felhőszolgáltatónál előbb hozza létre a gépet, majd adja hozzá az `rdc cluster join` paranccsal. A `ceph` készletet közvetlenül a cephadm eszközzel lehet bővíteni.

## Kubeconfig lekérése

```bash
rdc cluster kubeconfig prod
```

A kubeconfig igény szerint, SSH-n keresztül töltődik le, és helyben, csak a tulajdonos számára olvasható jogosultsággal kerül gyorsítótárba. A konfigurációs fájlban soha nem tárolódik.

## Pillanatkép a fürtről

```bash
rdc cluster snapshot create prod --snapshot before-upgrade
rdc cluster snapshot list prod
```

A pillanatkép minden Ceph-alapú datastore-t ugyanabban a pillanatban rögzít, és semmit nem állít le. Összeomlás-konzisztens: ha egy adott írásnak biztosan benne kell lennie, előbb szinkronizálja. A helyi hátteret használó datastore-ok a pillanatképen kívüliként jelennek meg a listában.

## Kapcsolódó oldalak

- [Kubernetes](/hu/docs/kubernetes)
- [Kubernetes platform](/hu/docs/kubernetes-platform)
- [Gép beállítása](/hu/docs/setup)
