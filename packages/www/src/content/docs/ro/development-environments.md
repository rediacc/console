---
title: Medii de dezvoltare gata în câteva secunde
description: Faceți în câteva secunde un fork al unui depozit de producție într-un mediu de dezvoltare izolat și de unică folosință, cu aceleași date și servicii.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: ro
sourceHash: "18f994c9e44e7db7"
---

# Medii de dezvoltare gata în câteva secunde

Mediile de testare (staging) se îndepărtează de producție prin modificări manuale, versiuni nepotrivite și date vechi. Un [fork](/ro/docs/repositories) evită acest lucru: este o copie a unui depozit care partajează datele neschimbate cu sursa, astfel că mediul pornește în câteva secunde de la datele reale și de la definițiile reale ale serviciilor și aproape că nu ocupă spațiu suplimentar pe disc până când se diferențiază.

> Această pagină descrie un caz de utilizare, nu un studiu de caz al unui client.

## Ce oferă un fork unui dezvoltator

- **Paritate cu producția.** Forkul are fișierele, bazele de date și definițiile compose ale părintelui din momentul în care a fost creat.
- **Viteză.** Crearea forkului durează cam la fel pentru un depozit de 1 GB și pentru unul de 100 GB. `--up` montează și pornește serviciile în același pas.
- **Izolare.** Forkul are propriul daemon Docker și propriile adrese private. Ce faceți în el nu poate afecta părintele.
- **Cost redus.** Blocurile partajate sunt stocate o singură dată, deci numai modificările ocupă spațiu.
- **Date de autentificare în siguranță.** [Secretele depozitului](/ro/docs/repositories-secrets) nu se copiază în forkuri, deci o copie de dezvoltare nu poate acționa ca identitatea de producție față de servicii externe.

Datele de autentificare scrise în fișiere din depozit se copiază odată cu datele. Consultați [Ce nu izolează Rediacc](/ro/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Crearea și eliminarea unui mediu

1. Faceți un fork al depozitului și porniți-l:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Citiți rutele proxy din rezultatul comenzii sau rulați `rdc machine status server-1 --containers`. Rutele forkului se află sub subdomeniul părintelui, de exemplu `api-fork-feature-x.my-app.server-1.example.com`.
3. Lucrați în fork. `rdc repo diff my-app:feature-x` arată ce fișiere s-au modificat.
4. Ștergeți-l când ați terminat:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Aceleași comenzi rulează dintr-un script sau dintr-un job CI, deoarece `rdc` este un instrument de linie de comandă. Adăugați `--no-wait` la `--up` când pasul următor nu are nevoie ca serviciile să fie pregătite.

## Păstrarea unei stări utile

Un fork care se dovedește util poate fi înghețat într-un commit cu nume, din care puteți face checkout mai târziu. Consultați [Ramificare în stil Git](/ro/docs/repo-branching).

## Pagini conexe

- [Depozite](/ro/docs/repositories)
- [Ramificare în stil Git](/ro/docs/repo-branching)
- [rdc repo diff](/ro/docs/repo-diff)
- [Recuperare cu întoarcere în timp](/ro/docs/time-travel-recovery)
- [Actualizări fără risc](/ro/docs/risk-free-upgrades)
