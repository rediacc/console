---
title: "Hub konfigūracija"
description: "Konfigūruokite Hub aplinkas žymomis: maršrutai, konteinerių šablonai, atskiras Docker kiekvienam naudotojui, ribos, kabliai, kontroliniai taškai ir laikinasis režimas."
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: lt
sourceHash: "9f048aa92252b14f"
---

# Hub konfigūracija

Visa Hub elgsena nustatoma Hub paslaugos žymomis. Paslaptys laikomos faile `hub/.env`, niekada žymose. Apie diegimą skaitykite puslapyje [Hub](/lt/docs/hub).

## Maršrutai

`rediacc.hub.route.<prefix>=<port>` susieja `<prefix>.<domain>` su naudotojo konteinerio prievadu.

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

Kiekvienam priešdėliui taip pat reikia Traefik maršrutizatoriaus, nukreipto į Hub prievadą.

## Konteinerio šablonas

| Žyma | Reikšmė | Numatytoji reikšmė |
|---|---|---|
| `rediacc.hub.image` | Konteinerio atvaizdas | parametras `--container-image` |
| `rediacc.hub.command` | Paleidimo komanda, suderinama su `bash -c` | nėra |
| `rediacc.hub.user` | Konteinerio naudotojas, rekomenduojama ne root | `vscode` |
| `rediacc.hub.workspace` | Darbo aplinkos prijungimo vieta | `/workspace` |
| `rediacc.hub.shm_size` | Bendroji atmintis baitais | 1 GB |
| `rediacc.hub.docker` | `per-user` suteikia kiekvienam naudotojui atskirą Docker demoną | nėra |

Komandoje galima naudoti `__SERVICE_IP__` (arba `${SERVICE_IP}`) konteinerio adresui. `__` forma apsaugo nuo per ankstyvo compose išskleidimo.

## Atskiras Docker kiekvienam naudotojui

Nustačius `rediacc.hub.docker=per-user`, kiekvienas naudotojas gauna atskirą `dockerd`, pasiekiamą jo konteineryje kaip `/var/run/docker.sock`. Naudotojai vykdo `docker build` ir `docker run` be privilegijuotų konteinerių ar Docker-in-Docker ir nemato kitų naudotojų konteinerių ar atvaizdžių. Duomenų šakninis katalogas išlieka tarp seansų, todėl podėlyje laikomi atvaizdžiai išsaugomi po neveikos kontrolinių taškų.

## Ribos

| Žyma | Pavyzdys | Taikoma |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%` (2 branduoliai) | Konteineriui ir naudotojo demonui |
| `rediacc.hub.limits.memory` | `8G` | Konteineriui ir naudotojo demonui |

## Keli šablonai

Naudotojai pasirenka šabloną prisijungdami per `https://code.example.com/_hub/login?template=python`. Vėliau prisijungiant pasirinkus kitą šabloną, konteineris sukuriamas iš naujo. Šablonai apibrėžiami `rediacc.hub.templates.<name>.<field>`, kur laukai yra `image`, `command` ir `user`. `rediacc.hub.template` nurodo numatytąjį.

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

Žymos `rediacc.hub.image` ir `rediacc.hub.command` be šablono pavadinimo apibrėžia numanomą numatytąjį šabloną.

## Gyvavimo ciklo kabliai

Kabliai vykdomi konteineryje konteinerio naudotojo vardu.

| Žyma | Kada vykdoma |
|---|---|
| `rediacc.hub.hook.on_create` | Pirmą kartą sukūrus konteinerį |
| `rediacc.hub.hook.checkpoint.pre_dump` | Prieš kontrolinį tašką, kad būtų sustabdyti procesai, kurių į kontrolinį tašką įrašyti negalima (X serveris, dbus) |
| `rediacc.hub.hook.checkpoint.post_restore` | Po atkūrimo, kad jie būtų paleisti iš naujo |

## Kontrolinis taškas ir neveikos laiko riba

Paleiskite Hub su `--checkpoint` ir nenuline `--idle-timeout` reikšme. Tada neveiksniems konteineriams sukuriamas kontrolinis taškas, o naudotojo demonas sustabdomas. Kitas prisijungimas per kelias sekundes atkuria atvertus failus, procesus ir terminalo seansus. Po trijų iš eilės nepavykusių naudotojo kontrolinių taškų Hub pereina prie to naudotojo konteinerio sustabdymo ir sukūrimo iš naujo. `--idle-timeout=0` palieka konteinerius veikti neribotą laiką.

## Laikinasis režimas

`rediacc.hub.mode=ephemeral` kiekvieną kartą prisijungus suteikia švarią aplinką, tinkamą demonstracijoms, mokymams ar CI. Darbo aplinka laikoma operatyviojoje atmintyje, o sustabdžius konteineris pašalinamas. Numatytasis režimas `persistent` darbo aplinką išsaugo.

## Susiję puslapiai

- [Hub](/lt/docs/hub)
- [Hub OAuth](/lt/docs/hub-oauth)
- [Hub priežiūra](/lt/docs/hub-operations)
