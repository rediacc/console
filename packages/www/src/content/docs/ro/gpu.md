---
title: "GPU-uri"
description: "Dați unui depozit acces la un GPU printr-o permisiune de dispozitiv CDI: listați GPU-urile sistemului, acordați și revocați dispozitive, rezervați o placă în exclusivitate și rulați pe WSL."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 7
language: ro
sourceHash: "caa11265c095095e"
---

# GPU-uri

Un depozit ajunge la un GPU numai printr-o **permisiune de dispozitiv**. Sistemul își publică GPU-urile ca dispozitive cu nume, iar un operator îi acordă unui depozit numele pe care le poate folosi. Un depozit fără permisiune nu primește niciun GPU, iar un [fork](/ro/docs/repositories) pornește fără permisiune, chiar dacă părintele lui are una.

Numele dispozitivelor respectă Container Device Interface (CDI), folosit de Docker 25 și versiunile ulterioare, în forma `<vendor>/<class>=<device>`, de exemplu `nvidia.com/gpu=all`.

## Cum funcționează o permisiune

Fiecare depozit rulează propriul daemon Docker, care refuză orice mod de a atașa hardware la un container, așa că opțiunile date lui `docker run` nu pot ajunge la un GPU. Permisiunea este singura cale.

- O permisiune numește exact un dispozitiv: `nvidia.com/gpu=all` admite acel nume, nu și `nvidia.com/gpu=0`.
- Se aplică de la următoarea cerere Docker, fără repornirea daemonului.
- Un nume scris greșit este refuzat în momentul acordării.
- Forkurile și copiile au nevoie de propria permisiune.

## Pregătirea sistemului

`rdc machine setup <machine>` detectează GPU-urile sistemului. Când există un GPU NVIDIA, configurarea instalează și NVIDIA Container Toolkit și îi publică dispozitivele, pe care le actualizează la fiecare configurare, ca să urmeze schimbările de driver.

Numele dispozitivelor:

- NVIDIA: `nvidia.com/gpu=all` și câte un nume pentru fiecare placă.
- Orice nod de randare, fără software de la producător pe gazdă: `rediacc.io/dri=renderD128`.
- AMD: `rediacc.io/amd=gpu0` pentru fiecare placă sau `all`. Calculul pe AMD are nevoie de bibliotecile ROCm în imaginea containerului.

## Listare, acordare și revocare

```bash
rdc machine gpu list server-1
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=all
rdc repo gpu revoke my-app@server-1 --device nvidia.com/gpu=all
```

`gpu list` arată fiecare GPU cu numele, versiunea driverului, memoria și platforma (nativă sau WSL), fiecare nume de dispozitiv care poate fi acordat și depozitele care îl dețin. Adăugați `-o json` pentru inventarul complet. Atât `grant`, cât și `revoke` pot fi repetate cu valori `--device` diferite.

După acordare, `docker run --rm --device nvidia.com/gpu=all ubuntu:24.04 nvidia-smi -L` funcționează în acel depozit. Fără permisiune este refuzat, iar mesajul numește permisiunea lipsă. Un dispozitiv revocat rămâne la containerele care îl au deja, până la repornirea lor.

## Permisiuni exclusive

```bash
rdc repo gpu grant my-app@server-1 --device nvidia.com/gpu=0 --exclusive
```

O permisiune exclusivă rezervă un dispozitiv pentru un singur depozit: este refuzată dacă alt depozit deține numele, iar acordările ulterioare ale acelui nume sunt refuzate cât timp este în vigoare. Este o rezervare, nu un planificator, deci containerele din depozitul care o deține folosesc în continuare placa împreună.

## Instrumente de pe gazdă într-un Rediaccfile

Un instrument de pe gazdă, cum este `nvidia-smi`, apelat din `up()` sau `down()`, folosește aceeași permisiune. Fără ea, instrumentul eșuează pentru că dispozitivul lipsește, iar jurnalul numește comanda de acordare. Un instrument care are nevoie de mai mult decât dispozitivul are nevoie de o permisiune pentru o cale, consultați [Privilegii](/ro/docs/services-privileges).

## Forme care rămân refuzate

`docker run --gpus all`, `runtime: nvidia`, `gpus: all`, `deploy.resources.reservations.devices`, dispozitivele brute `/dev/dri` sau `/dev/kfd`, montările bind sub `/dev` și regulile cgroup pentru dispozitive sunt toate refuzate, cu sau fără permisiune. Folosiți în schimb numele CDI (`--device nvidia.com/gpu=all`, sau `devices:` în compose, sau `rediacc.io/dri=renderD128`). `group_add` cu `video` sau `render` este acceptat, dar nu acordă nimic.

```yaml
services:
  inference:
    image: ubuntu:24.04
    command: nvidia-smi -L
    devices:
      - nvidia.com/gpu=all
```

## WSL

Pe WSL2, GPU-ul este furnizat de driverul Windows. Sistemul își raportează platforma ca `wsl`, iar configurarea publică dispozitivele NVIDIA în forma WSL. O actualizare de driver în Windows este preluată la următoarea rulare a `rdc machine setup`. Acordarea, listarea și revocarea funcționează ca pe un sistem nativ.

## Pagini conexe

- [Privilegii și capabilități](/ro/docs/services-privileges)
- [Servicii](/ro/docs/services)
- [Depozite](/ro/docs/repositories)
