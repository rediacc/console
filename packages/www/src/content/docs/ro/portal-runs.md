---
title: Execuțiile din portal
description: "Istoricul ultimelor 30 de zile: fiecare comandă rulată pe sisteme, cu filtre, rezultatul, pașii și un link către detalii."
category: Guides
tags:
  - account
subcategory: account
order: 15.2
language: ro
sourceHash: "e978741e17387303"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Execuțiile din portal

Execuții este istoricul comenzilor, la **/account/console/runs**. Fiecare comandă rulată de executantul organizației lasă un rând, așa că nu trebuie să indicați un sistem. O execuție eșuată și una care s-a încheiat imediat apar în listă ca oricare alta.

## Butoane de filtrare

Patru butoane restrâng lista. Exact unul este activ în orice moment, iar schimbarea lui reia lista de la cea mai nouă execuție:

- **Ale mele** arată execuțiile pornite de utilizatorul conectat. Este selectat la deschidere.
- **Echipă** arată execuțiile echipei utilizatorului.
- **În curs** arată execuțiile care încă rulează.
- **Eșuate** arată execuțiile care s-au încheiat cu eșec.

Câmpul de text de deasupra tabelului filtrează rândurile încărcate după comandă, sistem sau depozit.

## Lista execuțiilor

Rândurile sunt afișate începând cu cel mai nou, câte 25, 50 sau 100 pe pagină, parcurse cu **Anterior** și **Următorul**. Pagina nu arată un total, deoarece numărarea tuturor execuțiilor organizației ar costa mai mult decât valorează lista. Pagina curentă este recitită la câteva secunde, așa că un rând în curs ține pasul cu executantul fără să reîncărcați pagina.

Fiecare rând arată:

- **Comandă**, calea comenzii, de exemplu o execuție `repo up`.
- **Sistem**, sistemul pe care a rulat, gol pentru o execuție care nu a indicat niciunul.
- **Stare**, ca etichetă: În curs, Detașată, Reușită, Avertismente, Eșuată, Anulată sau Pierdută. Pierdută înseamnă că executantul nu mai raportează execuția, deci rezultatul ei este necunoscut.
- **Început**, ca timp relativ.
- **Pași**, o bară segmentată pentru o execuție care a raportat pași cronometrați. Deschiderea ei afișează pașii, începând cu cel mai lent.
- **Detalii execuție**, un link către [pagina execuției](/ro/docs/portal-run-detail).

Când nicio execuție nu corespunde butonului și textului, tabelul spune acest lucru în loc să arate rânduri. Execuțiile sunt păstrate 30 de zile și apoi șterse, deci istoricul mai vechi nu apare.
