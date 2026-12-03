---
title: "Reaalajas migratsiooni reeglid"
description: "Märgi konteinerid kontrollpunkti ja taastamise jaoks ning kirjuta rakendused, mis taastamise üle elavad."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: et
sourceHash: "74182c661afa2aca"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# Reaalajas migratsiooni reeglid

Kontrollpunkt ja taastamine (CRIU) salvestab töötavate konteinerite mäluoleku, et need jätkaksid sealt, kus peatusid, samas masinas või teises. See on konteineri kohta vabatahtlik ning rakendused peavad taluma ühenduste lähtestusi, mida taastamine põhjustab.

## Vabatahtlik osalemine sildiga

Lisa `rediacc.checkpoint=true` igale konteinerile, mille protsessi olek tuleks säilitada. Sildita konteinerid, näiteks andmebaasid ja vahemälud, käivituvad puhtalt ja taastuvad oma mehhanismide kaudu (eelkirjutuslogi või ainult lisamise fail). CRIU paigaldab käsk `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Ära sea CRIU võimekusi käsitsi. `renet compose` lisab minimaalse, mida sildiga konteiner vajab: väikese hulga lisavõimekusi, ilma AppArmori piiramiseta ja hosti kasutajanimeruumi. Sildita konteinerid säilitavad rangema vaikehoiaku. Dockeri vaikimisi seccomp-profiil jääb paika.

## Kontrollpunkti vood

| Käsk | Mõju |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Salvestab protsessi oleku enne peatamist. Järgmine `repo up` taastab selle. See on peamine sama masina voog. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Jäädvustab sildiga konteinerite mälu- ja kettaoleku ning kannab köite üle. Taasta sihtmärgis. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Kloonib töötava lähtehoidla oleku hargnemisse. Hargnemise `repo up` taastab selle, kuni lähtehoidla töötab edasi. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Liigutab hoidla koos protsessi olekuga. |
| `rdc repo up <repo> --skip-checkpoint` | Ignoreerib salvestatud olekut ja käivitub puhtalt. |

`repo up` taastab kontrollpunkti andmed automaatselt, kui need on olemas. Taastamine järgib compose'i `depends_on`: andmebaasid käivituvad ja muutuvad esmalt terveks ning seejärel taastatakse sildiga rakenduse konteinerid.

Taastatud protsessid, mis hoiavad lähtehoidla loopback-aadresse, suunatakse hargnemise enda aadressidele, seega kasutavad need hargnemise andmeid ega kunagi lähtehoidla omi.

## Kirjuta rakendused, mis taastamise üle elavad

- **TCP-ühendused on pärast taastamist aegunud.** Ükski toetatud voog ei säilita loodud ühendusi, seega peab iga püsiühendus (andmebaasikogumid, veebisoklid, järjekorrad) käsitlema `ECONNRESET` ja uuesti ühenduma.
- Kasuta ühenduskogumi teeke, mis ühenduvad automaatselt uuesti.
- Lisa turvavõrk teegi sisemuse tekitatud aegunud sokli vigade jaoks, näiteks `uncaughtException` käitleja Node.js-is.
- Jäta taaskäivituspoliitikad rahule. Neid hallatakse automaatselt.
- Ühendu teiste teenustega teenuse nime, mitte Dockeri DNS-nimede järgi.

[Südamelöögi mall](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) on viiterealisatsioon.

## Seotud

- [Rediacci reeglid](/et/docs/rules-of-rediacc)
- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Repositooriumid](/et/docs/repositories)
- [Reaalajas migratsiooni õpetus](/et/docs/tutorial-live-migration)
