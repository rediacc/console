---
title: Inventarul portalului
description: "Vedeți dintr-o privire dacă fiecare server este în stare bună: un card de stare pe sistem și cât se folosește din stocarea de backup, sisteme și credite AI."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: ro
sourceHash: "b94650f63e22fd33"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

# Inventarul portalului

Inventar este pagina principală a portalului, la **/account/dashboard**. Răspunde dintr-o privire la două întrebări: cât din plan este folosit și dacă fiecare sistem este în stare bună.

## Banda de utilizare

Banda de deasupra cardurilor conține trei casete, în această ordine:

- **Stocare backup** arată spațiul de backup găzduit folosit din cota planului. Când sistemele raportează backupuri eșuate în ultimele 24 de ore, caseta arată și numărul acestora și câte sisteme au răspuns.
- **Sisteme** arată sistemele care se numără din numărul acoperit de plan și câte sunt noi. Un sistem nou începe să se numere după 7 zile.
- **Credite AI** arată creditele rămase sau `Se folosește furnizorul dumneavoastră` când organizația folosește propriul furnizor de modele.

Fiecare casetă se completează când sosește propriul răspuns, deci un răspuns lent nu le blochează niciodată pe celelalte.

## Cardurile sistemelor

Sub bandă, fiecare sistem din configurația deblocată primește un card. Un card online arată:

- Indicatoarele **Datastore**, **Memorie** și **Containere**.
- Sistemul de operare, numărul de vCPU și timpul de funcționare.
- Depozitele grupate după stare: în funcțiune, montate sau oprite.
- **Backupuri**: numărul de depozite cu backup și verificate, vechimea ultimei execuții și un avertisment când un depozit în funcțiune nu are backup.
- Etichete pentru certificate și următoarea lor expirare, ultimul scrub al stocării și licențele valide.

Un sistem care nu răspunde apare ca un card Offline, cu recomandarea de a verifica dacă este pornit și accesibil în rețea. Butonul de reîmprospătare de pe un card recitește numai acel sistem. **Vedeți sistemul** deschide pagina proprie a sistemului.

Cardurile necesită deblocarea configurației. Cât timp este blocată, pagina afișează în schimb mesajul de blocare. Când planul nu include consola web, pagina afișează un link către plan, iar când configurația deblocată nu conține niciun sistem, spune acest lucru.

## Cereți mai mult

Fiecare casetă de utilizare are un buton **Cereți mai mult** pentru administratorii organizației. El deschide un dialog care cere cantitatea dorită și o notă opțională. La trimitere, cererea este înregistrată, iar caseta afișează apoi cantitatea în așteptare în locul butonului. Poate fi deschisă o singură cerere de fiecare tip în același timp.
