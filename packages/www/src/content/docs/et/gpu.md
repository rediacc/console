---
title: "GPU"
description: "Anna hoidlale juurdepääs GPU-le CDI seadmeloa kaudu: loetle masina GPU-d, anna ja võta tagasi seadmeid, reserveeri kaart ainukasutuseks ja käivita WSL-is."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: et
sourceHash: "caa11265c095095e"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# GPU-d

Hoidla pääseb GPU juurde ainult **seadmeloa** kaudu. Masin avaldab oma GPU-d nimega seadmetena ja operaator annab hoidlale nimed, mida see tohib kasutada. Loata hoidla GPU-d ei saa ning [hargnemine](/et/docs/repositories) algab ilma loata ka siis, kui lähtehoidlal on luba olemas.

Seadmenimed järgivad standardit Container Device Interface (CDI), mida kasutavad Docker 25 ja uuemad, kujul `<vendor>/<class>=<device>`, näiteks `nvidia.com/gpu=all`.

## Kuidas luba töötab

Iga hoidla käitab oma Dockeri deemonit, mis keeldub kõigist viisidest riistvara konteinerile külge panna, seega ei jõua käsu `docker run` lipud GPU-ni. Luba on ainus uks.

- Luba nimetab täpselt ühte seadet: `nvidia.com/gpu=all` lubab selle nime, mitte `nvidia.com/gpu=0`.
- See jõustub järgmise Dockeri päringuga, ilma deemoni taaskäivituseta.
- Valesti kirjutatud nimi lükatakse tagasi loa kirjutamisel.
- Hargnemised ja koopiad vajavad oma luba.

## Masina seadistamine

`rdc machine setup <machine>` tuvastab masina GPU-d. Kui NVIDIA GPU on olemas, paigaldab seadistus ka NVIDIA Container Toolkiti ja avaldab selle seadmed ning värskendab neid igal seadistusel, et need järgiksid draiverimuudatusi.

Seadmenimed:

- NVIDIA: `nvidia.com/gpu=all` ja üks nimi kaardi kohta.
- Mis tahes renderisõlm, ilma hostil müüja tarkvarata: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` kaardi kohta või `all`. AMD arvutus vajab ROCm-i teeke konteineri tõmmise sees.

## Loetlemine, andmine ja tagasivõtmine

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` näitab iga GPU-d koos nime, draiveri versiooni, mälu ja platvormiga (natiivne või WSL), iga antava seadmenime ja hoidlatega, mis iga seadet hoiavad. Lisa `-o json` täieliku inventari jaoks. Nii `grant` kui `revoke` saab kordada erinevate `--device` väärtustega.

Pärast loa andmist töötab `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` selles hoidlas. Ilma loata keeldutakse sellest ja teade nimetab puuduva loa. Tagasi võetud seade jääb konteineritele, mis seda juba hoiavad, kuni need taaskäivituvad.

## Ainukasutuse load

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Ainukasutuse luba reserveerib seadme ühele hoidlale: sellest keeldutakse, kui teine hoidla nime hoiab, ja selle nime hilisematest lubadest keeldutakse, kuni see kehtib. See on reservatsioon, mitte ajakava koostaja, seega jagavad konteinerid loa saanud hoidla sees kaarti endiselt.

## Hosti tööriistad Rediaccfile'is

Hosti tööriist, näiteks `nvidia-smi`, mida kutsutakse funktsioonist `up()` või `down()`, kasutab sama luba. Ilma selleta ebaõnnestub tööriist seadme puudumisega ja päevik nimetab loakäsu. Tööriist, mis vajab rohkemat kui seadet, vajab teeluba, vaata [Õigused](/et/docs/services-privileges).

## Kirjapildid, mis jäävad keelatuks

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, toored `/dev/dri` või `/dev/kfd` seadmed, bind-haakimised kataloogi `/dev` all ja seadme cgroup-reeglid on kõik keelatud, olenemata sellest, kas luba on antud. Kasuta selle asemel CDI nime (`--device nvidia.com/gpu=all` või `devices:` compose'is või `rediacc.io/dri=renderD128`). `group_add` koos `video` või `render` aktsepteeritakse, kuid see ei anna midagi.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

WSL2-s annab GPU Windowsi draiver. Masin teatab oma platvormiks `wsl` ja seadistus avaldab NVIDIA seadmed WSL-i kujul. Windowsi draiveri uuendus tuvastatakse järgmisel `rdc machine setup` käivitamisel. Andmine, loetlemine ja tagasivõtmine töötavad nagu natiivses masinas.

## Seotud

- [Õigused ja võimekused](/et/docs/services-privileges)
- [Teenused](/et/docs/services)
- [Repositooriumid](/et/docs/repositories)
