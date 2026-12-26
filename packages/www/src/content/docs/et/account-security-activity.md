---
title: Tegevus, seansid ja seaded
description: Vaata üle sisselogimisseansid ja konto sündmused ning halda profiili, parooli ja kaheastmelise autentimise seadeid.
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.1
language: et
sourceHash: "26539a11dfb215b1"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
---

# Tegevus, seansid ja seaded

Isiklikku turvalisust katavad kaks portaalilehte: Tegevus näitab, kes mida ja kust tegi, ning Konto seaded sisaldavad sisselogimisandmeid.

## Tegevus ja seansid

Leht Tegevus aadressil **/account/activity** loetleb iga sisselogitud seansi koos IP-aadressi ja seadmega.

- **Tühista** lõpetab ühe seansi.
- **Tühista muud seansid** lõpetab kõik peale praeguse.

Seansside all on sündmuste ajalugu tüübifiltri, iga sündmuse allika ja tegijaga ning nupuga **Vaata üksikasju** kogu kirje nägemiseks.

Ajalool on kaks ulatust. Isiklik näitab ainult liikme enda sündmusi. Organisatsioon näitab omanikele ja administraatoritele kõigi liikmete sündmusi ning ulatuse valija piirab need praeguse meeskonna või kõigi meeskondadega.

`rdc` lisab sellesse ajalukku oma käsud masinates. Selline sündmus sisaldab masina ja rakenduse nime, käsku, selle tulemust ja tõrke järel veateksti. Seda säilitatakse kolm kuud. [Ise majutatud kontoserveris](/et/docs/on-premise) säilitatakse seda sama kaua kui serveri muid sündmusi.

## Konto seaded

Seadete dialoogi vahekaart Konto aadressil **/account/settings** sisaldab sisselogimisandmeid. Turvakokkuvõte näitab aktiivsete seansside arvu ja viimast turvasündmust koos lingiga lehele Tegevus.

- **Profiil.** Ettevõtte nimi ja konto e-post. E-posti muutmine kinnitatakse kirjaga.
- **Kuvatav nimi.** Muudatus esitatakse põhjendusega ja jõustub, kui administraator selle heaks kiidab. Ootel või tagasi lükatud taotlus näitab oma märkust.
- **Parool.** Muuda praegust parooli või sea see kontole, mis logib sisse ainult võlulinkidega.
- **Kaheastmeline autentimine.** Luba autentimisrakendus või keela see kinnituskoodi sisestades.
- **Tagasisideraportid.** Vali, kas CLI tõrkeraportid jagatakse organisatsiooni administraatoritega ja kas konsool pakub veaaruande saatmist, kui tõrke põhjustab Rediacci probleem.

## Seotud

- [Konto turvalisus ja API](/et/docs/account-security)
- [Kontohaldus](/et/docs/account-management)
