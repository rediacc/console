---
title: Detaliile unei execuții din portal
description: Pagina unei execuții, cu starea, autorul, durata, pașii și rezultatul ei, și butoanele Executare din nou și Executare acum.
category: Guides
tags:
  - account
subcategory: account
order: 15.3
language: ro
sourceHash: "b631255504a41703"
---

# Detaliile unei execuții din portal

Fiecare execuție salvată are o pagină la **/account/console/runs/:runId**, deschisă din linkul **Detalii execuție** de pe un rând din [Execuții](/ro/docs/portal-runs). Titlul ei are forma „comandă pe sistem”, iar ID-ul execuției apare dedesubt cu litere mici.

## Configurație blocată

Rezultatul unei execuții este criptat cu cheia de configurație a organizației. Cât timp configurația este blocată, pagina arată doar un lacăt și **Deblocați pentru a vedea execuția**, cu solicitarea de deblocare. Nimic despre execuție nu este citit sau afișat înainte de deblocarea configurației, deoarece chiar și comanda și starea ar dezvălui ce a rulat.

## Date și pași

După deblocare, un card arată:

- **Stare**, ca text și ca insignă.
- **Executată de**, utilizatorul conectat sau un coleg de echipă.
- **Început**, la ora locală a browserului.
- **Durată**, sau **În curs** cât timp execuția încă rulează.
- **Cod de eroare**, pentru o execuție eșuată.

O execuție care a raportat pași cronometrați adaugă un card **Pași** cu timpul fiecărui pas.

## Rezultat

Cardul **Rezultat** arată ultimii 8 KB din ceea ce a afișat execuția. Când rezultatul a fost mai lung, un rând spune **Se afișează ultimii 8 KB din rezultat**. Pentru o execuție care nu a afișat nimic apare **Nu s-a înregistrat niciun rezultat.**, iar un rezultat care nu poate fi deschis cu cheia actuală este semnalat cu roșu.

## Sarcină în direct

O execuție detașată care încă rulează adaugă o secțiune **Sarcină în direct**, care urmărește jobul pe sistemul lui, cu pașii și jurnalul. O execuție încheiată nu mai întreabă niciodată executantul, așa că un sistem care nu mai cunoaște jobul nu poate transforma un răspuns salvat într-o eroare.

## Executare din nou și Executare acum

**Executare din nou** scrie în Terminal linia de comandă salvată și nu rulează nimic, așa că toate verificările obișnuite se aplică în continuare când apăsați Enter. Opțiunile eliminate de mascarea secretelor sunt lăsate goale și numite sub **Introduceți din nou**, iar opțiunile pe care această versiune nu le mai are sunt omise și numite. Butonul așteaptă până când execuția a răspuns și este dezactivat, cu motivul afișat, când comanda nu mai există.

**Executare acum** apare numai autorului execuției și numai pentru o comandă care nu este distructivă și nu a avut niciun argument mascat. Un clic trimite argumentele salvate și deschide pagina noii execuții. O execuție pornită de asistent oferă în schimb **Deschidere conversație**.

## Execuții indisponibile

Pentru o execuție ștearsă după 30 de zile, care nu a existat niciodată sau care aparține unei echipe pe care utilizatorul nu o poate vedea, apare aceeași pagină neutră: **Această execuție nu este disponibilă. Execuțiile se păstrează 30 de zile.**, cu un link înapoi la Execuții. Răspunsul este același în fiecare caz, deci nu dezvăluie nimic despre execuțiile altei echipe. O citire care eșuează din alt motiv afișează o propoziție și **Reîncărcare**, care doar citește din nou.
