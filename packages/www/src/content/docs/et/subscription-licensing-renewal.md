---
title: "Litsentsi uuendamine masinates"
description: "Kuidas masinad uuendavad oma litsentse järelevalveta varukoopiate jaoks ja kuidas lugeda blokeeritud varukoopiat."
category: "Guides"
tags:
  - account
subcategory: account
order: 7.3
language: et
sourceHash: "0493f23c2d21f8f0"
sourceCommit: "a1bc5dcac4aac75431173faecba0f9c5aa26b299"
---

# Litsentsi uuendamine masinates

Ajastatud varukoopiad töötavad järelevalveta ja vajavad litsentsi, mis pole aegunud. Hargnemise litsents kestab kõige rohkem 7 päeva ja masinatel pole konto mandaate. Iseuuendus sulgeb selle lünga: masin uuendab end oma paigaldatud litsentsist, ilma tokeni ja sisselogimiseta.

## Kuidas uuendus töötab

Iga litsents salvestab selle allkirjastanud kontoserveri aadressi. Masin esitab oma paigaldatud litsentsi sellele serverile, mis kontrollib oma allkirja ja tagastab uue litsentsi uue kehtivusega. Masin paigaldab selle ja kontrollib uuesti. Kahte kontoserverit teenindav masin uuendab kummagi vastu. Uuendus seob litsentsi pärast VM-i migratsiooni masinaga uuesti.

Iga ajastatud varukoopia proovib esmalt uuendust. Katse on parima jõupingutuse alusel, nii et keeldumine, võrguprobleem või vanem Rediacci agent ei takista kunagi varukoopiat ennast. Uuendust saab masinas käivitada ka käsitsi:

```bash
sudo renet license renew
```

Üks aegunud hoidla ei blokeeri teisi sama masina hoidlaid.

## Miks uuendusest keeldutakse

| Põhjus | Parandus |
|---|---|
| Tellimus on aegunud, peatatud või ületanud armuaja | Arveldus. Uuendus jätkub, kui tellimus on aktiivne |
| Delegeerimissertifikaat on aegunud või tühistatud | Uuenda sertifikaat kohapealses serveris |
| Masin enam ei ühti ja 40-päevane armuaeg on möödas | Anna uuesti välja praegusest masinast |
| Masin eemaldati kontolt vähem kui 7 päeva tagasi | Võta eemaldamine 24 tunni jooksul tagasi või oota: alates 7. päevast see uueneb jälle ja läheb siis arvesse |

Uuendust ei lükata kunagi tagasi masinate arvu tõttu.

Tagasi lükatud uuendus jätab paigaldatud litsentsi puutumata ja masin töötab sellega edasi, kuni see lõplikult aegub.

## Blokeeritud varukoopia lugemine

Kui litsentsimine varukoopiast keeldub, jätab masin selle meelde. Kontrolli käsuga:

```bash
rdc machine status <machine> --licenses
```

Veerus `backups` on `BLOCKED` koos põhjusega ja sama tekst prinditakse tabeli alla veana. Veerg `renewed` näitab viimase järelevalveta uuenduse tulemust, sealhulgas serveri keeldumiskoodi, mis eristab arveldusprobleemi sertifikaadiprobleemist. Edukas uuendus või kontrolli läbinud varukoopia kustutab märgi. Midagi pole vaja kinnitada.

## Seotud

- [Mida iga toiming vajab](/et/docs/subscription-licensing-operations)
- [Masinad ja klastrid](/et/docs/subscription-licensing-slots)
- [Litsentsiahelad ja delegeerimine](/et/docs/license-chain)
