---
title: "GPU-ovi"
description: "Dajte repozitoriju pristup GPU-u putem CDI ovlaštenja za uređaj: popišite GPU-ove stroja, dodijelite i opozovite uređaje, rezervirajte karticu samo za jedan repozitorij i koristite WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: hr
sourceHash: "caa11265c095095e"
---

# GPU-ovi

Repozitorij do GPU-a dolazi samo putem **ovlaštenja za uređaj**. Stroj objavljuje svoje GPU-ove kao imenovane uređaje, a operater repozitoriju dodjeljuje nazive koje smije koristiti. Repozitorij bez ovlaštenja ne dobiva GPU, a [fork](/hr/docs/repositories) počinje bez ovlaštenja čak i kada ga njegov izvornik ima.

Nazivi uređaja slijede Container Device Interface (CDI) koji koristi Docker 25 i noviji, u obliku `<vendor>/<class>=<device>`, na primjer `nvidia.com/gpu=all`.

## Kako radi ovlaštenje

Svaki repozitorij ima vlastiti Docker daemon, koji odbija svaki način priključivanja hardvera na spremnik, pa zastavice za `docker run` ne mogu doseći GPU. Ovlaštenje je jedini ulaz.

- Ovlaštenje imenuje točno jedan uređaj: `nvidia.com/gpu=all` dopušta taj naziv, a ne i `nvidia.com/gpu=0`.
- Stupa na snagu pri sljedećem zahtjevu prema Dockeru, bez ponovnog pokretanja daemona.
- Pogrešno napisan naziv odbija se već pri upisu ovlaštenja.
- Forkovi i kopije trebaju vlastito ovlaštenje.

## Priprema stroja

`rdc machine setup <machine>` otkriva GPU-ove stroja. Kada postoji NVIDIA GPU, naredba instalira i NVIDIA Container Toolkit te objavljuje njegove uređaje, a pri svakom ih pokretanju osvježava kako bi pratili promjene upravljačkog programa.

Nazivi uređaja:

- NVIDIA: `nvidia.com/gpu=all` i po jedan naziv za svaku karticu.
- Bilo koji render čvor, bez softvera proizvođača na poslužitelju: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` po kartici ili `all`. Za AMD izračune biblioteke ROCm moraju biti u slici spremnika.

## Popis, dodjela i opoziv

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` prikazuje svaki GPU s nazivom, verzijom upravljačkog programa, memorijom i platformom (izravno ili WSL), svaki naziv uređaja koji se može dodijeliti i repozitorije koji drže pojedini naziv. Za potpuni popis dodajte `-o json`. I `grant` i `revoke` mogu se ponoviti s različitim vrijednostima `--device`.

Nakon dodjele `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` radi u tom repozitoriju. Bez ovlaštenja se odbija, a poruka navodi koje ovlaštenje nedostaje. Opozvani uređaj ostaje spremnicima koji ga već drže dok se ponovno ne pokrenu.

## Isključiva ovlaštenja

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

Isključivo ovlaštenje rezervira uređaj za jedan repozitorij: odbija se kada drugi repozitorij drži taj naziv, a dok vrijedi, odbijaju se i kasnije dodjele tog naziva. To je rezervacija, a ne raspoređivač, pa spremnici unutar tog repozitorija i dalje dijele karticu.

## Alati na poslužitelju u datoteci Rediaccfile

Alat na poslužitelju kao što je `nvidia-smi`, pozvan iz `up()` ili `down()`, koristi isto ovlaštenje. Bez njega alat ne uspijeva jer uređaj nedostaje, a dnevnik navodi naredbu za dodjelu. Alat kojem treba više od uređaja treba ovlaštenje za putanju, pogledajte [Ovlasti](/hr/docs/services-privileges).

## Zapisi koji ostaju odbijeni

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, izravni uređaji `/dev/dri` ili `/dev/kfd`, montiranja (bind) pod `/dev` i pravila cgroup za uređaje odbijaju se, s ovlaštenjem ili bez njega. Umjesto toga koristite CDI naziv (`--device nvidia.com/gpu=all`, ili `devices:` u composeu, ili `rediacc.io/dri=renderD128`). `group_add` s `video` ili `render` prihvaća se, ali ne daje ništa.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Na WSL2 GPU osigurava upravljački program za Windows. Stroj svoju platformu prijavljuje kao `wsl`, a priprema objavljuje NVIDIA uređaje u obliku za WSL. Ažuriranje upravljačkog programa u Windowsu preuzima se pri sljedećem pokretanju `rdc machine setup`. Dodjela, popis i opoziv rade kao na stroju bez WSL-a.

## Povezano

- [Ovlasti i capabilities](/hr/docs/services-privileges)
- [Usluge](/hr/docs/services)
- [Repozitoriji](/hr/docs/repositories)
