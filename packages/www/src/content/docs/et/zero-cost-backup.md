---
title: "Varukoopiad, mis kopeerivad ainult muutunud andmed"
description: "Varunda suurt andmebaasi iga päev ja salvesta ainult andmed, mis on viimasest käivitusest saadik muutunud."
category: Use Cases
tags:
  - backup
  - storage
subcategory: resilience
order: 7
language: et
sourceHash: "c81d9aebd85c1470"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

> **Varunda iga päev, kopeeri ainult muutunud andmed.**

**Märkus:** See on **kasutusjuhtumi näide**, mis näitab, kuidas Rediacc varundab suurt andmebaasi. Oleme idufirma ilma maksvate klientideta, seega käsitle seda stsenaariumina, mille jaoks oleme toote kujundanud, mitte lõpetatud juhtumiuuringuna. Selline maht vajab Enterprise'i tellimust, mis seda lubab: ilma selleta mahutab rakendus kuni 1 TB.

## Probleem

Mehmet juhib DevOpsi e-kaubanduse ettevõttes. Meeskond teeb oma 10 TB andmebaasist iga päev **täiskoopia**.

**Kus vana lähenemisviis laguneb:**
* Iga täiskoopia loeb, saadab ja salvestab **uuesti kõik 10 TB**
* Salvestusruum täitub, kuigi päevast päeva muutub vähe
* Üks koopia võtab tunde ja ulatub tööaega

## Kriisi mõju

* Salvestuskulud muutusid IT-eelarve jaoks **jätkusuutmatuks**
* Varukoopia aknad ületasid saadaolevat hooldusakent
* Süsteemi jõudlus halvenes varukoopiategevuste ajal
* Andmekao risk suurenes mittetäielike varukoopiate tõttu

## Rediacc-i lahendus

Mehmet leidis Rediacc-i. Sellega:

![Varukoopia diagramm](/img/backup-optimization.svg)

### Nutikas varukoopia tehnoloogia
* Iga varukoopiat saab taastada nagu **täisvarukoopiat**, kuid füüsiliselt salvestatakse ainult **muutunud andmed**
* Näiteks kui 10 TB andmebaasis on **keskmiselt 100 GB päevaseid muutusi**, salvestab süsteem **ainult need 100 GB**
* Iga hetktõmmis **taastatakse otse**, ilma inkrementide ahelata. Rediaccis hoitud saladused sellega tagasi ei tule ja need seatakse uuesti käsuga `rdc repo secret set`

### Peamised eelised

**1. Kulude kokkuhoid**
* Kui iga päev muutub **100 GB**, lisab kuu igapäevaseid varukoopiaid esimesele 10 TB-le **umbes 3 TB**, mitte **300 TB** igapäevaseid täiskoopiaid

**2. Toimib iga tehnoloogiapinuga**
* Rediacc varundab hoidla kogu ketta, seega töötab see iga seal jooksva andmebaasiga, näiteks **MySQL, PostgreSQL, MongoDB** või SQL Server
* Erinevate süsteemide jaoks pole vaja **eraldi oskusteavet**

**3. Kiiremad arendustsüklid, vähem riistvara**
* Hilisemad varukoopiad laadivad üles ainult muutunud andmed ja võtavad seepärast vähem aega kui esimene
* Selles näites kopeerib iga hilisem varukoopia **99% vähem andmeid** kui täiskoopia (100 GB 10 TB asemel)

## Tulemus

Rediacciga suutis meeskond:
* Võtab selles näites kuu pärast **umbes 13 TB**, mitte 300 TB
* Standardiseerida varundamis- ja taastamisprotsessid
* Katta kõik vajadused **ühe lahendusega** erinevate andmebaasisüsteemide jaoks
