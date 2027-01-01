---
title: "Monitorizare"
description: "Verificați din CLI starea sistemului, a depozitelor, a containerelor, a serviciilor și a stocării și rulați diagnosticări."
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: ro
sourceHash: "3f198cf606092ff9"
---

# Monitorizare

CLI-ul raportează starea unui sistem, a depozitelor, containerelor și serviciilor lui și a mediului local. Fiecare verificare doar citește date și returnează un cod de ieșire, așa că aceleași comenzi funcționează manual și în CI.

## Starea sistemului

```bash
rdc machine health server-1
```

Raportul cuprinde resursele sistemului, containerele, serviciile systemd, starea discului, montările și utilizarea depozitelor, backupurile, licențele, procesele învechite ale agentului Rediacc, starea depozitelor și certificatele proxy-ului. Fiecare constatare are un cod, o gravitate (`info`, `warning`, `error` sau `critical`), un subiect și un detaliu. Constatările cu o remediere sigură au și un `fix`.

| Cod de ieșire | Semnificație |
|---|---|
| `0` | Nicio constatare |
| `1` | Avertisment |
| `2` | Eroare |
| `3` | Critic: un disc care cedează sau un container ori serviciu într-o buclă de repornire |

Adăugați `--output json` pentru raportul complet, inclusiv `findings` și câte o intrare `repo_health` pentru fiecare depozit.

Certificatele cu mai puțin de 21 de zile până la expirare generează `cert.expiry.near` (un avertisment, o eroare sub 7 zile). Proxy-ul reînnoiește cu 30 de zile înainte, deci o alertă înseamnă că reînnoirea eșuează de câteva zile. `acme.challenge.cname-shared` semnalează înregistrări DNS care fac reînnoirile să intre în conflict. Ambele se rezolvă prin [reparare](/ro/docs/monitoring-repair).

## Starea depozitelor

Un Rediaccfile poate defini o funcție `health()`: codul de ieșire `0` înseamnă în regulă, `1` avertisment și `2` eroare ([Servicii](/ro/docs/services)).

```bash
rdc repo health my-app@server-1
```

Un depozit fără o verificare `health()` afișează **no check** și iese cu `0`; nu este raportat niciodată ca fiind în stare bună. O verificare care depășește limita de timp, este oprită forțat sau nu poate ajunge la sistem este o eroare. `rdc machine health` rulează verificarea fiecărui depozit montat și include cel mai grav nivel în propriul cod de ieșire.

## Containere, servicii și depozite

`rdc machine status` are câte o opțiune pentru fiecare vizualizare. Fiecare vizualizare acceptă `--output json`.

| Comandă | Afișează |
|---|---|
| `rdc machine status server-1` | Gazda, memoria, discul, datastore-ul și o prezentare pentru fiecare depozit |
| `rdc machine status server-1 --containers` | Starea containerelor, verificarea de stare, CPU, memoria și depozitul căruia îi aparțin |
| `rdc machine status server-1 --services` | Unitățile systemd, starea și numărul de reporniri |
| `rdc machine status server-1 --repositories` | Dimensiunea, starea montării, daemonul Docker, containerele și utilizarea discului |

`--health-check` adaugă verificări active ale containerelor. `--stability-check` semnalează unitățile eșuate și unitățile cu mai mult de 3 reporniri. `--search <text>` filtrează depozitele după nume sau cale de montare.

## Starea stocării

`rdc machine status server-1 --storage-health` raportează cota, alocarea, datele unice și partajate și spațiul care poate fi recuperat pentru fiecare depozit, plus un rezumat al pool-ului. Consultați [Starea stocării și scrub](/ro/docs/monitoring-storage).

## Reparare

`rdc machine repair` aplică remedierile sigure pentru constatările de stare și verifică din nou. Clasele, ferestrele de mentenanță, repararea depozitelor și ancora ACME sunt descrise în [Reparare](/ro/docs/monitoring-repair).

## Diagnosticare

```bash
rdc doctor
```

`rdc doctor` verifică CLI-ul, Node.js, agentul Rediacc, Docker, configurația activă, cheia SSH și suportul local pentru mașini virtuale. Fiecare verificare raportează OK, Warning sau Error, iar codul de ieșire este `0`, `1` sau `2`, corespunzător. Rulați această comandă mai întâi când ceva nu funcționează.

## Disponibilitatea serviciilor în timpul implementărilor

În timpul `repo up`, serviciile pe care Docker le raportează ca fiind în stare bună sunt considerate pregătite imediat. Celelalte servicii HTTP sunt testate prin TCP timp de până la 15 secunde. O [verificare de stare Docker](https://docs.docker.com/reference/dockerfile/#healthcheck) pentru serviciile care pornesc lent oferă implementărilor un semnal clar că sunt pregătite.

## Pagini conexe

- [Monitorizare: reparare](/ro/docs/monitoring-repair)
- [Monitorizare: starea stocării și scrub](/ro/docs/monitoring-storage)
- [Depanare](/ro/docs/troubleshooting)
- [Servicii](/ro/docs/services)
- [Integrare SIEM](/ro/docs/siem-integration)
