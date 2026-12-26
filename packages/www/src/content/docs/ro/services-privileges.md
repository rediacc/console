---
title: "Privilegii și capabilități"
description: "Ce pot face funcțiile din Rediaccfile, cum acordă un operator mai mult și ce etichete de capabilități pot cere containerele."
category: Guides
tags:
  - containers
  - security
subcategory: workloads
order: 5.2
language: ro
sourceHash: "cdaecf96720e54a1"
---

# Privilegii și capabilități

`up()` și `down()` rulează ca utilizatorul universal (`rediacc`), nu ca root, într-un sandbox care limitează unde pot citi și scrie. Mediul este construit pentru funcție: variabilele enumerate în [Servicii](/ro/docs/services), valorile `REDIACC_SECRET_*` ale depozitului și un `PATH` minim. `sudo` nu este disponibil în niciun caz. Un sistem al cărui kernel nu are sandboxul refuză `up()` și `down()` în loc să le ruleze fără izolare.

## Ce eșuează și cum se remediază

Când o linie are nevoie de mai mult decât permisiunile implicite, ea eșuează cu eroarea sandboxului. Jurnalul și CLI-ul afișează linia corespunzătoare din Rediaccfile împreună cu comanda de acordare.

| Ce face Rediaccfile | Ce apare | Remediere |
|---|---|---|
| `sudo x` | `sudo: The "no new privileges" flag is set` | Renunțați la `sudo`. Pasul fie nu are nevoie de root, fie are nevoie de o permisiune acordată |
| `chown` sau `rm -rf` pe un director deținut de un container | `Operation not permitted` | Rulați pasul într-un container de unică folosință, ca root: `renet compose -- run --rm --no-deps --user 0 --entrypoint chown <service> -R 5050:5050 /data` |
| Scrie `.env` sau alte fișiere în volumul montat | Funcționează, fișierele aparțin utilizatorului universal | Nicio acțiune |
| Citește o cale de sistem protejată sau un dispozitiv de tip bloc | `Permission denied` | Cereți unui operator o permisiune pentru cale |
| Citește direct un secret de tip fișier | `Permission denied` | Folosiți `secrets:` din compose sau un secret în mod env |
| `nvidia-smi` fără permisiune pentru dispozitiv | Dispozitivul lipsește | Acordați dispozitivul, consultați [GPU-uri](/ro/docs/gpu) |
| `sysctl -w` | `Permission denied` | Setați valoarea o singură dată pe sistem, ca administrator |

## Acordarea unui acces mai larg

Numai un operator acordă acces, din afara depozitului:

```bash
rdc repo privilege grant my-app --path /srv/data:rw
rdc repo privilege grant my-app --root
rdc repo privilege show my-app
rdc repo privilege revoke my-app --path /srv/data
```

- `--path` adaugă o cale, numai pentru citire dacă nu indicați `:rw`. Sistemul refuză o cale care ajunge la alt depozit, la datastore sau la configurația proprie a Rediacc.
- `--root` rulează funcțiile ca root, fără renunțare la privilegii. Un backup la rece refuză un astfel de depozit.
- Un agent nu poate da `--root` decât dacă operatorul a setat `REDIACC_ALLOW_GRAND_REPO` înainte de pornirea agentului.
- Un fork pornește fără nicio permisiune acordată.

## Declararea nevoilor unui Rediaccfile

O linie de comentariu declară o cerință. Este doar o solicitare și nu acordă nimic:

```bash
# rediacc:needs root
# rediacc:needs path=/srv/data
# rediacc:needs device=nvidia.com/gpu=all
```

`up()` compară declarația cu permisiunile acordate. Când lipsește una, `up()` este refuzat înainte să ruleze vreo linie, iar mesajul afișează comanda exactă de acordare. `down()` nu o verifică niciodată, astfel încât un comentariu modificat nu poate bloca un `repo down` al operatorului. `machine converge` omite un astfel de depozit, cu starea `needs_lifecycle_grant`.

## Etichete de capabilități

Containerele pornesc cu un set minim de capabilități Linux. Un serviciu cere mai multe printr-o etichetă compose:

| Etichetă | Acordă | Se folosește pentru |
|---|---|---|
| `rediacc.checkpoint=true` | `CHECKPOINT_RESTORE`, `SYS_PTRACE`, `NET_ADMIN` | Puncte de control și restaurare CRIU. Opțiunea `--checkpoint` nu este acceptată în această versiune. Vedeți [Reguli pentru migrarea live](/ro/docs/rules-of-rediacc-criu) |
| `rediacc.wireguard=true` | `NET_ADMIN` și `/dev/net/tun` | Un client WireGuard în interiorul containerului |

```yaml
services:
  vpn:
    image: alpine
    labels:
      - "rediacc.wireguard=true"
```

Fiecare serviciu folosește rețeaua gazdei, așa că închideți un tunel WireGuard într-un spațiu de nume de rețea din container, ca să nu modifice rutarea gazdei. Opțiuni precum `privileged: true`, `pid: host` și `ipc: host` sunt respinse indiferent de etichete, iar daemonul Docker al depozitului răspunde la ele cu `403`.

## Pagini conexe

- [Servicii](/ro/docs/services)
- [GPU-uri](/ro/docs/gpu)
- [Siguranța agenților AI](/ro/docs/ai-agents-safety)
