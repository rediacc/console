---
title: "Reaalajas migratsiooni reeglid"
description: "Selles versioonis konteinerite mälu ei salvestata: mida --checkpoint teeb ja mida see rakenduse jaoks tähendab."
category: "Guides"
tags:
  - containers
  - migration
subcategory: workloads
order: 5.2
language: et
sourceHash: "a4eab4a6bc4c925a"
sourceCommit: "3cf5454aa902c899d5c92079ec56bc404d95d727"
---

# Reaalajas migratsiooni reeglid

> Selles versioonis töötavate konteinerite mälu ei salvestata ega taastata. Iga rakendus käivitub oma kettalt.

| Käsk | Mõju |
|---------|--------|
| `rdc repo down <repo> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc repo push <repo> --to <machine> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc repo fork <repo> --tag <tag> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc repo migrate <repo> --to <machine> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc backup download <repo>@<machine> --to <folder> --checkpoint` | Selles versioonis lükatakse see tagasi. Rakendus käivitub oma kettalt. |
| `rdc repo up <repo> --skip-checkpoint` | Selles versioonis mõju puudub: rakendus käivitub alati oma kettalt. |
| `renet hub start --checkpoint` ja silt `rediacc.hub.checkpoint` | Selles versioonis mõju puudub: jõudeolev konteiner eemaldatakse ja selle tööruum jääb alles. |
| Silt `rediacc.checkpoint=true` | Selles versioonis mõju puudub: see ei salvesta midagi ega anna konteinerile lisaõigusi. Rakenduse käivitamisel öeldakse seda. |

## Mida see rakenduse jaoks tähendab

- **Mälu kaob peatamisel.** See, mida konteiner hoiab ainult mälus, on pärast peatamist, teisaldamist või teises masinas käivitamist kadunud, ja hargnemine seda ei saa. Hoia köites kõike, mis peab säilima.
- **Ka ühendused katkevad.** Iga püsiühendus (andmebaasikogumid, veebisoklid, järjekorrad) peab ise uuesti ühenduma. Kasuta teeke, mis seda teevad.
- **Töötava rakenduse koopias** on see, mis on sel hetkel kettal, nagu pärast voolukatkestust. Kui soovid koopiat, milles on kõik, peata kõigepealt rakendus.
- **Õigused.** Teenus, mis vajab endale võimekust, näiteks `NET_ADMIN`, nimetab selle oma compose-failis võtmega `cap_add`. Jaotis [Võimekussildid](/et/docs/services-privileges#capability-labels) ütleb, milliseid vastu võetakse.
- **Taaskäivituspoliitikaid** hallatakse automaatselt. Jäta need rahule.
- **Aadressid.** Ühendu teiste teenustega teenuse nime, mitte Dockeri DNS-nimede järgi.

## Varasema versiooni salvestatud mälu

Rakendusel võib veel olla alles mälu, mille salvestas varasem versioon. Järgmine käivitus seda ei kasuta: see paneb selle köites kõrvale ja rakendus käivitub oma kettalt. Käivitamisel nimetatakse käsk, mis selle kustutab.

## Seotud

- [Rediacci reeglid](/et/docs/rules-of-rediacc)
- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Repositooriumid](/et/docs/repositories)
- [Reaalajas migratsiooni õpetus](/et/docs/tutorial-live-migration)
