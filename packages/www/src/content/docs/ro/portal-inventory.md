---
title: Inventarul portalului
description: "Vedeți dintr-o privire dacă fiecare server este în stare bună: un card de stare pe sistem și cât se folosește din stocarea de backup, sisteme și credite AI."
category: Guides
tags:
  - account
subcategory: account
order: 15
language: ro
sourceHash: "def06f011dac6164"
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

## Pagina unui sistem sau a unui depozit

Ambele pagini încep cu starea actuală. Cifrele vin chiar de la sistem, la câteva secunde după deschiderea paginii.

Mai jos sunt lucrurile pe care oamenii le fac cel mai des, cum ar fi o copie, un backup cu test sau o privire în jurnal. Sistemul sau depozitul respectiv este deja completat. Apoi pagina unui sistem îi listează depozitele, iar pagina unui depozit îi arată ultimele execuții. Lista completă de comenzi se deschide dintr-un rând aflat mai jos.

**Nume fără aplicație** listează depozitele pe care setările le numesc pentru un sistem și pe care sistemul nu le are. **Eliminați numele** mai verifică o dată sistemul și cere confirmarea înainte să modifice ceva.

## Cereți mai mult

Fiecare casetă de utilizare are un buton **Cereți mai mult** pentru administratorii organizației. El deschide un dialog care cere cantitatea dorită și o notă opțională. La trimitere, cererea este înregistrată, iar caseta afișează apoi cantitatea în așteptare în locul butonului. Poate fi deschisă o singură cerere de fiecare tip în același timp.
