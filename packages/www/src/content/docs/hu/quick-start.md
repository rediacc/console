---
title: Gyors kezdés
description: Telepítse az rdc-t, adjon hozzá egy kiszolgálót, és futtasson egy konténeres szolgáltatást titkosított adattárban.
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: hu
sourceHash: "221846a8e7bff970"
---

# Gyors kezdés

A Rediacc titkosított, elszigetelt konténerkörnyezeteket futtat az ügyfél saját kiszolgálóin. Egy adattár egyetlen titkosított fájl a lemezen; csatolva mappává válik saját Docker-démonnal és alkalmazásadatokkal. Ez az oldal a friss munkaállomástól a futó szolgáltatásig és annak forkjáig vezeti végig.

Két eszközre van szükség. Az `rdc` a munkaállomáson lévő CLI. A Rediacc-ügynök a kiszolgálón fut, és az `rdc machine setup` telepíti, így a kiszolgálón kézzel semmit nem kell telepíteni.

## A CLI telepítése

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

Az `rdc doctor` ellenőrzi az eszközkészletet és az SSH-kulcsot. A Windowsról, a csomagkezelőkről és a Dockerről a [Telepítés](/hu/docs/installation) oldal szól, a kiszolgálóval szembeni elvárásokat pedig a [Követelmények](/hu/docs/requirements) oldal sorolja fel.

## Adjon SSH-kulcsot az rdc-nek

A kiszolgálónak el kell fogadnia a munkaállomás nyilvános kulcsát.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## A kiszolgáló hozzáadása és beállítása

Ha van fiókja, a kiszolgáló hozzáadása előtt futtassa az `rdc auth login`, majd az [`rdc vault enable`](/hu/docs/config-storage-sync) parancsot. Ezután a fiókportál megjeleníti ennek a számítógépnek a kiszolgálóit és alkalmazásait.

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

A beállítás beolvassa a gazdagépkulcsokat, telepíti a Rediacc-ügynököt, és létrehozza a titkosított datastore-t. A lehetőségeket a [Gép beállítása](/hu/docs/setup) oldal írja le.

## Adattár létrehozása és indítása

1. Hozzon létre egy 2 GB-os adattárat. A parancs csatolja, és elindítja a Docker-démonját:

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. Listázza a sablonokat, és alkalmazzon egyet. Mielőtt bármi elindulhatna, az adattárnak egy `docker-compose.yml` és egy `Rediaccfile` fájlra van szüksége:

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. Indítsa el a szolgáltatásokat, majd ellenőrizze az állapotot:

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

A `repo up` szükség esetén csatolja az adattárat.

## Munka az adattáron belül

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

A VS Code és a terminál az adattár elszigetelt környezetében (sandbox) nyílik meg, ahol a `docker ps` csak ennek az adattárnak a konténereit listázza. Az alagút egy konténerportot a `localhost` címre továbbít. A fájlátvitel és a további lehetőségek az [Eszközök](/hu/docs/tools) oldalon olvashatók.

## Az adattár forkolása

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

A fork olyan elszigetelt másolat, amely a változatlan adatokon osztozik az eredetivel, ezért másodpercek alatt elkészül, bármekkora is az adattár. Biztonságosan kipróbálható rajta egy migráció vagy egy frissítés. A fork törlése érintetlenül hagyja az eredetit.

## Biztonsági mentés és költöztetés

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

A pillanatképek a darabtárba (chunk store) kerülnek, és fiókkiszolgálót, valamint licencelt adattárat igényelnek. A `repo push` egy adattárat másik gépre másol. Az ütemezésekről, a megőrzésről és a visszaállításokról lásd: [Biztonsági mentés és visszaállítás](/hu/docs/backup-restore).

## Kapcsolódó oldalak

- [Adattárak](/hu/docs/repositories): átméretezés, fork és promote
- [Szolgáltatások](/hu/docs/services): a Rediaccfile
- [Hálózatkezelés](/hu/docs/networking): domainek és TLS
- [Architektúra](/hu/docs/architecture): az elszigetelési modell
- [Átállási útmutató](/hu/docs/migration): meglévő projekt áthozása
- [A Rediacc szabályai](/hu/docs/rules-of-rediacc): az első éles telepítés előtt
- [Hibaelhárítás](/hu/docs/troubleshooting)
