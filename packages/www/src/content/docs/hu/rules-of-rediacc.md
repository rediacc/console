---
title: "A Rediacc szabályai"
description: "Szabályok, amelyeket egy alkalmazásnak követnie kell, hogy Rediacc-adattárban fusson: Rediaccfile, compose, telepítés és gyakori hibák."
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5
language: hu
sourceHash: "a83184c2754f2325"
sourceCommit: "0697e6376c4f26dd6381b1118a458326bc421068"
---

# A Rediacc szabályai

Minden adattár elkülönített környezetben fut, saját Docker-démonnal, titkosított kötettel és dedikált címtartománnyal. Az az alkalmazás, amely betartja az oldal szabályait, változtatás nélkül működik benne. A hálózatkezelésnek, a tárhelynek, az élő átköltöztetésnek és a biztonságnak saját oldala van.

## Rediaccfile

- Minden adattárhoz kell egy `Rediaccfile`, vagyis egy életciklus-függvényeket tartalmazó bash szkript.
- Az `up()` elindítja, a `down()` leállítja a szolgáltatásokat. Az `info()` nem kötelező, és az állapotot jelenti.
- A fájlt a futó shell tölti be (source), ezért a shell-változókat és a környezeti változókat egyaránt használhatja.

| Változó | Leírás |
|----------|-------------|
| `REDIACC_WORKING_DIR` | A csatolt adattár gyökere |
| `REDIACC_NETWORK_ID` | Az adattár elkülönített környezetének azonosítója |
| `REDIACC_REPOSITORY` | Az adattár GUID-ja |
| `{SVCNAME}_IP` | Egy szolgáltatás címe, a szolgáltatás nevével nagybetűkkel |

Minimális példa:

```bash
#!/bin/bash

up() {
  renet compose -- up -d
}

down() {
  renet compose -- down
}
```

## Compose

- **A `renet compose` parancsot használja, soha a `docker compose` parancsot.** Ez a gépen futó Rediacc-ügynök parancsa, és ez alkalmazza a hálózati elkülönítést, a gazdagép-hálózatot, a szolgáltatásonkénti címeket és a szolgáltatáscímkéket.
- **Ne állítsa be a `network_mode` értéket.** A gazdagép-hálózat minden szolgáltatásnál kötelezően érvényesül.
- **Ne állítsa be azokat a címkéket, amelyeket a `renet compose` illeszt be**, például a `rediacc.service_ip` címkét. A kézzel beállítandó címkék az [Útválasztási címkék](/hu/docs/networking-labels) oldalon vannak felsorolva.
- **A `ports:` leképezéseket a rendszer figyelmen kívül hagyja.** HTTP-útvonalhoz adja hozzá a `rediacc.service_port` címkét (enélkül a szolgáltatás nem kap útvonalat), más portok továbbításához pedig a `rediacc.tcp_ports` vagy a `rediacc.udp_ports` címkét.
- **Ne indítson szolgáltatásokat sima `docker run` paranccsal.** Az ilyen konténer a gép újraindításakor vagy az adattár leállításakor törlődik, mindazzal együtt, amit egy köteten kívülre írt. Az `up()` által indított Compose-szolgáltatások a következő indításkor újra létrejönnek.
- **Az újraindítási szabályok biztonságosak.** A rendszer automatikusan kezeli őket, és a leállt konténereket helyreállítja.
- **A veszélyes beállításokat a rendszer elutasítja.** A `privileged: true`, a `pid: host`, az `ipc: host` és a rendszerútvonalakra mutató gazdagép bind mountok hibát adnak, mind a compose-fájlban, mind a Docker API-n.

Minden konténerben a `SERVICE_IP` a konténer saját címét, a `REDIACC_NETWORK_ID` pedig az adattár környezetének azonosítóját tartalmazza.

## Telepítés

| Parancs | Hatás |
|---------|--------|
| `rdc repo up` | Szükség esetén csatolja a kötetet, majd futtatja az `up()` függvényt |
| `rdc repo down` | Futtatja a `down()` függvényt; az `--unmount` az alkalmazás Dockerét is leállítja, és zárolja a kötetet |
| `rdc repo fork` | Elkülönített másolatot hoz létre saját GUID-dal és környezettel, amely bármilyen méretnél másodpercek alatt elkészül, mert a változatlan adatokon osztozik az eredetivel |
| `rdc repo promote <fork>` | Az eredeti adatait a fork adataira cseréli, az azonosságát megtartva; a régi adatok mentési forkként megmaradnak, és az azon futtatott `promote` visszaállítja őket |

Telepítés után a `repo up` és a `repo fork --up` kiírja minden `rediacc.service_port` címkével ellátott szolgáltatás URL-mintáját. Az útvonalak néhány másodperccel később válnak aktívvá. Fejlesztői környezetben a „Proxy is not running” figyelmeztetés csak tájékoztató jellegű.

A tesztelt fork előléptetése a biztonságos frissítési út: forkoljon, frissítse a forkot, ellenőrizze, majd léptesse elő.

## Gyakori hibák

| Hiba | Helyette |
|---------|---------|
| `docker compose` a Rediaccfile-ban | `renet compose` |
| `privileged: true` | Nincs rá szükség. A szolgáltatás egyenként kér capabilityket egy [címkével vagy a `cap_add` beállítással](/hu/docs/services-privileges#capability-labels) |
| Nyers IP-címek a tárolt konfigurációban | Szolgáltatásnevek, amelyek minden forkban helyesen oldódnak fel |
| `rdc term connect -c` egy hibázó parancs megkerülésére | Jelentse a hibát az `rdc feedback report` paranccsal |
| Maradványok egy régi módszerű törlés után | `rdc machine prune <machine>` |

## Kapcsolódó oldalak

- [Hálózati szabályok](/hu/docs/rules-of-rediacc-networking): címek, útvonalak és tárhely
- [Az élő átköltöztetés szabályai](/hu/docs/rules-of-rediacc-criu): ellenőrzőpont és visszaállítás
- [Biztonsági szabályok](/hu/docs/rules-of-rediacc-security): titkosítás, sandbox és gazdagép-irányelvek
- [Szolgáltatások](/hu/docs/services)
- [Átállási útmutató](/hu/docs/migration)
