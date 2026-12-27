---
title: "Mida iga toiming vajab"
description: "Millised hoidla toimingud vajavad kehtivat litsentsi, mis töötab edasi pärast tellimuse lõppu ja kuidas litsentsimistõrked taastuvad."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.2
language: et
sourceHash: "2aae94fb62c6febe"
sourceCommit: "78d215d516aad1760ea908dc024e7dc8c27a9927"
---

# Mida iga toiming vajab

Hoidla litsents seob ühe hoidla ühe masina ja ühe tellimusega. Toiminguid kontrollitakse ühel neljast tasemest ning tase otsustab, mida aegunud litsents või lõppenud tellimus peatab.

| Tase | Toimingud | Aegumist kontrollitakse |
|---|---|---|
| Loomine | `repo create`, `repo fork`, `repo commit` | Jah, ja litsents väljastatakse esmalt |
| Täielik | `repo resize`, `repo expand`, `repo merge`, `repo promote`, `repo push`, `repo pull`, `repo migrate`, ajastatud varukoopiad | Jah |
| Käitamine | `repo up`, `repo up --all`, `repo exec`, automaatkäivitus taaskäivitusel | Ei |
| Puudub | `repo down`, `repo delete`, loendamine ja ainult lugemise käsud | Litsentsi pole vaja |

Allkirju, masinaga sidumist ja hoidlaga sidumist jõustatakse igal tasemel. Ainult ajaaknaid leevendatakse käitamise jaoks, seega ei saa aegunud litsents kunagi takistada hoidla töötamist ega seiskamist.

Paketi piiri ületav masin uut tööd vastu ei võta; mis töötab, töötab edasi. Vaata [Masinad ja klastrid](/et/docs/subscription-licensing-slots).

## Pärast tellimuse lõppu

Töötavad hoidlad töötavad edasi. Kõigele muule kehtib kaks reeglit:

- **Toimingud, mis vajavad kontoserverit,** peatuvad kohe, sest server keeldub allkirjastamast: `create`, `fork` ning iga värskendus või uuendus.
- **Toimingud, mis vajavad ainult kehtivat paigaldatud litsentsi,** jätkuvad kuni selle lõpliku aegumiseni: `resize`, `expand` ja varukoopia ülekanne. Hoidla litsents aegub lõplikult 60 päeva pärast tellimuse lõppkuupäeva. Hargnemise litsents kestab kõige rohkem 7 päeva, seega toetuvad hargnemisrohked masinad [iseuuendusele](/et/docs/subscription-licensing-renewal).

Lõppenud tellimus peatab seega kohe parki kasvu ja olemasolevate hoidlate kasvu 60 päeva pärast.

## Võrguühenduseta masinad

Valideerimine toimub masinas, seega töötavad käsud ei vaja ühendust kontoserveriga. Allkirjakontrolli ei saa keelata. Aegunud litsents tuleb enne `resize` või `expand` asendada kas töökohast või masina enda uuendusega.

## VM-i liigutamine

Masina ID tuletatakse riistvaraidentifikaatoritest ja see muutub, kui pakkuja migreerib VM-i. Litsentsi aktsepteeritakse 40 päeva alates selle väljastamise päevast, ka siis, kui masina ID enam ei ühti. Selle aja jooksul tehtud värskendus seob litsentsi uue ID-ga. Tasuta pakutaval paketil, mille organisatsioon pole kunagi maksnud, on see ajapikendus 72 tundi. Selle aja jooksul töötavad hoidlad edasi ilma käsitsi sammuta ja pärast värskendust loetakse teisaldatud masin [masinate arvu](/et/docs/subscription-licensing-slots) jaoks samaks masinaks. Kontrolli käsuga `rdc machine status <machine> --system --licenses`.

## Taastumine tõrgetest

| Tulemus | Käitumine |
|---|---|
| `missing` | `rdc` autoriseerib vajaduse korral, värskendab litsentse ja proovib üks kord uuesti. Tavaline esmakasutusel värskelt hargnenud andmehoidlas |
| `expired` | `rdc` värskendab litsentse ja proovib üks kord uuesti |
| `machine_mismatch` | Ebaõnnestub; anna uuesti välja praegusest masinast |
| `repository_mismatch` | Ebaõnnestub; värskenda litsentse selgesõnaliselt käsuga `rdc plan refresh` |
| `identity_mismatch` | Ebaõnnestub; hoidla ei vasta paigaldatud litsentsile, näiteks teisest andmehoidlast kopeeritud fail |
| `invalid_signature`, `sequence_regression` | Ebaõnnestub terviklikkuse probleemina |
| `cert_expired` | Kõik tasemete Loomine ja Täielik toimingud ebaõnnestuvad, samal ajal kui `repo up` ja automaatkäivitus töötavad edasi. Uuenda delegeerimissertifikaat |
| `cert_invalid` | Ebaõnnestub; anna sertifikaat uuesti välja pärast rikutud piirangu parandamist |

Ebaõnnestuvad juhtumid ei kuluta konto värskendus- ega väljastuskutseid.

## Seotud

- [Tellimus ja litsentsid](/et/docs/subscription-licensing)
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
- [Repositooriumid](/et/docs/repositories)
