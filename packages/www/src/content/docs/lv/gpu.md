---
title: "GPU"
description: "Piešķiriet repozitorijam piekļuvi GPU ar CDI iekārtas atļauju: uzskaitiet ierīces GPU, piešķiriet un atsauciet piekļuvi, rezervējiet karti ekskluzīvi un darbiniet WSL vidē."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: lv
sourceHash: "caa11265c095095e"
---

# GPU

Repozitorijs piekļūst GPU tikai ar **iekārtas atļauju**. Ierīce publicē savus GPU kā nosauktas iekārtas, un operators atļauj repozitorijam izmantot konkrētus nosaukumus. Repozitorijs bez atļaujas GPU nesaņem, un [atzarojums](/lv/docs/repositories) sākas bez atļaujas pat tad, ja sākotnējam repozitorijam tā ir.

Iekārtu nosaukumi atbilst Container Device Interface (CDI), ko izmanto Docker 25 un jaunākas versijas, formā `<vendor>/<class>=<device>`, piemēram, `nvidia.com/gpu=all`.

## Kā darbojas atļauja

Katrs repozitorijs darbina savu Docker dēmonu, kas noraida jebkuru veidu, kā konteineram pieslēgt aparatūru, tāpēc `docker run` karodziņi GPU nesasniedz. Atļauja ir vienīgais ceļš.

- Atļauja nosauc tieši vienu iekārtu: `nvidia.com/gpu=all` atļauj šo nosaukumu, bet ne `nvidia.com/gpu=0`.
- Tā stājas spēkā ar nākamo Docker pieprasījumu, bez dēmona restartēšanas.
- Kļūdaini uzrakstītu nosaukumu noraida jau atļaujas ierakstīšanas brīdī.
- Atzarojumiem un kopijām vajag savu atļauju.

## Ierīces sagatavošana

`rdc machine setup <machine>` atpazīst ierīces GPU. Ja ir NVIDIA GPU, iestatīšana instalē arī NVIDIA Container Toolkit un publicē tā iekārtas, un tās atjauno katrā iestatīšanā, lai tās atbilstu draiveru izmaiņām.

Iekārtu nosaukumi:

- NVIDIA: `nvidia.com/gpu=all` un pa vienam nosaukumam katrai kartei.
- Jebkurš renderēšanas mezgls bez ražotāja programmatūras resursdatorā: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` katrai kartei vai `all`. AMD aprēķiniem konteinera attēlā vajag ROCm bibliotēkas.

## Uzskaitīšana, piešķiršana un atsaukšana

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` rāda katru GPU ar tā nosaukumu, draivera versiju, atmiņu un platformu (natīva vai WSL), visus piešķiramos iekārtu nosaukumus un repozitorijus, kam katrs piešķirts. Pievienojiet `-o json`, lai iegūtu pilnu sarakstu. Gan `grant`, gan `revoke` var atkārtot ar dažādām `--device` vērtībām.

Pēc atļaujas piešķiršanas šajā repozitorijā darbojas `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L`. Bez atļaujas to noraida, un ziņojumā nosaukta trūkstošā atļauja. Atsaukta iekārta paliek konteineriem, kas to jau izmanto, līdz tos restartē.

## Ekskluzīvas atļaujas

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Ekskluzīva atļauja rezervē iekārtu vienam repozitorijam: to noraida, ja nosaukums jau ir citam repozitorijam, un, kamēr tā ir spēkā, vēlākas šī nosaukuma atļaujas tiek noraidītas. Tā ir rezervācija, nevis plānotājs, tāpēc atļauju saņēmušā repozitorija konteineri joprojām koplieto karti.

## Resursdatora rīki Rediaccfile failā

Resursdatora rīks, piemēram, `nvidia-smi`, kas izsaukts no `up()` vai `down()`, izmanto to pašu atļauju. Bez tās rīks neizdodas, jo iekārtas nav, un žurnālā ir nosaukta atļaujas piešķiršanas komanda. Rīkam, kam vajag vairāk par iekārtu, vajadzīga ceļa atļauja, skatiet [Privilēģijas](/lv/docs/services-privileges).

## Pieraksti, kas joprojām tiek noraidīti

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, tiešas `/dev/dri` vai `/dev/kfd` iekārtas, piemontējumi no `/dev` un iekārtu cgroup noteikumi tiek noraidīti neatkarīgi no tā, vai atļauja ir. To vietā izmantojiet CDI nosaukumu (`--device nvidia.com/gpu=all`, `devices:` failā compose vai `rediacc.io/dri=renderD128`). `group_add` ar `video` vai `render` tiek pieņemts, bet neko nepiešķir.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

WSL2 vidē GPU nodrošina Windows draiveris. Ierīce norāda platformu `wsl`, un iestatīšana publicē NVIDIA iekārtas WSL formā. Windows draivera atjauninājumu pārņem nākamajā `rdc machine setup` palaišanā. Piešķiršana, uzskaitīšana un atsaukšana darbojas tāpat kā natīvā ierīcē.

## Saistītās lapas

- [Privilēģijas un spējas](/lv/docs/services-privileges)
- [Pakalpojumi](/lv/docs/services)
- [Repozitoriji](/lv/docs/repositories)
