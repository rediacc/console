---
title: "Varunduse sihtkohad"
description: "Saada iga varundusstrateegia rohkem kui ühte hoidlasse, taasta hoidlast, mis hoiab parimat hetktõmmist, ja loe ühte olekurida sihtkoha kohta."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: et
sourceHash: "81c58246e86e26b6"
sourceCommit: "9082b01b6e2fea0bd15a066613f3ddf4f34422c6"
---

# Varunduse sihtkohad

Varundusstrateegia saab kirjutada rohkem kui ühte hoidlasse. Iga sihtkoht on eraldi taastepunkt oma hetktõmmise ja olekureaga, seega ei riku ebaõnnestuv hoidla kunagi teist. Kõik hoidlad kuuluvad ühele kontole.

## Hoidlad

Igal tellimusel on hoidla nimega `home`, kuhu kirjutab sihtkoht, mis hoidlat ei nimeta. Registreerida saab veel kahte liiki.

- `hosted-r2`: teine hostitud regioon. Registreerimine võtab ID ja regiooni.
- `customer-s3`: ämber S3-s, RustFS-is või mis tahes S3-ühilduvas teenuses. Registreerimine võtab ID, HTTPS-lõpp-punkti, ämbri, allkirjastamisregiooni (vaikimisi `us-east-1`) ja ühe ligipääsuvõtmepaari.

Masin ei hoia kunagi kliendi ämbri võtmeid, ainult ühe hoidla lühiealisi URL-e.

Registreerimine on konto API kutse, mitte `rdc` käsk: `POST /backups/stores` registreerib, `GET /backups/stores` loetleb ja `DELETE /backups/stores/<id>` kõrvaldab. Muudatused vajavad API tokenit ulatusega `backup:manage`, mille on loonud praegune organisatsiooni omanik või administraator, ja loetlemine vajab `backup:read`. Iga muudatus auditeeritakse ja ükski loend ei näita saladust.

Server kontrollib hoidlat enne vastuvõtmist. Hoidlad, mis kontrollsummasid ei jõusta, lükatakse tagasi, lõpp-punktid peavad olema HTTPS pordil 443 väljaspool sisevõrke ja hoidla, mis kustutamisest keeldub, registreeritakse puhastus keelatuna. Olemasoleva ID registreerimine roteerib selle mandaadid. Hoidlat ei saa kõrvaldada, kuni lubatud sihtkoht seda nimetab, ja `home` ei saa kõrvaldada.

Plaan piirab hoidlate arvu, `home` kaasa arvatud: Tasuta litsents 1, Tasuta 2, Professional 3, Business 5, Enterprise 10.

## Sihtkoha hoidla nimetamine

```bash
rdc backup strategy set daily --destination primary
rdc backup strategy set daily --destination offsite --target office-rustfs
```

`--target <storeId>` vajab lippu `--destination` ja on vaikimisi `home`. Ühe strateegia kaks lubatud sihtkohta ei saa nimetada sama hoidlat ja registreerimata hoidlast keeldutakse registreeritud ID-de loendiga.

Iga ajastatud käivitus teeb ühe hetktõmmise lubatud sihtkoha kohta, deklaratsioonijärjekorras. Ebaõnnestunud sihtkoht ei jäta järgmist vahele ja käivitus väljub ikkagi nullist erineva koodiga. `--replicate-from <storeId>` teeb sihtkohast replika, mida kontoserver teisest hoidlast täidab, nii et masin ei laadi sinna midagi üles.

## Taastamine hoidlast

`backup restore`, `backup browse --at` ja `backup download --store` aktsepteerivad `--from <storeId>`.

```bash
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id>
rdc backup restore my-app@server-1 -m server-1 --as my-app-copy --at <snapshot-id> --from office-rustfs
```

Ilma `--from` järjestab kontoserver põlvnemisliini hoidvad hoidlad, esimesena see, mille uusim hetktõmmis läbis viimase kontrolli. Käsk algab sealt ja liigub edasi, kui tõrge kuulub hoidlale: serveri viga, keeldutud luba või mittevastav lõpp-punkt. Puuduv, aegunud või rikutud hetktõmmis näeb kõikjal ühesugune välja, seega näidatakse seda viga. Lipuga `--from` loetakse ainult seda hoidlat. Kui järjestust ei saa lugeda, kasutatakse `home`.

## Olek sihtkoha kohta

`rdc backup status` prindib ühe rea sihtkoha kohta: hoidla, selle viimane käivitus ja tulemus, uusim hetktõmmis, viimase kontrolli tulemus ja kas puhastus on lubatud. Hoidla, mille kohta konto aru anda ei saa, näitab `-` ja mööda läinud käivituse kontroll käib hoidla kohta.

## Kvoot ja puhastus

Hostitud hoidlad lähevad plaani kvooti füüsiliste unikaalsete salvestatud baitidena, mida näitab `rdc backup usage`. Kliendi ämbri baite ei loeta, kuid selle jaoks hoitavaid metaandmeid mõõdetakse nagu hostitud hoidla omi.

Hoidla, mille puhastus on keelatud, hoiab iga objekti. Aegunud hetktõmmiseid enam taastamiseks ei pakuta ja ämber kasvab, kuni sama ID registreeritakse uuesti võtmetega, mis tohivad kustutada.

## Seotud

- [Varundamine ja taastamine](/et/docs/backup-restore)
- [Säilitus ja salvestus](/et/docs/backup-restore-retention)
- [Ajastatud varukoopiad](/et/docs/backup-restore-schedules)
