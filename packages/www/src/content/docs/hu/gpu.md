---
title: "GPU-k"
description: "Adjon egy adattárnak hozzáférést egy GPU-hoz CDI-eszközengedéllyel: listázza a gép GPU-it, engedélyezzen és vonjon vissza eszközöket, foglaljon le egy kártyát kizárólagosan, és használja WSL alatt."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: hu
sourceHash: "caa11265c095095e"
---

# GPU-k

Egy adattár csak **eszközengedéllyel** érhet el GPU-t. A gép elnevezett eszközökként teszi közzé a GPU-it, és az üzemeltető megadja egy adattárnak azokat a neveket, amelyeket használhat. Az engedély nélküli adattár nem kap GPU-t, és a [fork](/hu/docs/repositories) engedély nélkül indul, akkor is, ha a szülőjének van.

Az eszköznevek a Docker 25 és újabb verziói által használt Container Device Interface (CDI) szabványt követik, `<vendor>/<class>=<device>` formában, például `nvidia.com/gpu=all`.

## Hogyan működik az engedély

Minden adattár saját Docker-démont futtat, amely elutasítja a hardver konténerhez csatolásának minden módját, így a `docker run` kapcsolói nem érnek el GPU-t. Az engedély az egyetlen út.

- Egy engedély pontosan egy eszközt nevez meg: az `nvidia.com/gpu=all` ezt a nevet engedi, az `nvidia.com/gpu=0` nevet nem.
- A következő Docker-kérésnél lép életbe, a démon újraindítása nélkül.
- Az elírt nevet a parancs már az engedély kiadásakor elutasítja.
- A forkoknak és a másolatoknak saját engedély kell.

## A gép előkészítése

Az `rdc machine setup <machine>` felismeri a gép GPU-it. Ha NVIDIA GPU van jelen, a beállítás az NVIDIA Container Toolkitet is telepíti, közzéteszi az eszközeit, és minden beállításkor frissíti őket, hogy kövessék az illesztőprogram változásait.

Eszköznevek:

- NVIDIA: `nvidia.com/gpu=all` és kártyánként egy név.
- Bármely render csomópont, gyártói szoftver nélkül a gazdagépen: `rediacc.io/dri=renderD128`.
- AMD: kártyánként `rediacc.io/amd=gpu0`, vagy `all`. Az AMD számításhoz a konténer lemezképében ROCm-programkönyvtárak szükségesek.

## Listázás, engedélyezés és visszavonás

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

A `gpu list` minden GPU-nál megmutatja a nevét, az illesztőprogram verzióját, a memóriát és a platformot (natív vagy WSL), az engedélyezhető eszközneveket, valamint az őket használó adattárakat. A teljes leltárhoz adja meg az `-o json` kapcsolót. A `grant` és a `revoke` is ismételhető különböző `--device` értékekkel.

Az engedély után a `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` működik az adott adattárban. Engedély nélkül a démon elutasítja a kérést, és az üzenet megnevezi a hiányzó engedélyt. A visszavont eszköz azoknál a konténereknél, amelyek már használják, az újraindításukig megmarad.

## Kizárólagos engedélyek

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

A kizárólagos engedély egy eszközt egyetlen adattárnak foglal le: a parancs elutasítja, ha egy másik adattár már birtokolja a nevet, és amíg fennáll, ugyanarra a névre nem adható további engedély. Ez foglalás, nem ütemező, így az engedélyezett adattáron belüli konténerek továbbra is osztoznak a kártyán.

## A gazdagép segédprogramjai egy Rediaccfile-ban

Az `up()` vagy a `down()` függvényből hívott gazdagépes segédprogram, például az `nvidia-smi`, ugyanazt az engedélyt használja. Engedély nélkül a segédprogram hibával leáll, mert nem találja az eszközt, a napló pedig megnevezi az engedélyező parancsot. Ha a segédprogramnak az eszközön kívül másra is szüksége van, útvonal-engedély kell, lásd: [Jogosultságok](/hu/docs/services-privileges).

## Elutasított formák

A `docker run --gpus all`, a `runtime: nvidia`, a `gpus: all`, a `deploy.resources.reservations.devices`, a nyers `/dev/dri` vagy `/dev/kfd` eszközök, a `/dev` alatti bind csatolások és az eszköz-cgroup szabályok mind tiltottak, engedéllyel és anélkül is. Használja helyettük a CDI nevet (`--device nvidia.com/gpu=all`, vagy `devices:` a compose-fájlban, vagy `rediacc.io/dri=renderD128`). A `group_add` a `video` vagy `render` értékkel elfogadott, de nem ad semmilyen jogot.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

WSL2 alatt a GPU-t a Windows illesztőprogram biztosítja. A gép `wsl` platformot jelent, a beállítás pedig WSL formában teszi közzé az NVIDIA eszközöket. A Windowson végzett illesztőprogram-frissítést az `rdc machine setup` következő futtatása veszi figyelembe. Az engedélyezés, a listázás és a visszavonás ugyanúgy működik, mint natív gépen.

## Kapcsolódó oldalak

- [Jogosultságok és capabilityk](/hu/docs/services-privileges)
- [Szolgáltatások](/hu/docs/services)
- [Adattárak](/hu/docs/repositories)
