---
title: "Ciclul de viață al Rediaccfile"
description: "Verificări de stare, clase de reparare, limite de timp și ordinea de oprire pentru funcțiile din Rediaccfile."
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: ro
sourceHash: "34c86df1d8a0ed66"
---

# Ciclul de viață al Rediaccfile

Pe lângă `up()` și `down()`, un Rediaccfile poate raporta starea depozitului și o poate repara. Fiecare funcție are o limită de timp, iar `down()` are întotdeauna ocazia să se încheie înainte ca containerele să se oprească. Noțiunile de bază sunt în [Servicii](/ro/docs/services).

## Verificarea de stare

`health()` raportează starea proprie a depozitului prin codul de ieșire: `0` în regulă, `1` avertisment, `2` eroare, `75` încă se încălzește (un avertisment). Rulează la `rdc repo health`, `rdc machine health` și în verificarea de stare de la implementare.

- Se execută `health()` din fiecare Rediaccfile și contează cel mai grav nivel.
- Un depozit în care niciun Rediaccfile nu definește `health()` este raportat fără verificare, niciodată ca sănătos.
- Depășirea limitei de timp este o eroare pentru `rdc repo health` și `rdc machine health`. Verificarea de stare de la implementare consideră că depozitul încă se încălzește și reîncearcă.

## Repararea

`repair()` rulează la `rdc repo repair` și la `rdc machine repair` pentru un depozit al cărui `health()` nu este în regulă. Rulează numai când `health()` din propriul fișier nu este în regulă, iar `health()` rulează din nou după aceea. Un `repair()` eșuat sau care depășește limita de timp este o eroare. Un depozit care încă se încălzește trebuie lăsat în pace.

`repair()` primește `REDIACC_HEALTH_LEVEL` (`warning` sau `error`) și `REDIACC_HEALTH_OUTPUT` (finalul rezultatului din `health()`). O linie de comentariu declară cât de sigură este funcția:

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| Clasă | Cine o rulează |
|---|---|
| `auto-safe` | `rdc machine repair` și `rdc repo repair` o rulează automat |
| `auto-with-backup` | Rulează numai cu `--with-backup`, după un instantaneu reușit |
| `operator-only` | Nu rulează niciodată automat. `rdc repo repair` cere mai întâi confirmare sau acceptă `--yes`, iar `rdc machine repair` nu o rulează niciodată |

Un `repair()` fără declarație este `operator-only`. `window=only` limitează rularea la fereastra de mentenanță a sistemului (vedeți [Monitorizare](/ro/docs/monitoring#repair)), dacă nu se dă `--window-override`. Când mai multe linii declară o clasă, contează cea mai restrictivă.

## Limite de timp

`up()` și `down()` au câte 10 minute. Un Rediaccfile poate mări o limită cu o linie de comentariu:

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| Cheie | Implicit | Plafon |
|---|---|---|
| `up` | 10 minute | 60 de minute |
| `down` | 10 minute | 15 minute |
| `backup` | 30 de secunde | 300 de secunde |
| `health` | 30 de secunde | 300 de secunde |
| `repair` | 5 minute | 30 de minute |

O directivă poate doar să mărească o limită și este coborâtă la plafonul ei, dacă îl depășește, așa că un depozit nu poate scurta `down()` până la oprire forțată. Cheile necunoscute sunt ignorate, cu un avertisment. La depășirea limitei, funcției i se cere să se oprească, apoi este oprită forțat după 10 secunde.

## Ordinea de oprire

Containerele unui depozit nu se opresc până nu se încheie `down()`. Acest lucru este valabil pentru `rdc repo down --unmount`, `machine converge`, o repornire a serviciului Docker al depozitului și o oprire a gazdei, iar `down()` rulează o singură dată la fiecare oprire.

- Când `down()` depășește limita într-o situație care cere încheierea lui mai întâi, cum ar fi `repo down --unmount`, containerele rămân pornite. `--force` continuă oricum.
- Când `down()` depășește limita în timpul unei opriri a gazdei sau al unei reporniri de serviciu, este oprit forțat, iar oprirea continuă.
- O cădere a daemonului Docker sau a gazdei ori o pană de curent sare peste `down()`.

## Pagini conexe

- [Servicii](/ro/docs/services)
- [Pornire automată și recuperare](/ro/docs/autostart-recovery)
- [Monitorizare](/ro/docs/monitoring)
