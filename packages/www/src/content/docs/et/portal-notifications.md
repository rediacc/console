---
title: Portaali teated ja e-posti teavitused
description: Teadete leht litsentsi-, varundus- ja kontohoiatuste jaoks ning Suhtluse leht, mis määrab, milliseid e-kirju portaal saadab.
category: Guides
tags:
  - account
subcategory: account
order: 14
language: et
sourceHash: "166a19dc03fabb1f"
sourceCommit: "867582c249fd917dd766a955c238a4996da14ce3"
---

# Portaali teated ja e-posti teavitused

Portaal teatab sündmustest kahes kohas. Teated on portaalisisene loend litsentsi-, varundus- ja kontohoiatustest. Suhtlus otsustab, millised neist sündmustest jõuavad ka e-postiga.

## Teated

Teadete leht aadressil **/account/notices** on selleks, et näha, mis vajab tähelepanu, e-kirja ootamata: litsents, mille uuendustähtaeg läheneb, ebaõnnestunud varundus, aeguv sertifikaat. Teateid hoitakse 180 päeva. Portaali päises olev kelluke näitab lugemata teadete arvu ja avab viimased, Vaata kõiki viib täislehele.

Peamised toimingud:

- **Märgi loetuks** ja **Märgi kõik loetuks** eemaldavad lugemata oleku.
- **Loobu** eemaldab teate loendist.
- **Näita kirjeid** laiendab teate, mis rühmitab mitu hoidlat või litsentsi. Hoidlate nimed ilmuvad, kui konfiguratsioonisalv on lukustamata, ning seni näitab iga kirje oma GUID-i esimest 8 märki.
- **Ava ajajoon** ilmub kohtuekspertiisi anomaalia teatele ja viib mõjutatud hoidla ajajoonele.
- **Laadi veel** kerib ajaloos kaugemale tagasi.

Litsentsiteade loetleb iga litsentsi koos uuendustähtaja ja lõpliku aegumiskuupäevaga ning täpse käsuga, mis seda uuendab, näiteks `rdc plan status`. Litsents, mille hoidlat enam pole, eemaldatakse käsuga `rdc plan retire <guid>` või Plaani lehel nupuga Loobu.

## Suhtlus

Suhtluse leht aadressil **/account/notifications** on selleks, et valida, milliseid e-kirju portaal saadab. Eelistused on liikmepõhised ja iga lüliti kehtib kohe.

Lehel on kolm rühma:

- **Turvalisus.** Parooli, e-posti ja kaheastmelise autentimise muudatused saadetakse alati ning neil on märge Kohustuslik. Uute seadmete sisselogimised, CLI seadmete kinnitused, API märgendite loomine, ebaõnnestunud sisselogimiste lukustused ja tühistatud seansid saab välja lülitada.
- **Organisatsioon ja toode.** Vastuvõetud kutsed, rolli- ja tiimimuudatused, hoidla uuendamise ja aegumise meeldetuletused, litsentsi uuendamise meeldetuletused, varunduse tervis, sertifikaatide, hindamiste ja delegeerimissertifikaatide aegumine ning kohtuekspertiisi anomaaliate hoiatused. Sündmus saadetakse ainult siis, kui see on liikme rolli jaoks asjakohane.
- **Uudiskiri.** Telli või Loobu tellimusest juhib tooteuudiseid ja uudiskirja, sõltumata ülalolevatest konto e-kirjadest.
