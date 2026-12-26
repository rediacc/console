---
title: Arenduskeskkonnad, mis käivituvad sekunditega
description: Hargne tootmishoidla sekunditega eraldatud, ühekordseks arenduskeskkonnaks samade andmete ja teenustega.
category: Use Cases
tags:
  - forking
  - containers
subcategory: development
order: 10
language: et
sourceHash: "18f994c9e44e7db7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# Arenduskeskkonnad, mis käivituvad sekunditega

Vaheetapi keskkonnad triivivad tootmisest käsitsi tehtud muudatuste, mittesobivate versioonide ja aegunud andmete tõttu. [Hargnemine](/et/docs/repositories) väldib seda: see on hoidla koopia, mis jagab muutmata andmeid oma allikaga, nii et keskkond käivitub sekunditega päris andmetest ja päris teenusemääratlustest ning ei võta peaaegu üldse lisaketta ruumi, kuni see lahkneb.

> See leht kirjeldab kasutusjuhtu, mitte kliendijuhtumi uuringut.

## Mida hargnemine arendajale annab

- **Tootmisega võrdsus.** Hargnemisel on lähtehoidla failid, andmebaasid ja compose'i määratlused hargnemise hetkest.
- **Kiirus.** Hargnemine võtab 1 GB ja 100 GB hoidla puhul umbes sama aja. `--up` haagib ja käivitab teenused samas sammus.
- **Eraldatus.** Hargnemisel on oma Dockeri deemon ja oma privaatsed aadressid. Selles töötamine ei saa lähtehoidlat puudutada.
- **Madal hind.** Jagatud plokid salvestatakse ühe korra, seega võtavad ruumi ainult muudatused.
- **Ohutud mandaadid.** [Hoidla saladusi](/et/docs/repositories-secrets) hargnemistesse ei kopeerita, seega ei saa arenduskoopia tegutseda välisteenuste vastu tootmise osapoolena.

Hoidla sees failidesse kirjutatud mandaadid kopeeritakse koos andmetega. Vaata [Mida Rediacc ei eralda](/et/docs/ai-agents-safety#what-rediacc-does-not-isolate).

## Keskkonna loomine ja kõrvaldamine

1. Hargne hoidla ja käivita see:

   ```bash
   rdc repo fork my-app --tag feature-x --up
   ```

2. Loe proksi marsruute väljundist või käivita `rdc machine status server-1 --containers`. Hargnemise marsruudid asuvad lähtehoidla alamdomeeni all, näiteks `api-fork-feature-x.my-app.server-1.example.com`.
3. Tööta hargnemises. `rdc repo diff my-app:feature-x` näitab, millised failid muutusid.
4. Eemalda see, kui oled lõpetanud:

   ```bash
   rdc repo down my-app:feature-x --unmount
   rdc repo delete my-app:feature-x
   ```

Samad käsud töötavad skriptist või CI-tööst, sest `rdc` on käsureatööriist. Lisa `--up` kõrvale `--no-wait`, kui järgmine samm ei vaja teenuseid valmis.

## Säilita väärt olek

Hargnemise, mis osutub kasulikuks, saab külmutada nimega sissekandeks ja hiljem uuesti välja võtta. Vaata [Git-laadne hargnemine](/et/docs/repo-branching).

## Seotud

- [Repositooriumid](/et/docs/repositories)
- [Git-laadne hargnemine](/et/docs/repo-branching)
- [rdc repo diff](/et/docs/repo-diff)
- [Ajarännaku taaste](/et/docs/time-travel-recovery)
- [Riskivabad uuendused](/et/docs/risk-free-upgrades)
