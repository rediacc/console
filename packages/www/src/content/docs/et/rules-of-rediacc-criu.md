---
title: "Reaalajas migratsiooni reeglid"
description: "Mida rdc selles versioonis valikutega --checkpoint ja --skip-checkpoint teeb ning mida --checkpoint seni vajas."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: et
sourceHash: "9bf150bef905c00f"
sourceCommit: "db7931f78e508208a262baa775496c418dbb529a"
---

# Reaalajas migratsiooni reeglid

> Selles versioonis valikut `--checkpoint` vastu ei võeta. Rakendus käivitub oma kettalt. See leht kirjeldab, mis võib hilisemas versioonis tagasi tulla.

| Käsk | Mõju |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc repo up <repo> --skip-checkpoint` | Selles versioonis mõju puudub: rakendus käivitub alati oma kettalt. |

## Hilisemas versioonis

Valik võib hilisemas versioonis tagasi tulla. Seni vajas see järgmist.

Kontrollpunkt ja taastamine (CRIU) salvestab töötavate konteinerite mäluoleku, et need jätkaksid sealt, kus peatusid, samas masinas või teises. See on konteineri kohta vabatahtlik ning rakendused peavad taluma ühenduste lähtestusi, mida taastamine põhjustab.

### Vabatahtlik osalemine sildiga

Lisa `rediacc.checkpoint=true` igale konteinerile, mille protsessi olek tuleks säilitada. Sildita konteinerid, näiteks andmebaasid ja vahemälud, käivituvad puhtalt ja taastuvad oma mehhanismide kaudu (eelkirjutuslogi või ainult lisamise fail). CRIU paigaldab käsk `rdc machine setup`.

```yaml
labels:
  - "rediacc.checkpoint=true"
```

Ära sea CRIU võimekusi käsitsi. `renet compose` lisab minimaalse, mida sildiga konteiner vajab: väikese hulga lisavõimekusi, ilma AppArmori piiramiseta ja hosti kasutajanimeruumi. Sildita konteinerid säilitavad rangema vaikehoiaku. Dockeri vaikimisi seccomp-profiil jääb paika.

### Kontrollpunkti vood

`repo up` taastab kontrollpunkti andmed automaatselt, kui need on olemas. Mälutõmmis taastatakse ainult siis, kui kettal pole pärast selle tegemist midagi töötanud. Muidu käivitub rakendus oma kettalt ja rdc teatab sellest. Taastamine järgib compose'i `depends_on`: andmebaasid käivituvad ja muutuvad esmalt terveks ning seejärel taastatakse sildiga rakenduse konteinerid.

Taastatud protsessid, mis hoiavad lähtehoidla aadresse, jõuavad selle asemel hargnemise enda teenusteni, seega kasutavad need hargnemise andmeid ega kunagi lähtehoidla omi.

### Kirjuta rakendused, mis taastamise üle elavad

- **TCP-ühendused on pärast taastamist aegunud.** Ükski toetatud voog ei säilita loodud ühendusi, seega peab iga püsiühendus (andmebaasikogumid, veebisoklid, järjekorrad) käsitlema `ECONNRESET` ja uuesti ühenduma.
- Kasuta ühenduskogumi teeke, mis ühenduvad automaatselt uuesti.
- Lisa turvavõrk teegi sisemuse tekitatud aegunud sokli vigade jaoks, näiteks `uncaughtException` käitleja Node.js-is.
- Jäta taaskäivituspoliitikad rahule. Neid hallatakse automaatselt.
- Ühendu teiste teenustega teenuse nime, mitte Dockeri DNS-nimede järgi.

[Südamelöögi mall](https://github.com/rediacc/console/tree/main/packages/json/templates/monitoring/heartbeat) on viiterealisatsioon.

### Kontrollpunkti ja taastamise piirangud

Kontrollpunktidel on need piirangud:

- **Tuum.** Linux 6.1 või uuem mõlemas masinas.
- **Hostivõrk.** Kohandatud võrguseadistusega konteinerite kontrollpunkti ei saa teha.
- **Mälu.** Kontrollpunkt on sama suur kui protsessi resident mälu. 4 GB vahemällu salvestav protsess annab 4 GB kontrollpunkti.
- **Reaalajas hargnemine samas masinas.** `rdc repo fork <name> --tag <tag> --checkpoint` ja sellele järgnev `rdc repo up` töötab, kuni lähtehoidla töötab. Taastatud protsessid suunatakse lähtehoidla aadressidelt hargnemise enda aadressidele ning taastatud TCP-ühenduse esimene taaskasutus ikkagi ebaõnnestub.

## Seotud

- [Rediacci reeglid](/et/docs/rules-of-rediacc)
- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Repositooriumid](/et/docs/repositories)
- [Reaalajas migratsiooni õpetus](/et/docs/tutorial-live-migration)
